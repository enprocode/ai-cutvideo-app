"""Command line interface for the cutvideo automation pipeline."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Sequence

from .analysis import SegmentSelectorConfig, select_segments
from .cutting import CutConfig, export_clips
from .transcription import TranscriptionConfig, transcribe_video


def _parse_keywords(raw: str | None) -> Sequence[str] | None:
    if not raw:
        return None
    return [keyword.strip() for keyword in raw.split(",") if keyword.strip()]


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Automatically cut highlight clips from long videos.")
    parser.add_argument("video", type=Path, help="Path to the source video file")
    parser.add_argument("output", type=Path, help="Path to the output highlight video")

    parser.add_argument(
        "--provider",
        choices=["whisper", "google"],
        default="whisper",
        help="Transcription backend to use (default: whisper)",
    )
    parser.add_argument("--model", default="small", help="Whisper model size to use for transcription")
    parser.add_argument("--language", help="Force transcription language (e.g. 'ja' or 'en')")
    parser.add_argument("--device", choices=["cpu", "cuda"], help="Device to use for Whisper")
    parser.add_argument(
        "--google-language-code",
        help="Override the Google Cloud Speech language code (defaults to --language or ja-JP)",
    )
    parser.add_argument(
        "--google-sample-rate",
        type=int,
        default=16_000,
        help="Sample rate in Hz for Google Cloud Speech audio extraction (default: 16000)",
    )
    parser.add_argument(
        "--google-timeout",
        type=int,
        default=900,
        help="Timeout in seconds to wait for Google Cloud Speech long running recognition (default: 900)",
    )
    parser.add_argument(
        "--google-disable-punctuation",
        action="store_true",
        help="Disable automatic punctuation when using Google Cloud Speech",
    )

    parser.add_argument("--keywords", help="Comma separated list of keywords to boost")
    parser.add_argument("--max-clips", type=int, default=5, help="Maximum number of clips to extract")
    parser.add_argument("--min-duration", type=float, default=10.0, help="Minimum clip length in seconds")
    parser.add_argument("--max-duration", type=float, default=120.0, help="Maximum clip length in seconds")

    parser.add_argument("--padding", type=float, default=0.5, help="Extra seconds to keep before/after each clip")
    parser.add_argument(
        "--export-individual",
        action="store_true",
        help="Also export each selected segment as an individual clip",
    )
    parser.add_argument(
        "--individual-pattern",
        default="clips/clip_{index:02d}.mp4",
        help="Pattern for individual clip exports when --export-individual is set",
    )
    parser.add_argument(
        "--transcript-json",
        type=Path,
        help="Optional path to write the raw transcription result as JSON",
    )

    return parser


def main(argv: Sequence[str] | None = None) -> None:
    parser = build_parser()
    args = parser.parse_args(argv)

    transcription_config = TranscriptionConfig(
        provider=args.provider,
        model_name=args.model,
        language=args.language,
        device=args.device,
        verbose=False,
        google_language_code=args.google_language_code,
        google_sample_rate_hz=args.google_sample_rate,
        google_timeout_s=args.google_timeout,
        google_enable_automatic_punctuation=not args.google_disable_punctuation,
    )

    print("Transcribing video…")
    transcription = transcribe_video(args.video, transcription_config)

    if args.transcript_json:
        args.transcript_json.parent.mkdir(parents=True, exist_ok=True)
        with args.transcript_json.open("w", encoding="utf-8") as handle:
            json.dump(
                {
                    "language": transcription.language,
                    "segments": [
                        {
                            "start": segment.start,
                            "end": segment.end,
                            "text": segment.text,
                            "avg_logprob": segment.avg_logprob,
                            "no_speech_prob": segment.no_speech_prob,
                            "confidence": segment.confidence,
                        }
                        for segment in transcription.segments
                    ],
                    "text": transcription.text,
                },
                handle,
                ensure_ascii=False,
                indent=2,
            )

    selector_config = SegmentSelectorConfig(
        keywords=_parse_keywords(args.keywords),
        max_segments=args.max_clips,
        min_duration=args.min_duration,
        max_duration=args.max_duration,
    )

    print("Selecting highlight segments…")
    selected_segments = select_segments(transcription.segments, selector_config)
    if not selected_segments:
        parser.error("No segments matched the selection criteria. Adjust parameters and try again.")

    cut_config = CutConfig(
        output_path=args.output,
        export_individual=args.export_individual,
        padding=args.padding,
    )

    print("Exporting highlight video…")
    export_clips(
        video_path=args.video,
        segments=selected_segments,
        config=cut_config,
        export_path_pattern=args.individual_pattern if args.export_individual else None,
    )

    print("All done! Saved highlight video to", args.output)


if __name__ == "__main__":  # pragma: no cover
    main()
