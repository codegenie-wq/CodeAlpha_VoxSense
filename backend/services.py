"""Adapt the existing VoxSense pipeline to bounded Studio sessions."""

from collections import OrderedDict
from dataclasses import dataclass
from functools import lru_cache
import json
from pathlib import Path
from threading import Lock
from time import monotonic
from uuid import UUID, uuid4

import numpy as np

from features_v3 import HOP, N_FFT, SAMPLES, SR
from voxsense.audio import Clip, acoustic_features, decode_audio, signal_rms
from voxsense.evaluation import HISTORICAL, read_history, read_metrics
from voxsense.inference import FRAME_SHAPE, LABELS, ROOT, Result, analyze, load_engine, window_ranges

from . import contracts as dto


DEMO_FILES = {
    "neutral": "03-01-01-01-01-01-02.wav",
    "happy": "03-01-03-01-01-01-02.wav",
    "surprised": "03-01-08-02-02-02-02.wav",
}
INFERENCE_LOCK = Lock()


@dataclass
class Recording:
    clip: Clip
    result: Result
    expires: float = 0

    @property
    def bytes(self):
        return self.clip.original.nbytes + self.clip.prepared.nbytes + len(self.clip.playback)


class Sessions:
    def __init__(self, max_bytes=128 * 1024**2, ttl=1800):
        self.max_bytes = max_bytes
        self.ttl = ttl
        self.rows = OrderedDict()
        self.used_bytes = 0
        self.lock = Lock()

    def purge(self):
        for key in list(self.rows):
            if self.rows[key].expires <= monotonic():
                self._remove(key)

    def _remove(self, key):
        record = self.rows.pop(key, None)
        if record:
            self.used_bytes -= record.bytes

    def add(self, record):
        with self.lock:
            self.purge()
            while self.rows and (len(self.rows) >= 16 or self.used_bytes + record.bytes > self.max_bytes):
                self._remove(next(iter(self.rows)))
            key = uuid4()
            record.expires = monotonic() + self.ttl
            self.rows[key] = record
            self.used_bytes += record.bytes
            return key

    def get(self, key):
        with self.lock:
            self.purge()
            record = self.rows.get(key)
            if record:
                record.expires = monotonic() + self.ttl
                self.rows.move_to_end(key)
            return record

    def remove(self, key):
        with self.lock:
            self._remove(key)

    def expire(self):
        with self.lock:
            self.purge()


sessions = Sessions()


@lru_cache(maxsize=1)
def model(root):
    return load_engine(root)


def demo_path(root, demo_id):
    entry = DEMO_FILES.get(demo_id)
    return root / "assets" / "demos" / entry if entry else None


def demo_catalog(root):
    return [dto.Demo(id=key, label=key.title(), file=path.name)
            for key in DEMO_FILES if (path := demo_path(root, key)).is_file()]


def wave(signal, rate, offset=0):
    step = max(1, (len(signal) + 1199) // 1200)
    starts = np.arange(0, len(signal), step)
    pairs = np.column_stack((np.minimum.reduceat(signal, starts), np.maximum.reduceat(signal, starts)))
    return dto.Waveform(start=offset, step=step / rate, envelope=pairs.tolist())


def score_list(values):
    return [dto.Score(label=label, value=float(value)) for label, value in zip(LABELS, values)]


def analyze_file(root: Path, filename, binary, keep):
    clip = decode_audio(filename, binary)
    with INFERENCE_LOCK:
        result = analyze(clip, model(root))
    key = sessions.add(Recording(clip, result)) if keep else None
    original = clip.original
    return dto.Analysis(
        id=key,
        metadata=dto.Metadata(name=clip.name, duration=clip.duration, sample_rate=clip.rate,
                              channels=clip.channels, format=clip.format, bytes=clip.size,
                              rms=signal_rms(original), peak=float(np.max(np.abs(original)))),
        scores=score_list(result.scores), seconds=result.seconds,
        segments=[dto.Segment(start=w.start, end=w.end,
                              scores=score_list(w.scores) if w.scores is not None else None)
                  for w in result.segments],
        original=wave(original.mean(axis=1), clip.rate) if keep else None,
        prepared=wave(clip.prepared, SR, clip.offset / SR) if keep else None,
    )


def feature_window(record, index):
    windows = window_ranges(len(record.clip.prepared))
    if index >= len(windows):
        raise IndexError("This window does not exist.")
    start, end = windows[index]
    signal = record.clip.prepared[start:end]
    source = acoustic_features(signal)
    matrix = source["features"]
    return dto.Features(frames=matrix.shape[1], channels=matrix.shape[0],
                        time=source["time"].tolist(), mel=source["mel_db"].tolist(),
                        mfcc=matrix[:40].tolist(), delta=matrix[40:80].tolist(),
                        rms=source["rms"].tolist(), pitch=display_pitch(signal, matrix[84]),
                        centroid=matrix[82].tolist(), bandwidth=matrix[83].tolist())


def display_pitch(signal, estimates):
    """Display only energetic frames with adequate agreement one period apart."""
    padded = np.pad(signal, (N_FFT // 2, SAMPLES - len(signal) + N_FFT // 2))
    shown = []
    for i, hz in enumerate(estimates):
        if hz <= 0:
            shown.append(None)
            continue
        frame = padded[i * HOP:i * HOP + N_FFT]
        period = round(SR / float(hz))
        first, second = frame[:-period], frame[period:]
        first = first - first.mean()
        second = second - second.mean()
        energy = float(np.linalg.norm(first) * np.linalg.norm(second))
        agreement = float(first @ second) / energy if energy > 1e-12 else 0
        shown.append(float(hz) if agreement >= .6 else None)
    return shown


@lru_cache(maxsize=1)
def evaluation(root):
    metrics = read_metrics(root)
    history = read_history(root)
    corpus = json.loads((root / "artifacts" / "corpus.json").read_text(encoding="utf-8"))
    splits = corpus["ravdess_actor_splits"]
    report = metrics["classification_report"]
    with INFERENCE_LOCK:
        parameters = model(root).model.count_params()
    keys = ("validation_accuracy", "validation_macro_f1", "validation_samples", "test_accuracy",
            "test_precision", "test_recall", "test_macro_f1", "test_samples", "training_samples",
            "confusion_matrix")
    return dto.ModelEvaluation(
        **{key: metrics[key] for key in keys},
        test_actors=len(splits["test"]), validation_actors=len(splits["val"]),
        training_actors=corpus["training_actors"],
        parameters=parameters, feature_channels=FRAME_SHAPE[1], feature_frames=FRAME_SHAPE[0],
        labels=list(LABELS), history={key: values.tolist() for key, values in history.items()},
        per_class=[dto.ClassMetrics(label=label, precision=report[label]["precision"],
                                    recall=report[label]["recall"], f1=report[label]["f1-score"],
                                    support=int(report[label]["support"])) for label in LABELS],
        benchmarks=[dto.Benchmark(name=name, accuracy=accuracy, macro_f1=f1)
                    for name, accuracy, f1 in (*HISTORICAL, ("CNN V4", metrics["validation_accuracy"],
                                                           metrics["validation_macro_f1"]))],
    )
