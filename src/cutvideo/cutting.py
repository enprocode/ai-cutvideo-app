"""Video cutting helpers built on moviepy."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Iterable, List, Optional

from .transcription import TranscribedSegment


@dataclass(slots=True)
class CutConfig:
    output_path: Path
    export_individual: bool = False
    padding: float = 0.5
    codec: str = "libx264"
    audio_codec: str = "aac"
    preset: str | None = "medium"


class MoviePyNotInstalledError(RuntimeError):
    pass


def _ensure_moviepy():
    try:
        from moviepy.editor import VideoFileClip, concatenate_videoclips  # type: ignore

        return VideoFileClip, concatenate_videoclips
    except ModuleNotFoundError as exc:  # pragma: no cover - import guard
        raise MoviePyNotInstalledError(
            "The 'moviepy' package is required for cutting. Install it with 'pip install moviepy'."
        ) from exc


def _prepare_output(config: CutConfig) -> Path:
    config.output_path.parent.mkdir(parents=True, exist_ok=True)
    return config.output_path


def _cut_clip(clip, start: float, end: float, padding: float):
    clip_duration = clip.duration
    clip_start = max(0, start - padding)
    clip_end = min(clip_duration, end + padding)
    return clip.subclip(clip_start, clip_end)


def export_clips(
    video_path: str | Path,
    segments: Iterable[TranscribedSegment],
    config: CutConfig,
    export_path_pattern: Optional[str] = None,
) -> Path:
    VideoFileClip, concatenate_videoclips = _ensure_moviepy()

    video_path = Path(video_path)
    if not video_path.exists():
        raise FileNotFoundError(f"Video not found: {video_path}")

    output_path = _prepare_output(config)
    with VideoFileClip(str(video_path)) as clip:
        cut_clips = []
        for index, segment in enumerate(segments, start=1):
            cut_clip = _cut_clip(clip, segment.start, segment.end, config.padding)
            cut_clips.append(cut_clip)

            if config.export_individual and export_path_pattern:
                individual_path = Path(export_path_pattern.format(index=index))
                individual_path.parent.mkdir(parents=True, exist_ok=True)
                cut_clip.write_videofile(
                    individual_path.as_posix(),
                    codec=config.codec,
                    audio_codec=config.audio_codec,
                    preset=config.preset,
                    temp_audiofile=str(individual_path.with_suffix(".m4a")),
                    remove_temp=True,
                    verbose=False,
                    logger=None,
                )

        if not cut_clips:
            raise ValueError("No segments were provided for export.")

        final_clip = concatenate_videoclips(cut_clips)
        final_clip.write_videofile(
            output_path.as_posix(),
            codec=config.codec,
            audio_codec=config.audio_codec,
            preset=config.preset,
            temp_audiofile=str(output_path.with_suffix(".m4a")),
            remove_temp=True,
            verbose=False,
            logger=None,
        )

    return output_path
