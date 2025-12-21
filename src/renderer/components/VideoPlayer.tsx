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

  // テキストを行に分割する関数（日本語と英語に対応）
  const wrapText = (
    ctx: CanvasRenderingContext2D,
    text: string,
    maxWidth: number
  ): string[] => {
    // 最大幅を設定（画面幅の70%程度、最小でも150px）
    const actualMaxWidth = Math.max(maxWidth * 0.7, 150);
    const lines: string[] = [];
    
    // 日本語かどうかを判定（ひらがな、カタカナ、漢字、句読点など）
    const isJapanese = /[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FAF\u3000-\u303F]/.test(text);
    
    // 最大文字数制限（日本語: 25文字/行、英語: 40文字/行）
    const maxCharsPerLine = isJapanese ? 25 : 40;
    
    if (isJapanese) {
      // 日本語の場合：文字単位で分割
      let currentLine = '';
      
      for (let i = 0; i < text.length; i++) {
        const char = text[i];
        const testLine = currentLine + char;
        const metrics = ctx.measureText(testLine);
        const testWidth = metrics.width;

        // 幅制限または文字数制限に達した場合
        if ((testWidth > actualMaxWidth || currentLine.length >= maxCharsPerLine) && currentLine.length > 0) {
          // 現在の行を保存して新しい行を開始
          lines.push(currentLine);
          currentLine = char;
          
          // 最大2行まで（それ以上は省略）
          if (lines.length >= 2) {
            // 最後の行に「...」を追加（最大文字数以内に収める）
            let truncatedLine = currentLine;
            if (truncatedLine.length > maxCharsPerLine - 3) {
              truncatedLine = truncatedLine.substring(0, maxCharsPerLine - 3);
            }
            lines.push(truncatedLine + '...');
            return lines;
          }
        } else {
          currentLine = testLine;
        }
      }

      // 最後の行を追加（2行を超える場合は省略）
      if (currentLine.length > 0) {
        if (lines.length >= 2) {
          // 既に2行ある場合は、最後の行を省略
          let truncatedLine = currentLine;
          if (truncatedLine.length > maxCharsPerLine - 3) {
            truncatedLine = truncatedLine.substring(0, maxCharsPerLine - 3);
          }
          lines.push(truncatedLine + '...');
        } else {
          lines.push(currentLine);
        }
      }
    } else {
      // 英語の場合：単語単位で分割
      const words = text.split(/\s+/);
      let currentLine = '';

      for (let i = 0; i < words.length; i++) {
        const word = words[i];
        const testLine = currentLine ? `${currentLine} ${word}` : word;
        const metrics = ctx.measureText(testLine);
        const testWidth = metrics.width;

        // 幅制限または文字数制限に達した場合
        if ((testWidth > actualMaxWidth || testLine.length >= maxCharsPerLine) && currentLine.length > 0) {
          // 現在の行を保存して新しい行を開始
          lines.push(currentLine);
          currentLine = word;
          
          // 最大2行まで（それ以上は省略）
          if (lines.length >= 2) {
            // 最後の行に「...」を追加
            let truncatedLine = currentLine;
            if (truncatedLine.length > maxCharsPerLine - 3) {
              truncatedLine = truncatedLine.substring(0, maxCharsPerLine - 3);
            }
            lines.push(truncatedLine + '...');
            return lines;
          }
        } else {
          currentLine = testLine;
        }
      }

      // 最後の行を追加（2行を超える場合は省略）
      if (currentLine.length > 0) {
        if (lines.length >= 2) {
          // 既に2行ある場合は、最後の行を省略
          let truncatedLine = currentLine;
          if (truncatedLine.length > maxCharsPerLine - 3) {
            truncatedLine = truncatedLine.substring(0, maxCharsPerLine - 3);
          }
          lines.push(truncatedLine + '...');
        } else {
          lines.push(currentLine);
        }
      }
    }

    return lines;
  };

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

    // テキストを行に分割
    const lines = wrapText(ctx, item.text, canvasWidth);
    const lineHeight = fontSize * 1.2; // 行間を含む高さ
    const totalHeight = lines.length * lineHeight;

    // 位置を計算
    let x = item.x !== undefined ? item.x : canvasWidth / 2;
    let y = item.y !== undefined ? item.y : 0;

    if (position === 'top') {
      y = 20 + totalHeight / 2;
    } else if (position === 'bottom') {
      y = canvasHeight - 20 - totalHeight / 2;
    } else if (position === 'center') {
      y = canvasHeight / 2;
    } else if (position === 'custom' && item.x !== undefined && item.y !== undefined) {
      x = item.x;
      y = item.y;
    }

    // 背景を描画（複数行に対応）
    if (backgroundColor) {
      let maxTextWidth = 0;
      lines.forEach(line => {
        const metrics = ctx.measureText(line);
        maxTextWidth = Math.max(maxTextWidth, metrics.width);
      });

      const padding = 10;
      const textWidth = maxTextWidth;
      const textHeight = totalHeight;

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

    // 各行を描画
    lines.forEach((line, index) => {
      const lineY = y - totalHeight / 2 + (index + 0.5) * lineHeight;

      // アウトラインを描画
      if (outlineColor && outlineWidth) {
        ctx.strokeStyle = outlineColor;
        ctx.lineWidth = outlineWidth;
        ctx.strokeText(line, x, lineY);
      }

      // テキストを描画
      ctx.fillStyle = fontColor;
      ctx.fillText(line, x, lineY);
    });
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

