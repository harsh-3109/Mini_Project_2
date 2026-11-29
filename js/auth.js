/**
 * auth.js - Firebase Authentication + the login / registration pages.
 *
 * Two modes, decided automatically:
 *   'firebase' : a Firebase project is configured in js/firebase-config.js.
 *                Register, login, logout and password reset all use Firebase.
 *   'demo'     : no Firebase configuration yet. The server issues a signed
 *                local demo session so the feed and the ranking algorithm can
 *                still be demonstrated. This is labelled in the interface.
 *
 * The app database (SQLite) only stores profile information. Passwords are
 * always handled by Firebase and never reach this project's code.
 */
const AuthKit = (function () {
  const DEMO_TOKEN_KEY = 'rfs.demoToken';

  let mode = 'demo';
  let firebaseAuth = null;
  let firebaseUser = null;
  let initialized = false;
  let resolveReady;
  const readyPromise = new Promise((resolve) => { resolveReady = resolve; });

  function firebaseConfigured() {
    const config = window.FIREBASE_CONFIG || {};
    return Boolean(config.apiKey && config.projectId);
  }

  /** Start the SDK (or the demo session) once per page. */
  function init() {
    if (initialized) return readyPromise;
    initialized = true;
    API.setTokenProvider(getToken);

    if (firebaseConfigured() && window.firebase) {
      try {
        if (!firebase.apps.length) firebase.initializeApp(window.FIREBASE_CONFIG);
        firebaseAuth = firebase.auth();
        mode = 'firebase';
        firebaseAuth.setPersistence(firebase.auth.Auth.Persistence.LOCAL).catch(() => {});
        firebaseAuth.onAuthStateChanged((user) => {
          firebaseUser = user;
          resolveReady(mode);
        }, () => resolveReady(mode));
      } catch (error) {
        console.error('Firebase could not start:', error);
        mode = 'demo';
        resolveReady(mode);
      }
    } else {
      resolveReady(mode);
    }
    return readyPromise;
  }

  function isDemo() {
    return mode === 'demo';
  }

  function demoToken() {
    try { return localStorage.getItem(DEMO_TOKEN_KEY); } catch (_) { return null; }
  }

  function storeDemoToken(token) {
    try {
      if (token) localStorage.setItem(DEMO_TOKEN_KEY, token);
      else localStorage.removeItem(DEMO_TOKEN_KEY);
    } catch (_) { /* private window: session simply will not persist */ }
  }

  async function getToken() {
    if (mode === 'firebase') {
      await readyPromise;
      if (!firebaseUser) return null;
      try { return await firebaseUser.getIdToken(); } catch (_) { return null; }
    }
    return demoToken();
  }

  async function isSignedIn() {
    await readyPromise;
    if (mode === 'firebase') return Boolean(firebaseUser);
    return Boolean(demoToken());
  }

  /* ------------------------- error messages ------------------------- */
  function friendly(error) {
    const code = (error && error.code) || '';
    const messages = {
      'auth/invalid-email': 'That email address does not look valid.',
      'auth/user-disabled': 'This account has been disabled.',
      'auth/user-not-found': 'No account found with that email address.',
      'auth/wrong-password': 'Incorrect password. Please try again.',
      'auth/invalid-credential': 'Email or password is incorrect.',
      'auth/invalid-login-credentials': 'Email or password is incorrect.',
      'auth/email-already-in-use': 'An account already exists with that email. Try signing in instead.',
      'auth/weak-password': 'Password must be at least 6 characters.',
      'auth/too-many-requests': 'Too many attempts. Please wait a minute and try again.',
      'auth/network-request-failed': 'Network error. Check your internet connection.',
      'auth/operation-not-allowed': 'Email/Password sign-in is not enabled in your Firebase project.',
      'auth/requires-recent-login': 'Please sign in again to continue.',
      'username_taken': 'That username is already taken. Please choose another one.',
      'auth_not_configured': 'The server has no Firebase service account key yet, so ID tokens cannot be verified. See the README setup steps.',
      'unauthenticated': 'Please sign in again.'
    };
    if (messages[code]) return messages[code];
    if (error && error.status === 0) return error.message;
    return (error && error.message) || 'Something went wrong. Please try again.';
  }

  /* --------------------------- demo login --------------------------- */
  async function demoSignIn(options) {
    await init();
    const body = options && options.username
      ? { username: options.username }
      : { full_name: (options && options.full_name) || 'Demo Student' };
    const result = await API.post('/api/demo/session', body);
    storeDemoToken(result.token);
    return result.user;
  }

  /* ------------------------ firebase actions ------------------------ */
  async function signIn(email, password) {
    await init();
    if (mode !== 'firebase') throw new Error('Firebase is not configured, use a demo session instead.');
    const credential = await firebaseAuth.signInWithEmailAndPassword(email, password);
    await ensureProfile(credential.user);
    return credential.user;
  }

  /**
   * Make sure a SQLite profile exists for the signed-in Firebase account.
   * (Covers the rare case where registration succeeded in Firebase but the
   * profile request failed.)
   */
  async function ensureProfile(user) {
    try {
      await API.get('/api/me');
    } catch (error) {
      if (error.code !== 'profile_missing') throw error;
      const email = user.email || '';
      const displayName = user.displayName || email.split('@')[0] || 'Student';
      let base = (email.split('@')[0] || 'student').toLowerCase().replace(/[^a-z0-9._]/g, '').slice(0, 16) || 'student';
      if (base.length < 3) base = base + '123';
      await API.post('/api/users/sync', {
        full_name: displayName,
        username: base + Math.floor(Math.random() * 900 + 100),
        email: email
      });
    }
  }

  async function signUp(details) {
    await init();
    if (mode !== 'firebase') throw new Error('Firebase is not configured, use demo mode to try the app.');

    const credential = await firebaseAuth.createUserWithEmailAndPassword(details.email, details.password);
    try {
      await credential.user.updateProfile({ displayName: details.fullName });
      await credential.user.getIdToken(true);
    } catch (_) { /* display name is optional */ }

    // Store the profile in SQLite, linked by the Firebase uid.
    await API.post('/api/users/sync', {
      full_name: details.fullName,
      username: details.username,
      email: details.email
    });
    return credential.user;
  }

  async function resetPassword(email) {
    await init();
    if (mode !== 'firebase') {
      throw new Error('Password reset is a Firebase feature. Add your Firebase configuration to use it.');
    }
    await firebaseAuth.sendPasswordResetEmail(email);
  }

  async function signOut() {
    try {
      if (mode === 'firebase' && firebaseAuth) await firebaseAuth.signOut();
    } catch (_) { /* ignore */ }
    storeDemoToken(null);
    window.location.replace('index.html');
  }

  function redirectToLogin() {
    const next = encodeURIComponent(window.location.pathname.split('/').pop() + window.location.search);
    window.location.replace('login.html?next=' + next);
  }

  /** Used by every private page: verifies the session and loads the profile. */
  async function requireSession() {
    await init();
    if (!(await isSignedIn())) {
      redirectToLogin();
      throw new Error('Not signed in');
    }
    try {
      return await API.get('/api/me');
    } catch (error) {
      if (error.code === 'profile_missing' && firebaseUser) {
        await ensureProfile(firebaseUser);
        return API.get('/api/me');
      }
      if (error.status === 401) {
        storeDemoToken(null);
        window.location.replace('login.html?expired=1');
        throw error;
      }
      throw error;
    }
  }

  return {
    init, isDemo, isSignedIn, getToken, friendly,
    signIn, signUp, signOut, resetPassword, demoSignIn,
    requireSession, redirectToLogin
  };
})();

/* ==================================================================== */
/* Login page                                                           */
/* ==================================================================== */
function initLoginPage() {
  const form = document.getElementById('login-form');
  const errorBox = document.getElementById('login-error');
  const noticeBox = document.getElementById('login-notice');
  const submitButton = document.getElementById('login-submit');
  const demoPanel = document.getElementById('demo-panel');
  const demoButton = document.getElementById('demo-submit');
  const demoName = document.getElementById('demo-username');

  const params = new URLSearchParams(window.location.search);
  const next = params.get('next') || 'dashboard.html';

  const showError = (message) => {
    errorBox.textContent = message;
    errorBox.classList.add('show');
  };
  const hideError = () => errorBox.classList.remove('show');
  const showNotice = (message) => {
    noticeBox.textContent = message;
    noticeBox.classList.add('show');
  };

  if (params.get('expired')) showNotice('Your session expired. Please sign in again.');

  AuthKit.init().then(async () => {
    if (demoPanel) demoPanel.hidden = !AuthKit.isDemo();
    if (AuthKit.isDemo()) {
      const banner = document.getElementById('firebase-setup-banner');
      if (banner) banner.classList.add('show');
    }
    if (await AuthKit.isSignedIn()) {
      window.location.replace(next);
    }
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    hideError();

    const email = form.email.value.trim();
    const password = form.password.value;
    if (!email || !password) return showError('Please enter your email and password.');

    submitButton.disabled = true;
    const original = submitButton.innerHTML;
    submitButton.innerHTML = '<span class="spinner"></span> Signing in…';
    try {
      await AuthKit.signIn(email, password);
      window.location.replace(next);
    } catch (error) {
      showError(AuthKit.friendly(error));
      submitButton.disabled = false;
      submitButton.innerHTML = original;
    }
  });

  // Password reset dialog
  const forgotLink = document.getElementById('forgot-link');
  const resetBox = document.getElementById('reset-box');
  const resetForm = document.getElementById('reset-form');
  const resetMessage = document.getElementById('reset-message');

  if (forgotLink) {
    forgotLink.addEventListener('click', () => {
      resetBox.hidden = !resetBox.hidden;
      const emailField = resetForm.querySelector('input[name="reset-email"]');
      if (!resetBox.hidden) {
        emailField.value = form.email.value.trim();
        emailField.focus();
      }
    });
  }

  if (resetForm) {
    resetForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const email = resetForm.querySelector('input[name="reset-email"]').value.trim();
      if (!email) return;
      const button = resetForm.querySelector('button');
      button.disabled = true;
      resetMessage.textContent = 'Sending…';
      resetMessage.className = 'hint';
      try {
        await AuthKit.resetPassword(email);
        resetMessage.textContent = `Password reset link sent to ${email}. Check your inbox (and spam folder).`;
        resetMessage.className = 'field-ok';
        UI.toast('Password reset email sent.', 'success');
      } catch (error) {
        resetMessage.textContent = AuthKit.friendly(error);
        resetMessage.className = 'field-error';
      } finally {
        button.disabled = false;
      }
    });
  }

  // Guest login (local sample accounts)
  if (demoButton) {
    const enterDemo = async (username) => {
      hideError();
      demoButton.disabled = true;
      demoButton.innerHTML = '<span class="spinner"></span> Opening demo…';
      try {
        await AuthKit.demoSignIn(username ? { username } : { full_name: 'Demo Student' });
        window.location.replace('dashboard.html');
      } catch (error) {
        showError(AuthKit.friendly(error));
        demoButton.disabled = false;
        demoButton.innerHTML = 'Continue as guest';
      }
    };

    demoButton.addEventListener('click', () => {
      const value = (demoName.value || '').trim().replace(/^@/, '');
      enterDemo(value || null);
    });

    document.querySelectorAll('[data-demo-user]').forEach((chip) => {
      chip.addEventListener('click', () => {
        demoName.value = chip.dataset.demoUser;
        enterDemo(chip.dataset.demoUser);
      });
    });
  }
}

/* ==================================================================== */
/* Registration page                                                    */
/* ==================================================================== */
function initRegisterPage() {
  const form = document.getElementById('register-form');
  const errorBox = document.getElementById('register-error');
  const submitButton = document.getElementById('register-submit');
  const usernameHint = document.getElementById('username-hint');
  const setupBanner = document.getElementById('firebase-setup-banner');
  const demoPanel = document.getElementById('demo-panel');

  const showError = (message) => {
    errorBox.textContent = message;
    errorBox.classList.add('show');
    errorBox.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  const hideError = () => errorBox.classList.remove('show');

  AuthKit.init().then(async () => {
    if (AuthKit.isDemo()) {
      if (setupBanner) setupBanner.classList.add('show');
      if (demoPanel) demoPanel.hidden = false;
      // Passwords are not used in guest mode, so hide those fields.
      [form.password, form.confirm_password].forEach((input) => {
        if (!input) return;
        const field = input.closest('.field');
        if (field) field.hidden = true;
        input.required = false;
      });
    }
    if (await AuthKit.isSignedIn()) window.location.replace('dashboard.html');
  });

  /* live username availability check */
  let checking = false;
  form.username.addEventListener('blur', async () => {
    const value = form.username.value.trim();
    if (!value || checking) return;
    checking = true;
    usernameHint.className = 'hint';
    usernameHint.textContent = 'Checking availability…';
    try {
      const result = await API.get('/api/users/check-username?username=' + encodeURIComponent(value));
      usernameHint.className = result.available ? 'field-ok' : 'field-error';
      usernameHint.textContent = result.reason;
    } catch (_) {
      usernameHint.className = 'hint';
      usernameHint.textContent = 'Use 3-24 letters, numbers, dots or underscores.';
    } finally {
      checking = false;
    }
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    hideError();

    const fullName = form.full_name.value.trim();
    const username = form.username.value.trim().replace(/^@/, '');
    const email = form.email.value.trim();
    const password = form.password.value;
    const confirm = form.confirm_password.value;

    if (fullName.length < 2) return showError('Please enter your full name.');
    if (!/^[a-z0-9._]{3,24}$/i.test(username)) {
      return showError('Username must be 3-24 characters: letters, numbers, dots or underscores.');
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return showError('Please enter a valid email address.');
    if (!AuthKit.isDemo()) {
      if (password.length < 6) return showError('Password must be at least 6 characters long.');
      if (password !== confirm) return showError('The two passwords do not match.');
    }

    submitButton.disabled = true;
    const original = submitButton.innerHTML;
    submitButton.innerHTML = '<span class="spinner"></span> Creating account…';

    try {
      // Fail early with a clear message if the username is already used.
      const availability = await API.get('/api/users/check-username?username=' + encodeURIComponent(username));
      if (!availability.available) throw new Error(availability.reason);

      if (AuthKit.isDemo()) {
        // Guest mode: no Firebase project, so a local session is created and the
        // username chosen in this form is applied to the SQLite profile.
        await AuthKit.demoSignIn({ full_name: fullName });
        await API.patch('/api/me', { username, full_name: fullName });
      } else {
        await AuthKit.signUp({ fullName, username, email, password });
      }

      UI.toast('Account created. Welcome!', 'success');
      window.location.replace('dashboard.html');
    } catch (error) {
      showError(AuthKit.friendly(error));
      submitButton.disabled = false;
      submitButton.innerHTML = original;
    }
  });
}

/* ==================================================================== */
/* Boot the right page controller                                       */
/* ==================================================================== */
document.addEventListener('DOMContentLoaded', () => {
  const page = document.body.dataset.page;
  if (page === 'login') initLoginPage();
  if (page === 'register') initRegisterPage();
});
