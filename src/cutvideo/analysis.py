"""Heuristics and utilities to pick interesting segments from transcriptions."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Iterable, List, Sequence

from .transcription import TranscribedSegment


@dataclass(slots=True)
class SegmentScore:
    segment: TranscribedSegment
    score: float


@dataclass(slots=True)
class SegmentSelectorConfig:
    """Configuration for ranking segments."""

    keywords: Sequence[str] | None = None
    max_segments: int = 5
    min_duration: float = 10.0
    max_duration: float = 120.0
    boost_long_sentences: bool = True
    boost_question_sentences: bool = True


def _duration(segment: TranscribedSegment) -> float:
    return max(0.0, float(segment.end) - float(segment.start))


def _contains_keyword(text: str, keywords: Sequence[str]) -> bool:
    lowered = text.lower()
    return any(keyword.lower() in lowered for keyword in keywords)


def score_segment(segment: TranscribedSegment, config: SegmentSelectorConfig) -> float:
    duration = _duration(segment)
    if duration < config.min_duration or duration > config.max_duration:
        return 0.0

    base_score = max(1.0, len(segment.text) / 20)

    if config.keywords and _contains_keyword(segment.text, config.keywords):
        base_score *= 2.5

    if config.boost_long_sentences and len(segment.text.split()) > 25:
        base_score *= 1.5

    if config.boost_question_sentences and "?" in segment.text:
        base_score *= 1.2

    silence_penalty = 0.0
    if segment.no_speech_prob is not None:
        silence_penalty = max(0.0, min(1.0, segment.no_speech_prob))

    confidence_boost = 0.0
    if segment.avg_logprob is not None:
        confidence_boost = max(0.0, (segment.avg_logprob + 1.0))

    return max(0.0, base_score + confidence_boost - silence_penalty)


def rank_segments(segments: Iterable[TranscribedSegment], config: SegmentSelectorConfig) -> List[SegmentScore]:
    return sorted(
        (SegmentScore(segment, score_segment(segment, config)) for segment in segments),
        key=lambda item: item.score,
        reverse=True,
    )


def select_segments(segments: Iterable[TranscribedSegment], config: SegmentSelectorConfig) -> List[TranscribedSegment]:
    ranked = rank_segments(segments, config)
    return [score.segment for score in ranked[: config.max_segments] if score.score > 0]
