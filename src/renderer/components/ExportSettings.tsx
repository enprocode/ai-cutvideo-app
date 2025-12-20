import React, { useState } from 'react';
import { ExportSettings as ExportSettingsType } from '../../shared/types';

interface ExportSettingsProps {
  settings: ExportSettingsType;
  onSettingsChange: (settings: ExportSettingsType) => void;
}

export default function ExportSettings({ settings, onSettingsChange }: ExportSettingsProps) {
  const handleChange = (field: keyof ExportSettingsType, value: any) => {
    onSettingsChange({ ...settings, [field]: value });
  };

  return (
    <div className="export-settings">
      <h3>エクスポート設定</h3>
      
      <div className="settings-controls">
        <div>
          <label>解像度:</label>
          <select
            value={settings.resolution}
            onChange={(e) => handleChange('resolution', e.target.value)}
          >
            <option value="1080p">1080p</option>
            <option value="720p">720p</option>
            <option value="480p">480p</option>
          </select>
        </div>
        
        <div>
          <label>ビットレート:</label>
          <input
            type="text"
            value={settings.bitrate}
            onChange={(e) => handleChange('bitrate', e.target.value)}
            placeholder="5000k"
          />
        </div>
        
        <div>
          <label>フレームレート:</label>
          <input
            type="number"
            value={settings.framerate}
            onChange={(e) => handleChange('framerate', parseInt(e.target.value))}
            min="24"
            max="60"
          />
        </div>
        
        <div>
          <label>音声品質:</label>
          <input
            type="number"
            value={settings.audioQuality}
            onChange={(e) => handleChange('audioQuality', parseInt(e.target.value))}
            min="64"
            max="320"
          />
        </div>
      </div>
    </div>
  );
}

