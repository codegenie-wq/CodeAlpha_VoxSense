"""Bounded, in-memory decoding and visualization data."""

from dataclasses import dataclass
from io import BytesIO
from pathlib import PurePath

import librosa
import numpy as np
import soundfile as sf

from features_v3 import HOP, N_FFT, SAMPLES, SR, extract_features

MAX_MB = 20
MAX_BYTES = MAX_MB * 1024**2
MAX_SECONDS = 60
EXTENSIONS = {"wav": {"WAV", "WAVEX", "RF64"}, "flac": {"FLAC"},
              "ogg": {"OGG"}, "mp3": {"MP3", "MPEG"}}
MIN_RMS = 1e-5


class AudioError(ValueError):
    """An audio problem the user can resolve."""


@dataclass(frozen=True)
class Clip:
    name: str
    size: int
    format: str
    rate: int
    channels: int
    original: np.ndarray
    prepared: np.ndarray
    offset: int
    playback: bytes

    @property
    def duration(self):
        return self.original.shape[0] / self.rate


def signal_rms(signal):
    return float(np.sqrt(np.mean(np.square(signal, dtype=np.float64))))


def decode_audio(name, data):
    name = PurePath(name.replace("\\", "/")).name
    extension = PurePath(name).suffix.lower().lstrip(".")
    if extension not in EXTENSIONS:
        raise AudioError("Choose a WAV, FLAC, OGG, or MP3 file.")
    if not data or len(data) > MAX_BYTES:
        raise AudioError(f"Audio must be non-empty and at most {MAX_MB} MiB.")
    try:
        with sf.SoundFile(BytesIO(data)) as source:
            rate, channels, encoding = source.samplerate, source.channels, source.format
            if encoding not in EXTENSIONS[extension]:
                raise AudioError("The audio format does not match its file extension.")
            if not 8_000 <= rate <= 96_000 or channels not in (1, 2):
                raise AudioError("Use mono or stereo audio at 8–96 kHz.")
            if source.frames > rate * MAX_SECONDS:
                raise AudioError(f"Audio can be at most {MAX_SECONDS} seconds long.")
            original = source.read(frames=rate * MAX_SECONDS + 1, dtype="float32",
                                   always_2d=True)
    except (sf.LibsndfileError, OSError, RuntimeError, ValueError) as exc:
        if isinstance(exc, AudioError):
            raise
        raise AudioError("This audio could not be decoded. Check the file or export it again.") from exc
    if len(original) > rate * MAX_SECONDS:
        raise AudioError(f"Audio can be at most {MAX_SECONDS} seconds long.")
    if not original.size or not np.isfinite(original).all():
        raise AudioError("Audio contains no usable samples.")

    # Match features_v3.load_audio: channel mean, librosa resample, 30 dB trim.
    mono = librosa.to_mono(original.T)
    resampled = librosa.resample(mono, orig_sr=rate, target_sr=SR)
    prepared, bounds = librosa.effects.trim(resampled, top_db=30)
    if not prepared.size or signal_rms(prepared) < MIN_RMS:
        raise AudioError("The recording is silent or nearly silent.")

    playback = BytesIO()
    sf.write(playback, original, rate, format="WAV", subtype="PCM_16")
    return Clip(name, len(data), encoding, rate, channels, original,
                prepared, int(bounds[0]), playback.getvalue())


def acoustic_features(signal):
    """Plots share the same padded window and channel values as model inference."""
    features = extract_features(signal)
    padded = librosa.util.fix_length(signal, size=SAMPLES)
    mel = librosa.feature.melspectrogram(y=padded, sr=SR, n_fft=N_FFT,
                                        hop_length=HOP)
    return {
        "features": features,
        "mel_db": librosa.power_to_db(mel, ref=np.max),
        "time": librosa.frames_to_time(np.arange(features.shape[1]), sr=SR, hop_length=HOP),
        "rms": librosa.feature.rms(y=padded, frame_length=N_FFT, hop_length=HOP)[0],
    }
