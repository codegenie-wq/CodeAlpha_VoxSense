"""Read the saved evaluation and checkpoint history."""

import json

import numpy as np

from .inference import LABELS, ROOT

HISTORICAL = (
    ("Logistic Regression", 0.4250, 0.4159),
    ("Random Forest", 0.4000, 0.3614),
    ("SVM", 0.4042, 0.3872),
    ("CNN V1", 0.1458, 0.0599),
    ("CNN V2", 0.3917, 0.3540),
    ("CNN V3", 0.5708, 0.5480),
)
HISTORY_KEYS = ("accuracy", "val_accuracy", "loss", "val_loss", "val_macro_f1")


def read_metrics(root=ROOT):
    try:
        metrics = json.loads((root / "model_metrics.json").read_text(encoding="utf-8"))
        matrix = np.asarray(metrics["confusion_matrix"], dtype=float)
        if (matrix.shape != (len(LABELS), len(LABELS)) or not np.isfinite(matrix).all()
                or (matrix < 0).any() or not np.equal(matrix, np.floor(matrix)).all()
                or matrix.sum() != metrics["test_samples"]):
            raise ValueError("Invalid confusion matrix")
        report = metrics["classification_report"]
        scores = [metrics[key] for key in ("validation_accuracy", "validation_macro_f1",
                  "test_accuracy", "test_precision", "test_recall", "test_macro_f1")]
        scores.extend(report[label][metric] for label in LABELS
                      for metric in ("precision", "recall", "f1-score"))
        if not all(0 <= score <= 1 for score in scores):
            raise ValueError("Invalid evaluation score")
        if not all(report[label]["support"] == support
                   for label, support in zip(LABELS, matrix.sum(axis=1))):
            raise ValueError("Invalid class support")
        if metrics["validation_samples"] <= 0 or metrics["test_samples"] <= 0:
            raise ValueError("Invalid sample count")
        return metrics
    except (OSError, KeyError, TypeError, ValueError) as exc:
        raise ValueError("Evaluation metrics are unavailable. Check model_metrics.json.") from exc


def read_history(root=ROOT):
    try:
        with np.load(root / "training_history_v4.npz", allow_pickle=False) as archive:
            history = {key: archive[key] for key in HISTORY_KEYS}
        size = history["accuracy"].size
        if not size or any(values.shape != (size,) or not np.isfinite(values).all()
                           for values in history.values()):
            raise ValueError("Invalid training history")
        return history
    except (OSError, KeyError, TypeError, ValueError) as exc:
        raise ValueError("Training curves are unavailable. Check training_history_v4.npz.") from exc
