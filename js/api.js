/**
 * api.js - talks to the Node.js backend and holds small shared UI helpers.
 *
 * The token comes from js/auth.js (Firebase ID token or a demo session token).
 * The server decides who the user is from that token, so no uid is ever sent
 * from the browser.
 */
const API = (function () {
  let tokenProvider = async () => null;

  function setTokenProvider(provider) {
    tokenProvider = provider;
  }

  async function request(method, path, body) {
    const headers = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';

    const token = await tokenProvider();
    if (token) headers.Authorization = 'Bearer ' + token;

    let response;
    try {
      response = await fetch(path, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body)
      });
    } catch (_) {
      const error = new Error('Cannot reach the server. Is "npm start" running in the terminal?');
      error.status = 0;
      throw error;
    }

    const text = await response.text();
    let data = null;
    if (text) {
      try { data = JSON.parse(text); } catch (_) { data = null; }
    }

    if (!response.ok) {
      const error = new Error((data && data.error) || `Request failed (${response.status})`);
      error.status = response.status;
      error.code = data && data.code;
      throw error;
    }
    return data;
  }

  return {
    setTokenProvider,
    request,
    get: (path) => request('GET', path),
    post: (path, body) => request('POST', path, body === undefined ? {} : body),
    patch: (path, body) => request('PATCH', path, body === undefined ? {} : body),
    put: (path, body) => request('PUT', path, body === undefined ? {} : body),
    del: (path) => request('DELETE', path)
  };
})();

/**
 * UI - tiny helpers shared by all pages (icons, avatars, shell, toasts).
 * Kept in plain JavaScript so every page can use it without a build step.
 */
const UI = (function () {
  /* --------------------------- icons --------------------------- */
  const ICONS = {
    home: '<path d="M3 10.5 12 3l9 7.5V21a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
    feed: '<circle cx="12" cy="12" r="9"/><path d="M15.6 8.4l-2 5.2-5.2 2 2-5.2z"/>',
    sliders: '<path d="M4 7h6M14 7h6M4 17h10M18 17h2"/><circle cx="12" cy="7" r="2"/><circle cx="16" cy="17" r="2"/>',
    chart: '<path d="M3 20h18M6 20v-7M11 20V6M16 20v-10M21 20V9"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6 8-6s8 2 8 6"/>',
    heart: '<path d="M20.8 5.6a5.5 5.5 0 0 0-7.8 0L12 6.6l-1-1a5.5 5.5 0 1 0-7.8 7.8L12 22l8.8-8.6a5.5 5.5 0 0 0 0-7.8z"/>',
    message: '<path d="M21 11.5a7.5 7.5 0 0 1-7.5 7.5H8l-5 3V11.5A7.5 7.5 0 0 1 10.5 4h3A7.5 7.5 0 0 1 21 11.5z"/>',
    bookmark: '<path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v5M14 11v5"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.4-3.4"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5M21 12H9"/>',
    sparkles: '<path d="M12 3l1.7 4.6L18.5 9l-4.8 1.6L12 15l-1.7-4.4L5.5 9l4.8-1.4z"/><path d="M18 15l.8 2.2 2.2.8-2.2.7-.8 2.3-.8-2.3-2.2-.7 2.2-.8z"/>',
    users: '<circle cx="9" cy="7" r="3.2"/><path d="M2.5 21c0-3.4 3-5.2 6.5-5.2s6.5 1.8 6.5 5.2"/><path d="M17 8.2a3 3 0 0 1 0 5.6M18 21c0-2.5-1-4-3-4.6"/>',
    check: '<path d="M20 6L9 17l-5-5"/>',
    alert: '<circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16h.01"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9.5" r="1.6"/><path d="M21 16l-5-5-5.5 5.5L8 14l-5 4"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
    trend: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
    fire: '<path d="M12 22c4 0 7-2.8 7-6.5 0-4.5-5-6-4-11.5-4 1.5-6 5-6 8-1 0-2-1-2.5-2.5C5.5 12 5 13.5 5 15.5 5 19.2 8 22 12 22z"/>',
    save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M8 3v6h8M8 21v-6h8v6"/>'
  };

  function icon(name, className) {
    const path = ICONS[name] || ICONS.sparkles;
    return `<svg class="icon ${className || ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
  }

  /* ------------------------- formatting ------------------------ */
  function escapeHtml(value) {
    return String(value === undefined || value === null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function initials(name) {
    const parts = String(name || '?').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '?';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  const AVATAR_GRADIENTS = [
    'linear-gradient(135deg,#6366f1,#8b5cf6)',
    'linear-gradient(135deg,#0ea5e9,#2563eb)',
    'linear-gradient(135deg,#f59e0b,#ef4444)',
    'linear-gradient(135deg,#10b981,#0ea5e9)',
    'linear-gradient(135deg,#ec4899,#8b5cf6)',
    'linear-gradient(135deg,#14b8a6,#6366f1)'
  ];

  function avatarColor(seed) {
    let hash = 0;
    const text = String(seed || '');
    for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) % 9973;
    return AVATAR_GRADIENTS[hash % AVATAR_GRADIENTS.length];
  }

  /** HTML for an avatar: image when available, coloured initials otherwise. */
  function avatar(user, size) {
    const sizeClass = size === 'sm' ? 'avatar-sm' : size === 'lg' ? 'avatar-lg' : size === 'xl' ? 'avatar-xl' : '';
    const name = (user && (user.full_name || user.username)) || '?';
    const image = user && user.profile_image;
    if (image) {
      return `<span class="avatar ${sizeClass}"><img src="${escapeHtml(image)}" alt="${escapeHtml(name)}"></span>`;
    }
    return `<span class="avatar ${sizeClass}" style="background:${avatarColor(user && (user.username || name))}">${escapeHtml(initials(name))}</span>`;
  }

  function timeAgo(iso) {
    const time = Date.parse(iso);
    if (!isFinite(time)) return '';
    const seconds = Math.max(0, Math.floor((Date.now() - time) / 1000));
    if (seconds < 45) return 'just now';
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    if (days < 7) return `${days}d ago`;
    const weeks = Math.floor(days / 7);
    if (weeks < 5) return `${weeks}w ago`;
    return new Date(time).toLocaleDateString();
  }

  function compact(number) {
    const n = Number(number) || 0;
    if (n >= 1000000) return (n / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
    if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
    return String(n);
  }

  function pct(value) {
    return `${Math.round(Number(value) || 0)}%`;
  }

  /* --------------------------- toasts ------------------------- */
  function toast(message, type) {
    let host = document.getElementById('toast-host');
    if (!host) {
      host = document.createElement('div');
      host.id = 'toast-host';
      host.className = 'toast-host';
      document.body.appendChild(host);
    }
    const element = document.createElement('div');
    element.className = 'toast ' + (type || '');
    const iconName = type === 'error' ? 'alert' : type === 'success' ? 'check' : 'sparkles';
    element.innerHTML = `${icon(iconName)}<span>${escapeHtml(message)}</span>`;
    host.appendChild(element);
    setTimeout(() => {
      element.style.opacity = '0';
      element.style.transform = 'translateY(6px)';
      element.style.transition = 'all .25s ease';
      setTimeout(() => element.remove(), 260);
    }, type === 'error' ? 4200 : 3000);
  }

  /* ---------------------------- modal ------------------------- */
  function confirmDialog(options) {
    return new Promise((resolve) => {
      const backdrop = document.createElement('div');
      backdrop.className = 'modal-backdrop';
      backdrop.innerHTML = `
        <div class="modal" role="dialog" aria-modal="true">
          <h2>${escapeHtml(options.title || 'Are you sure?')}</h2>
          <p class="muted" style="font-size:.88rem">${escapeHtml(options.message || '')}</p>
          <div class="modal-actions">
            <button class="btn btn-ghost" data-choice="cancel">Cancel</button>
            <button class="btn ${options.danger ? 'btn-danger' : 'btn-primary'}" data-choice="ok">${escapeHtml(options.confirmLabel || 'Confirm')}</button>
          </div>
        </div>`;
      const close = (result) => {
        backdrop.remove();
        document.removeEventListener('keydown', onKey);
        resolve(result);
      };
      const onKey = (event) => { if (event.key === 'Escape') close(false); };
      backdrop.addEventListener('click', (event) => {
        const target = event.target.closest('[data-choice]');
        if (target) close(target.dataset.choice === 'ok');
        else if (event.target === backdrop) close(false);
      });
      document.addEventListener('keydown', onKey);
      document.body.appendChild(backdrop);
      const okButton = backdrop.querySelector('[data-choice="ok"]');
      if (okButton) okButton.focus();
    });
  }

  /* -------------------------- empty state --------------------- */
  function emptyState(iconName, title, text) {
    return `<div class="empty">${icon(iconName)}<b>${escapeHtml(title)}</b><span class="tiny">${escapeHtml(text || '')}</span></div>`;
  }

  /* ------------------------- app shell ------------------------ */
  const NAV = [
    { key: 'dashboard', href: 'dashboard.html', label: 'Dashboard', icon: 'home' },
    { key: 'feed', href: 'feed.html', label: 'Feed', icon: 'feed' },
    { key: 'studio', href: 'algorithm-studio.html', label: 'Algorithm Studio', icon: 'sliders' },
    { key: 'analytics', href: 'analytics.html', label: 'Analytics', icon: 'chart' },
    { key: 'profile', href: 'profile.html', label: 'Profile', icon: 'user' }
  ];

  function sidebarHtml(active, user, weights) {
    const links = NAV.map((item) => `
      <a class="nav-link ${item.key === active ? 'active' : ''}" href="${item.href}">
        ${icon(item.icon)}<span>${item.label}</span>
      </a>`).join('');

    const weightNote = weights ? `
      <div class="sidebar-note">
        <h4>Your ranking weights</h4>
        <p>Every post is scored with these three signals.</p>
        <div class="weight-line"><span>Recency</span><b>${pct(weights.recency)}</b></div>
        <div class="weight-line"><span>Engagement</span><b>${pct(weights.engagement)}</b></div>
        <div class="weight-line"><span>Affinity</span><b>${pct(weights.affinity)}</b></div>
      </div>` : '';

    return `
      <a class="brand" href="dashboard.html">
        <span class="brand-mark">R</span>
        <span class="brand-text"><b>RankedFeed</b><span>Studio</span></span>
      </a>
      <nav class="nav" aria-label="Main navigation">
        <span class="nav-label">Workspace</span>
        ${links}
      </nav>
      <div class="sidebar-footer">
        ${weightNote}
        <div class="sidebar-user">
          ${avatar(user, 'sm')}
          <div class="meta">
            <b>${escapeHtml(user.full_name)}</b>
            <span>@${escapeHtml(user.username)}</span>
          </div>
        </div>
        <button class="btn btn-ghost btn-sm" data-action="logout">${icon('logout', 'icon-sm')} Sign out</button>
      </div>`;
  }

  function topbarHtml(title, subtitle, user) {
    return `
      <div class="topbar-title">
        <strong>${escapeHtml(title)}</strong>
        <span>${escapeHtml(subtitle || '')}</span>
      </div>
      <form class="topbar-search" data-search-form role="search">
        ${icon('search', 'icon-sm')}
        <input type="search" name="q" placeholder="Search posts and people" aria-label="Search posts and people">
      </form>
      <div class="topbar-actions">
        <a class="btn btn-primary btn-sm hide-sm" href="algorithm-studio.html">${icon('sliders', 'icon-sm')} Tune algorithm</a>
        <a class="btn btn-ghost btn-round" href="profile.html" aria-label="Open profile">${avatar(user, 'sm')}</a>
      </div>`;
  }

  function mobileNavHtml(active) {
    return NAV.map((item) => `
      <a class="${item.key === active ? 'active' : ''}" href="${item.href}">
        ${icon(item.icon)}<span>${item.label.split(' ')[0]}</span>
      </a>`).join('');
  }

  /**
   * Render the shared sidebar / topbar / mobile navigation.
   * The sign-out button and the top search box are wired here so every page
   * behaves the same way.
   */
  function shell(options) {
    const active = options.active;
    const user = options.user;
    const sidebar = document.getElementById('app-sidebar');
    const topbar = document.getElementById('app-topbar');
    const mobile = document.getElementById('app-mobile-nav');

    if (sidebar) sidebar.innerHTML = sidebarHtml(active, user, options.weights);
    if (topbar) {
      topbar.innerHTML = topbarHtml(options.title || '', options.subtitle || '', user);
      const form = topbar.querySelector('[data-search-form]');
      if (form) {
        form.addEventListener('submit', (event) => {
          event.preventDefault();
          const value = new FormData(form).get('q');
          window.location.href = 'feed.html' + (value ? '?q=' + encodeURIComponent(value) : '');
        });
      }
    }
    if (mobile) mobile.innerHTML = mobileNavHtml(active);

    document.querySelectorAll('[data-action="logout"]').forEach((button) => {
      button.addEventListener('click', async () => {
        button.disabled = true;
        await AuthKit.signOut();
      });
    });
  }

  /** "1 like" / "3 likes" — small grammar helper used across the pages. */
  function plural(count, singular, pluralWord) {
    const n = Number(count) || 0;
    return n + ' ' + (n === 1 ? singular : (pluralWord || singular + 's'));
  }

  /* ---------------------- password visibility ----------------- */
  // One delegated listener covers every [data-toggle-password] button, so the
  // login, registration and future forms all behave the same way.
  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-toggle-password]');
    if (!button) return;
    const input = document.getElementById(button.dataset.togglePassword);
    if (!input) return;
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    button.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    button.setAttribute('aria-pressed', String(show));
    button.classList.toggle('is-visible', show);
  });

  /* --------------------------- skeleton ----------------------- */
  function skeletonCards(count) {
    return Array.from({ length: count || 3 }).map(() => '<div class="skeleton skeleton-card"></div>').join('');
  }

  return {
    icon, escapeHtml, initials, avatar, avatarColor, timeAgo, compact, pct, plural,
    toast, confirmDialog, emptyState, shell, skeletonCards
  };
})();
