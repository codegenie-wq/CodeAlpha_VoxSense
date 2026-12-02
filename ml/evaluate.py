import os
os.environ["TF_CPP_MIN_LOG_LEVEL"] = "2"

import json
import numpy as np
import tensorflow as tf
import matplotlib.pyplot as plt
import seaborn as sns

from sklearn.metrics import (
    accuracy_score,
    f1_score,
    precision_score,
    recall_score,
    classification_report,
    confusion_matrix
)

EMOTIONS = [
    "Neutral", "Calm", "Happy", "Sad",
    "Angry", "Fearful", "Disgust", "Surprised"
]

# Load final model
model = tf.keras.models.load_model(
    "voxsense_cnn_v4.keras",
    compile=False
)

# Load untouched test data
with np.load("dataset_v4.npz") as data:
    X_test = data["X_test"]
    y_test = data["y_test"]

# Apply training normalization
with np.load("normalization_v4.npz") as norm:
    mean = norm["mean"]
    std = norm["std"]

X_test = ((X_test - mean) / std).transpose(0, 2, 1)

# Generate predictions
probabilities = model.predict(X_test, verbose=0)

predictions = probabilities.argmax(axis=1)

# Calculate performance
accuracy = accuracy_score(y_test, predictions)

precision = precision_score(
    y_test, predictions,
    average="macro",
    zero_division=0
)

recall = recall_score(
    y_test, predictions,
    average="macro",
    zero_division=0
)

f1 = f1_score(
    y_test, predictions,
    average="macro",
    zero_division=0
)

print("\nVOXSENSE FINAL TEST RESULTS")
print("-" * 40)
print(f"Accuracy: {accuracy * 100:.2f}%")
print(f"Macro Precision: {precision:.4f}")
print(f"Macro Recall: {recall:.4f}")
print(f"Macro F1: {f1:.4f}")

print("\nClassification Report:")

print(classification_report(
    y_test,
    predictions,
    labels=np.arange(8),
    target_names=EMOTIONS,
    zero_division=0
))

# Confusion matrix
cm = confusion_matrix(
    y_test,
    predictions,
    labels=np.arange(8)
)

plt.figure(figsize=(10, 8))

sns.heatmap(
    cm,
    annot=True,
    fmt="d",
    cmap="Greens",
    xticklabels=EMOTIONS,
    yticklabels=EMOTIONS
)

plt.xlabel("Predicted Emotion")
plt.ylabel("Actual Emotion")
plt.title("VoxSense - Final Test Confusion Matrix")
plt.tight_layout()
plt.savefig("confusion_matrix.png", dpi=200)
plt.close()

# Save metrics for application dashboard
results = {
    "model": "VoxSense CNN V4",
    "training_samples": 11282,
    "validation_samples": 240,
    "test_samples": len(y_test),
    "validation_accuracy": 0.5708,
    "validation_macro_f1": 0.5666,
    "test_accuracy": float(accuracy),
    "test_precision": float(precision),
    "test_recall": float(recall),
    "test_macro_f1": float(f1),
    "confusion_matrix": cm.tolist(),
    "classification_report": classification_report(
        y_test,
        predictions,
        labels=np.arange(8),
        target_names=EMOTIONS,
        output_dict=True,
        zero_division=0
    )
}

with open("model_metrics.json", "w") as file:
    json.dump(results, file, indent=4)

print("\nFinal evaluation saved successfully!")