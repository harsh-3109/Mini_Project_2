/**
 * feed.js - the social feed.
 *
 * Everything on this page talks to SQLite through /api/*. The ranking scores
 * come from js/ranking-core.js (the same file the server uses), which is why
 * the order can be recalculated in the browser without a page reload.
 */
const FeedState = {
  sort: 'recommended',
  weights: { recency: 40, engagement: 35, affinity: 25 },
  maxPoints: 0,
  posts: [],
  byId: new Map(),
  me: null,
  query: ''
};

document.addEventListener('DOMContentLoaded', async () => {
  let session;
  try {
    session = await AuthKit.requireSession();
  } catch (_) {
    return;
  }

  FeedState.me = session.user;
  FeedState.weights = session.weights;
  FeedState.query = new URLSearchParams(window.location.search).get('q') || '';

  UI.shell({
    active: 'feed',
    title: 'Feed',
    subtitle: 'Ranked by recency, engagement and affinity',
    user: session.user,
    weights: session.weights
  });

  document.getElementById('composer-avatar').innerHTML = UI.avatar(session.user, 'sm');
  renderWeights();
  wireComposer();
  wireTabs();
  wireFeedEvents();

  if (FeedState.query) {
    document.getElementById('search-note').hidden = false;
    document.getElementById('search-text').innerHTML =
      `Showing posts that match <b>“${UI.escapeHtml(FeedState.query)}”</b> — ranked with your weights.`;
  }

  await loadFeed();
});

/* ================================ data ================================ */
async function loadFeed() {
  const list = document.getElementById('feed-list');
  list.innerHTML = UI.skeletonCards(3);

  try {
    let data;
    if (FeedState.sort === 'saved') {
      data = await API.get('/api/saved');
    } else {
      const params = new URLSearchParams({ sort: FeedState.sort });
      if (FeedState.query) params.set('q', FeedState.query);
      data = await API.get('/api/feed?' + params.toString());
    }

    FeedState.posts = data.posts || [];
    FeedState.byId = new Map(FeedState.posts.map((post) => [post.id, post]));
    if (data.weights) FeedState.weights = data.weights;
    if (data.maxEngagementPoints) FeedState.maxPoints = data.maxEngagementPoints;
    renderWeights();
    renderFeed();
  } catch (error) {
    list.innerHTML = UI.emptyState('alert', 'The feed could not load', AuthKit.friendly(error));
    UI.toast(AuthKit.friendly(error), 'error');
  }
}

/* =============================== render =============================== */
function renderFeed() {
  const list = document.getElementById('feed-list');

  if (!FeedState.posts.length) {
    const messages = {
      recommended: ['feed', 'No posts to rank yet', 'Create the first post with the box above.'],
      chronological: ['clock', 'No posts yet', 'Create the first post with the box above.'],
      saved: ['bookmark', 'No saved posts', 'Tap “Save” on any post to keep it here.']
    };
    const [iconName, title, text] = messages[FeedState.sort] || messages.recommended;
    list.innerHTML = UI.emptyState(iconName, title, text);
    return;
  }

  list.innerHTML = FeedState.posts.map(postCard).join('');
}

function renderWeights() {
  const target = document.getElementById('feed-weights');
  if (!target) return;
  const weights = FeedState.weights;
  target.innerHTML = `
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

function postCard(post) {
  const score = post.score;
  const showRank = FeedState.sort === 'recommended';
  const authorUrl = `profile.html?u=${encodeURIComponent(post.author.username)}`;

  return `
  <article class="post" data-post-id="${post.id}">
    ${showRank ? `<span class="post-rank" data-rank-badge>#${post.rank} · ${score.finalScore.toFixed(1)} pts</span>` : ''}

    <header class="post-head">
      <a href="${authorUrl}" aria-label="Open the profile of ${UI.escapeHtml(post.author.full_name)}">${UI.avatar(post.author)}</a>
      <div class="post-author">
        <div class="name">
          <b><a href="${authorUrl}">${UI.escapeHtml(post.author.full_name)}</a></b>
          ${post.isSample ? '<span class="badge badge-sample">Sample data</span>' : ''}
          ${post.isMine ? '<span class="badge badge-grey">You</span>' : ''}
        </div>
        <div class="sub">
          <a href="${authorUrl}">@${UI.escapeHtml(post.author.username)}</a>
          <i class="dot"></i>
          <span title="${new Date(post.created_at).toLocaleString()}">${UI.timeAgo(post.created_at)}</span>
          ${post.isMine ? '' : `<button class="btn btn-ghost btn-sm" data-action="follow" data-author="${UI.escapeHtml(post.author.uid)}" style="padding:2px 9px;font-size:.72rem">${post.viewer.following ? 'Following' : 'Follow'}</button>`}
        </div>
      </div>
    </header>

    <p class="post-body" data-body>${UI.escapeHtml(post.content)}</p>

    ${post.image_url ? `<div class="post-image"><img src="${UI.escapeHtml(post.image_url)}" alt="Image attached to this post" loading="lazy"></div>` : ''}

    <div class="post-stats">
      <span data-likes-stat>${UI.plural(post.likesCount, 'like')}</span>
      <span data-comments-stat>${UI.plural(post.commentsCount, 'comment')}</span>
      <span>${UI.plural(post.sharesCount, 'share')}</span>
      <span class="badge" data-score-badge title="Final recommendation score">score ${score.finalScore.toFixed(1)}</span>
    </div>

    <div class="post-actions">
      <button class="action-btn ${post.viewer.liked ? 'liked' : ''}" data-action="like" aria-pressed="${post.viewer.liked}" aria-label="Like this post">
        ${UI.icon('heart')}<span class="label" data-like-label>${UI.compact(post.likesCount)}</span>
      </button>
      <button class="action-btn" data-action="comments" aria-label="Show comments">
        ${UI.icon('message')}<span class="label" data-comment-label>${UI.compact(post.commentsCount)}</span>
      </button>
      <button class="action-btn ${post.viewer.saved ? 'saved' : ''}" data-action="save" aria-pressed="${post.viewer.saved}" aria-label="Save this post">
        ${UI.icon('bookmark')}<span class="label" data-save-label>${post.viewer.saved ? 'Saved' : 'Save'}</span>
      </button>
      <button class="action-btn" data-action="why" aria-label="Explain this ranking">
        ${UI.icon('sparkles')}<span class="label">Why?</span>
      </button>
      <span class="action-spacer"></span>
      ${post.isMine ? `
        <button class="action-btn" data-action="edit" aria-label="Edit your post">${UI.icon('edit')}<span class="label">Edit</span></button>
        <button class="action-btn danger" data-action="delete" aria-label="Delete your post">${UI.icon('trash')}<span class="label">Delete</span></button>` : ''}
    </div>

    <div class="why" data-why>${whyContent(post)}</div>

    <div class="comments" data-comments>
      <div class="comment-list" data-comment-list><p class="tiny muted">Loading comments…</p></div>
      <form class="comment-form" data-comment-form>
        <input class="input" name="text" maxlength="500" placeholder="Add a comment…" autocomplete="off" aria-label="Write a comment">
        <button class="btn btn-primary btn-sm" type="submit">Send</button>
      </form>
    </div>

    <form class="edit-form" data-edit-form hidden style="margin-top:12px">
      <label class="sr-only" for="edit-${post.id}">Edit post text</label>
      <textarea class="textarea" id="edit-${post.id}" name="content" maxlength="1000">${UI.escapeHtml(post.content)}</textarea>
      <div class="row" style="justify-content:flex-end;margin-top:8px">
        <button type="button" class="btn btn-ghost btn-sm" data-action="cancel-edit">Cancel</button>
        <button class="btn btn-primary btn-sm" type="submit">Save changes</button>
      </div>
    </form>
  </article>`;
}

/** The score breakdown shown by the “Why?” button. */
function whyContent(post) {
  const s = post.score;
  const w = s.weights;
  return `
    <div class="why-title">Why this rank · final score ${s.finalScore.toFixed(2)} / 100</div>
    ${signalRow('Recency', 'recency', s.recencyScore, s.contributions.recency)}
    ${signalRow('Engagement', 'engagement', s.engagementScore, s.contributions.engagement)}
    ${signalRow('Affinity', 'affinity', s.affinityScore, s.contributions.affinity)}
    <div class="why-formula">
      (${s.recencyScore.toFixed(1)} × ${w.recency}%) + (${s.engagementScore.toFixed(1)} × ${w.engagement}%) + (${s.affinityScore.toFixed(1)} × ${w.affinity}%)
      = <b>${s.finalScore.toFixed(2)}</b><br>
      Post age ${post.ageHours.toFixed(1)} h · engagement points ${s.engagementPoints}
      p = ${UI.plural(post.likesCount, 'like')} + 2×${UI.plural(post.commentsCount, 'comment')} + 3×${UI.plural(post.sharesCount, 'share')}<br>
      ${affinityText(post)}
    </div>`;
}

function signalRow(label, kind, score, contribution) {
  return `<div class="signal-row">
    <span>${label}</span>
    <div class="signal-track"><div class="signal-fill ${kind}" style="width:${Math.max(1, Math.min(100, score))}%"></div></div>
    <span class="sig-value"><b>${score.toFixed(1)}</b> → ${contribution.toFixed(1)}</span>
  </div>`;
}

function affinityText(post) {
  const a = post.score.affinityBreakdown;
  const parts = [];
  if (post.affinity.following) parts.push('you follow this author (+40)');
  if (post.affinity.likedCount) parts.push(`${UI.plural(post.affinity.likedCount, 'post')} of theirs liked (+${a.likes})`);
  if (post.affinity.commentedCount) parts.push(`${UI.plural(post.affinity.commentedCount, 'comment')} (+${a.comments})`);
  if (post.affinity.savedCount) parts.push(`${UI.plural(post.affinity.savedCount, 'post')} of theirs saved (+${a.saves})`);
  return parts.length ? 'Affinity from: ' + parts.join(' · ') : 'Affinity: no earlier interaction with this author (0)';
}

/* ============================== events ============================== */
function wireFeedEvents() {
  const list = document.getElementById('feed-list');

  // Click actions (event delegation keeps working after re-renders)
  list.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const card = button.closest('[data-post-id]');
    if (!card) return;
    const post = FeedState.byId.get(Number(card.dataset.postId));
    if (!post) return;

    switch (button.dataset.action) {
      case 'like': return toggleLike(post, card, button);
      case 'save': return toggleSave(post, card, button);
      case 'follow': return toggleFollow(post, button.dataset.author);
      case 'comments': return toggleComments(post, card);
      case 'why': return card.querySelector('[data-why]').classList.toggle('open');
      case 'edit': return openEditor(card);
      case 'cancel-edit': return card.querySelector('[data-edit-form]').hidden = true;
      case 'delete': return deletePost(post, card);
      default: return;
    }
  });

  // Comment forms
  list.addEventListener('submit', async (event) => {
    const commentForm = event.target.closest('[data-comment-form]');
    if (commentForm) {
      event.preventDefault();
      const card = commentForm.closest('[data-post-id]');
      return submitComment(FeedState.byId.get(Number(card.dataset.postId)), card, commentForm);
    }

    const editForm = event.target.closest('[data-edit-form]');
    if (editForm) {
      event.preventDefault();
      const card = editForm.closest('[data-post-id]');
      return saveEdit(FeedState.byId.get(Number(card.dataset.postId)), card, editForm);
    }
  });

  // Hide broken images instead of showing a broken icon
  list.addEventListener('error', (event) => {
    if (event.target.tagName === 'IMG') {
      const wrapper = event.target.closest('.post-image');
      if (wrapper) wrapper.remove();
    }
  }, true);
}

function wireTabs() {
  document.querySelectorAll('#sort-tabs [data-sort]').forEach((button) => {
    button.addEventListener('click', async () => {
      if (button.classList.contains('active')) return;
      document.querySelectorAll('#sort-tabs [data-sort]').forEach((b) => b.classList.remove('active'));
      button.classList.add('active');
      FeedState.sort = button.dataset.sort;
      await loadFeed();
    });
  });
}

function wireComposer() {
  const form = document.getElementById('post-form');
  const content = document.getElementById('post-content');
  const imageInput = document.getElementById('post-image');
  const counter = document.getElementById('post-counter');
  const toggle = document.getElementById('toggle-image');
  const submit = document.getElementById('post-submit');

  toggle.addEventListener('click', () => {
    imageInput.hidden = !imageInput.hidden;
    if (!imageInput.hidden) imageInput.focus();
  });

  content.addEventListener('input', () => {
    const length = content.value.length;
    counter.textContent = `${length} / 1000`;
    counter.className = 'counter' + (length > 950 ? ' over' : length > 800 ? ' warn' : '');
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const text = content.value.trim();
    const image = imageInput.value.trim();

    if (!text) {
      UI.toast('Write something before posting.', 'error');
      content.focus();
      return;
    }
    if (image && !/^https?:\/\//i.test(image)) {
      UI.toast('The image URL must start with http:// or https://', 'error');
      return;
    }

    submit.disabled = true;
    submit.innerHTML = '<span class="spinner"></span> Posting…';
    try {
      const result = await API.post('/api/posts', { content: text, image_url: image || null });
      content.value = '';
      imageInput.value = '';
      imageInput.hidden = true;
      counter.textContent = '0 / 1000';
      counter.className = 'counter';

      const post = result.post;
      FeedState.posts.unshift(post);
      FeedState.byId.set(post.id, post);
      if (FeedState.sort === 'saved') {
        document.querySelector('#sort-tabs [data-sort="recommended"]').click();
      } else {
        reRankInPlace();
        renderFeed();
      }
      UI.toast('Post published.', 'success');
    } catch (error) {
      UI.toast(AuthKit.friendly(error), 'error');
    } finally {
      submit.disabled = false;
      submit.innerHTML = 'Post';
    }
  });
}

/* ============================ interactions ============================ */
async function toggleLike(post, card, button) {
  button.disabled = true;
  try {
    const result = post.viewer.liked
      ? await API.del(`/api/posts/${post.id}/like`)
      : await API.post(`/api/posts/${post.id}/like`);

    post.viewer.liked = !post.viewer.liked;
    post.likesCount = result.likesCount;
    post.affinity.likedCount = Math.max(0, post.affinity.likedCount + (post.viewer.liked ? 1 : -1));

    button.classList.toggle('liked', post.viewer.liked);
    button.setAttribute('aria-pressed', String(post.viewer.liked));
    const label = card.querySelector('[data-like-label]');
    if (label) label.textContent = UI.compact(post.likesCount);
    updateCardNumbers(post, card);
    reRankInPlace();
  } catch (error) {
    UI.toast(AuthKit.friendly(error), 'error');
  } finally {
    button.disabled = false;
  }
}

async function toggleSave(post, card, button) {
  button.disabled = true;
  try {
    if (post.viewer.saved) {
      await API.del(`/api/posts/${post.id}/save`);
    } else {
      await API.post(`/api/posts/${post.id}/save`);
    }
    post.viewer.saved = !post.viewer.saved;
    post.affinity.savedCount = Math.max(0, post.affinity.savedCount + (post.viewer.saved ? 1 : -1));

    button.classList.toggle('saved', post.viewer.saved);
    button.setAttribute('aria-pressed', String(post.viewer.saved));
    const label = card.querySelector('[data-save-label]');
    if (label) label.textContent = post.viewer.saved ? 'Saved' : 'Save';
    UI.toast(post.viewer.saved ? 'Saved to your bookmarks.' : 'Removed from saved posts.', 'success');
    updateCardNumbers(post, card);
    reRankInPlace();

    if (FeedState.sort === 'saved' && !post.viewer.saved) {
      card.remove();
      FeedState.posts = FeedState.posts.filter((p) => p.id !== post.id);
      if (!FeedState.posts.length) renderFeed();
    }
  } catch (error) {
    UI.toast(AuthKit.friendly(error), 'error');
  } finally {
    button.disabled = false;
  }
}

async function toggleFollow(post, authorUid) {
  const nowFollowing = !post.viewer.following;
  try {
    if (nowFollowing) {
      await API.post(`/api/users/${encodeURIComponent(authorUid)}/follow`);
    } else {
      await API.del(`/api/users/${encodeURIComponent(authorUid)}/follow`);
    }

    FeedState.posts
      .filter((p) => p.author.uid === authorUid)
      .forEach((p) => {
        p.viewer.following = nowFollowing;
        p.affinity.following = nowFollowing ? 1 : 0;
      });

    document.querySelectorAll(`[data-action="follow"][data-author="${CSS.escape(authorUid)}"]`).forEach((btn) => {
      btn.textContent = nowFollowing ? 'Following' : 'Follow';
    });

    FeedState.posts.forEach((p) => {
      const card = document.querySelector(`[data-post-id="${p.id}"]`);
      if (card) updateCardNumbers(p, card);
    });
    reRankInPlace();
    UI.toast(nowFollowing ? 'Followed. Affinity for this author went up.' : 'Unfollowed.', 'success');
  } catch (error) {
    UI.toast(AuthKit.friendly(error), 'error');
  }
}

async function toggleComments(post, card) {
  const box = card.querySelector('[data-comments]');
  const isOpen = box.classList.toggle('open');
  if (!isOpen) return;

  const list = box.querySelector('[data-comment-list]');
  if (post._commentsLoaded) return;

  try {
    const data = await API.get(`/api/posts/${post.id}/comments`);
    list.innerHTML = data.comments.length
      ? data.comments.map(commentHtml).join('')
      : '<p class="tiny muted">No comments yet. Start the conversation.</p>';
    post._commentsLoaded = true;
  } catch (error) {
    list.innerHTML = `<p class="tiny muted">${UI.escapeHtml(AuthKit.friendly(error))}</p>`;
  }
}

function commentHtml(comment) {
  return `<div class="comment">
    ${UI.avatar(comment.author, 'sm')}
    <div class="bubble">
      <b>${UI.escapeHtml(comment.author.full_name)} <span class="muted" style="font-weight:500">@${UI.escapeHtml(comment.author.username)}</span></b>
      <p>${UI.escapeHtml(comment.text)}</p>
    </div>
  </div>`;
}

async function submitComment(post, card, form) {
  const input = form.querySelector('input[name="text"]');
  const text = input.value.trim();
  if (!text) return;

  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    const result = await API.post(`/api/posts/${post.id}/comments`, { text });
    post.commentsCount = result.commentsCount;
    post.affinity.commentedCount += 1;
    input.value = '';

    const data = await API.get(`/api/posts/${post.id}/comments`);
    card.querySelector('[data-comment-list]').innerHTML =
      data.comments.length ? data.comments.map(commentHtml).join('') : '<p class="tiny muted">No comments yet.</p>';
    post._commentsLoaded = true;

    const label = card.querySelector('[data-comment-label]');
    if (label) label.textContent = UI.compact(post.commentsCount);
    updateCardNumbers(post, card);
    reRankInPlace();
    UI.toast('Comment added.', 'success');
  } catch (error) {
    UI.toast(AuthKit.friendly(error), 'error');
  } finally {
    button.disabled = false;
  }
}

function openEditor(card) {
  const form = card.querySelector('[data-edit-form]');
  form.hidden = !form.hidden;
  if (!form.hidden) {
    const textarea = form.querySelector('textarea');
    textarea.focus();
    textarea.setSelectionRange(textarea.value.length, textarea.value.length);
  }
}

async function saveEdit(post, card, form) {
  const text = form.querySelector('textarea').value.trim();
  if (!text) {
    UI.toast('A post cannot be empty.', 'error');
    return;
  }
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    const result = await API.patch(`/api/posts/${post.id}`, { content: text });
    post.content = result.post.content;
    card.querySelector('[data-body]').textContent = post.content;
    form.hidden = true;
    UI.toast('Post updated.', 'success');
  } catch (error) {
    UI.toast(AuthKit.friendly(error), 'error');
  } finally {
    button.disabled = false;
  }
}

async function deletePost(post, card) {
  const confirmed = await UI.confirmDialog({
    title: 'Delete this post?',
    message: 'The post, its likes and its comments will be removed from the database. This cannot be undone.',
    confirmLabel: 'Delete post',
    danger: true
  });
  if (!confirmed) return;

  try {
    await API.del(`/api/posts/${post.id}`);
    card.remove();
    FeedState.posts = FeedState.posts.filter((p) => p.id !== post.id);
    FeedState.byId.delete(post.id);
    UI.toast('Post deleted.', 'success');
    if (!FeedState.posts.length) renderFeed();
    else reRankInPlace();
  } catch (error) {
    UI.toast(AuthKit.friendly(error), 'error');
  }
}

/* ======================= live re-ranking helpers ====================== */
/**
 * Recalculate every post with the current weights and reorder the existing
 * cards in the DOM. Open comment sections stay open because no card is rebuilt.
 */
function reRankInPlace() {
  if (FeedState.sort !== 'recommended' || !FeedState.posts.length) return;

  // Use the database-wide ceiling so scores match the server's scoring, but let
  // a new like or comment raise it if it becomes the most engaging post.
  const maxPoints = Math.max(
    RankingCore.maxEngagementPoints(FeedState.posts),
    FeedState.maxPoints || 0
  );
  const scored = FeedState.posts.map((post) => {
    post.score = RankingCore.scorePost(post, FeedState.weights, maxPoints);
    return post;
  });

  scored.sort((a, b) => {
    if (b.score.finalScore !== a.score.finalScore) return b.score.finalScore - a.score.finalScore;
    return Date.parse(b.created_at) - Date.parse(a.created_at);
  });

  const list = document.getElementById('feed-list');
  scored.forEach((post, index) => {
    post.rank = index + 1;
    FeedState.byId.set(post.id, post);
    const card = list.querySelector(`[data-post-id="${post.id}"]`);
    if (!card) return;
    list.appendChild(card);
    const badge = card.querySelector('[data-rank-badge]');
    if (badge) badge.textContent = `#${post.rank} · ${post.score.finalScore.toFixed(1)} pts`;
    updateCardNumbers(post, card);
  });
  FeedState.posts = scored;
}

/** Refresh the score badge and the “Why?” panel of one card. */
function updateCardNumbers(post, card) {
  const badge = card.querySelector('[data-score-badge]');
  if (badge) badge.textContent = `score ${post.score.finalScore.toFixed(1)}`;

  const stats = card.querySelector('[data-likes-stat]');
  if (stats) stats.textContent = UI.plural(post.likesCount, 'like');
  const comments = card.querySelector('[data-comments-stat]');
  if (comments) comments.textContent = UI.plural(post.commentsCount, 'comment');

  // Refresh the breakdown even while collapsed, so it never shows stale numbers.
  const why = card.querySelector('[data-why]');
  if (why) why.innerHTML = whyContent(post);
}
