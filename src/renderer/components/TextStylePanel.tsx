import React from 'react';
import { TextStyle } from '../../shared/types';

interface TextStylePanelProps {
  style: TextStyle;
  onStyleChange: (style: TextStyle) => void;
}

export default function TextStylePanel({ style, onStyleChange }: TextStylePanelProps) {
  const handleChange = (field: keyof TextStyle, value: any) => {
    onStyleChange({ ...style, [field]: value });
  };

  return (
    <div className="text-style-panel">
      <h3>テキストスタイル</h3>
      
      <div className="style-controls">
        <div>
          <label>フォントサイズ:</label>
          <input
            type="number"
            value={style.fontSize || 24}
            onChange={(e) => handleChange('fontSize', parseInt(e.target.value))}
            min="12"
            max="72"
          />
        </div>
        
        <div>
          <label>フォント色:</label>
          <input
            type="color"
            value={style.fontColor || '#FFFFFF'}
            onChange={(e) => handleChange('fontColor', e.target.value)}
          />
        </div>
        
        <div>
          <label>背景色:</label>
          <input
            type="color"
            value={style.backgroundColor || '#000000'}
            onChange={(e) => handleChange('backgroundColor', e.target.value)}
          />
        </div>
        
        <div>
          <label>背景透明度:</label>
          <input
            type="range"
            min="0"
            max="1"
            step="0.1"
            value={style.backgroundAlpha || 0.8}
            onChange={(e) => handleChange('backgroundAlpha', parseFloat(e.target.value))}
          />
          <span>{(style.backgroundAlpha || 0.8).toFixed(1)}</span>
        </div>
        
        <div>
          <label>位置:</label>
          <select
            value={style.position || 'bottom'}
            onChange={(e) => handleChange('position', e.target.value)}
          >
            <option value="top">上部</option>
            <option value="bottom">下部</option>
            <option value="center">中央</option>
          </select>
        </div>
        
        <div>
          <label>アウトライン色:</label>
          <input
            type="color"
            value={style.outlineColor || '#000000'}
            onChange={(e) => handleChange('outlineColor', e.target.value)}
          />
        </div>
        
        <div>
          <label>アウトライン太さ:</label>
          <input
            type="number"
            value={style.outlineWidth || 2}
            onChange={(e) => handleChange('outlineWidth', parseInt(e.target.value))}
            min="0"
            max="10"
          />
        </div>
      </div>
    </div>
  );
}

