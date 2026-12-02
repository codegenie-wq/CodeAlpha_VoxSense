"""File-level orchestration shared by the dashboard and its tests."""

from .audio import AudioError, decode_audio
from .inference import LABELS, ModelError, analyze

MAX_BATCH = 12
MAX_BATCH_MB = 60
MAX_BATCH_BYTES = MAX_BATCH_MB * 1024**2


def run_batch(files, engine, progress):
    rows = []
    for index, (name, data) in enumerate(files, 1):
        row = {"File": name}
        try:
            clip = decode_audio(name, data)
            result = analyze(clip, engine)
            label, score = result.ranked[0]
            row.update({"Status": "Scored", "Expression": label, "Model score": score,
                        "Duration (s)": clip.duration,
                        "Scored windows": sum(window.scores is not None for window in result.segments),
                        **dict(zip(LABELS, result.scores))})
        except (AudioError, ModelError) as exc:
            row.update({"Status": "Error", "Error": str(exc)})
        rows.append(row)
        progress(index)
    return rows
