"""Acceptance tests using the saved CNN and local RAVDESS speech samples."""

import csv
import hashlib
from io import BytesIO, StringIO
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

import numpy as np
import soundfile as sf

from features_v3 import SAMPLES, SR, extract_features, load_audio
from voxsense.audio import AudioError, acoustic_features, decode_audio
from voxsense.evaluation import read_history, read_metrics
from voxsense.exports import batch_table, csv_bytes, pdf_bytes
from voxsense.inference import LABELS, ROOT, STRIDE, ModelError, analyze, load_engine, window_ranges
from voxsense.workflow import run_batch

DEMO_DIR = ROOT / "assets" / "demos"
SAMPLE = DEMO_DIR / "03-01-01-01-01-01-02.wav"
SECOND = DEMO_DIR / "03-01-08-02-02-02-02.wav"
HELDOUT = os.environ.get("VOXSENSE_HELDOUT_NPZ")


def encoded(signal, rate=SR, format="WAV"):
    buffer = BytesIO()
    sf.write(buffer, signal, rate, format=format)
    return buffer.getvalue()


class CoreTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.engine = load_engine()
        cls.clip = decode_audio(SAMPLE.name, SAMPLE.read_bytes())
        cls.result = analyze(cls.clip, cls.engine)

    def test_model_loading(self):
        self.assertEqual(self.engine.model.input_shape, (None, 130, 85))
        self.assertEqual(self.engine.model.output_shape, (None, 8))
        self.assertEqual(self.engine.model.count_params(), 98376)

    def test_original_demo_audio_and_scores(self):
        fixture = Path(__file__).with_name("fixtures") / "demo_baseline.json"
        original = json.loads(fixture.read_text(encoding="utf-8"))
        self.assertEqual(list(LABELS), original["labels"])
        for name, expected in original["clips"].items():
            with self.subTest(clip=name):
                raw = (DEMO_DIR / name).read_bytes()
                self.assertEqual(hashlib.sha256(raw).hexdigest(), expected["sha256"])
                result = analyze(decode_audio(name, raw), self.engine)
                np.testing.assert_allclose(result.scores, expected["scores"], atol=1e-6, rtol=1e-5)

    def test_missing_artifacts(self):
        with TemporaryDirectory() as root:
            with self.assertRaisesRegex(ModelError, "missing"):
                load_engine(Path(root))
            with self.assertRaisesRegex(ValueError, "model_metrics"):
                read_metrics(Path(root))
            with self.assertRaisesRegex(ValueError, "training_history"):
                read_history(Path(root))

    def test_exact_preprocessing_and_normalization(self):
        np.testing.assert_array_equal(self.clip.prepared, load_audio(SAMPLE))
        features = extract_features(self.clip.prepared)
        self.assertEqual(features.shape, (85, 130))
        with np.load(ROOT / "normalization_v4.npz") as artifact:
            expected = ((features[None, ...] - artifact["mean"]) / artifact["std"]).transpose(0, 2, 1)
        actual = self.engine.normalize(features[None, ...])
        self.assertEqual(actual.shape, (1, 130, 85))
        np.testing.assert_array_equal(actual, expected)
        if len(self.result.segments) == 1:
            np.testing.assert_allclose(self.result.scores,
                                       self.engine.model(expected, training=False)[0])

    def test_valid_real_wav_and_all_scores(self):
        self.assertEqual(LABELS, ("Neutral", "Calm", "Happy", "Sad", "Angry",
                                 "Fearful", "Disgust", "Surprised"))
        for path in (SAMPLE, SECOND):
            with self.subTest(path=path.name):
                clip = decode_audio(path.name, path.read_bytes())
                result = analyze(clip, self.engine)
                self.assertEqual(set(dict(result.ranked)), set(LABELS))
                self.assertTrue(np.all(result.scores >= 0))
                self.assertAlmostEqual(result.scores.sum(), 1, places=6)
                self.assertGreater(clip.duration, 0)

    def test_additional_audio_formats(self):
        for extension, format in (("flac", "FLAC"), ("ogg", "OGG"), ("mp3", "MP3")):
            with self.subTest(extension=extension):
                clip = decode_audio(f"sample.{extension}", encoded(self.clip.prepared, format=format))
                self.assertAlmostEqual(clip.duration, len(self.clip.prepared) / SR, places=2)
                self.assertTrue(clip.playback.startswith(b"RIFF"))

    def test_silent_corrupt_empty_unsupported_and_limits(self):
        bad = (
            ("silent.wav", encoded(np.zeros(SR)), "silent"),
            ("broken.wav", b"RIFF corrupt data", "could not be decoded"),
            ("empty.wav", b"", "non-empty"),
            ("sample.aac", b"audio", "Choose"),
            ("wrong.flac", SAMPLE.read_bytes(), "does not match"),
            ("oversized.wav", b"0" * (20 * 1024**2 + 1), "at most 20"),
            ("too-long.wav", encoded(np.zeros(SR * 60 + 1)), "60 seconds"),
            ("multi.wav", encoded(np.zeros((100, 3))), "mono or stereo"),
        )
        for name, data, message in bad:
            with self.subTest(name=name), self.assertRaisesRegex(AudioError, message):
                decode_audio(name, data)

    def test_overlapping_windows_and_aggregation(self):
        self.assertEqual(window_ranges(SAMPLES), ((0, SAMPLES),))
        self.assertEqual(window_ranges(SAMPLES + 1), ((0, SAMPLES), (STRIDE, SAMPLES + 1)))
        signal = np.tile(self.clip.prepared, 3)
        clip = decode_audio("long.wav", encoded(signal))
        result = analyze(clip, self.engine)
        self.assertGreater(len(result.segments), 1)
        self.assertAlmostEqual(result.segments[1].start - result.segments[0].start, 1.5)
        self.assertAlmostEqual(result.segments[-1].end, (clip.offset + len(clip.prepared)) / SR)
        scored = [segment.scores for segment in result.segments if segment.scores is not None]
        np.testing.assert_array_equal(result.scores, np.mean(scored, axis=0))

    def test_skips_silent_interior_windows(self):
        signal = np.concatenate((self.clip.prepared, np.zeros(7 * SR), self.clip.prepared))
        clip = decode_audio("gap.wav", encoded(signal))
        result = analyze(clip, self.engine)
        self.assertTrue(any(segment.scores is None for segment in result.segments))
        self.assertIsNotNone(result.segments[0].scores)
        self.assertIsNotNone(result.segments[-1].scores)

    def test_acoustic_data_match_feature_extractor(self):
        data = acoustic_features(self.clip.prepared)
        np.testing.assert_array_equal(data["features"], extract_features(self.clip.prepared))
        self.assertEqual(data["mel_db"].shape, (128, 130))
        self.assertEqual(data["time"].shape, (130,))
        self.assertEqual(data["rms"].shape, (130,))
        self.assertTrue(np.isfinite(data["mel_db"]).all())

    def test_mixed_batch_and_csv(self):
        progress = []
        files = [(SAMPLE.name, SAMPLE.read_bytes()), ("broken.wav", b"corrupt"),
                 ("=filename.wav", SECOND.read_bytes())]
        rows = run_batch(files, self.engine, progress.append)
        self.assertEqual(progress, [1, 2, 3])
        self.assertEqual([row["Status"] for row in rows], ["Scored", "Error", "Scored"])
        table = batch_table(rows)
        exported = list(csv.DictReader(StringIO(csv_bytes(table).decode("utf-8-sig"))))
        self.assertEqual(exported[2]["File"], "'=filename.wav")
        self.assertIn("decoded", exported[1]["Error"])
        self.assertAlmostEqual(sum(float(exported[0][label]) for label in LABELS), 1, places=6)

    def test_pdf_report(self):
        report = pdf_bytes(self.clip, self.result)
        self.assertTrue(report.startswith(b"%PDF-"))
        self.assertIn(b"/Count 1", report)
        self.assertTrue(report.rstrip().endswith(b"%%EOF"))

    @unittest.skipUnless(HELDOUT, "Set VOXSENSE_HELDOUT_NPZ to an external V4 evaluation array.")
    def test_performance_artifacts_match_held_out_inference(self):
        metrics = read_metrics()
        with np.load(HELDOUT, allow_pickle=False) as data:
            features, labels = data["X_test"], data["y_test"]
        inputs = self.engine.normalize(features)
        scores = np.concatenate([np.asarray(self.engine.model(chunk, training=False))
                                 for chunk in np.array_split(inputs, 8)])
        matrix = np.zeros((8, 8), dtype=int)
        np.add.at(matrix, (labels, scores.argmax(axis=1)), 1)
        np.testing.assert_array_equal(matrix, metrics["confusion_matrix"])
        np.testing.assert_allclose(matrix.trace() / matrix.sum(), metrics["test_accuracy"])
        tp = matrix.diagonal()
        precision, recall = tp / matrix.sum(axis=0), tp / matrix.sum(axis=1)
        f1 = 2 * precision * recall / (precision + recall)
        for values, label in zip((precision, recall, f1), ("precision", "recall", "macro_f1")):
            self.assertAlmostEqual(values.mean(), metrics[f"test_{label}"])
        for index, label in enumerate(LABELS):
            actual = metrics["classification_report"][label]
            np.testing.assert_allclose([precision[index], recall[index], f1[index]],
                                       [actual["precision"], actual["recall"], actual["f1-score"]])
        history = read_history()
        self.assertEqual(len(history["accuracy"]), 54)
        self.assertAlmostEqual(history["val_macro_f1"].max(), metrics["validation_macro_f1"], places=4)
