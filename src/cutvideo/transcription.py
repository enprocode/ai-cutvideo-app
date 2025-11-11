"""Video transcription helpers supporting Whisper and Google Cloud Speech."""

from __future__ import annotations

import subprocess
import tempfile
from dataclasses import dataclass, field
from pathlib import Path
from typing import Iterable, List, Optional, Literal


@dataclass(slots=True)
class TranscriptionConfig:
    """Configuration for the transcription stage."""

    provider: Literal["whisper", "google"] = "whisper"
    model_name: str = "small"
    language: Optional[str] = None
    device: Optional[str] = None  # "cuda" or "cpu"
    verbose: bool = False
    google_language_code: Optional[str] = None
    google_sample_rate_hz: int = 16_000
    google_timeout_s: int = 900
    google_enable_automatic_punctuation: bool = True


@dataclass(slots=True)
class TranscribedSegment:
    """Single segment in a transcription."""

    start: float
    end: float
    text: str
    avg_logprob: Optional[float] = None
    no_speech_prob: Optional[float] = None
    confidence: Optional[float] = None


@dataclass(slots=True)
class TranscriptionResult:
    """Container for all transcription data."""

    segments: List[TranscribedSegment] = field(default_factory=list)
    language: Optional[str] = None
    text: str = ""

    def __iter__(self) -> Iterable[TranscribedSegment]:
        return iter(self.segments)

    def __len__(self) -> int:
        return len(self.segments)


class WhisperNotInstalledError(RuntimeError):
    """Raised when the Whisper package is unavailable."""


def _ensure_whisper():
    try:
        import whisper  # type: ignore

        return whisper
    except ModuleNotFoundError as exc:  # pragma: no cover - import guard
        raise WhisperNotInstalledError(
            "The 'whisper' package is required for Whisper transcription. Install it with 'pip install openai-whisper'."
        ) from exc


class GoogleSpeechNotInstalledError(RuntimeError):
    """Raised when the Google Cloud Speech dependency is missing."""


def _ensure_google_speech():
    try:
        from google.cloud import speech  # type: ignore

        return speech
    except ModuleNotFoundError as exc:  # pragma: no cover - import guard
        raise GoogleSpeechNotInstalledError(
            "The 'google-cloud-speech' package is required for Google transcription. Install it with 'pip install google-cloud-speech'."
        ) from exc


def _extract_audio_to_wav(video_path: Path, sample_rate: int) -> Path:
    """Extract the video's audio track into a temporary mono WAV file."""

    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as handle:
        audio_path = Path(handle.name)

    command = [
        "ffmpeg",
        "-y",
        "-i",
        str(video_path),
        "-ac",
        "1",
        "-ar",
        str(sample_rate),
        "-f",
        "wav",
        str(audio_path),
    ]
    try:
        subprocess.run(command, check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    except FileNotFoundError as exc:  # pragma: no cover - runtime dependency
        audio_path.unlink(missing_ok=True)
        raise RuntimeError(
            "ffmpeg is required to extract audio for Google transcription. Please install ffmpeg and ensure it is on your PATH."
        ) from exc
    except subprocess.CalledProcessError as exc:
        audio_path.unlink(missing_ok=True)
        stderr = exc.stderr.decode("utf-8", "ignore")
        raise RuntimeError(f"Failed to extract audio with ffmpeg: {stderr}") from exc

    return audio_path


def _transcribe_with_whisper(video_path: Path, config: TranscriptionConfig) -> TranscriptionResult:
    whisper = _ensure_whisper()
    load_kwargs = {}
    if config.device:
        load_kwargs["device"] = config.device

    model = whisper.load_model(config.model_name, **load_kwargs)

    transcribe_kwargs = {"verbose": config.verbose}
    if config.language:
        transcribe_kwargs["language"] = config.language

    result = model.transcribe(str(video_path), **transcribe_kwargs)

    segments = [
        TranscribedSegment(
            start=float(segment["start"]),
            end=float(segment["end"]),
            text=str(segment["text"]).strip(),
            avg_logprob=segment.get("avg_logprob"),
            no_speech_prob=segment.get("no_speech_prob"),
        )
        for segment in result.get("segments", [])
    ]

    combined_text = "\n".join(segment.text for segment in segments)

    return TranscriptionResult(segments=segments, language=result.get("language"), text=combined_text)


def _transcribe_with_google(video_path: Path, config: TranscriptionConfig) -> TranscriptionResult:
    speech = _ensure_google_speech()
    sample_rate = config.google_sample_rate_hz
    language_code = config.google_language_code or config.language or "ja-JP"

    audio_path = _extract_audio_to_wav(video_path, sample_rate)
    try:
        client = speech.SpeechClient()
        with audio_path.open("rb") as audio_file:
            content = audio_file.read()

        audio = speech.RecognitionAudio(content=content)
        recognition_config = speech.RecognitionConfig(
            encoding=speech.RecognitionConfig.AudioEncoding.LINEAR16,
            sample_rate_hertz=sample_rate,
            language_code=language_code,
            enable_automatic_punctuation=config.google_enable_automatic_punctuation,
            enable_word_time_offsets=True,
        )

        operation = client.long_running_recognize(config=recognition_config, audio=audio)
        response = operation.result(timeout=config.google_timeout_s)
    finally:
        audio_path.unlink(missing_ok=True)

    segments: List[TranscribedSegment] = []
    for result in response.results:
        if not result.alternatives:
            continue

        alternative = result.alternatives[0]
        transcript = alternative.transcript.strip()
        if not transcript:
            continue

        start = None
        end = None
        if alternative.words:
            start = alternative.words[0].start_time.total_seconds()
            end = alternative.words[-1].end_time.total_seconds()

        if start is None:
            start = segments[-1].end if segments else 0.0
        if end is None:
            # Rough duration fallback based on speech rate (~150 wpm)
            estimated_seconds = max(len(transcript.split()) * 0.4, 1.0)
            end = start + estimated_seconds

        segments.append(
            TranscribedSegment(
                start=float(start),
                end=float(end),
                text=transcript,
                confidence=alternative.confidence or None,
            )
        )

    combined_text = "\n".join(segment.text for segment in segments)

    return TranscriptionResult(segments=segments, language=language_code, text=combined_text)


def transcribe_video(video_path: str | Path, config: Optional[TranscriptionConfig] = None) -> TranscriptionResult:
    """Transcribe a video file using the configured provider."""

    video_path = Path(video_path)
    if not video_path.exists():
        raise FileNotFoundError(f"Video not found: {video_path}")

    config = config or TranscriptionConfig()
    if config.provider == "google":
        return _transcribe_with_google(video_path, config)
    if config.provider == "whisper":
        return _transcribe_with_whisper(video_path, config)

    raise ValueError(f"Unknown transcription provider: {config.provider}")
