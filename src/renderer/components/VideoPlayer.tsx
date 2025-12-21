import React, { useRef, useEffect, useState } from 'react';
import { TextOverlayItem, TextStyle } from '@/shared/types';

interface VideoPlayerProps {
  videoRef: React.RefObject<HTMLVideoElement>;
  src: string;
  onTimeUpdate?: (currentTime: number) => void;
  textOverlayItems?: TextOverlayItem[];
  textStyle?: TextStyle;
}

export default function VideoPlayer({ 
  videoRef, 
  src, 
  onTimeUpdate,
  textOverlayItems = [],
  textStyle
}: VideoPlayerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [currentTime, setCurrentTime] = useState(0);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const handleTimeUpdate = () => {
      const time = video.currentTime;
      setCurrentTime(time);
      if (onTimeUpdate) {
        onTimeUpdate(time);
      }
    };

    video.addEventListener('timeupdate', handleTimeUpdate);
    return () => {
      video.removeEventListener('timeupdate', handleTimeUpdate);
    };
  }, [videoRef, onTimeUpdate]);

  // テキストオーバーレイを描画
  useEffect(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const container = containerRef.current;
    
    if (!video || !canvas || !container) return;

    const updateCanvas = () => {
      // 動画の実際のサイズを取得
      const videoRect = video.getBoundingClientRect();
      const containerRect = container.getBoundingClientRect();
      
      // Canvasのサイズを動画のサイズに合わせる
      canvas.width = videoRect.width || containerRect.width;
      canvas.height = videoRect.height || containerRect.height;
      
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // キャンバスをクリア
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // テキストオーバーレイが設定されていない場合は何もしない
      if (textOverlayItems.length === 0 || !textStyle) return;

      // 動画の現在の再生時間を取得
      const videoCurrentTime = video.currentTime;

      // 現在の時間に該当するテキストを描画
      const activeTexts = textOverlayItems.filter(
        item => videoCurrentTime >= item.startTime && videoCurrentTime <= item.endTime
      );

      if (activeTexts.length === 0) return;

      activeTexts.forEach((item) => {
        drawText(ctx, item, textStyle, canvas.width, canvas.height);
      });
    };

    // 動画のサイズ変更時にも更新
    const handleResize = () => {
      updateCanvas();
    };

    // 動画の読み込み完了時にも更新
    const handleLoadedMetadata = () => {
      updateCanvas();
    };

    // 初期描画
    updateCanvas();
    
    // イベントリスナーを追加
    window.addEventListener('resize', handleResize);
    video.addEventListener('loadedmetadata', handleLoadedMetadata);
    video.addEventListener('resize', handleResize);
    // timeupdateイベントでテキストオーバーレイを更新
    video.addEventListener('timeupdate', updateCanvas);

    return () => {
      window.removeEventListener('resize', handleResize);
      video.removeEventListener('loadedmetadata', handleLoadedMetadata);
      video.removeEventListener('resize', handleResize);
      video.removeEventListener('timeupdate', updateCanvas);
    };
  }, [videoRef, textOverlayItems, textStyle]);

  const drawText = (
    ctx: CanvasRenderingContext2D,
    item: TextOverlayItem,
    style: TextStyle,
    canvasWidth: number,
    canvasHeight: number
  ) => {
    const {
      font = 'Arial',
      fontSize = 24,
      fontColor = '#FFFFFF',
      backgroundColor,
      backgroundAlpha = 0.8,
      outlineColor,
      outlineWidth = 2,
      position = 'bottom',
    } = style;

    ctx.font = `${fontSize}px ${font}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // 位置を計算
    let x = item.x !== undefined ? item.x : canvasWidth / 2;
    let y = item.y !== undefined ? item.y : 0;

    if (position === 'top') {
      y = 20 + fontSize / 2;
    } else if (position === 'bottom') {
      const metrics = ctx.measureText(item.text);
      y = canvasHeight - 20 - fontSize / 2;
    } else if (position === 'center') {
      y = canvasHeight / 2;
    } else if (position === 'custom' && item.x !== undefined && item.y !== undefined) {
      x = item.x;
      y = item.y;
    }

    // 背景を描画
    if (backgroundColor) {
      const metrics = ctx.measureText(item.text);
      const textWidth = metrics.width;
      const textHeight = fontSize;
      const padding = 10;

      ctx.fillStyle = backgroundColor;
      ctx.globalAlpha = backgroundAlpha;
      ctx.fillRect(
        x - textWidth / 2 - padding,
        y - textHeight / 2 - padding,
        textWidth + padding * 2,
        textHeight + padding * 2
      );
      ctx.globalAlpha = 1.0;
    }

    // アウトラインを描画
    if (outlineColor && outlineWidth) {
      ctx.strokeStyle = outlineColor;
      ctx.lineWidth = outlineWidth;
      ctx.strokeText(item.text, x, y);
    }

    // テキストを描画
    ctx.fillStyle = fontColor;
    ctx.fillText(item.text, x, y);
  };

  return (
    <div className="video-player" ref={containerRef}>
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
      {/* テキストオーバーレイ用のCanvas */}
      {(textOverlayItems.length > 0 && textStyle) && (
        <canvas
          ref={canvasRef}
          className="text-overlay-canvas"
        />
      )}
    </div>
  );
}

