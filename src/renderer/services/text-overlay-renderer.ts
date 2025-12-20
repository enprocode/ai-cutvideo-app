import { TextOverlayItem, TextStyle } from '../../shared/types';

export function renderTextOverlayPreview(
  canvas: HTMLCanvasElement,
  textItems: TextOverlayItem[],
  style: TextStyle,
  currentTime: number
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // キャンバスをクリア
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // 現在の時間に該当するテキストを描画
  const activeTexts = textItems.filter(
    item => currentTime >= item.startTime && currentTime <= item.endTime
  );

  activeTexts.forEach((item) => {
    drawText(ctx, item, style, canvas.width, canvas.height);
  });
}

function drawText(
  ctx: CanvasRenderingContext2D,
  item: TextOverlayItem,
  style: TextStyle,
  canvasWidth: number,
  canvasHeight: number
): void {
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
}

