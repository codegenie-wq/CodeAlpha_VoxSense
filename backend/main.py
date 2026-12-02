import asyncio
import os
import re
from contextlib import asynccontextmanager, suppress
from pathlib import Path
from uuid import UUID

from fastapi import FastAPI, HTTPException, Query, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from starlette.concurrency import run_in_threadpool
from starlette.middleware.trustedhost import TrustedHostMiddleware
from starlette.staticfiles import StaticFiles

from voxsense.audio import MAX_BYTES, AudioError
from voxsense.exports import batch_table, csv_bytes, pdf_bytes
from voxsense.inference import ROOT, ModelError
from voxsense.workflow import MAX_BATCH

from . import contracts as dto
from . import services


PROJECT = Path(os.environ.get("VOXSENSE_PROJECT", ROOT)).resolve()
DIST = Path(__file__).resolve().parents[1] / "frontend" / "dist"
ORIGINS = {f"http://{host}:{port}" for host in ("127.0.0.1", "localhost") for port in (5173, 8765)}
CAPACITY = asyncio.Semaphore(2)


async def reap_recordings():
    while True:
        await asyncio.sleep(30)
        services.sessions.expire()


@asynccontextmanager
async def lifespan(_app):
    reaper = asyncio.create_task(reap_recordings())
    try:
        yield
    finally:
        reaper.cancel()
        with suppress(asyncio.CancelledError):
            await reaper


app = FastAPI(title="VoxSense Studio", version="5.0.0", openapi_url="/api/openapi.json",
              docs_url=None, redoc_url=None, lifespan=lifespan)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost"])
app.add_middleware(CORSMiddleware, allow_origins=sorted(ORIGINS), allow_methods=["GET", "POST", "DELETE"],
                   allow_headers=["Content-Type", "Range"], expose_headers=["Content-Range"])


@app.middleware("http")
async def local_requests(request, call_next):
    origin = request.headers.get("origin")
    if request.url.path.startswith("/api/") and origin and origin not in ORIGINS:
        return Response("Origin is not allowed.", status_code=403)
    response = await call_next(request)
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
    return response


@app.get("/api/health")
def health():
    return {"status": "ok"}


async def bounded_body(request, maximum):
    length = request.headers.get("content-length")
    if length and length.isdigit() and int(length) > maximum:
        raise HTTPException(413, "The file or request is larger than the local processing limit.")
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > maximum:
            raise HTTPException(413, "The file or request is larger than the local processing limit.")
        data.extend(chunk)
    return bytes(data)


async def score(name, data, keep):
    try:
        return await run_in_threadpool(services.analyze_file, PROJECT, name, data, keep)
    except AudioError as exc:
        raise HTTPException(422, str(exc)) from exc
    except ModelError as exc:
        raise HTTPException(503, str(exc)) from exc


@app.post("/api/analysis", response_model=dto.Analysis,
          openapi_extra={"requestBody": {"required": True, "content": {
              "application/octet-stream": {"schema": {"type": "string", "format": "binary"}}}}})
async def upload(request: Request, filename: str = Query(min_length=1, max_length=255), keep: bool = True):
    if request.headers.get("content-type") != "application/octet-stream":
        raise HTTPException(415, "Send raw audio as application/octet-stream.")
    async with CAPACITY:
        return await score(filename, await bounded_body(request, MAX_BYTES), keep)


@app.get("/api/demos", response_model=list[dto.Demo])
def demos():
    return services.demo_catalog(PROJECT)


@app.post("/api/demos/{demo_id}", response_model=dto.Analysis)
async def demo(demo_id: str):
    path = services.demo_path(PROJECT, demo_id)
    if path is None or not path.is_file():
        raise HTTPException(404, "This local demo is unavailable.")
    async with CAPACITY:
        return await score(path.name, await run_in_threadpool(path.read_bytes), True)


def recording(key):
    record = services.sessions.get(key)
    if record is None:
        raise HTTPException(404, "This session recording has expired. Analyze the audio again.")
    return record


@app.get("/api/analysis/{key}/audio")
def audio(key: UUID, request: Request):
    binary = recording(key).clip.playback
    total = len(binary)
    headers = {"Accept-Ranges": "bytes"}
    range_header = request.headers.get("range")
    if range_header is None:
        return Response(binary, media_type="audio/wav", headers=headers)
    match = re.fullmatch(r"bytes=(\d{0,12})-(\d{0,12})", range_header)
    if match and any(match.groups()):
        first, last = match.groups()
        start = int(first) if first else max(0, total - int(last))
        end = min(total - 1, int(last)) if first and last else total - 1
        if start <= end:
            headers["Content-Range"] = f"bytes {start}-{end}/{total}"
            return Response(binary[start:end + 1], status_code=206, media_type="audio/wav", headers=headers)
    return Response(status_code=416, headers={**headers, "Content-Range": f"bytes */{total}"})


@app.get("/api/analysis/{key}/features", response_model=dto.Features)
async def features(key: UUID, window: int = Query(default=0, ge=0, le=40)):
    async with CAPACITY:
        try:
            return await run_in_threadpool(services.feature_window, recording(key), window)
        except IndexError as exc:
            raise HTTPException(404, str(exc)) from exc


@app.get("/api/analysis/{key}/report")
def report(key: UUID):
    record = recording(key)
    return Response(pdf_bytes(record.clip, record.result), media_type="application/pdf",
                    headers={"Content-Disposition": 'attachment; filename="voxsense-analysis.pdf"'})


@app.delete("/api/analysis/{key}", status_code=204)
def clear(key: UUID):
    services.sessions.remove(key)
    return Response(status_code=204)


@app.post("/api/batch/export")
async def export(request: Request):
    from pydantic import TypeAdapter, ValidationError

    try:
        rows = TypeAdapter(list[dto.BatchRow]).validate_json(await bounded_body(request, 64 * 1024))
    except ValidationError as exc:
        raise HTTPException(422, "Batch rows have an invalid format.") from exc
    if not 1 <= len(rows) <= MAX_BATCH:
        raise HTTPException(422, "Provide between 1 and 12 batch rows.")
    data = []
    for row in rows:
        ranked = sorted(row.scores, key=lambda item: item.value, reverse=True)
        data.append({"File": row.name, "Status": row.status, "Expression": ranked[0].label if ranked else "",
                     "Model score": ranked[0].value if ranked else None, "Duration (s)": row.duration,
                     "Scored windows": row.windows, "Error": row.error,
                     **{item.label: item.value for item in ranked}})
    return Response(csv_bytes(batch_table(data)), media_type="text/csv",
                    headers={"Content-Disposition": 'attachment; filename="voxsense-batch.csv"'})


@app.get("/api/model", response_model=dto.ModelEvaluation)
def model():
    try:
        return services.evaluation(PROJECT)
    except (ValueError, OSError, ModelError, KeyError, TypeError) as exc:
        raise HTTPException(503, "The saved model or evaluation artifacts could not be loaded.") from exc


if DIST.is_dir():
    app.mount("/", StaticFiles(directory=DIST, html=True), name="studio")
