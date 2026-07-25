import React, { useState, useEffect } from 'react';

interface SettingsProps {
  onClose: () => void;
}

export default function Settings({ onClose }: SettingsProps) {
  const [apiKey, setApiKey] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    // 保存されたAPIキーを読み込み
    const savedKey = localStorage.getItem('gemini_api_key');
    if (savedKey) {
      setApiKey(savedKey);
    }
  }, []);

  const handleSave = () => {
    if (!apiKey.trim()) {
      alert('APIキーを入力してください');
      return;
    }

    localStorage.setItem('gemini_api_key', apiKey);
    setSaved(true);
    
    setTimeout(() => {
      setSaved(false);
      onClose();
    }, 1000);
  };

  const handleClear = () => {
    if (confirm('APIキーを削除しますか？')) {
      localStorage.removeItem('gemini_api_key');
      setApiKey('');
    }
  };

  return (
    <div className="settings-modal">
      <div className="settings-content">
        <div className="settings-header">
          <h2>設定</h2>
          <button onClick={onClose} className="btn-close">×</button>
        </div>
        
        <div className="settings-body">
          <div className="setting-item">
            <label htmlFor="api-key">Gemini APIキー</label>
            <input
              id="api-key"
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="APIキーを入力"
              className="api-key-input"
            />
            <p className="setting-description">
              Google AI Studio (<a href="https://makersuite.google.com/app/apikey" target="_blank" rel="noopener noreferrer">https://makersuite.google.com/app/apikey</a>) で取得できます
            </p>
          </div>

          {saved && (
            <div className="save-message">保存しました</div>
          )}

          <div className="settings-actions">
            <button onClick={handleSave} className="btn-primary">
              保存
            </button>
            <button onClick={handleClear} className="btn-secondary">
              削除
            </button>
            <button onClick={onClose} className="btn-secondary">
              キャンセル
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

