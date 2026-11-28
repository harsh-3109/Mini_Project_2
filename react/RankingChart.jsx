import React, { useId } from 'react';
import { createRoot } from 'react-dom/client';

/**
 * RankingChart - a small dependency-free SVG bar chart.
 *
 * Used by the Algorithm Studio (final recommendation score of every post) and
 * by the Analytics page (top posts by score). Deliberately simple: label,
 * bar, value. No chart library, so the code can be explained line by line.
 */
export function RankingChart({ posts, title, maxItems }) {
  const gradientId = useId().replace(/[:]/g, '');
  const limit = maxItems || 10;

  const items = (posts || []).slice(0, limit).map((post) => {
    // Accept either a plain number (analytics) or a full post with a score object
    // (Algorithm Studio, where score = {recencyScore, engagementScore, ...}).
    let value = 0;
    if (post.value !== undefined) value = Number(post.value);
    else if (typeof post.score === 'number') value = post.score;
    else if (post.score && typeof post.score.finalScore === 'number') value = post.score.finalScore;

    const base = post.label || (post.author ? '@' + post.author.username : 'Post');
    return {
      label: post.rank ? '#' + post.rank + ' ' + base : base,
      value: Number.isFinite(value) ? value : 0
    };
  });

  if (!items.length) {
    return <p className="muted tiny" style={{ padding: '12px 0' }}>No posts to chart yet.</p>;
  }

  const rowHeight = 36;
  const width = 640;
  const labelWidth = 168;
  const valueWidth = 52;
  const trackWidth = width - labelWidth - valueWidth;
  const height = items.length * rowHeight + 6;
  const max = Math.max.apply(null, items.map((item) => item.value).concat([1]));

  return (
    <div className="chart-shell">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={title || 'Final recommendation scores'}>
        <defs>
          <linearGradient id={`bar-${gradientId}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#6366f1" />
            <stop offset="60%" stopColor="#8b5cf6" />
            <stop offset="100%" stopColor="#3b82f6" />
          </linearGradient>
        </defs>

        {items.map((item, index) => {
          const y = index * rowHeight + 8;
          const barWidth = Math.max(3, (item.value / max) * trackWidth);
          const label = item.label.length > 24 ? item.label.slice(0, 23) + '…' : item.label;
          return (
            <g key={`${item.label}-${index}`}>
              <text x="0" y={y + 15} fontSize="11.5" fill="#4a5470" fontWeight="500">{label}</text>
              <rect x={labelWidth} y={y + 3} width={trackWidth} height="16" rx="8" fill="#eef0f8" />
              <rect x={labelWidth} y={y + 3} width={barWidth} height="16" rx="8" fill={`url(#bar-${gradientId})`} />
              <text x={width - 2} y={y + 16} fontSize="11.5" textAnchor="end" fill="#4f46e5" fontWeight="700">
                {item.value.toFixed(1)}
              </text>
            </g>
          );
        })}
      </svg>
      <div className="chart-legend">
        <span><i style={{ background: 'linear-gradient(90deg,#6366f1,#3b82f6)' }} />Final recommendation score (0–100)</span>
      </div>
    </div>
  );
}

/** Mount helper used by js/analytics.js (plain JavaScript page). */
export function mount(element, props) {
  if (!element) return null;
  const root = createRoot(element);
  root.render(<RankingChart {...props} />);
  return root;
}

export default RankingChart;
