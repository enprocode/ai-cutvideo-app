import React from 'react';

interface ProgressIndicatorProps {
  progress: number;
  message?: string;
  onCancel?: () => void;
}

export default function ProgressIndicator({ progress, message, onCancel }: ProgressIndicatorProps) {
  return (
    <div className="progress-indicator">
      {message && <div className="progress-message">{message}</div>}
      <div className="progress-bar">
        <div
          className="progress-fill"
          style={{ width: `${Math.min(progress, 100)}%` }}
        />
      </div>
      <div className="progress-text">{Math.round(progress)}%</div>
      {onCancel && (
        <button onClick={onCancel} className="btn-cancel">
          キャンセル
        </button>
      )}
    </div>
  );
}

