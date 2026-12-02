from pathlib import Path
from collections import Counter

dataset = Path("dataset")

files = list(dataset.rglob("*.wav"))

emotions = {
    "01": "Neutral",
    "02": "Calm",
    "03": "Happy",
    "04": "Sad",
    "05": "Angry",
    "06": "Fearful",
    "07": "Disgust",
    "08": "Surprised"
}

counts = Counter()

for file in files:
    code = file.stem.split("-")[2]
    counts[emotions[code]] += 1

print("Total audio files:", len(files))

print("\nEmotion Distribution:")

for emotion, count in counts.items():
    print(emotion, ":", count)