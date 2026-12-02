"""Load the trained CNN and apply its saved input contract."""

from dataclasses import dataclass
from pathlib import Path
from time import perf_counter

import numpy as np

from features_v3 import SAMPLES, SR, extract_features
from .audio import AudioError, MIN_RMS, signal_rms

ROOT = Path(__file__).resolve().parents[1]
LABELS = ("Neutral", "Calm", "Happy", "Sad", "Angry", "Fearful", "Disgust", "Surprised")
FRAME_SHAPE = (130, 85)
STRIDE = SAMPLES // 2
METHOD = ("The model scores three-second windows starting every 1.5 seconds, "
          "with zeros added to a short final window. Silent windows are excluded. "
          "The final score for each expression is the equal-weight mean of the scored "
          "windows. Overlapping audio can contribute to more than one window.")


class ModelError(RuntimeError):
    """The inference model or its artifacts could not be used."""


@dataclass(frozen=True)
class Segment:
    start: float
    end: float
    scores: np.ndarray | None


@dataclass(frozen=True)
class Result:
    scores: np.ndarray
    segments: tuple[Segment, ...]
    seconds: float

    @property
    def ranked(self):
        pairs = zip(LABELS, map(float, self.scores))
        return sorted(pairs, key=lambda pair: pair[1], reverse=True)


@dataclass(frozen=True)
class Engine:
    model: object
    mean: np.ndarray
    std: np.ndarray

    def normalize(self, features):
        if features.ndim != 3 or features.shape[1:] != FRAME_SHAPE[::-1]:
            raise ModelError("The feature extractor returned unexpected dimensions.")
        inputs = ((features - self.mean) / self.std).transpose(0, 2, 1)
        if not np.isfinite(inputs).all():
            raise ModelError("The model input contains invalid values.")
        return inputs

    def score(self, signals):
        inputs = self.normalize(np.stack([extract_features(signal) for signal in signals]))
        try:
            scores = np.asarray(self.model(inputs, training=False), dtype=np.float64)
        except Exception as exc:
            raise ModelError("CNN V4 could not score this audio.") from exc
        if (scores.shape != (len(signals), len(LABELS)) or not np.isfinite(scores).all()
                or (scores < 0).any() or (scores > 1).any()
                or not np.allclose(scores.sum(axis=1), 1, atol=1e-5, rtol=0)):
            raise ModelError("CNN V4 returned an invalid eight-class score distribution.")
        return scores


def load_engine(root=ROOT):
    model_file = root / "voxsense_cnn_v4.keras"
    normalization_file = root / "normalization_v4.npz"
    for artifact in (model_file, normalization_file):
        if not artifact.is_file():
            raise ModelError(f"Required artifact is missing: {artifact.name}.")
    try:
        import tensorflow as tf

        with np.load(normalization_file, allow_pickle=False) as norm:
            mean, std = norm["mean"], norm["std"]
        if (mean.shape != (1, 85, 1) or std.shape != mean.shape
                or not np.isfinite(mean).all() or not np.isfinite(std).all()
                or (std <= 0).any()):
            raise ValueError("Invalid normalization statistics")
        model = tf.keras.models.load_model(model_file, compile=False, safe_mode=True)
        if model.input_shape != (None, *FRAME_SHAPE) or model.output_shape != (None, len(LABELS)):
            raise ValueError("Incompatible saved model input or output")
    except Exception as exc:
        raise ModelError("CNN V4 or its normalization could not be loaded. Check the saved artifacts and TensorFlow installation.") from exc
    return Engine(model, mean, std)


def window_ranges(length):
    if length <= 0:
        return ()
    steps = max(0, (length - SAMPLES + STRIDE - 1) // STRIDE)
    return tuple((start, min(start + SAMPLES, length))
                 for start in range(0, (steps + 1) * STRIDE, STRIDE))


def analyze(clip, engine):
    started = perf_counter()
    ranges = window_ranges(len(clip.prepared))
    signals = [clip.prepared[start:end] for start, end in ranges]
    active = [signal_rms(signal) >= MIN_RMS for signal in signals]
    if not any(active):
        raise AudioError("The recording contains no windows above the silence floor.")
    scores = engine.score([signal for signal, keep in zip(signals, active) if keep])
    rows = iter(scores)
    segments = tuple(
        Segment((start + clip.offset) / SR, (end + clip.offset) / SR,
                next(rows) if keep else None)
        for (start, end), keep in zip(ranges, active)
    )
    return Result(scores.mean(axis=0), segments, perf_counter() - started)
