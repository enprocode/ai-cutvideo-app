import React, { useState, useEffect } from 'react';
import { TextStyle } from '@/shared/types';

interface TextStylePanelProps {
  style: TextStyle;
  onStyleChange: (style: TextStyle) => void;
}

export default function TextStylePanel({ style, onStyleChange }: TextStylePanelProps) {
  const [systemFonts, setSystemFonts] = useState<string[]>([]);
  const [showCustomInput, setShowCustomInput] = useState(false);

  useEffect(() => {
    // システムフォントを取得
    (async () => {
      try {
        const result = await (window as any).electronAPI.getSystemFonts();
        if (result.success && result.fonts) {
          setSystemFonts(result.fonts);
        }
      } catch (error) {
        console.error('システムフォント取得エラー:', error);
      }
    })();
  }, []);

  const handleChange = (field: keyof TextStyle, value: any) => {
    onStyleChange({ ...style, [field]: value });
  };

  const commonFonts = ['Arial', 'Helvetica', 'Times New Roman', 'Courier New', 'Verdana', 'Georgia', 'Palatino', 'Garamond', 'Comic Sans MS', 'Impact', 'Trebuchet MS', 'Lucida Console', 'Meiryo', 'MS Gothic', 'MS Mincho', 'Yu Gothic', 'Hiragino Sans', 'Noto Sans JP', 'Noto Serif JP'];
  const isCustomFont = style.font && !commonFonts.includes(style.font);

  return (
    <div className="text-style-panel">
      <h3>テキストスタイル</h3>
      
      <div className="style-controls">
        <div>
          <label>フォント:</label>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
              <select
                value={isCustomFont ? 'custom' : (style.font || 'Arial')}
                onChange={(e) => {
                  if (e.target.value === 'custom') {
                    setShowCustomInput(true);
                  } else {
                    setShowCustomInput(false);
                    handleChange('font', e.target.value);
                  }
                }}
                style={{ flex: 1 }}
              >
                <optgroup label="標準フォント">
                  {commonFonts.map(font => (
                    <option key={font} value={font}>{font}</option>
                  ))}
                </optgroup>
                {systemFonts.length > 0 && (
                  <optgroup label="システムフォント">
                    {systemFonts.filter(font => !commonFonts.includes(font)).slice(0, 50).map(font => (
                      <option key={font} value={font}>{font}</option>
                    ))}
                  </optgroup>
                )}
                <option value="custom">カスタム（直接入力）</option>
              </select>
            </div>
            {(showCustomInput || isCustomFont) && (
              <input
                type="text"
                value={style.font || 'Arial'}
                onChange={(e) => handleChange('font', e.target.value)}
                placeholder="フォント名を入力（例: MyFont, カスタムフォント）"
                style={{ 
                  padding: '0.75rem 1rem', 
                  border: '2px solid var(--border)', 
                  borderRadius: 'var(--radius-md)', 
                  fontSize: '0.9375rem', 
                  background: 'var(--bg-primary)', 
                  color: 'var(--text-primary)',
                  fontFamily: 'inherit'
                }}
                onFocus={() => setShowCustomInput(true)}
              />
            )}
          </div>
          <div style={{ marginTop: '0.5rem', fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
            PCにインストールされているフォント名を直接入力できます
          </div>
        </div>
        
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

