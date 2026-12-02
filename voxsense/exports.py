"""Produce analysis exports entirely in memory."""

from io import BytesIO

import pandas as pd
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen.canvas import Canvas

from .inference import LABELS, METHOD


def csv_bytes(table):
    export = table.copy()
    # Spreadsheet applications can interpret user-provided filenames as formulas.
    export["File"] = export["File"].map(
        lambda name: "'" + name if name.lstrip().startswith(("=", "+", "-", "@"))
        or name.startswith(("\t", "\r", "\n")) else name
    )
    return export.to_csv(index=False, float_format="%.8f").encode("utf-8-sig")


def batch_table(rows):
    columns = ["File", "Status", "Expression", "Model score", "Duration (s)",
               "Scored windows", *LABELS, "Error"]
    return pd.DataFrame(rows, columns=columns)


def pdf_bytes(clip, result):
    buffer = BytesIO()
    pdf = Canvas(buffer, pagesize=A4, pageCompression=1)
    width, height = A4
    pdf.setTitle("VoxSense speech analysis")
    pdf.setAuthor("VoxSense")
    ink, muted, sage, pale = map(HexColor, ("#202729", "#465957", "#60917a", "#e5eee9"))

    def text(y, value, size=11, font="Helvetica", color=ink):
        pdf.setFont(font, size)
        pdf.setFillColor(color)
        pdf.drawString(48, y, value)

    pdf.setFillColor(ink)
    pdf.rect(0, height - 140, width, 140, fill=1, stroke=0)
    text(height - 56, "VOXSENSE", 13, "Helvetica-Bold", HexColor("#9BCBB2"))
    text(height - 94, "Speech analysis", 31, "Helvetica-Bold", HexColor("#E7E9E5"))
    filename = " ".join(clip.name.split())
    while pdf.stringWidth(filename, "Helvetica", 11) > width - 96:
        filename = filename[:-5] + "..."
    text(669, filename)
    text(648, f"{clip.format}  /  {clip.duration:.2f} s  /  {clip.rate:,} Hz  /  "
         f"{clip.channels} channel(s)  /  {clip.size / 1024:,.1f} KiB", color=muted)
    label, score = result.ranked[0]
    text(607, "PREDICTED VOCAL EXPRESSION", 10, "Helvetica-Bold", muted)
    text(577, f"{label}  /  {score:.2%} model score", 22, "Helvetica-Bold")
    text(536, "Ranked expression scores", 13, "Helvetica-Bold")
    for index, (label, score) in enumerate(result.ranked):
        y = 508 - index * 28
        text(y, label)
        pdf.setFillColor(pale)
        pdf.roundRect(145, y - 1, 330, 10, 4, fill=1, stroke=0)
        pdf.setFillColor(sage)
        if score > 0:
            pdf.roundRect(145, y - 1, 330 * score, 10, min(4, 165 * score), fill=1, stroke=0)
        pdf.setFont("Helvetica", 11)
        pdf.setFillColor(ink)
        pdf.drawRightString(width - 48, y, f"{score:.2%}")
    scored = sum(window.scores is not None for window in result.segments)
    text(271, f"{scored}/{len(result.segments)} windows scored  /  "
         f"{result.seconds:.2f} s analysis time", 11, "Helvetica-Bold")
    notes = ("Windowing follows trimming of quiet edges. " + METHOD,
             "Scores are uncalibrated softmax outputs. They describe acoustic expression "
             "categories. VoxSense cannot determine a person's internal emotional state.")
    y = 246
    for paragraph in notes:
        line = ""
        for word in paragraph.split():
            candidate = f"{line} {word}".strip()
            if pdf.stringWidth(candidate, "Helvetica", 10) > width - 96:
                text(y, line, 10, color=muted)
                y -= 15
                line = word
            else:
                line = candidate
        text(y, line, 10, color=muted)
        y -= 25
    pdf.setStrokeColor(pale)
    pdf.line(48, 85, width - 48, 85)
    text(63, "CNN V4  /  Local educational research demonstration", 9, color=muted)
    pdf.showPage()
    pdf.save()
    return buffer.getvalue()
