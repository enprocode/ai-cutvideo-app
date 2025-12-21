import React, { useEffect, useState } from 'react';
import { getGeminiRateLimitStats } from '@/renderer/services/gemini-api';
import { logger } from '@/renderer/utils/logger';

export default function RateLimitIndicator() {
  const [stats, setStats] = useState<any>(null);
  const [isExpanded, setIsExpanded] = useState(false);

  useEffect(() => {
    const updateStats = async () => {
      try {
        const currentStats = await getGeminiRateLimitStats();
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

  const getStatusColor = (percentage: number) => {
    if (percentage >= 90) return '#ef4444'; // red
    if (percentage >= 70) return '#f59e0b'; // amber
    if (percentage >= 50) return '#eab308'; // yellow
    return '#10b981'; // green
  };

  const getStatusText = (percentage: number) => {
    if (percentage >= 90) return '危険';
    if (percentage >= 70) return '注意';
    if (percentage >= 50) return '正常';
    return '良好';
  };

  return (
    <div 
      className={`api-status-panel ${isExpanded ? 'expanded' : ''}`}
      onClick={() => setIsExpanded(!isExpanded)}
    >
      <div className="api-status-header">
        <div className="api-status-icon">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/>
          </svg>
        </div>
        <div className="api-status-title">
          <span className="api-status-label">Gemini API</span>
          <span className="api-status-badge" style={{ 
            backgroundColor: getStatusColor(Math.max(minutePercentage, dayPercentage))
          }}>
            {getStatusText(Math.max(minutePercentage, dayPercentage))}
          </span>
        </div>
        <div className="api-status-toggle">
          <svg 
            width="16" 
            height="16" 
            viewBox="0 0 24 24" 
            fill="none" 
            stroke="currentColor" 
            strokeWidth="2"
            style={{ transform: isExpanded ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.3s' }}
          >
            <path d="M6 9l6 6 6-6"/>
          </svg>
        </div>
      </div>

      {isExpanded && (
        <div className="api-status-content">
          <div className="api-status-item">
            <div className="api-status-item-header">
              <span className="api-status-item-label">1分あたり</span>
              <span className="api-status-item-value">
                {stats.requestsThisMinute} / {stats.maxPerMinute}
              </span>
            </div>
            <div className="api-status-progress">
              <div 
                className="api-status-progress-bar"
                style={{
                  width: `${Math.min(minutePercentage, 100)}%`,
                  backgroundColor: getStatusColor(minutePercentage)
                }}
              />
            </div>
            <div className="api-status-item-footer">
              <span className="api-status-percentage">{Math.round(minutePercentage)}%</span>
              <span className="api-status-remaining">残り: {stats.maxPerMinute - stats.requestsThisMinute}</span>
            </div>
          </div>

          <div className="api-status-item">
            <div className="api-status-item-header">
              <span className="api-status-item-label">今日</span>
              <span className="api-status-item-value">
                {stats.requestsToday} / {stats.maxPerDay}
              </span>
            </div>
            <div className="api-status-progress">
              <div 
                className="api-status-progress-bar"
                style={{
                  width: `${Math.min(dayPercentage, 100)}%`,
                  backgroundColor: getStatusColor(dayPercentage)
                }}
              />
            </div>
            <div className="api-status-item-footer">
              <span className="api-status-percentage">{Math.round(dayPercentage)}%</span>
              <span className="api-status-remaining">残り: {stats.remainingToday}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

