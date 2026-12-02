from pathlib import Path

import librosa
import librosa.display
import matplotlib.pyplot as plt

from preprocess import preprocess_audio

def extract_mfcc(file):
    audio, sr = preprocess_audio(file)

    mfcc = librosa.feature.mfcc(
        y=audio,
        sr=sr,
        n_mfcc=40,
        n_fft=2048,
        hop_length=512
    )

    return mfcc


if __name__ == "__main__":
    files = sorted(Path("dataset").rglob("*.wav"))

    file = files[0]

    mfcc = extract_mfcc(file)

    print("File:", file.name)
    print("MFCC Shape:", mfcc.shape)

    plt.figure(figsize=(12, 5))

    librosa.display.specshow(
        mfcc,
        x_axis="time",
        sr=22050,
        hop_length=512
    )

    plt.colorbar()
    plt.ylabel("MFCC Coefficients")
    plt.title("MFCC Feature Visualization")
    plt.tight_layout()
    plt.show()