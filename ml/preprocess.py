import librosa
import numpy as np

SAMPLE_RATE = 22050
DURATION = 3
SAMPLES = SAMPLE_RATE * DURATION

def preprocess_audio(file):
    audio, sr = librosa.load(
        file, sr=SAMPLE_RATE, mono=True
    )

    audio, _ = librosa.effects.trim(
        audio, top_db=30
    )

    audio = librosa.util.fix_length(
        audio, size=SAMPLES
    )

    return audio, sr