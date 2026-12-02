from pathlib import Path
import numpy as np

from features_v3 import load_audio, extract_features

EMOTION_MAP = {
    "NEU": 0,
    "HAP": 2,
    "SAD": 3,
    "ANG": 4,
    "FEA": 5,
    "DIS": 6
}

files = sorted(Path("cremad").rglob("*.wav"))

if not files:
    raise FileNotFoundError("No CREMA-D audio files found.")

print("CREMA-D recordings:", len(files))

X_crema = np.empty(
    (len(files), 85, 130),
    dtype=np.float32
)

y_crema = np.empty(len(files), dtype=np.int64)

actors = set()

for i, file in enumerate(files):

    parts = file.stem.split("_")

    emotion = EMOTION_MAP[parts[2]]
    actors.add(parts[0])

    audio = load_audio(file)
    features = extract_features(audio)

    if not np.isfinite(features).all():
        raise ValueError(f"Invalid features: {file.name}")

    X_crema[i] = features
    y_crema[i] = emotion

    if (i + 1) % 100 == 0:
        print(
            f"Processed {i + 1}/{len(files)}",
            flush=True
        )

print("CREMA-D actors:", len(actors))

# Load existing RAVDESS features
with np.load("dataset_v3.npz") as old:

    X_train = np.concatenate([
        old["X_train"], X_crema
    ])

    y_train = np.concatenate([
        old["y_train"], y_crema
    ])

    X_val = old["X_val"]
    y_val = old["y_val"]

    X_test = old["X_test"]
    y_test = old["y_test"]

del X_crema, y_crema

np.savez_compressed(
    "dataset_v4.npz",
    X_train=X_train,
    y_train=y_train,
    X_val=X_val,
    y_val=y_val,
    X_test=X_test,
    y_test=y_test
)

print("\nDataset V4 prepared successfully!")
print("Training:", X_train.shape)
print("Validation:", X_val.shape)
print("Testing:", X_test.shape)

print("\nTraining class distribution:")
print(np.bincount(y_train, minlength=8))