/**
 * server.js - the whole backend of the mini project.
 *
 * Built ONLY with the Node.js built-in `http` module (no Express).
 * Two jobs:
 *   1. Serve the static frontend (HTML / CSS / JS / images).
 *   2. Provide a small JSON API that reads and writes SQLite.
 *
 * Security rules that matter for the viva:
 *   - The browser never receives the .db file, only JSON from /api/*.
 *   - Every write goes through a verified Firebase ID token, and the user id
 *     always comes from that token - never from a uid sent by the browser.
 *   - All SQL uses bound parameters (?), so SQL injection is not possible.
 *   - Users may only edit or delete their own posts.
 */
require('dotenv').config();

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { getDb } = require('./db');
const Ranking = require('../js/ranking-core');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '127.0.0.1';
const ROOT = path.join(__dirname, '..');
const DEMO_MODE = process.env.DEMO_MODE !== 'false';
const DEMO_SECRET_FILE = path.join(__dirname, '..', 'database', '.demo-secret');

const db = getDb();

/* ================================================================== */
/* Small helpers                                                       */
/* ================================================================== */

function httpError(status, message, code) {
  const error = new Error(message);
  error.status = status;
  error.code = code || null;
  return error;
}

/** Read and parse a JSON request body (max 200 KB). */
function readJson(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 200 * 1024) {
        reject(httpError(413, 'Request body is too large.'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (_) {
        reject(httpError(400, 'Request body must be valid JSON.'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
}

function str(value, max) {
  if (value === undefined || value === null) return '';
  return String(value).trim().slice(0, max || 2000);
}

function requiredStr(value, field, min, max) {
  const text = str(value, max);
  if (text.length < min) throw httpError(400, `${field} must be at least ${min} characters.`);
  return text;
}

function nowIso() {
  return new Date().toISOString();
}

const USERNAME_RE = /^[a-z0-9._]{3,24}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function publicUser(row) {
  if (!row) return null;
  return {
    uid: row.firebase_uid,
    full_name: row.full_name,
    username: row.username,
    email: row.email,
    bio: row.bio || '',
    profile_image: row.profile_image || null,
    created_at: row.created_at
  };
}

/* ================================================================== */
/* Authentication                                                      */
/* ================================================================== */

let firebaseAuth = null;
let firebaseInitTried = false;
let firebaseInitError = '';

/** Try to load the Firebase Admin SDK (only needed for real accounts). */
function getFirebaseAuth() {
  if (firebaseInitTried) return firebaseAuth;
  firebaseInitTried = true;

  const keyPath = process.env.FIREBASE_SERVICE_ACCOUNT
    ? path.resolve(ROOT, process.env.FIREBASE_SERVICE_ACCOUNT)
    : path.join(__dirname, 'serviceAccountKey.json');

  if (!fs.existsSync(keyPath)) {
    firebaseInitError = `Service account key not found (${path.relative(ROOT, keyPath)}). Firebase accounts cannot be verified yet.`;
    return null;
  }

  try {
    const admin = require('firebase-admin');
    const serviceAccount = JSON.parse(fs.readFileSync(keyPath, 'utf8'));
    if (!admin.apps.length) {
      admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
    }
    firebaseAuth = admin.auth();
  } catch (error) {
    firebaseInitError = `Firebase Admin could not start: ${error.message}`;
    firebaseAuth = null;
  }
  return firebaseAuth;
}

/** Shared secret used to sign "demo mode" sessions (no Firebase needed). */
function demoSecret() {
  if (process.env.DEMO_SECRET) return process.env.DEMO_SECRET;
  if (fs.existsSync(DEMO_SECRET_FILE)) return fs.readFileSync(DEMO_SECRET_FILE, 'utf8').trim();
  const secret = crypto.randomBytes(32).toString('hex');
  fs.mkdirSync(path.dirname(DEMO_SECRET_FILE), { recursive: true });
  fs.writeFileSync(DEMO_SECRET_FILE, secret, 'utf8');
  return secret;
}

function base64url(buffer) {
  return Buffer.from(buffer).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function issueDemoToken(uid) {
  const payload = { uid, demo: true, exp: Date.now() + 7 * 24 * 60 * 60 * 1000 };
  const body = base64url(JSON.stringify(payload));
  const signature = base64url(crypto.createHmac('sha256', demoSecret()).update(body).digest());
  return `${body}.${signature}`;
}

function verifyDemoToken(token) {
  if (!DEMO_MODE) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const expected = base64url(crypto.createHmac('sha256', demoSecret()).update(parts[0]).digest());
  const a = Buffer.from(expected);
  const b = Buffer.from(parts[1]);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[0].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
    if (!payload.demo || !payload.uid || payload.exp < Date.now()) return null;
    return payload;
  } catch (_) {
    return null;
  }
}

function bearerToken(req) {
  const header = req.headers.authorization || '';
  if (header.toLowerCase().startsWith('bearer ')) return header.slice(7).trim();
  return null;
}

function findUser(uid) {
  return db.prepare('SELECT * FROM users WHERE firebase_uid = ?').get(uid) || null;
}

/* ================================================================== */
/* Database queries used by many endpoints                             */
/* ================================================================== */

function ensureSettings(uid) {
  db.prepare(
    `INSERT OR IGNORE INTO algorithm_settings
       (user_uid, recency_weight, engagement_weight, affinity_weight, updated_at)
     VALUES (?, ?, ?, ?, ?)`
  ).run(uid, Ranking.DEFAULT_WEIGHTS.recency, Ranking.DEFAULT_WEIGHTS.engagement, Ranking.DEFAULT_WEIGHTS.affinity, nowIso());
  return db.prepare('SELECT * FROM algorithm_settings WHERE user_uid = ?').get(uid);
}

function readWeightSettings(uid) {
  const row = ensureSettings(uid);
  return Ranking.normalizeWeights({
    recency: row.recency_weight,
    engagement: row.engagement_weight,
    affinity: row.affinity_weight
  });
}

/** Raw affinity counters (per author) for one viewer. */
function buildAffinityMap(viewerUid) {
  const map = new Map();
  const entry = (uid) => {
    if (!map.has(uid)) map.set(uid, { following: false, likedCount: 0, commentedCount: 0, savedCount: 0 });
    return map.get(uid);
  };

  db.prepare('SELECT following_uid AS uid FROM follows WHERE follower_uid = ?')
    .all(viewerUid)
    .forEach((row) => { entry(row.uid).following = true; });

  db.prepare(
    `SELECT p.author_uid AS uid, COUNT(*) AS n
       FROM likes l JOIN posts p ON p.id = l.post_id
      WHERE l.user_uid = ? GROUP BY p.author_uid`
  ).all(viewerUid).forEach((row) => { entry(row.uid).likedCount = row.n; });

  db.prepare(
    `SELECT p.author_uid AS uid, COUNT(*) AS n
       FROM comments c JOIN posts p ON p.id = c.post_id
      WHERE c.user_uid = ? GROUP BY p.author_uid`
  ).all(viewerUid).forEach((row) => { entry(row.uid).commentedCount = row.n; });

  db.prepare(
    `SELECT p.author_uid AS uid, COUNT(*) AS n
       FROM saved_posts s JOIN posts p ON p.id = s.post_id
      WHERE s.user_uid = ? GROUP BY p.author_uid`
  ).all(viewerUid).forEach((row) => { entry(row.uid).savedCount = row.n; });

  return map;
}

/** Recalculate the cached counters of a post from the real rows. */
function refreshCounters(postId) {
  db.prepare(
    `UPDATE posts SET
       likes_count    = (SELECT COUNT(*) FROM likes    WHERE post_id = ?),
       comments_count = (SELECT COUNT(*) FROM comments WHERE post_id = ?)
     WHERE id = ?`
  ).run(postId, postId, postId);
}

/** Hours between a post and now (never negative). */
function ageInHours(createdAt) {
  const time = Date.parse(createdAt);
  if (!isFinite(time)) return 0;
  return Math.max(0, (Date.now() - time) / (60 * 60 * 1000));
}

/**
 * Load every post (with its author) plus the viewer's own interaction flags,
 * then rank it with the shared algorithm.
 *
 * @param {object} viewer      the SQLite user row of the current user
 * @param {object} options     {sort: 'recommended'|'chronological', weights, authorUid, savedOnly, search}
 */
function buildFeed(viewer, options) {
  const opts = options || {};
  const viewerUid = viewer.firebase_uid;
  const affinityMap = buildAffinityMap(viewerUid);

  const conditions = [];
  const params = [];

  if (opts.authorUid) {
    conditions.push('p.author_uid = ?');
    params.push(opts.authorUid);
  }
  if (opts.search) {
    conditions.push('(p.content LIKE ? OR u.username LIKE ? OR u.full_name LIKE ?)');
    const like = `%${opts.search}%`;
    params.push(like, like, like);
  }

  let where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  let joinSaved = '';
  if (opts.savedOnly) {
    joinSaved = 'JOIN saved_posts sp ON sp.post_id = p.id AND sp.user_uid = ?';
    params.unshift(viewerUid);
  }

  const rows = db.prepare(
    `SELECT p.*, u.username, u.full_name, u.profile_image
       FROM posts p
       JOIN users u ON u.firebase_uid = p.author_uid
       ${joinSaved}
       ${where}
      ORDER BY p.created_at DESC`
  ).all(...params);

  const likedSet = new Set(
    db.prepare('SELECT post_id FROM likes WHERE user_uid = ?').all(viewerUid).map((r) => r.post_id)
  );
  const savedSet = new Set(
    db.prepare('SELECT post_id FROM saved_posts WHERE user_uid = ?').all(viewerUid).map((r) => r.post_id)
  );

  const posts = rows.map((row) => {
    const affinity = affinityMap.get(row.author_uid) || { following: false, likedCount: 0, commentedCount: 0, savedCount: 0 };
    return {
      id: row.id,
      content: row.content,
      image_url: row.image_url,
      created_at: row.created_at,
      likesCount: row.likes_count,
      commentsCount: row.comments_count,
      sharesCount: row.shares_count,
      isSample: !!row.is_sample,
      isMine: row.author_uid === viewerUid,
      author: {
        uid: row.author_uid,
        username: row.username,
        full_name: row.full_name,
        profile_image: row.profile_image || null
      },
      viewer: {
        liked: likedSet.has(row.id),
        saved: savedSet.has(row.id),
        following: !!affinity.following
      },
      // The raw signals the algorithm needs. The browser receives them so it
      // can re-rank instantly when the sliders move (same formula, same file).
      ageHours: Math.round(ageInHours(row.created_at) * 100) / 100,
      affinity: {
        following: affinity.following ? 1 : 0,
        likedCount: affinity.likedCount,
        commentedCount: affinity.commentedCount,
        savedCount: affinity.savedCount
      }
    };
  });

  const weights = opts.weights || readWeightSettings(viewerUid);

  // Engagement is normalised against the best post in the whole database, so
  // the same post always gets the same score on the feed, profile and analytics.
  const maxPoints = globalMaxEngagementPoints();

  if (opts.sort === 'chronological') {
    const ordered = Ranking.chronologicalOrder(posts);
    ordered.forEach((post, index) => {
      post.rank = index + 1;
      post.score = Ranking.scorePost(post, weights, maxPoints);
    });
    return ordered;
  }

  return Ranking.rankPosts(posts, weights, undefined, maxPoints);
}

/** Highest engagement points across ALL posts, used as the normalisation ceiling. */
function globalMaxEngagementPoints() {
  const row = db.prepare(
    'SELECT MAX(likes_count + 2 * comments_count + 3 * shares_count) AS max_points FROM posts'
  ).get();
  return Math.max(0, row.max_points || 0);
}

/** Counters used by the dashboard / profile pages. */
function userStats(uid) {
  const posts = db.prepare('SELECT COUNT(*) AS n FROM posts WHERE author_uid = ?').get(uid).n;
  const likesReceived = db.prepare(
    'SELECT COUNT(*) AS n FROM likes l JOIN posts p ON p.id = l.post_id WHERE p.author_uid = ?'
  ).get(uid).n;
  const commentsReceived = db.prepare(
    'SELECT COUNT(*) AS n FROM comments c JOIN posts p ON p.id = c.post_id WHERE p.author_uid = ?'
  ).get(uid).n;
  const followers = db.prepare('SELECT COUNT(*) AS n FROM follows WHERE following_uid = ?').get(uid).n;
  const following = db.prepare('SELECT COUNT(*) AS n FROM follows WHERE follower_uid = ?').get(uid).n;
  const saved = db.prepare('SELECT COUNT(*) AS n FROM saved_posts WHERE user_uid = ?').get(uid).n;
  return { posts, likesReceived, commentsReceived, followers, following, saved };
}

/** Add a readable @username label to every entry of the order-comparison lists. */
function withPostLabels(comparison, feed) {
  const labels = new Map(feed.map((post) => [post.id, `@${post.author.username}`]));
  ['chronological', 'engagement', 'personalized'].forEach((key) => {
    (comparison[key] || []).forEach((entry) => {
      entry.label = labels.get(entry.id) || `Post #${entry.id}`;
    });
  });
  return comparison;
}

/* ================================================================== */
/* Route handlers                                                      */
/* ================================================================== */

const routes = [];
function route(method, pattern, handler) {
  routes.push({ method, pattern, handler });
}

/* ---------------- public ---------------- */

route('GET', /^\/api\/health$/, async () => ({
  ok: true,
  demoMode: DEMO_MODE,
  firebaseConfigured: !!getFirebaseAuth(),
  firebaseError: firebaseInitError || null,
  time: nowIso()
}));

route('GET', /^\/api\/config$/, async () => ({
  demoMode: DEMO_MODE,
  firebaseConfigured: !!getFirebaseAuth(),
  firebaseError: firebaseInitError || null
}));

/** Username availability check used by the registration form. */
route('GET', /^\/api\/users\/check-username$/, async (req, _user, url) => {
  const username = str(url.searchParams.get('username'), 24);
  if (!USERNAME_RE.test(username)) {
    return { available: false, reason: 'Use 3-24 letters, numbers, dots or underscores.' };
  }
  const taken = db.prepare('SELECT 1 FROM users WHERE username = ?').get(username);
  return { available: !taken, reason: taken ? 'That username is already taken.' : 'Looks good!' };
});

/** Guest mode only: create / resume a local guest session (no passwords). */
route('POST', /^\/api\/demo\/session$/, async (req) => {
  if (!DEMO_MODE) throw httpError(403, 'Guest mode is disabled on this server.');

  const body = await readJson(req);
  const username = str(body.username, 24).toLowerCase();

  if (username) {
    const existing = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
    if (!existing) {
      throw httpError(404, `No guest account called "${username}". Try priya.codes.`, 'unknown_guest_user');
    }
    return { token: issueDemoToken(existing.firebase_uid), user: publicUser(existing), demo: true };
  }

  // No username: create a brand new demo account.
  const label = requiredStr(body.full_name || 'Demo Student', 'Full name', 2, 60);
  const uid = `demo-user:${crypto.randomBytes(6).toString('hex')}`;
  let base = label.toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '') || 'student';
  base = base.slice(0, 18);
  let candidate = base;
  let n = 1;
  while (db.prepare('SELECT 1 FROM users WHERE username = ?').get(candidate)) {
    candidate = `${base}${n++}`;
  }

  db.prepare(
    `INSERT INTO users (firebase_uid, full_name, email, username, bio, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(uid, label, `${candidate}@demo.local`, candidate, 'Exploring the recommendation feed in demo mode.', nowIso());

  ensureSettings(uid);
  const created = findUser(uid);
  return { token: issueDemoToken(uid), user: publicUser(created), demo: true };
});

/* ---------------- profile ---------------- */

route('POST', /^\/api\/users\/sync$/, async (req, _user, _url, ctx) => {
  const body = await readJson(req);
  const uid = ctx.uid;
  const existing = findUser(uid);

  const fullName = requiredStr(body.full_name, 'Full name', 2, 60);
  const email = requiredStr(body.email, 'Email', 5, 120);
  const username = requiredStr(body.username, 'Username', 3, 24);

  if (!EMAIL_RE.test(email)) throw httpError(400, 'Please enter a valid email address.');
  if (!USERNAME_RE.test(username)) {
    throw httpError(400, 'Username may only contain letters, numbers, dots and underscores (3-24 characters).');
  }

  const clash = db.prepare('SELECT firebase_uid FROM users WHERE username = ?').get(username);
  if (clash && clash.firebase_uid !== uid) {
    throw httpError(409, 'That username is already taken. Please choose another one.', 'username_taken');
  }

  if (existing) {
    db.prepare(
      'UPDATE users SET full_name = ?, email = ?, username = ? WHERE firebase_uid = ?'
    ).run(fullName, email, username, uid);
  } else {
    db.prepare(
      `INSERT INTO users (firebase_uid, full_name, email, username, bio, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(uid, fullName, email, username, '', nowIso());
  }

  ensureSettings(uid);
  return { user: publicUser(findUser(uid)) };
});

route('GET', /^\/api\/me$/, async (req, user) => ({
  user: publicUser(user),
  stats: userStats(user.firebase_uid),
  weights: readWeightSettings(user.firebase_uid)
}));

route('PATCH', /^\/api\/me$/, async (req, user) => {
  const body = await readJson(req);
  const updates = {};
  const uid = user.firebase_uid;

  if (body.full_name !== undefined) updates.full_name = requiredStr(body.full_name, 'Full name', 2, 60);
  if (body.username !== undefined) {
    const username = requiredStr(body.username, 'Username', 3, 24);
    if (!USERNAME_RE.test(username)) throw httpError(400, 'Usernames may only contain letters, numbers, dots and underscores (3-24 characters).');
    const clash = db.prepare('SELECT firebase_uid FROM users WHERE username = ?').get(username);
    if (clash && clash.firebase_uid !== uid) throw httpError(409, 'That username is already taken.', 'username_taken');
    updates.username = username;
  }
  if (body.bio !== undefined) {
    const bio = str(body.bio, 240);
    updates.bio = bio;
  }
  if (body.profile_image !== undefined) {
    const image = str(body.profile_image, 500);
    if (image && !/^https?:\/\//i.test(image) && !/^data:image\//i.test(image) && !image.startsWith('assets/')) {
      throw httpError(400, 'Profile image must be an http(s) URL or a data:image URL.');
    }
    updates.profile_image = image || null;
  }

  if (!Object.keys(updates).length) throw httpError(400, 'Nothing to update.');
  const fields = Object.keys(updates).map((key) => `${key} = ?`).join(', ');
  db.prepare(`UPDATE users SET ${fields} WHERE firebase_uid = ?`).run(...Object.values(updates), uid);
  return { user: publicUser(findUser(uid)) };
});

route('GET', /^\/api\/profile$/, async (req, user, url) => {
  const username = str(url.searchParams.get('username'), 24) || user.username;
  const row = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
  if (!row) throw httpError(404, 'User not found.');

  const isMe = row.firebase_uid === user.firebase_uid;
  const isFollowing = !!db.prepare(
    'SELECT 1 FROM follows WHERE follower_uid = ? AND following_uid = ?'
  ).get(user.firebase_uid, row.firebase_uid);

  return {
    user: publicUser(row),
    stats: userStats(row.firebase_uid),
    isMe,
    isFollowing,
    posts: buildFeed(user, { authorUid: row.firebase_uid, sort: 'chronological' })
  };
});

/* ---------------- posts ---------------- */

route('GET', /^\/api\/feed$/, async (req, user, url) => {
  const sort = url.searchParams.get('sort') === 'chronological' ? 'chronological' : 'recommended';
  const search = str(url.searchParams.get('q'), 80);
  const weights = readWeightSettings(user.firebase_uid);
  const posts = buildFeed(user, { sort, weights, search });
  return { posts, weights, sort, maxEngagementPoints: globalMaxEngagementPoints() };
});

route('GET', /^\/api\/saved$/, async (req, user) => {
  const posts = buildFeed(user, { savedOnly: true, sort: 'chronological' });
  return { posts };
});

route('POST', /^\/api\/posts$/, async (req, user) => {
  const body = await readJson(req);
  const content = requiredStr(body.content, 'Post text', 1, 1000);
  const image = str(body.image_url, 500);
  if (image && !/^https?:\/\//i.test(image) && !image.startsWith('assets/')) {
    throw httpError(400, 'The image must be an http(s) URL.');
  }

  const info = db.prepare(
    `INSERT INTO posts (author_uid, content, image_url, created_at) VALUES (?, ?, ?, ?)`
  ).run(user.firebase_uid, content, image || null, nowIso());

  const post = buildFeed(user, { sort: 'chronological' }).find((p) => p.id === Number(info.lastInsertRowid));
  return { post };
});

route('PATCH', /^\/api\/posts\/(\d+)$/, async (req, user, url, ctx) => {
  const postId = Number(ctx.params[0]);
  const post = db.prepare('SELECT * FROM posts WHERE id = ?').get(postId);
  if (!post) throw httpError(404, 'Post not found.');
  if (post.author_uid !== user.firebase_uid) throw httpError(403, 'You can only edit your own posts.');

  const body = await readJson(req);
  const content = requiredStr(body.content, 'Post text', 1, 1000);
  db.prepare('UPDATE posts SET content = ? WHERE id = ?').run(content, postId);

  const updated = buildFeed(user, { sort: 'chronological' }).find((p) => p.id === postId);
  return { post: updated };
});

route('DELETE', /^\/api\/posts\/(\d+)$/, async (req, user, url, ctx) => {
  const postId = Number(ctx.params[0]);
  const post = db.prepare('SELECT * FROM posts WHERE id = ?').get(postId);
  if (!post) throw httpError(404, 'Post not found.');
  if (post.author_uid !== user.firebase_uid) throw httpError(403, 'You can only delete your own posts.');

  db.prepare('DELETE FROM posts WHERE id = ?').run(postId);
  return { deleted: true, id: postId };
});

/* ---------------- likes ---------------- */

route('POST', /^\/api\/posts\/(\d+)\/like$/, async (req, user, url, ctx) => {
  const postId = Number(ctx.params[0]);
  const post = db.prepare('SELECT * FROM posts WHERE id = ?').get(postId);
  if (!post) throw httpError(404, 'Post not found.');

  const info = db.prepare(
    'INSERT OR IGNORE INTO likes (post_id, user_uid, created_at) VALUES (?, ?, ?)'
  ).run(postId, user.firebase_uid, nowIso());

  if (info.changes > 0) {
    db.prepare(
      `INSERT INTO user_interactions (user_uid, post_id, author_uid, interaction_type, created_at)
       VALUES (?, ?, ?, 'like', ?)`
    ).run(user.firebase_uid, postId, post.author_uid, nowIso());
  }
  refreshCounters(postId);
  return { liked: true, likesCount: db.prepare('SELECT likes_count AS n FROM posts WHERE id = ?').get(postId).n };
});

route('DELETE', /^\/api\/posts\/(\d+)\/like$/, async (req, user, url, ctx) => {
  const postId = Number(ctx.params[0]);
  if (!db.prepare('SELECT 1 FROM posts WHERE id = ?').get(postId)) throw httpError(404, 'Post not found.');

  db.prepare('DELETE FROM likes WHERE post_id = ? AND user_uid = ?').run(postId, user.firebase_uid);
  db.prepare(
    `DELETE FROM user_interactions
      WHERE user_uid = ? AND post_id = ? AND interaction_type = 'like'`
  ).run(user.firebase_uid, postId);
  refreshCounters(postId);
  return { liked: false, likesCount: db.prepare('SELECT likes_count AS n FROM posts WHERE id = ?').get(postId).n };
});

/* ---------------- comments ---------------- */

route('GET', /^\/api\/posts\/(\d+)\/comments$/, async (req, user, url, ctx) => {
  const postId = Number(ctx.params[0]);
  const comments = db.prepare(
    `SELECT c.id, c.comment_text, c.created_at, c.user_uid, u.username, u.full_name, u.profile_image
       FROM comments c JOIN users u ON u.firebase_uid = c.user_uid
      WHERE c.post_id = ?
      ORDER BY c.created_at ASC`
  ).all(postId).map((row) => ({
    id: row.id,
    text: row.comment_text,
    created_at: row.created_at,
    author: {
      uid: row.user_uid,
      username: row.username,
      full_name: row.full_name,
      profile_image: row.profile_image
    },
    isMine: row.user_uid === user.firebase_uid
  }));
  return { comments };
});

route('POST', /^\/api\/posts\/(\d+)\/comments$/, async (req, user, url, ctx) => {
  const postId = Number(ctx.params[0]);
  const post = db.prepare('SELECT * FROM posts WHERE id = ?').get(postId);
  if (!post) throw httpError(404, 'Post not found.');

  const body = await readJson(req);
  const text = requiredStr(body.text, 'Comment', 1, 500);

  db.prepare(
    'INSERT INTO comments (post_id, user_uid, comment_text, created_at) VALUES (?, ?, ?, ?)'
  ).run(postId, user.firebase_uid, text, nowIso());
  db.prepare(
    `INSERT INTO user_interactions (user_uid, post_id, author_uid, interaction_type, created_at)
     VALUES (?, ?, ?, 'comment', ?)`
  ).run(user.firebase_uid, postId, post.author_uid, nowIso());

  refreshCounters(postId);
  return { commentsCount: db.prepare('SELECT comments_count AS n FROM posts WHERE id = ?').get(postId).n };
});

/* ---------------- follows ---------------- */

route('POST', /^\/api\/users\/(.+)\/follow$/, async (req, user, url, ctx) => {
  const targetUid = decodeURIComponent(ctx.params[0]);
  if (targetUid === user.firebase_uid) throw httpError(400, 'You cannot follow yourself.');
  const target = findUser(targetUid);
  if (!target) throw httpError(404, 'User not found.');

  db.prepare(
    'INSERT OR IGNORE INTO follows (follower_uid, following_uid, created_at) VALUES (?, ?, ?)'
  ).run(user.firebase_uid, targetUid, nowIso());

  return {
    following: true,
    followers: db.prepare('SELECT COUNT(*) AS n FROM follows WHERE following_uid = ?').get(targetUid).n
  };
});

route('DELETE', /^\/api\/users\/(.+)\/follow$/, async (req, user, url, ctx) => {
  const targetUid = decodeURIComponent(ctx.params[0]);
  if (targetUid === user.firebase_uid) throw httpError(400, 'You cannot unfollow yourself.');

  db.prepare('DELETE FROM follows WHERE follower_uid = ? AND following_uid = ?').run(user.firebase_uid, targetUid);
  return {
    following: false,
    followers: db.prepare('SELECT COUNT(*) AS n FROM follows WHERE following_uid = ?').get(targetUid).n
  };
});

/* ---------------- saved posts ---------------- */

route('POST', /^\/api\/posts\/(\d+)\/save$/, async (req, user, url, ctx) => {
  const postId = Number(ctx.params[0]);
  const post = db.prepare('SELECT * FROM posts WHERE id = ?').get(postId);
  if (!post) throw httpError(404, 'Post not found.');

  const info = db.prepare(
    'INSERT OR IGNORE INTO saved_posts (user_uid, post_id, created_at) VALUES (?, ?, ?)'
  ).run(user.firebase_uid, postId, nowIso());
  if (info.changes > 0) {
    db.prepare(
      `INSERT INTO user_interactions (user_uid, post_id, author_uid, interaction_type, created_at)
       VALUES (?, ?, ?, 'save', ?)`
    ).run(user.firebase_uid, postId, post.author_uid, nowIso());
  }
  return { saved: true };
});

route('DELETE', /^\/api\/posts\/(\d+)\/save$/, async (req, user, url, ctx) => {
  const postId = Number(ctx.params[0]);
  db.prepare('DELETE FROM saved_posts WHERE user_uid = ? AND post_id = ?').run(user.firebase_uid, postId);
  db.prepare(
    `DELETE FROM user_interactions
      WHERE user_uid = ? AND post_id = ? AND interaction_type = 'save'`
  ).run(user.firebase_uid, postId);
  return { saved: false };
});

/* ---------------- algorithm settings ---------------- */

route('GET', /^\/api\/algorithm-settings$/, async (req, user) => {
  const row = ensureSettings(user.firebase_uid);
  return {
    weights: readWeightSettings(user.firebase_uid),
    updatedAt: row.updated_at
  };
});

route('PUT', /^\/api\/algorithm-settings$/, async (req, user) => {
  const body = await readJson(req);
  const input = body.weights || body;
  const numbers = [input.recency, input.engagement, input.affinity].map((value) => Number(value));
  if (numbers.some((value) => !isFinite(value) || value < 0 || value > 100)) {
    throw httpError(400, 'Every weight must be a number between 0 and 100.');
  }
  if (numbers.reduce((sum, value) => sum + value, 0) <= 0) {
    throw httpError(400, 'At least one weight must be greater than zero.');
  }

  const weights = Ranking.normalizeWeights({ recency: numbers[0], engagement: numbers[1], affinity: numbers[2] });
  const updatedAt = nowIso();
  ensureSettings(user.firebase_uid);
  db.prepare(
    `UPDATE algorithm_settings
        SET recency_weight = ?, engagement_weight = ?, affinity_weight = ?, updated_at = ?
      WHERE user_uid = ?`
  ).run(weights.recency, weights.engagement, weights.affinity, updatedAt, user.firebase_uid);

  return { weights, updatedAt };
});

/* ---------------- dashboard + analytics ---------------- */

route('GET', /^\/api\/dashboard$/, async (req, user) => {
  const feed = buildFeed(user, { sort: 'recommended' });
  // Recent posts = the viewer's own posts, newest first (not ranked order).
  const myPosts = Ranking.chronologicalOrder(feed.filter((post) => post.isMine)).slice(0, 3);
  const saved = feed.filter((post) => post.viewer.saved);
  return {
    user: publicUser(user),
    stats: userStats(user.firebase_uid),
    weights: readWeightSettings(user.firebase_uid),
    recentPosts: myPosts,
    topRecommended: feed.slice(0, 3),
    suggestedPeople: db.prepare(
      `SELECT u.firebase_uid AS uid, u.full_name, u.username, u.profile_image,
              (SELECT COUNT(*) FROM posts WHERE author_uid = u.firebase_uid) AS posts
         FROM users u
        WHERE u.firebase_uid <> ?
          AND u.firebase_uid NOT IN (SELECT following_uid FROM follows WHERE follower_uid = ?)
        ORDER BY posts DESC LIMIT 3`
    ).all(user.firebase_uid, user.firebase_uid),
    savedCount: saved.length,
    totalPosts: feed.length
  };
});

route('GET', /^\/api\/analytics$/, async (req, user) => {
  const weights = readWeightSettings(user.firebase_uid);
  const feed = buildFeed(user, { sort: 'recommended', weights });

  const totals = {
    users: db.prepare('SELECT COUNT(*) AS n FROM users').get().n,
    posts: db.prepare('SELECT COUNT(*) AS n FROM posts').get().n,
    likes: db.prepare('SELECT COUNT(*) AS n FROM likes').get().n,
    comments: db.prepare('SELECT COUNT(*) AS n FROM comments').get().n,
    follows: db.prepare('SELECT COUNT(*) AS n FROM follows').get().n,
    saved: db.prepare('SELECT COUNT(*) AS n FROM saved_posts').get().n,
    interactions: db.prepare('SELECT COUNT(*) AS n FROM user_interactions WHERE user_uid = ?').get(user.firebase_uid).n
  };

  const popularPosts = feed.slice().sort((a, b) => b.likesCount - a.likesCount).slice(0, 5)
    .map((post) => ({ id: post.id, content: post.content, author: post.author, likesCount: post.likesCount, commentsCount: post.commentsCount, score: post.score.finalScore }));

  const engagementPosts = feed.slice()
    .sort((a, b) => b.score.engagementPoints - a.score.engagementPoints)
    .slice(0, 5)
    .map((post) => ({ id: post.id, content: post.content, author: post.author, points: post.score.engagementPoints, likesCount: post.likesCount, commentsCount: post.commentsCount, sharesCount: post.sharesCount }));

  // Ranking distribution: how many posts fall in each score bucket.
  const buckets = [
    { label: '0-20', min: 0, max: 20, count: 0 },
    { label: '21-40', min: 20, max: 40, count: 0 },
    { label: '41-60', min: 40, max: 60, count: 0 },
    { label: '61-80', min: 60, max: 80, count: 0 },
    { label: '81-100', min: 80, max: 100.001, count: 0 }
  ];
  feed.forEach((post) => {
    const bucket = buckets.find((b) => post.score.finalScore > b.min && post.score.finalScore <= b.max) || buckets[0];
    bucket.count += 1;
  });

  const myAffinity = db.prepare(
    `SELECT u.username, COUNT(*) AS interactions
       FROM user_interactions i JOIN users u ON u.firebase_uid = i.author_uid
      WHERE i.user_uid = ? GROUP BY i.author_uid ORDER BY interactions DESC LIMIT 5`
  ).all(user.firebase_uid);

  return {
    totals,
    weights,
    stats: userStats(user.firebase_uid),
    popularPosts,
    engagementPosts,
    distribution: buckets,
    comparison: withPostLabels(Ranking.compareOrders(feed, weights), feed),
    topByScore: feed.slice(0, 8).map((post) => ({
      id: post.id,
      label: `@${post.author.username}`,
      snippet: post.content.slice(0, 48),
      score: post.score.finalScore
    })),
    myAffinity,
    samplePosts: db.prepare('SELECT COUNT(*) AS n FROM posts WHERE is_sample = 1').get().n
  };
});

/* ---------------- search ---------------- */

route('GET', /^\/api\/search$/, async (req, user, url) => {
  const q = str(url.searchParams.get('q'), 80);
  if (!q) return { posts: [], users: [] };
  const like = `%${q}%`;
  const posts = buildFeed(user, { search: q, sort: 'recommended' }).slice(0, 20);
  const users = db.prepare(
    `SELECT firebase_uid AS uid, full_name, username, profile_image, bio
       FROM users WHERE username LIKE ? OR full_name LIKE ? LIMIT 8`
  ).all(like, like);
  return { posts, users };
});

/* ================================================================== */
/* Static files                                                        */
/* ================================================================== */

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
};

// Only these top-level folders may ever be served to the browser.
const SERVE_FOLDERS = new Set(['css', 'js', 'react', 'assets']);

function serveStatic(req, res, pathname) {
  let relative = decodeURIComponent(pathname);
  if (relative === '/' || relative === '') relative = '/index.html';

  // Block the database, server code, node_modules and hidden files.
  if (relative.includes('..') || relative.includes('\0')) {
    return sendText(res, 400, 'Bad request');
  }
  const segments = relative.split('/').filter(Boolean);
  if (segments.some((segment) => segment.startsWith('.'))) {
    return sendText(res, 404, 'Not found');
  }
  if (segments.length === 1 && !segments[0].endsWith('.html')) {
    return sendText(res, 404, 'Not found');
  }
  if (segments.length > 1 && !SERVE_FOLDERS.has(segments[0])) {
    return sendText(res, 404, 'Not found');
  }

  const filePath = path.join(ROOT, relative);
  if (!filePath.startsWith(ROOT)) return sendText(res, 403, 'Forbidden');

  fs.readFile(filePath, (error, data) => {
    if (error) return sendText(res, 404, 'Not found');
    const type = MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Length': data.length,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff'
    });
    res.end(data);
  });
}

function sendText(res, status, text) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(text);
}

/* ================================================================== */
/* Server                                                              */
/* ================================================================== */

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;

  if (!pathname.startsWith('/api/')) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return sendText(res, 405, 'Method not allowed');
    return serveStatic(req, res, pathname);
  }

  // CORS is not enabled on purpose: the frontend is served by this same server,
  // so a browser page from another origin cannot call these APIs.
  for (const entry of routes) {
    if (entry.method !== req.method) continue;
    const match = entry.pattern.exec(pathname);
    if (!match) continue;

    const ctx = { params: match.slice(1), uid: null };
    try {
      // Public routes are the ones that do not need a session.
      const isPublic = ['/api/health', '/api/config', '/api/users/check-username', '/api/demo/session'].includes(pathname);
      let user = null;

      if (!isPublic) {
        // Resolve the uid from the verified token, then keep it in ctx so that
        // /api/users/sync can create the row for a brand-new account.
        const token = bearerToken(req);
        if (!token) throw httpError(401, 'Please sign in to continue.', 'unauthenticated');
        const demo = verifyDemoToken(token);
        if (demo) {
          ctx.uid = demo.uid;
          user = findUser(demo.uid);
        } else {
          const auth = getFirebaseAuth();
          if (!auth) {
            throw httpError(503, firebaseInitError || 'Firebase Admin is not configured on the server.', 'auth_not_configured');
          }
          try {
            const decoded = await auth.verifyIdToken(token, true);
            ctx.uid = decoded.uid;
            user = findUser(decoded.uid);
          } catch (error) {
            if (error.status) throw error;
            throw httpError(401, 'Your session expired. Please sign in again.', 'unauthenticated');
          }
        }

        if (!user && pathname !== '/api/users/sync') {
          throw httpError(409, 'Finish your profile first.', 'profile_missing');
        }
      }

      const result = await entry.handler(req, user, url, ctx);
      sendJson(res, 200, result);
    } catch (error) {
      const status = error.status || 500;
      if (status >= 500) console.error(`[${req.method} ${pathname}]`, error);
      sendJson(res, status, {
        error: error.message || 'Something went wrong.',
        code: error.code || null
      });
    }
    return;
  }

  sendJson(res, 404, { error: 'Unknown API endpoint.' });
});

server.listen(PORT, HOST, () => {
  const auth = getFirebaseAuth();
  console.log('');
  console.log('  Recommendation-Ranked Social Feed Studio');
  console.log('  ---------------------------------------');
  console.log(`  Local server : http://${HOST}:${PORT}`);
  console.log(`  Database     : database/project.db`);
  console.log(`  Firebase Auth: ${auth ? 'configured (ID tokens will be verified)' : 'not configured'}`);
  if (!auth && firebaseInitError) console.log(`    -> ${firebaseInitError}`);
  console.log(`  Guest mode   : ${DEMO_MODE ? 'ON (local guest sessions, no passwords)' : 'OFF'}`);
  console.log('');
});

module.exports = server;
