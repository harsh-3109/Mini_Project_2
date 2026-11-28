/**
 * dashboard.js - loads the dashboard straight from SQLite through /api/dashboard.
 * Nothing on this page is hardcoded: every number comes from the database.
 */
document.addEventListener('DOMContentLoaded', async () => {
  let session;
  try {
    session = await AuthKit.requireSession();
  } catch (_) {
    return; // requireSession already redirects when there is no valid session
  }

  UI.shell({
    active: 'dashboard',
    title: 'Dashboard',
    subtitle: 'Your activity at a glance',
    user: session.user,
    weights: session.weights
  });

  const welcomeTitle = document.getElementById('welcome-title');
  const welcomeSubtitle = document.getElementById('welcome-subtitle');
  const firstName = (session.user.full_name || 'there').split(' ')[0];
  welcomeTitle.textContent = `Welcome back, ${firstName}`;
  welcomeSubtitle.textContent = new Date().toLocaleDateString(undefined, {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
  });

  let data;
  try {
    data = await API.get('/api/dashboard');
  } catch (error) {
    document.getElementById('dash-stats').innerHTML = UI.emptyState('alert', 'Could not load the dashboard', AuthKit.friendly(error));
    UI.toast(AuthKit.friendly(error), 'error');
    return;
  }

  renderStats(data.stats);
  renderWeights(data.weights);
  renderPosts('recent-posts', data.recentPosts, 'You have not posted yet', 'Write your first post from the feed page.');
  renderPosts('top-picks', data.topRecommended, 'No posts yet', 'Create a post to start the ranking.');
  renderSuggested(data.suggestedPeople);

  const savedBadge = document.getElementById('saved-count');
  if (savedBadge) savedBadge.textContent = data.savedCount;

  /* ---------------------------- renderers ---------------------------- */
  function renderStats(stats) {
    const cards = [
      { label: 'Your posts', value: stats.posts, icon: 'edit', tone: '' },
      { label: 'Likes received', value: stats.likesReceived, icon: 'heart', tone: 'violet' },
      { label: 'Comments received', value: stats.commentsReceived, icon: 'message', tone: 'blue' },
      { label: 'Following', value: stats.following, icon: 'users', tone: 'green' },
      { label: 'Followers', value: stats.followers, icon: 'trend', tone: 'amber' }
    ];
    document.getElementById('dash-stats').innerHTML = cards.map((card) => `
      <article class="stat-card">
        <span class="stat-icon ${card.tone}">
          <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">${iconPath(card.icon)}</svg>
        </span>
        <span class="stat-value">${UI.compact(card.value)}</span>
        <span class="stat-label">${card.label}</span>
      </article>`).join('');
  }

  function iconPath(name) {
    const icons = {
      edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
      heart: '<path d="M20.8 5.6a5.5 5.5 0 0 0-7.8 0L12 6.6l-1-1a5.5 5.5 0 1 0-7.8 7.8L12 22l8.8-8.6a5.5 5.5 0 0 0 0-7.8z"/>',
      message: '<path d="M21 11.5a7.5 7.5 0 0 1-7.5 7.5H8l-5 3V11.5A7.5 7.5 0 0 1 10.5 4h3A7.5 7.5 0 0 1 21 11.5z"/>',
      users: '<circle cx="9" cy="7" r="3.2"/><path d="M2.5 21c0-3.4 3-5.2 6.5-5.2s6.5 1.8 6.5 5.2"/><path d="M17 8.2a3 3 0 0 1 0 5.6M18 21c0-2.5-1-4-3-4.6"/>',
      trend: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>'
    };
    return icons[name] || icons.heart;
  }

  function renderWeights(weights) {
    const inline = document.getElementById('weights-inline');
    if (inline) {
      inline.textContent = `${Math.round(weights.recency)}% recency · ${Math.round(weights.engagement)}% engagement · ${Math.round(weights.affinity)}% affinity`;
    }
    document.getElementById('weights-mini').innerHTML = `
      ${weightRow('Recency', weights.recency, '')}
      ${weightRow('Engagement', weights.engagement, 'blue')}
      ${weightRow('Affinity', weights.affinity, 'violet')}`;
  }

  function weightRow(label, value, tone) {
    return `<div class="weight-mini-row">
      <span>${label}</span>
      <div class="weight-track"><div class="weight-fill ${tone}" style="width:${Math.max(2, value)}%"></div></div>
      <b class="numeric">${Math.round(value)}%</b>
    </div>`;
  }

  function renderPosts(targetId, posts, emptyTitle, emptyText) {
    const target = document.getElementById(targetId);
    if (!posts || !posts.length) {
      target.innerHTML = UI.emptyState('sparkles', emptyTitle, emptyText);
      return;
    }
    target.innerHTML = `<div class="dash-list">${posts.map((post) => `
      <article class="dash-item">
        ${UI.avatar(post.author, 'sm')}
        <div class="body">
          <p>${UI.escapeHtml(post.content)}</p>
          <div class="meta">
            <span>@${UI.escapeHtml(post.author.username)}</span>
            <span>${UI.timeAgo(post.created_at)}</span>
            <span>${UI.plural(post.likesCount, 'like')}</span>
            <span>${UI.plural(post.commentsCount, 'comment')}</span>
            ${post.isSample ? '<span class="badge badge-sample">Sample data</span>' : ''}
          </div>
        </div>
        <div class="score-pill" title="Final recommendation score">
          <b>${post.score.finalScore.toFixed(1)}</b>
          <span>score</span>
        </div>
      </article>`).join('')}</div>`;
  }

  function renderSuggested(people) {
    const target = document.getElementById('suggested-people');
    if (!people || !people.length) {
      target.innerHTML = UI.emptyState('users', 'You follow everyone already', 'Find more people on the feed page.');
      return;
    }
    target.innerHTML = people.map((person) => `
      <div class="spread">
        <div class="row" style="min-width:0">
          ${UI.avatar(person, 'sm')}
          <div style="min-width:0">
            <b style="font-size:.84rem;display:block">${UI.escapeHtml(person.full_name)}</b>
            <span class="tiny muted">@${UI.escapeHtml(person.username)} · ${person.posts} posts</span>
          </div>
        </div>
        <button class="btn btn-outline btn-sm" data-follow="${UI.escapeHtml(person.uid)}">Follow</button>
      </div>`).join('');

    target.querySelectorAll('[data-follow]').forEach((button) => {
      button.addEventListener('click', async () => {
        button.disabled = true;
        try {
          await API.post(`/api/users/${encodeURIComponent(button.dataset.follow)}/follow`);
          button.outerHTML = '<span class="badge badge-green">Following</span>';
          UI.toast('Now following. Their posts get an affinity boost.', 'success');
          const followingCard = document.querySelectorAll('.stat-value')[3];
          if (followingCard) followingCard.textContent = String(Number(followingCard.textContent) + 1);
        } catch (error) {
          button.disabled = false;
          UI.toast(AuthKit.friendly(error), 'error');
        }
      });
    });
  }
});
