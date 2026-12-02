import io
import unittest

import numpy as np
import soundfile as sf
from fastapi.testclient import TestClient

from backend.main import PROJECT, app
from backend.services import DEMO_FILES, Sessions, demo_path, display_pitch
from voxsense.audio import MAX_BYTES, decode_audio
from voxsense.inference import LABELS, analyze
from backend.services import model


def wave(signal, rate=22050):
    handle = io.BytesIO()
    sf.write(handle, signal, rate, format="WAV")
    return handle.getvalue()


class StudioAPI(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(app, base_url="http://127.0.0.1:8765")
        cls.client.__enter__()
        cls.name = DEMO_FILES["neutral"]
        cls.sample = demo_path(PROJECT, "neutral").read_bytes()

    @classmethod
    def tearDownClass(cls):
        cls.client.__exit__(None, None, None)

    def upload(self, filename, content, **params):
        return self.client.post("/api/analysis", params={"filename": filename, **params},
                                headers={"Content-Type": "application/octet-stream"}, content=content)

    def test_analysis_matches_existing_inference_and_all_labels(self):
        response = self.upload(self.name, self.sample)
        self.assertEqual(response.status_code, 200, response.text)
        body = response.json()
        self.addCleanup(self.client.delete, f"/api/analysis/{body['id']}")
        baseline = analyze(decode_audio(self.name, self.sample), model(PROJECT))
        self.assertEqual([row["label"] for row in body["scores"]], list(LABELS))
        actual = [row["value"] for row in body["scores"]]
        np.testing.assert_allclose(actual, baseline.scores, atol=1e-7)
        self.assertAlmostEqual(sum(actual), 1, places=6)
        self.assertGreater(len(body["original"]["envelope"]), 10)
        self.assertIsNotNone(body["prepared"])

    def test_demo_features_audio_range_report_and_delete(self):
        demos = self.client.get("/api/demos").json()
        self.assertEqual({demo["id"] for demo in demos}, set(DEMO_FILES))
        report = self.client.post("/api/demos/happy")
        self.assertEqual(report.status_code, 200, report.text)
        key = report.json()["id"]
        path = f"/api/analysis/{key}"
        features_response = self.client.get(path + "/features")
        self.assertEqual(features_response.status_code, 200, features_response.text)
        features = features_response.json()
        self.assertEqual((features["channels"], features["frames"]), (85, 130))
        self.assertEqual(len(features["mel"]), 128)
        self.assertEqual(len(features["bandwidth"]), 130)
        self.assertEqual(self.client.get(path + "/features?window=40").status_code, 404)
        audio = self.client.get(path + "/audio", headers={"Range": "bytes=0-31"})
        self.assertEqual(audio.status_code, 206, audio.text)
        self.assertTrue(audio.content.startswith(b"RIFF"))
        self.assertEqual(len(audio.content), 32)
        self.assertEqual(self.client.get(path + "/audio", headers={"Range": "bytes=999999999-"}).status_code, 416)
        self.assertTrue(self.client.get(path + "/report").content.startswith(b"%PDF-"))
        self.assertEqual(self.client.delete(path).status_code, 204)
        self.assertEqual(self.client.get(path + "/report").status_code, 404)

    def test_bad_and_oversized_uploads(self):
        for name, data, status in (("empty.wav", b"", 422), ("silent.wav", wave(np.zeros(22050)), 422),
                                   ("broken.wav", b"not audio", 422), ("x.aac", self.sample, 422),
                                   ("large.wav", b"0" * (MAX_BYTES + 1), 413),
                                   ("too-long.wav", wave(np.zeros(61 * 22050)), 422)):
            with self.subTest(name=name):
                self.assertEqual(self.upload(name, data).status_code, status)

    def test_long_audio_and_ephemeral_batch_row(self):
        clip = decode_audio(self.name, self.sample)
        response = self.upload("multiple.wav", wave(np.tile(clip.prepared, 4)), keep="false")
        self.assertEqual(response.status_code, 200, response.text)
        result = response.json()
        self.assertIsNone(result["id"])
        self.assertIsNone(result["original"])
        self.assertGreater(len(result["segments"]), 2)
        self.assertAlmostEqual(result["segments"][1]["start"] - result["segments"][0]["start"], 1.5)
        csv = self.client.post("/api/batch/export", json=[
            {"name": "=example.wav", "scores": result["scores"], "status": "Scored", "windows": len(result["segments"])},
            {"name": "bad.wav", "status": "Error", "error": "Unusable audio."},
        ])
        self.assertEqual(csv.status_code, 200, csv.text)
        self.assertIn("'=example.wav", csv.content.decode("utf-8-sig"))
        self.assertIn("Unusable audio.", csv.content.decode("utf-8-sig"))

    def test_artifacts_and_local_access(self):
        response = self.client.get("/api/model")
        self.assertEqual(response.status_code, 200, response.text)
        model_data = response.json()
        self.assertEqual(model_data["test_accuracy"], .5875)
        self.assertEqual(model_data["validation_accuracy"], .5708)
        self.assertEqual(model_data["test_samples"], 240)
        self.assertEqual(model_data["test_actors"], 4)
        self.assertEqual(model_data["training_actors"], 107)
        self.assertEqual(model_data["parameters"], 98376)
        self.assertEqual(sum(map(sum, model_data["confusion_matrix"])), 240)
        self.assertEqual(self.client.get("/api/health", headers={"Origin": "https://example.com"}).status_code, 403)
        self.assertEqual(self.client.get("/api/health", headers={"Host": "example.com"}).status_code, 400)

    def test_expired_sessions_are_removed(self):
        from backend.services import Recording

        clip = decode_audio(self.name, self.sample)
        transient = Sessions(ttl=-1)
        token = transient.add(Recording(clip, analyze(clip, model(PROJECT))))
        self.assertIsNone(transient.get(token))
        self.assertEqual(transient.used_bytes, 0)

    def test_pitch_display_masks_weak_periodicity(self):
        tone = np.sin(np.arange(66150) * 2 * np.pi * 220 / 22050)
        noise = np.random.default_rng(42).normal(size=66150)
        self.assertEqual(display_pitch(tone, [0, 220])[1], 220)
        self.assertEqual(display_pitch(noise, [0, 220]), [None, None])
