from pathlib import Path
import numpy as np

from features_v3 import (
    load_audio,
    extract_features,
    augment_audio
)

rng = np.random.default_rng(42)

old_split = np.load("split_data.npz")

train_actors = old_split["train_actors"]
val_actors = old_split["val_actors"]
test_actors = old_split["test_actors"]

X_train, y_train = [], []
X_val, y_val = [], []
X_test, y_test = [], []

files = sorted(Path("dataset").rglob("*.wav"))

for i, file in enumerate(files):

    parts = file.stem.split("-")

    emotion = int(parts[2]) - 1
    actor = int(parts[6])

    audio = load_audio(file)

    if actor in train_actors:

        variations = [
            audio,
            *augment_audio(audio, rng)
        ]

        for variation in variations:
            X_train.append(
                extract_features(variation)
            )
            y_train.append(emotion)

    elif actor in val_actors:

        X_val.append(extract_features(audio))
        y_val.append(emotion)

    elif actor in test_actors:

        X_test.append(extract_features(audio))
        y_test.append(emotion)

    if (i + 1) % 50 == 0:
        print(
            f"Processed {i + 1}/{len(files)}",
            flush=True
        )

X_train = np.array(X_train, dtype=np.float32)
X_val = np.array(X_val, dtype=np.float32)
X_test = np.array(X_test, dtype=np.float32)

np.savez_compressed(
    "dataset_v3.npz",
    X_train=X_train,
    y_train=np.array(y_train),
    X_val=X_val,
    y_val=np.array(y_val),
    X_test=X_test,
    y_test=np.array(y_test),
    train_actors=train_actors,
    val_actors=val_actors,
    test_actors=test_actors
)

print("\nDataset V3 prepared successfully!")
print("Training:", X_train.shape)
print("Validation:", X_val.shape)
print("Testing:", X_test.shape)