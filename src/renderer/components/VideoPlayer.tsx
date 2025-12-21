import React, { useRef, useEffect } from 'react';

interface VideoPlayerProps {
  videoRef: React.RefObject<HTMLVideoElement>;
  src: string;
  onTimeUpdate?: (currentTime: number) => void;
}

export default function VideoPlayer({ videoRef, src, onTimeUpdate }: VideoPlayerProps) {
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const handleTimeUpdate = () => {
      if (onTimeUpdate) {
        onTimeUpdate(video.currentTime);
      }
    };

    video.addEventListener('timeupdate', handleTimeUpdate);
    return () => {
      video.removeEventListener('timeupdate', handleTimeUpdate);
    };
  }, [videoRef, onTimeUpdate]);

  return (
    <div className="video-player">
      <video
        ref={videoRef}
        src={src}
        controls
        className="video-element"
        preload="metadata"
        playsInline
      >
        <source src={src} type="video/mp4" />
        お使いのブラウザは動画タグをサポートしていません。
      </video>
    </div>
  );
}

