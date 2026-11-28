import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import RankingChart from './RankingChart.jsx';

/**
 * AlgorithmStudio - the interactive heart of the project (React component).
 *
 * It receives the posts (already carrying their raw signals) and the saved
 * weights from js/algorithm.js, then:
 *   - keeps the three weights adding up to 100% automatically,
 *   - recalculates every post's score with js/ranking-core.js on each change,
 *   - shows the full breakdown, a score chart and the three orderings,
 *   - saves the weights to SQLite (debounced) so they return next visit.
 */

const KEYS = ['recency', 'engagement', 'affinity'];
const LABELS = { recency: 'Recency', engagement: 'Engagement', affinity: 'Affinity' };
const HINTS = {
  recency: 'Newer posts score higher. R = 100 × 2^(−t / 24h)',
  engagement: 'Likes + 2 × comments + 3 × shares, log-normalised to 0–100',
  affinity: 'Your follows, likes, comments and saves on this author'
};
const PRESETS = [
  { key: 'chronological', label: 'Chronological', weights: { recency: 100, engagement: 0, affinity: 0 } },
  { key: 'popularity', label: 'Popularity Based', weights: { recency: 0, engagement: 100, affinity: 0 } },
  { key: 'personalized', label: 'Personalized', weights: { recency: 40, engagement: 35, affinity: 25 } }
];
const DEFAULT_WEIGHTS = { recency: 40, engagement: 35, affinity: 25 };
const HALF_LIFE_HOURS = 24;

/** "1 like" / "3 likes", kept local so the component has no global dependency. */
function plural(count, word) {
  const n = Number(count) || 0;
  return n + ' ' + (n === 1 ? word : word + 's');
}

/** Move one slider and spread the remaining weight across the other two. */
function rebalance(current, key, rawValue) {
  const value = Math.max(0, Math.min(100, Math.round(rawValue)));
  const others = KEYS.filter((k) => k !== key);
  const remaining = 100 - value;
  const otherTotal = others.reduce((sum, k) => sum + current[k], 0);

  const next = { ...current, [key]: value };

  if (otherTotal === 0) {
    // Both other sliders were on 0: split the rest evenly.
    const each = Math.floor(remaining / others.length);
    others.forEach((otherKey, index) => {
      next[otherKey] = index === 0 ? remaining - each * (others.length - 1) : each;
    });
  } else {
    let assigned = 0;
    others.forEach((otherKey, index) => {
      if (index === others.length - 1) {
        next[otherKey] = remaining - assigned;
      } else {
        next[otherKey] = Math.round((current[otherKey] / otherTotal) * remaining);
        assigned += next[otherKey];
      }
    });
  }
  return next;
}

function sum(values) {
  return KEYS.reduce((total, key) => total + values[key], 0);
}

export default function AlgorithmStudio({ posts, initialWeights, onSaveWeights }) {
  const core = window.RankingCore;
  const [weights, setWeights] = useState(() => (initialWeights ? { ...initialWeights } : { ...DEFAULT_WEIGHTS }));
  const [saveState, setSaveState] = useState('saved');
  const [savedAt, setSavedAt] = useState(null);
  const firstRun = useRef(true);

  const list = posts || [];
  const ranked = useMemo(() => core.rankPosts(list, weights), [list, weights]);
  const comparison = useMemo(() => core.compareOrders(list, weights), [list, weights]);
  const maxPoints = useMemo(() => core.maxEngagementPoints(list), [list]);

  /* Save the weights to SQLite shortly after the user stops dragging. */
  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      return undefined;
    }
    if (!onSaveWeights) return undefined;

    setSaveState('saving');
    const timer = setTimeout(async () => {
      try {
        await onSaveWeights(weights);
        setSaveState('saved');
        setSavedAt(new Date());
      } catch (error) {
        setSaveState('error');
      }
    }, 650);
    return () => clearTimeout(timer);
  }, [weights, onSaveWeights]);

  const activePreset = PRESETS.find((preset) => KEYS.every((key) => preset.weights[key] === Math.round(weights[key])));

  const changeWeight = (key, value) => setWeights((current) => rebalance(current, key, value));

  const rankMaps = useMemo(() => {
    const maps = {};
    ['chronological', 'engagement', 'personalized'].forEach((name) => {
      maps[name] = {};
      comparison[name].forEach((entry) => { maps[name][entry.id] = entry.rank; });
    });
    return maps;
  }, [comparison]);

  const movedCount = useMemo(() => {
    return ranked.filter((post) => rankMaps.personalized[post.id] !== rankMaps.chronological[post.id]).length;
  }, [ranked, rankMaps]);

  if (!list.length) {
    return (
      <div className="empty">
        <b>No posts to rank yet</b>
        <span className="tiny">Create a post on the feed page, then come back and move the sliders.</span>
      </div>
    );
  }

  return (
    <div className="studio-shell">
      <div className="studio-grid">
        {/* ------------------------------ controls ------------------------------ */}
        <div className="studio-controls">
          <section className="card">
            <div className="card-head">
              <div>
                <h2>Ranking weights</h2>
                <p>Drag one slider; the other two rebalance so the total stays 100%.</p>
              </div>
            </div>

            <div className="weight-card">
              {KEYS.map((key) => (
                <div className="weight-block" key={key}>
                  <div className="weight-head">
                    <span className="label"><i className={`weight-dot ${key}`} />{LABELS[key]}</span>
                    <span className="weight-value">{Math.round(weights[key])}%</span>
                  </div>
                  <input
                    className={`slider slider-${key}`}
                    type="range"
                    min="0"
                    max="100"
                    step="1"
                    value={Math.round(weights[key])}
                    aria-label={`${LABELS[key]} weight`}
                    onChange={(event) => changeWeight(key, Number(event.target.value))}
                    style={{
                      background: `linear-gradient(90deg, #6366f1 0%, #8b5cf6 ${Math.round(weights[key])}%, #e9ecf7 ${Math.round(weights[key])}%, #e9ecf7 100%)`
                    }}
                  />
                  <span className="weight-hint">{HINTS[key]}</span>
                </div>
              ))}

              <div className="total-bar">
                <span>Total weight</span>
                <b>{Math.round(sum(weights))}%</b>
              </div>

              <div className="preset-row">
                {PRESETS.map((preset) => (
                  <button
                    key={preset.key}
                    type="button"
                    className={`preset-btn ${activePreset && activePreset.key === preset.key ? 'active' : ''}`}
                    onClick={() => setWeights({ ...preset.weights })}
                  >
                    {preset.label}
                  </button>
                ))}
                <button type="button" className="preset-btn" onClick={() => setWeights({ ...DEFAULT_WEIGHTS })}>Reset</button>
              </div>

              <div className={`save-state ${saveState}`}>
                {saveState === 'saving' && 'Saving your weights…'}
                {saveState === 'saved' && (savedAt ? `Saved to your account at ${savedAt.toLocaleTimeString()}` : 'Current weights loaded from your account')}
                {saveState === 'error' && 'Could not save — check that the server is running'}
                {saveState === 'idle' && ''}
              </div>
            </div>
          </section>

          <section className="card">
            <div className="card-head">
              <h2>The formula</h2>
            </div>
            <div className="formula-box">
              <code>score = R×<span className="k">{(weights.recency / 100).toFixed(2)}</span> + E×<span className="k">{(weights.engagement / 100).toFixed(2)}</span> + A×<span className="k">{(weights.affinity / 100).toFixed(2)}</span></code><br />
              <code>R = 100 × 2^(−t/{HALF_LIFE_HOURS}h)</code><br />
              <code>E = 100 × log(1+p) / log(1+{maxPoints.toFixed(0)})</code><br />
              <code>p = likes + 2×comments + 3×shares</code>
            </div>
            <p className="tiny muted" style={{ marginTop: 10 }}>
              Every post in this feed is scored with the same formula. Engagement is normalised
              against the most engaging post in the feed ({maxPoints} points).
            </p>
          </section>
        </div>

        {/* ------------------------------ results ------------------------------ */}
        <div className="stack">
          <section className="card">
            <div className="card-head">
              <div>
                <h2>Final recommendation score</h2>
                <p>One bar per post, in the order the feed now uses.</p>
              </div>
              <span className="badge">{ranked.length} posts</span>
            </div>
            <RankingChart posts={ranked} title="Final recommendation scores" />
          </section>

          <section className="card">
            <div className="card-head">
              <div>
                <h2>Order comparison</h2>
                <p>{movedCount} of {ranked.length} posts sit in a different position than the plain “newest first” list.</p>
              </div>
            </div>
            <div className="cmp-chart">
              <div className="cmp-chart-head">
                <span>Post</span>
                <span>New</span>
                <span>Eng</span>
                <span>Rec</span>
              </div>
              {ranked.map((post) => {
                const row = {
                  chronological: rankMaps.chronological[post.id],
                  engagement: rankMaps.engagement[post.id],
                  personalized: rankMaps.personalized[post.id]
                };
                const best = Math.min(row.chronological, row.engagement, row.personalized);
                return (
                  <div className="cmp-chart-row" key={post.id}>
                    <span className="cmp-label" title={post.content}>@{post.author.username}</span>
                    <span className={`rankcell ${row.chronological === best ? 'best' : ''}`}>{row.chronological}</span>
                    <span className={`rankcell ${row.engagement === best ? 'best' : ''}`}>{row.engagement}</span>
                    <span className={`rankcell ${row.personalized === best ? 'best' : ''}`}>{row.personalized}</span>
                  </div>
                );
              })}
            </div>
            <p className="tiny muted" style={{ marginTop: 10 }}>
              <b>New</b> = newest post first · <b>Eng</b> = engagement only · <b>Rec</b> = your personalised score.
              The lowest (best) position in each row is highlighted.
            </p>
          </section>

          <div className="ranked-list">
            {ranked.map((post) => (
              <RankCard key={post.id} post={post} weights={weights} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/** One post with its complete score breakdown. */
function RankCard({ post, weights }) {
  const s = post.score;
  const affinity = s.affinityBreakdown;

  const affinityParts = [
    post.affinity.following ? `Follows the author: +${affinity.following}` : null,
    post.affinity.likedCount ? `Liked ${post.affinity.likedCount} earlier ${post.affinity.likedCount === 1 ? 'post' : 'posts'}: +${affinity.likes}` : null,
    post.affinity.commentedCount ? `Commented ${plural(post.affinity.commentedCount, 'time')}: +${affinity.comments}` : null,
    post.affinity.savedCount ? `Saved ${post.affinity.savedCount} earlier post(s): +${affinity.saves}` : null
  ].filter(Boolean);

  return (
    <article className="rank-card">
      <div className="rank-top">
        <span className="rank-num">{post.rank}</span>
        <div className="rank-main">
          <div className="who">
            <b>{post.author.full_name}</b>
            <span className="muted tiny">@{post.author.username}</span>
            {post.isSample && <span className="badge badge-sample">Sample data</span>}
            {post.viewer.following && <span className="badge badge-green">Following</span>}
            {post.isMine && <span className="badge badge-grey">You</span>}
          </div>
          <p className="snippet">{post.content}</p>
          <div className="rank-tags">
            <span className="badge badge-grey">{post.ageHours.toFixed(1)} h old</span>
            <span className="badge badge-grey">{plural(post.likesCount, 'like')} · {plural(post.commentsCount, 'comment')}</span>
            {post.viewer.liked && <span className="badge">Liked</span>}
            {post.viewer.saved && <span className="badge">Saved</span>}
          </div>
        </div>
        <div className="rank-score">
          <b>{s.finalScore.toFixed(1)}</b>
          <span>final score</span>
        </div>
      </div>

      <div className="breakdown">
        {KEYS.map((key) => {
          const score = key === 'recency' ? s.recencyScore : key === 'engagement' ? s.engagementScore : s.affinityScore;
          return (
            <div className={`bd ${key}`} key={key}>
              <div className="bd-head"><span>{LABELS[key]}</span><span>{Math.round(weights[key])}%</span></div>
              <div className="bd-score">{score.toFixed(1)}</div>
              <div className="bd-contrib">
                {Math.round(weights[key])}% × {score.toFixed(1)} = <b>{s.contributions[key].toFixed(1)}</b>
              </div>
              <div className="bd-bar"><i style={{ width: `${Math.max(1, Math.min(100, score))}%` }} /></div>
            </div>
          );
        })}
      </div>

      <details className="affinity-detail">
        <summary>How this affinity score was calculated</summary>
        <ul>
          {affinityParts.length ? affinityParts.map((part) => <li key={part}>{part}</li>) : <li>No earlier interaction with this author, and you do not follow them: 0 points.</li>}
          <li><b>Affinity total {s.affinityScore.toFixed(1)} / 100</b></li>
        </ul>
        <p style={{ marginTop: 8 }}>
          Post age {post.ageHours.toFixed(2)} h · engagement points {s.engagementPoints}
          {' '}({post.likesCount} likes + 2×{post.commentsCount} comments + 3×{post.sharesCount} shares)
        </p>
      </details>
    </article>
  );
}

/** Mount helper used by js/algorithm.js. */
export function mount(element, props) {
  if (!element) return null;
  const root = createRoot(element);
  root.render(<AlgorithmStudio {...props} />);
  return root;
}
