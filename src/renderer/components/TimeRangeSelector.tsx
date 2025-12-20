import React, { useState } from 'react';

interface TimeRangeSelectorProps {
  duration: number;
  onRangeSelect: (start: number, end: number) => void;
}

export default function TimeRangeSelector({ duration, onRangeSelect }: TimeRangeSelectorProps) {
  const [startTime, setStartTime] = useState(0);
  const [endTime, setEndTime] = useState(duration);

  const handleConfirm = () => {
    if (startTime >= endTime) {
      alert('開始時間は終了時間より前である必要があります');
      return;
    }
    onRangeSelect(startTime, endTime);
  };

  const formatTime = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const parseTime = (timeString: string): number => {
    const parts = timeString.split(':');
    if (parts.length === 2) {
      return parseInt(parts[0]) * 60 + parseInt(parts[1]);
    }
    return 0;
  };

  return (
    <div className="time-range-selector">
      <h3>時間範囲を選択</h3>
      <div className="range-inputs">
        <div>
          <label>開始時間:</label>
          <input
            type="text"
            value={formatTime(startTime)}
            onChange={(e) => setStartTime(parseTime(e.target.value))}
            placeholder="0:00"
          />
        </div>
        <div>
          <label>終了時間:</label>
          <input
            type="text"
            value={formatTime(endTime)}
            onChange={(e) => setEndTime(parseTime(e.target.value))}
            placeholder="0:00"
          />
        </div>
        <button onClick={handleConfirm} className="btn-primary">
          確定
        </button>
      </div>
    </div>
  );
}

