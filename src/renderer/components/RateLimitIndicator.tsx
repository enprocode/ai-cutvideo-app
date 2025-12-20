import React, { useEffect, useState } from 'react';
import { getGeminiRateLimitStats } from '@/renderer/services/gemini-api';
import { logger } from '@/renderer/utils/logger';

export default function RateLimitIndicator() {
  const [stats, setStats] = useState<any>(null);

  useEffect(() => {
    const updateStats = () => {
      try {
        const currentStats = getGeminiRateLimitStats();
        setStats(currentStats);
      } catch (error) {
        logger.error('Failed to get rate limit stats:', error);
      }
    };

    updateStats();
    const interval = setInterval(updateStats, 1000); // 1秒ごとに更新

    return () => clearInterval(interval);
  }, []);

  if (!stats) return null;

  const minutePercentage = (stats.requestsThisMinute / stats.maxPerMinute) * 100;
  const dayPercentage = (stats.requestsToday / stats.maxPerDay) * 100;

  return (
    <div className="rate-limit-indicator">
      <h3>Gemini API使用状況</h3>
      
      <div className="limit-bar">
        <div className="limit-label">
          <span>1分あたり: {stats.requestsThisMinute} / {stats.maxPerMinute}</span>
        </div>
        <div className="progress-bar">
          <div
            className="progress-fill"
            style={{
              width: `${Math.min(minutePercentage, 100)}%`,
              backgroundColor: minutePercentage > 80 ? '#ff4444' : minutePercentage > 60 ? '#ffaa00' : '#4CAF50'
            }}
          />
        </div>
      </div>

      <div className="limit-bar">
        <div className="limit-label">
          <span>今日: {stats.requestsToday} / {stats.maxPerDay} (残り: {stats.remainingToday})</span>
        </div>
        <div className="progress-bar">
          <div
            className="progress-fill"
            style={{
              width: `${Math.min(dayPercentage, 100)}%`,
              backgroundColor: dayPercentage > 80 ? '#ff4444' : dayPercentage > 60 ? '#ffaa00' : '#4CAF50'
            }}
          />
        </div>
      </div>
    </div>
  );
}

