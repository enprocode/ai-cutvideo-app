import React, { useRef, useState, useEffect } from 'react';
import { VideoCut } from '../../shared/types';

interface TimelineProps {
  videoRef: React.RefObject<HTMLVideoElement>;
  cuts: VideoCut[];
  onCutAdd: (cuts: VideoCut[]) => void;
  onCutExport: (cut: VideoCut) => void;
  duration?: number;
}

export default function Timeline({ videoRef, cuts, onCutAdd, onCutExport, duration }: TimelineProps) {
  const timelineRef = useRef<HTMLDivElement>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [selectedRange, setSelectedRange] = useState<{ start: number; end: number } | null>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const updateTime = () => {
      setCurrentTime(video.currentTime);
    };

    video.addEventListener('timeupdate', updateTime);
    return () => {
      video.removeEventListener('timeupdate', updateTime);
    };
  }, [videoRef]);

  const videoDuration = duration || videoRef.current?.duration || 0;

  const handleTimelineClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!timelineRef.current || !videoRef.current) return;

    const rect = timelineRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const percentage = x / rect.width;
    const time = percentage * videoDuration;

    videoRef.current.currentTime = time;
  };

  const handleAddCut = () => {
    if (!selectedRange) {
      alert('範囲を選択してください');
      return;
    }

    const newCut: VideoCut = {
      id: `cut_${Date.now()}`,
      start: selectedRange.start,
      end: selectedRange.end,
    };

    onCutAdd([...cuts, newCut]);
    setSelectedRange(null);
  };

  const formatTime = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <div className="timeline">
      <div className="timeline-header">
        <span>{formatTime(currentTime)} / {formatTime(videoDuration)}</span>
        {selectedRange && (
          <button onClick={handleAddCut} className="btn-primary">
            切り抜きを追加
          </button>
        )}
      </div>
      
      <div
        ref={timelineRef}
        className="timeline-track"
        onClick={handleTimelineClick}
      >
        <div
          className="timeline-progress"
          style={{ width: `${(currentTime / videoDuration) * 100}%` }}
        />
        
        {cuts.map((cut) => (
          <div
            key={cut.id}
            className="timeline-cut"
            style={{
              left: `${(cut.start / videoDuration) * 100}%`,
              width: `${((cut.end - cut.start) / videoDuration) * 100}%`,
            }}
            onClick={(e) => {
              e.stopPropagation();
              videoRef.current!.currentTime = cut.start;
            }}
          >
            <span className="cut-label">{cut.label || formatTime(cut.start)}</span>
            <button
              onClick={(e) => {
                e.stopPropagation();
                onCutExport(cut);
              }}
              className="cut-export-btn"
            >
              エクスポート
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

