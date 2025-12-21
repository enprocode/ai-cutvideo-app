import React, { useState } from 'react';
import { TextOverlayItem, TextStyle, TranscriptionSegment } from '@/shared/types';
import { splitSubtitleText } from '@/renderer/services/gemini-api';
import { logger } from '@/renderer/utils/logger';

interface TextOverlayEditorProps {
  transcription: TranscriptionSegment[];
  onConfigChange: (config: { text: TextOverlayItem[]; style: TextStyle }) => void;
}

export default function TextOverlayEditor({ transcription, onConfigChange }: TextOverlayEditorProps) {
  const [textItems, setTextItems] = useState<TextOverlayItem[]>([]);
  const [style, setStyle] = useState<TextStyle>({
    fontSize: 28,
    fontColor: '#000000', // 黒色のテキスト
    backgroundColor: '#4CAF50', // 明るい緑色の背景
    backgroundAlpha: 0.95, // 高い不透明度で目立つように
    outlineColor: '#000000', // 黒い縁取り
    outlineWidth: 3, // 太い縁取り
    position: 'bottom',
  });
  const [isSplitting, setIsSplitting] = useState(false);

  const handleAutoGenerate = () => {
    // 文字起こしデータから自動的にテキストアイテムを生成
    // 元のテキストをそのまま使用（要約や変更は行わない）
    const items: TextOverlayItem[] = transcription.map(seg => ({
      text: seg.text,
      startTime: seg.start,
      endTime: seg.end,
    }));
    setTextItems(items);
    onConfigChange({ text: items, style });
  };

  const handleSplitWithAI = async () => {
    if (textItems.length === 0) {
      alert('先に「文字起こしから自動生成」を実行してください。');
      return;
    }

    setIsSplitting(true);
    try {
      const splitItems: TextOverlayItem[] = [];
      
      for (const item of textItems) {
        try {
          // 長いテキストのみ分割（理想的な字幕の長さ: 12文字程度）
          // 15文字以上の場合に分割
          if (item.text.length > 15) {
            const segments = await splitSubtitleText(item.text, 12);
            
            // 分割されたセグメントを時間的に均等に分配
            const duration = item.endTime - item.startTime;
            const segmentDuration = duration / segments.length;
            
            segments.forEach((segment, index) => {
              splitItems.push({
                text: segment,
                startTime: item.startTime + (index * segmentDuration),
                endTime: item.startTime + ((index + 1) * segmentDuration),
              });
            });
            
            logger.info(`[TextOverlayEditor] 字幕を分割: ${item.text.length}文字 → ${segments.length}セグメント`);
          } else {
            splitItems.push(item);
          }
        } catch (error: any) {
          logger.error(`[TextOverlayEditor] 字幕分割エラー: ${error.message}`);
          // エラーが発生した場合は元のテキストを使用
          splitItems.push(item);
        }
      }
      
      setTextItems(splitItems);
      onConfigChange({ text: splitItems, style });
      alert(`字幕をAIで分割しました（${splitItems.length}個の字幕に分割）。`);
    } catch (error: any) {
      logger.error('[TextOverlayEditor] 字幕分割エラー:', error);
      alert(`字幕分割に失敗しました: ${error.message}`);
    } finally {
      setIsSplitting(false);
    }
  };

  const handleStyleChange = (newStyle: Partial<TextStyle>) => {
    const updatedStyle = { ...style, ...newStyle };
    setStyle(updatedStyle);
    onConfigChange({ text: textItems, style: updatedStyle });
  };

  return (
    <div className="text-overlay-editor">
      <h3>テキストオーバーレイ</h3>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
        <button onClick={handleAutoGenerate} className="btn-primary">
          文字起こしから自動生成
        </button>
        {textItems.length > 0 && (
          <button 
            onClick={handleSplitWithAI} 
            className="btn-secondary"
            disabled={isSplitting}
          >
            {isSplitting ? 'AIで分割中...' : 'AIで適切に区切る（長い字幕を分割）'}
          </button>
        )}
      </div>
      <div style={{ marginTop: '0.75rem', fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
        長い字幕は自動的に改行されて表示されます。「AIで適切に区切る」で、意味のまとまりごとに複数の字幕に分割できます（元の内容は保持されます）。
      </div>
      
      <div className="text-items-list">
        {textItems.map((item, index) => (
          <div key={index} className="text-item">
            <span>{item.text.substring(0, 30)}{item.text.length > 30 ? '...' : ''}</span>
            <span>{item.startTime.toFixed(1)}s - {item.endTime.toFixed(1)}s</span>
          </div>
        ))}
      </div>
    </div>
  );
}

