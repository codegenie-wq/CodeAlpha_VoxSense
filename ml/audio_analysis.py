from pathlib import Path
import librosa
import librosa.display
import matplotlib.pyplot as plt
import numpy as np

files = list(Path("dataset").rglob("*.wav"))

file = files[0]

audio, sr = librosa.load(file, sr=None)

print("File:", file.name)
print("Sample rate:", sr)
print("Total samples:", len(audio))
print("Duration:", len(audio) / sr, "seconds")
print("Maximum amplitude:", np.max(np.abs(audio)))

plt.figure(figsize=(12, 4))

librosa.display.waveshow(audio, sr=sr)

plt.title("Audio Waveform")
plt.xlabel("Time (seconds)")
plt.ylabel("Amplitude")
plt.tight_layout()
plt.show()