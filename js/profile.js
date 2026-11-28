/**
 * profile.js - the profile page (own profile or another user's).
 * Data comes from GET /api/profile, which reads the users, posts, likes,
 * comments and follows tables in SQLite.
 */
const ProfileState = { session: null, data: null };

document.addEventListener('DOMContentLoaded', async () => {
  let session;
  try {
    session = await AuthKit.requireSession();
  } catch (_) {
    return;
  }

  ProfileState.session = session;
  const requested = new URLSearchParams(window.location.search).get('u') || session.user.username;

  UI.shell({
    active: 'profile',
    title: 'Profile',
    subtitle: 'Your public profile and posts',
    user: session.user,
    weights: session.weights
  });

  wireEditForm();
  wireActions();
  await loadProfile(requested);

  document.getElementById('edit-bio').addEventListener('input', (event) => {
    document.getElementById('bio-count').textContent = event.target.value.length;
  });
});

/* ------------------------------- loading ------------------------------- */
async function loadProfile(username) {
  const hero = document.getElementById('profile-hero');
  try {
    const data = await API.get('/api/profile?username=' + encodeURIComponent(username));
    ProfileState.data = data;
    document.getElementById('edit-panel').hidden = true;
    renderProfile(data);
  } catch (error) {
    hero.insertAdjacentHTML('beforeend', UI.emptyState('users', 'Profile not found', AuthKit.friendly(error)));
    document.getElementById('profile-name').textContent = 'Profile unavailable';
    document.getElementById('profile-posts').innerHTML = '';
    document.querySelectorAll('#profile-hero .skeleton').forEach((el) => el.remove());
    UI.toast(AuthKit.friendly(error), 'error');
  }
}

/* ------------------------------- render -------------------------------- */
function renderProfile(data) {
  const user = data.user;
  const stats = data.stats;

  document.title = `${user.full_name} (@${user.username}) · RankedFeed Studio`;
  document.getElementById('profile-avatar').innerHTML = UI.avatar(user, 'xl');
  document.getElementById('profile-name').textContent = user.full_name;
  document.getElementById('profile-username').textContent = `@${user.username}`;

  const bio = document.getElementById('profile-bio');
  bio.textContent = user.bio || (data.isMe ? 'No bio yet — add one with “Edit profile”.' : 'This user has not written a bio yet.');

  document.getElementById('profile-stats').innerHTML = [
    ['Posts', stats.posts],
    ['Followers', stats.followers],
    ['Following', stats.following],
    ['Likes received', stats.likesReceived]
  ].map(([label, value]) => `<div><b>${UI.compact(value)}</b><span>${label}</span></div>`).join('');

  document.getElementById('profile-actions').innerHTML = data.isMe
    ? `<a class="btn btn-outline btn-sm" href="feed.html">Open feed</a>
       <button class="btn btn-primary btn-sm" type="button" id="edit-profile-btn">Edit profile</button>`
    : `<button class="btn ${data.isFollowing ? 'btn-outline' : 'btn-primary'} btn-sm" type="button" id="follow-btn">
         ${data.isFollowing ? 'Unfollow' : 'Follow'}
       </button>`;

  const editButton = document.getElementById('edit-profile-btn');
  if (editButton) editButton.addEventListener('click', openEditPanel);

  const followButton = document.getElementById('follow-btn');
  if (followButton) followButton.addEventListener('click', toggleFollow);

  document.getElementById('posts-title').textContent = data.isMe ? 'Your posts' : `Posts by ${user.full_name}`;
  document.getElementById('profile-post-count').textContent = `${data.posts.length} post${data.posts.length === 1 ? '' : 's'}`;
  renderPosts(data.posts);
}

function renderPosts(posts) {
  const target = document.getElementById('profile-posts');
  if (!posts.length) {
    target.innerHTML = UI.emptyState(
      'edit',
      'No posts yet',
      ProfileState.data && ProfileState.data.isMe
        ? 'Share your first post on the feed page and it will appear here.'
        : 'This user has not posted anything yet.'
    );
    return;
  }

  target.innerHTML = posts.map((post) => `
    <article class="post">
      <div class="spread" style="gap:10px">
        <span class="tiny muted">${UI.timeAgo(post.created_at)}</span>
        <span class="badge" title="Final recommendation score with your saved weights">score ${post.score.finalScore.toFixed(1)}</span>
      </div>
      <p class="post-body" style="margin-top:8px">${UI.escapeHtml(post.content)}</p>
      ${post.image_url ? `<div class="post-image"><img src="${UI.escapeHtml(post.image_url)}" alt="Image attached to this post" loading="lazy"></div>` : ''}
      <div class="post-stats">
        <span>${UI.plural(post.likesCount, 'like')}</span>
        <span>${UI.plural(post.commentsCount, 'comment')}</span>
        <span>${UI.plural(post.sharesCount, 'share')}</span>
        ${post.isSample ? '<span class="badge badge-sample">Sample data</span>' : ''}
      </div>
    </article>`).join('');
}

/* ------------------------------- actions ------------------------------- */
function wireActions() {
  document.getElementById('profile-posts').addEventListener('error', (event) => {
    if (event.target.tagName === 'IMG') {
      const wrapper = event.target.closest('.post-image');
      if (wrapper) wrapper.remove();
    }
  }, true);
}

function openEditPanel() {
  const data = ProfileState.data;
  const panel = document.getElementById('edit-panel');
  if (!data) return;

  document.getElementById('edit-name').value = data.user.full_name;
  document.getElementById('edit-username').value = data.user.username;
  document.getElementById('edit-image').value = data.user.profile_image || '';
  document.getElementById('edit-bio').value = data.user.bio || '';
  document.getElementById('bio-count').textContent = (data.user.bio || '').length;

  clearFieldErrors();
  panel.hidden = false;
  panel.scrollIntoView({ behavior: 'smooth', block: 'center' });
  document.getElementById('edit-name').focus();
}

function wireEditForm() {
  const form = document.getElementById('edit-form');
  const panel = document.getElementById('edit-panel');
  const submit = document.getElementById('save-profile');

  document.getElementById('cancel-edit').addEventListener('click', () => {
    panel.hidden = true;
    clearFieldErrors();
  });

  // Clear any old error message as soon as the user starts fixing the field.
  form.addEventListener('input', clearFieldErrors);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearFieldErrors();

    const payload = {
      full_name: form.full_name.value.trim(),
      username: form.username.value.trim(),
      bio: form.bio.value.trim(),
      profile_image: form.profile_image.value.trim()
    };

    if (payload.full_name.length < 2) return showFieldError('full_name', 'Please enter your full name.');
    if (!/^[A-Za-z0-9._]{3,24}$/.test(payload.username)) {
      return showFieldError('username', 'Use 3–24 letters, numbers, dots or underscores.');
    }

    submit.disabled = true;
    submit.innerHTML = '<span class="spinner"></span> Saving…';
    try {
      const result = await API.patch('/api/me', payload);

      ProfileState.session.user = result.user;
      ProfileState.data.user = result.user;
      ProfileState.data.isMe = true;

      // Refresh the shared shell so the new name and avatar show immediately.
      UI.shell({
        active: 'profile',
        title: 'Profile',
        subtitle: 'Your public profile and posts',
        user: result.user,
        weights: ProfileState.session.weights
      });
      wireActions();

      document.getElementById('edit-panel').hidden = true;
      renderProfile(ProfileState.data);

      if (result.user.username !== new URLSearchParams(window.location.search).get('u')) {
        window.history.replaceState({}, '', 'profile.html?u=' + encodeURIComponent(result.user.username));
      }
      UI.toast('Profile updated.', 'success');
    } catch (error) {
      if (error.code === 'username_taken') {
        showFieldError('username', 'That username is already taken.');
      } else {
        UI.toast(AuthKit.friendly(error), 'error');
      }
    } finally {
      submit.disabled = false;
      submit.textContent = 'Save changes';
    }
  });
}

async function toggleFollow() {
  const data = ProfileState.data;
  const button = document.getElementById('follow-btn');
  if (!data || !button) return;

  button.disabled = true;
  try {
    if (data.isFollowing) {
      await API.del(`/api/users/${encodeURIComponent(data.user.uid)}/follow`);
    } else {
      await API.post(`/api/users/${encodeURIComponent(data.user.uid)}/follow`);
    }
    await loadProfile(data.user.username);
    UI.toast(data.isFollowing ? 'Unfollowed.' : 'Followed. Their posts will rank higher for you.', 'success');
  } catch (error) {
    UI.toast(AuthKit.friendly(error), 'error');
  } finally {
    const freshButton = document.getElementById('follow-btn');
    if (freshButton) freshButton.disabled = false;
  }
}

/* ------------------------------- helpers ------------------------------- */
function showFieldError(name, message) {
  const target = document.querySelector(`[data-error-for="${name}"]`);
  if (target) target.textContent = message;
}

function clearFieldErrors() {
  document.querySelectorAll('[data-error-for]').forEach((el) => { el.textContent = ''; });
}
