import librosa
import numpy as np

SR = 22050
DURATION = 3
SAMPLES = SR * DURATION
HOP = 512
N_FFT = 2048


def load_audio(file):
    audio, _ = librosa.load(file, sr=SR, mono=True)

    audio, _ = librosa.effects.trim(
        audio, top_db=30
    )

    return audio


def extract_features(audio):

    audio = librosa.util.fix_length(
        audio, size=SAMPLES
    )

    mfcc = librosa.feature.mfcc(
        y=audio,
        sr=SR,
        n_mfcc=40,
        n_fft=N_FFT,
        hop_length=HOP
    )

    delta = librosa.feature.delta(mfcc)

    rms = librosa.feature.rms(
        y=audio,
        frame_length=N_FFT,
        hop_length=HOP
    )

    zcr = librosa.feature.zero_crossing_rate(
        audio,
        frame_length=N_FFT,
        hop_length=HOP
    )

    centroid = librosa.feature.spectral_centroid(
        y=audio,
        sr=SR,
        n_fft=N_FFT,
        hop_length=HOP
    )

    bandwidth = librosa.feature.spectral_bandwidth(
        y=audio,
        sr=SR,
        n_fft=N_FFT,
        hop_length=HOP
    )

    pitch = librosa.yin(
        audio,
        fmin=65,
        fmax=600,
        sr=SR,
        frame_length=N_FFT,
        hop_length=HOP
    )

    pitch = np.where(
        rms[0] > max(rms.max() * 0.03, 1e-6),
        pitch,
        0
    )

    features = np.vstack([
        mfcc,
        delta,
        np.log(rms + 1e-6),
        zcr,
        centroid,
        bandwidth,
        pitch[np.newaxis, :]
    ])

    return features.astype(np.float32)


def augment_audio(audio, rng):

    shifted = librosa.effects.pitch_shift(
        audio,
        sr=SR,
        n_steps=float(rng.uniform(-2, 2))
    )

    stretched = librosa.effects.time_stretch(
        audio,
        rate=float(rng.uniform(0.85, 1.15))
    )

    signal_rms = np.sqrt(
        np.mean(audio ** 2) + 1e-10
    )

    noise = rng.normal(
        0,
        signal_rms * 0.03,
        len(audio)
    )

    noisy = (audio + noise).astype(np.float32)

    return [shifted, stretched, noisy]