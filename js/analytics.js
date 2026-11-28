/**
 * analytics.js - all numbers on this page come from /api/analytics, which reads
 * the SQLite database directly. Nothing here is hardcoded.
 */
document.addEventListener('DOMContentLoaded', async () => {
  let session;
  try {
    session = await AuthKit.requireSession();
  } catch (_) {
    return;
  }

  UI.shell({
    active: 'analytics',
    title: 'Analytics',
    subtitle: 'Real numbers from the SQLite database',
    user: session.user,
    weights: session.weights
  });

  let data;
  try {
    data = await API.get('/api/analytics');
  } catch (error) {
    document.getElementById('analytics-stats').innerHTML = UI.emptyState('alert', 'Could not load analytics', AuthKit.friendly(error));
    UI.toast(AuthKit.friendly(error), 'error');
    return;
  }

  renderTotals(data.totals);
  renderPopular(data.popularPosts);
  renderEngagement(data.engagementPosts);
  renderDistribution(data.distribution, data.totals.posts);
  renderMyStats(data.stats);
  renderChart(data.topByScore);
  renderComparison(data.comparison);
  renderAffinity(data.myAffinity);

  document.getElementById('sample-note').textContent =
    `${data.samplePosts} of ${data.totals.posts} posts are labelled sample data created by database/seed.js. ` +
    'Everything else was created by real accounts through the feed.';

  /* ----------------------------- totals ----------------------------- */
  function renderTotals(totals) {
    const cards = [
      { label: 'Posts in the app', value: totals.posts, icon: 'edit', tone: '' },
      { label: 'Likes recorded', value: totals.likes, icon: 'heart', tone: 'violet' },
      { label: 'Comments recorded', value: totals.comments, icon: 'message', tone: 'blue' },
      { label: 'Follow relationships', value: totals.follows, icon: 'users', tone: 'green' }
    ];
    document.getElementById('analytics-stats').innerHTML = cards.map((card) => `
      <article class="stat-card">
        <span class="stat-icon ${card.tone}">
          <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">${statIcon(card.icon)}</svg>
        </span>
        <span class="stat-value">${UI.compact(card.value)}</span>
        <span class="stat-label">${card.label}</span>
      </article>`).join('');
  }

  function statIcon(name) {
    const icons = {
      edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
      heart: '<path d="M20.8 5.6a5.5 5.5 0 0 0-7.8 0L12 6.6l-1-1a5.5 5.5 0 1 0-7.8 7.8L12 22l8.8-8.6a5.5 5.5 0 0 0 0-7.8z"/>',
      message: '<path d="M21 11.5a7.5 7.5 0 0 1-7.5 7.5H8l-5 3V11.5A7.5 7.5 0 0 1 10.5 4h3A7.5 7.5 0 0 1 21 11.5z"/>',
      users: '<circle cx="9" cy="7" r="3.2"/><path d="M2.5 21c0-3.4 3-5.2 6.5-5.2s6.5 1.8 6.5 5.2"/><path d="M17 8.2a3 3 0 0 1 0 5.6M18 21c0-2.5-1-4-3-4.6"/>'
    };
    return icons[name] || icons.edit;
  }

  /* ------------------------- popular / engaged ---------------------- */
  function barList(targetId, posts, valueOf, caption) {
    const target = document.getElementById(targetId);
    if (!posts || !posts.length) {
      target.innerHTML = UI.emptyState('chart', 'Not enough data yet', 'Create posts and interact with them to fill this chart.');
      return;
    }
    const max = Math.max(...posts.map(valueOf), 1);
    target.innerHTML = `<div class="stack" style="gap:4px">${posts.map((post) => `
      <div class="bar-row">
        <div class="bar-label">
          <b>${UI.escapeHtml(post.content.slice(0, 64))}${post.content.length > 64 ? '…' : ''}</b>
          <span>@${UI.escapeHtml(post.author.username)} · ${UI.plural(post.likesCount, 'like')} · ${UI.plural(post.commentsCount, 'comment')}${caption ? ' · ' + caption(post) : ''}</span>
        </div>
        <div class="bar-value">${UI.compact(valueOf(post))}</div>
        <div class="bar-outer"><div class="bar-inner" style="width:${Math.max(2, (valueOf(post) / max) * 100)}%"></div></div>
      </div>`).join('')}</div>`;
  }

  function renderPopular(posts) {
    barList('popular-posts', posts, (post) => post.likesCount, (post) => `score ${post.score.toFixed(1)}`);
  }

  function renderEngagement(posts) {
    barList('engagement-posts', posts, (post) => post.points);
  }

  /* -------------------------- distribution -------------------------- */
  function renderDistribution(buckets, totalPosts) {
    const target = document.getElementById('distribution');
    const max = Math.max(...buckets.map((bucket) => bucket.count), 1);

    target.innerHTML = buckets.map((bucket) => {
      const height = Math.round((bucket.count / max) * 100);
      return `<div class="dist-col">
        <b>${bucket.count}</b>
        <div class="dist-bar" style="height:${Math.max(bucket.count ? 8 : 3, height)}px"></div>
        <small>${bucket.label}</small>
      </div>`;
    }).join('');

    const empty = buckets.every((bucket) => bucket.count === 0);
    document.getElementById('distribution-note').textContent = empty || !totalPosts
      ? 'No posts yet, so there is no distribution to show.'
      : 'Buckets are 20 points wide. A high concentration near 81–100 means your weights favour a few strong posts.';
  }

  /* ----------------------------- my stats --------------------------- */
  function renderMyStats(stats) {
    const rows = [
      ['Your posts', stats.posts],
      ['Likes received', stats.likesReceived],
      ['Comments received', stats.commentsReceived],
      ['Followers', stats.followers],
      ['Following', stats.following],
      ['Saved posts', stats.saved]
    ];
    document.getElementById('my-stats').innerHTML = rows.map(([label, value]) => `
      <div class="spread" style="font-size:.84rem">
        <span class="muted">${label}</span>
        <b class="numeric">${UI.compact(value)}</b>
      </div>`).join('<hr class="divider">');
  }

  /* ------------------------------ chart ----------------------------- */
  function renderChart(posts) {
    const target = document.getElementById('score-chart');
    if (!window.RankingChart || typeof window.RankingChart.mount !== 'function') {
      target.innerHTML = UI.emptyState('alert', 'Chart bundle missing', 'Run "npm run build" to generate js/ranking-chart.bundle.js.');
      return;
    }
    if (!posts || !posts.length) {
      target.innerHTML = UI.emptyState('chart', 'No posts to score', 'Add a post to see its score here.');
      return;
    }
    window.RankingChart.mount(target, { posts, title: 'Top posts by final recommendation score' });
  }

  /* --------------------------- comparison --------------------------- */
  function renderComparison(comparison) {
    const target = document.getElementById('comparison');
    if (!comparison || !comparison.chronological.length) {
      target.innerHTML = UI.emptyState('chart', 'Nothing to compare', 'Create a few posts first.');
      return;
    }

    const columns = [
      { key: 'chronological', title: 'Newest first' },
      { key: 'engagement', title: 'Engagement only' },
      { key: 'personalized', title: 'Personalised' }
    ];

    target.innerHTML = columns.map((column) => {
      const rows = comparison[column.key].slice(0, 8).map((entry) => `
        <div class="compare-item">
          <span class="compare-rank">${entry.rank}</span>
          <span class="cmp-label">${UI.escapeHtml(entry.label || 'Post #' + entry.id)}</span>
          <span class="cmp-score">${entry.finalScore !== undefined ? entry.finalScore.toFixed(1) : ''}</span>
        </div>`).join('');
      return `<div class="compare-col"><h4>${column.title}</h4>${rows}</div>`;
    }).join('');
  }

  /* ---------------------------- affinity ---------------------------- */
  function renderAffinity(list) {
    const target = document.getElementById('affinity-list');
    if (!list || !list.length) {
      target.innerHTML = UI.emptyState('users', 'No interactions yet', 'Like, comment on or save a post to build affinity.');
      return;
    }
    target.innerHTML = list.map((row) => `
      <div class="spread" style="font-size:.84rem">
        <span>@${UI.escapeHtml(row.username)}</span>
        <span class="badge badge-grey">${row.interactions} interaction${row.interactions === 1 ? '' : 's'}</span>
      </div>`).join('<hr class="divider">');
  }
});
