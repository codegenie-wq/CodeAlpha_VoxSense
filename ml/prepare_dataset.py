from pathlib import Path
import numpy as np
from features import extract_mfcc

files = sorted(Path("dataset").rglob("*.wav"))

X = []
y = []
actors = []

for i, file in enumerate(files):
    parts = file.stem.split("-")

    emotion = int(parts[2]) - 1
    actor = int(parts[6])

    mfcc = extract_mfcc(file)

    X.append(mfcc)
    y.append(emotion)
    actors.append(actor)

    if (i + 1) % 100 == 0:
        print(f"Processed {i + 1}/{len(files)}")

X = np.array(X, dtype=np.float32)
y = np.array(y)
actors = np.array(actors)

np.savez_compressed(
    "processed_data.npz",
    X=X,
    y=y,
    actors=actors
)

print("\nDataset preparation completed!")
print("Features:", X.shape)
print("Labels:", y.shape)
print("Actors:", actors.shape)