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

    // 初期描画と設定変更時の即座反映
    updateCanvas();
    
    // イベントリスナーを追加
    window.addEventListener('resize', handleResize);
    video.addEventListener('loadedmetadata', handleLoadedMetadata);
    video.addEventListener('resize', handleResize);
    // timeupdateイベントでテキストオーバーレイを更新（動画再生中のリアルタイム更新）
    video.addEventListener('timeupdate', updateCanvas);

    return () => {
      window.removeEventListener('resize', handleResize);
      video.removeEventListener('loadedmetadata', handleLoadedMetadata);
      video.removeEventListener('resize', handleResize);
      video.removeEventListener('timeupdate', updateCanvas);
    };
    // textOverlayItemsやtextStyleが変更されると、このuseEffectが再実行され、
    // updateCanvas()が呼び出されて即座に反映されます
  }, [videoRef, textOverlayItems, textStyle]);

  // テキストを行に分割する関数（日本語と英語に対応）
  // 省略せずに、可能な限り複数行に分割して表示
  const wrapText = (
    ctx: CanvasRenderingContext2D,
    text: string,
    maxWidth: number
  ): string[] => {
    // 最大幅を設定（画面幅の50%程度、最小でも100px）
    // 理想的な字幕は横長のバナー形式
    const actualMaxWidth = Math.max(maxWidth * 0.5, 100);
    const lines: string[] = [];
    
    // 日本語かどうかを判定（ひらがな、カタカナ、漢字、句読点など）
    const isJapanese = /[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FAF\u3000-\u303F]/.test(text);
    
    // 最大文字数制限（日本語: 12文字/行、英語: 20文字/行）
    // 最大3行まで表示（省略しない）
    const maxCharsPerLine = isJapanese ? 12 : 20;
    const maxLines = 3; // 最大3行まで表示
    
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
          
          // 最大行数に達した場合は、残りを最後の行に追加（省略しない）
          if (lines.length >= maxLines) {
            // 残りのテキストを最後の行に追加
            const remainingText = text.substring(i);
            if (remainingText.length > 0) {
              // 最後の行に残りのテキストを追加（可能な限り）
              const lastLine = lines[lines.length - 1];
              const combinedLine = lastLine + remainingText;
              const combinedMetrics = ctx.measureText(combinedLine);
              
              // 幅制限内であれば結合、そうでなければ新しい行として追加
              if (combinedMetrics.width <= actualMaxWidth && combinedLine.length <= maxCharsPerLine * 1.5) {
                lines[lines.length - 1] = combinedLine;
              } else {
                // 最後の行に可能な限り追加
                let remaining = remainingText;
                let lastLineText = lastLine;
                while (remaining.length > 0 && lastLineText.length < maxCharsPerLine * 1.5) {
                  const testCombined = lastLineText + remaining[0];
                  const testMetrics = ctx.measureText(testCombined);
                  if (testMetrics.width <= actualMaxWidth) {
                    lastLineText = testCombined;
                    remaining = remaining.substring(1);
                  } else {
                    break;
                  }
                }
                lines[lines.length - 1] = lastLineText;
                if (remaining.length > 0) {
                  // さらに行が必要な場合は追加（ただし最大行数を超えない）
                  lines.push(remaining);
                }
              }
            }
            return lines;
          }
        } else {
          currentLine = testLine;
        }
      }

      // 最後の行を追加
      if (currentLine.length > 0) {
        lines.push(currentLine);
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
          
          // 最大行数に達した場合は、残りを最後の行に追加（省略しない）
          if (lines.length >= maxLines) {
            // 残りの単語を最後の行に追加
            const remainingWords = words.slice(i);
            const remainingText = remainingWords.join(' ');
            if (remainingText.length > 0) {
              // 最後の行に残りのテキストを追加（可能な限り）
              const lastLine = lines[lines.length - 1];
              const combinedLine = lastLine + ' ' + remainingText;
              const combinedMetrics = ctx.measureText(combinedLine);
              
              // 幅制限内であれば結合、そうでなければ新しい行として追加
              if (combinedMetrics.width <= actualMaxWidth && combinedLine.length <= maxCharsPerLine * 1.5) {
                lines[lines.length - 1] = combinedLine;
              } else {
                // 最後の行に可能な限り追加
                let remaining = remainingWords;
                let lastLineText = lastLine;
                while (remaining.length > 0 && lastLineText.length < maxCharsPerLine * 1.5) {
                  const testCombined = lastLineText + ' ' + remaining[0];
                  const testMetrics = ctx.measureText(testCombined);
                  if (testMetrics.width <= actualMaxWidth) {
                    lastLineText = testCombined;
                    remaining = remaining.slice(1);
                  } else {
                    break;
                  }
                }
                lines[lines.length - 1] = lastLineText;
                if (remaining.length > 0) {
                  // さらに行が必要な場合は追加（ただし最大行数を超えない）
                  lines.push(remaining.join(' '));
                }
              }
            }
            return lines;
          }
        } else {
          currentLine = testLine;
        }
      }

      // 最後の行を追加
      if (currentLine.length > 0) {
        lines.push(currentLine);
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
      y = 30 + totalHeight / 2;
    } else if (position === 'bottom') {
      // 理想的な字幕は画面下部から少し上に配置
      y = canvasHeight - 40 - totalHeight / 2;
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

      // 理想的な字幕のバナー形式：横長でパディングを多めに
      const padding = 16; // より大きなパディングでバナーらしく
      const textWidth = maxTextWidth;
      const textHeight = totalHeight;

      ctx.fillStyle = backgroundColor;
      ctx.globalAlpha = backgroundAlpha;
      // 角丸の矩形を描画（理想的な字幕のバナー形式）
      const cornerRadius = 8;
      const rectX = x - textWidth / 2 - padding;
      const rectY = y - textHeight / 2 - padding;
      const rectWidth = textWidth + padding * 2;
      const rectHeight = textHeight + padding * 2;
      
      // 角丸矩形を描画
      ctx.beginPath();
      ctx.moveTo(rectX + cornerRadius, rectY);
      ctx.lineTo(rectX + rectWidth - cornerRadius, rectY);
      ctx.quadraticCurveTo(rectX + rectWidth, rectY, rectX + rectWidth, rectY + cornerRadius);
      ctx.lineTo(rectX + rectWidth, rectY + rectHeight - cornerRadius);
      ctx.quadraticCurveTo(rectX + rectWidth, rectY + rectHeight, rectX + rectWidth - cornerRadius, rectY + rectHeight);
      ctx.lineTo(rectX + cornerRadius, rectY + rectHeight);
      ctx.quadraticCurveTo(rectX, rectY + rectHeight, rectX, rectY + rectHeight - cornerRadius);
      ctx.lineTo(rectX, rectY + cornerRadius);
      ctx.quadraticCurveTo(rectX, rectY, rectX + cornerRadius, rectY);
      ctx.closePath();
      ctx.fill();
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

