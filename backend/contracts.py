from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, FiniteFloat


Expression = Literal["Neutral", "Calm", "Happy", "Sad", "Angry", "Fearful", "Disgust", "Surprised"]


class Score(BaseModel):
    label: Expression
    value: FiniteFloat = Field(ge=0, le=1)


class Segment(BaseModel):
    start: float
    end: float
    scores: list[Score] | None


class Metadata(BaseModel):
    name: str
    duration: float
    sample_rate: int
    channels: int
    format: str
    bytes: int
    rms: float
    peak: float


class Waveform(BaseModel):
    start: float
    step: float
    envelope: list[tuple[float, float]]


class Analysis(BaseModel):
    id: UUID | None
    metadata: Metadata
    scores: list[Score]
    segments: list[Segment]
    seconds: float
    original: Waveform | None
    prepared: Waveform | None


class Features(BaseModel):
    frames: int
    channels: int
    time: list[float]
    mel: list[list[float]]
    mfcc: list[list[float]]
    delta: list[list[float]]
    rms: list[float]
    pitch: list[float | None]
    centroid: list[float]
    bandwidth: list[float]


class ClassMetrics(BaseModel):
    label: Expression
    precision: float
    recall: float
    f1: float
    support: int


class Benchmark(BaseModel):
    name: str
    accuracy: float
    macro_f1: float


class ModelEvaluation(BaseModel):
    validation_accuracy: float
    validation_macro_f1: float
    validation_samples: int
    test_accuracy: float
    test_precision: float
    test_recall: float
    test_macro_f1: float
    test_samples: int
    training_samples: int
    test_actors: int | None
    validation_actors: int | None
    training_actors: int | None
    feature_channels: int
    feature_frames: int
    parameters: int
    labels: list[Expression]
    confusion_matrix: list[list[int]]
    per_class: list[ClassMetrics]
    benchmarks: list[Benchmark]
    history: dict[str, list[float]]


class Demo(BaseModel):
    id: str
    label: Expression
    file: str


class BatchRow(BaseModel):
    name: str = Field(max_length=255)
    status: Literal["Scored", "Error"]
    scores: list[Score] = Field(default_factory=list, max_length=8)
    duration: FiniteFloat | None = None
    windows: int | None = Field(default=None, ge=0)
    error: str = Field(default="", max_length=500)
