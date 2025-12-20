import React, { useState } from 'react';
import { TextOverlayItem, TextStyle } from '../../shared/types';
import { TranscriptionSegment } from '../../shared/types';

interface TextOverlayEditorProps {
  transcription: TranscriptionSegment[];
  onConfigChange: (config: { text: TextOverlayItem[]; style: TextStyle }) => void;
}

export default function TextOverlayEditor({ transcription, onConfigChange }: TextOverlayEditorProps) {
  const [textItems, setTextItems] = useState<TextOverlayItem[]>([]);
  const [style, setStyle] = useState<TextStyle>({
    fontSize: 24,
    fontColor: '#FFFFFF',
    position: 'bottom',
  });

  const handleAutoGenerate = () => {
    // 文字起こしデータから自動的にテキストアイテムを生成
    const items: TextOverlayItem[] = transcription.map(seg => ({
      text: seg.text,
      startTime: seg.start,
      endTime: seg.end,
    }));
    setTextItems(items);
    onConfigChange({ text: items, style });
  };

  const handleStyleChange = (newStyle: Partial<TextStyle>) => {
    const updatedStyle = { ...style, ...newStyle };
    setStyle(updatedStyle);
    onConfigChange({ text: textItems, style: updatedStyle });
  };

  return (
    <div className="text-overlay-editor">
      <h3>テキストオーバーレイ</h3>
      <button onClick={handleAutoGenerate} className="btn-primary">
        文字起こしから自動生成
      </button>
      
      <div className="text-items-list">
        {textItems.map((item, index) => (
          <div key={index} className="text-item">
            <span>{item.text.substring(0, 30)}...</span>
            <span>{item.startTime.toFixed(1)}s - {item.endTime.toFixed(1)}s</span>
          </div>
        ))}
      </div>
    </div>
  );
}

