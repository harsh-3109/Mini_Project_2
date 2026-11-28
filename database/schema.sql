-- ============================================================
-- Recommendation-Ranked Social Feed Studio
-- SQLite schema (database/project.db)
-- ============================================================
-- Notes for the viva:
--   * Firebase Authentication stores the passwords. This database
--     NEVER stores a password or a password hash.
--   * Every user row is linked to a Firebase account through
--     users.firebase_uid. That uid is the "author_uid" used by posts,
--     likes, comments, follows and saved_posts.
--   * All timestamps are stored as ISO-8601 UTC strings, for example
--     2026-11-28T09:15:00.000Z, so JavaScript can parse them directly.
-- ============================================================

PRAGMA foreign_keys = ON;

-- ------------------------------------------------------------
-- users : profile information for every authenticated account
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  firebase_uid  TEXT    NOT NULL UNIQUE,
  full_name     TEXT    NOT NULL,
  email         TEXT    NOT NULL,
  username      TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  profile_image TEXT,
  bio           TEXT,
  created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_users_username ON users (username);

-- ------------------------------------------------------------
-- posts : every post of the social feed
-- likes_count / comments_count / shares_count are cached counters.
-- They are recalculated from the related tables after every change
-- so they can never drift away from the real data.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS posts (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  author_uid     TEXT    NOT NULL REFERENCES users (firebase_uid) ON DELETE CASCADE,
  content        TEXT    NOT NULL,
  image_url      TEXT,
  likes_count    INTEGER NOT NULL DEFAULT 0,
  comments_count INTEGER NOT NULL DEFAULT 0,
  shares_count   INTEGER NOT NULL DEFAULT 0,
  is_sample      INTEGER NOT NULL DEFAULT 0, -- 1 = demo data created by database/seed.js
  created_at     TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_posts_author  ON posts (author_uid);
CREATE INDEX IF NOT EXISTS idx_posts_created ON posts (created_at DESC);

-- ------------------------------------------------------------
-- likes : one row per user / post pair (duplicates blocked by UNIQUE)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS likes (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id    INTEGER NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
  user_uid   TEXT    NOT NULL REFERENCES users (firebase_uid) ON DELETE CASCADE,
  created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (post_id, user_uid)
);

CREATE INDEX IF NOT EXISTS idx_likes_post ON likes (post_id);
CREATE INDEX IF NOT EXISTS idx_likes_user ON likes (user_uid);

-- ------------------------------------------------------------
-- comments
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS comments (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id      INTEGER NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
  user_uid     TEXT    NOT NULL REFERENCES users (firebase_uid) ON DELETE CASCADE,
  comment_text TEXT    NOT NULL,
  created_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_comments_post ON comments (post_id, created_at);
CREATE INDEX IF NOT EXISTS idx_comments_user ON comments (user_uid);

-- ------------------------------------------------------------
-- follows : who follows whom
-- The UNIQUE key blocks duplicate follows and the CHECK blocks
-- a user from following himself / herself.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS follows (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  follower_uid TEXT    NOT NULL REFERENCES users (firebase_uid) ON DELETE CASCADE,
  following_uid TEXT   NOT NULL REFERENCES users (firebase_uid) ON DELETE CASCADE,
  created_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (follower_uid, following_uid),
  CHECK (follower_uid <> following_uid)
);

CREATE INDEX IF NOT EXISTS idx_follows_follower  ON follows (follower_uid);
CREATE INDEX IF NOT EXISTS idx_follows_following ON follows (following_uid);

-- ------------------------------------------------------------
-- saved_posts : bookmarks (UNIQUE blocks duplicates)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS saved_posts (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_uid   TEXT    NOT NULL REFERENCES users (firebase_uid) ON DELETE CASCADE,
  post_id    INTEGER NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
  created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (user_uid, post_id)
);

CREATE INDEX IF NOT EXISTS idx_saved_user ON saved_posts (user_uid);

-- ------------------------------------------------------------
-- algorithm_settings : the three weights chosen in Algorithm Studio
-- One row per user, so the sliders are restored on the next visit.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS algorithm_settings (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  user_uid        TEXT    NOT NULL UNIQUE REFERENCES users (firebase_uid) ON DELETE CASCADE,
  recency_weight    REAL  NOT NULL DEFAULT 40,
  engagement_weight REAL  NOT NULL DEFAULT 35,
  affinity_weight   REAL  NOT NULL DEFAULT 25,
  updated_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- ------------------------------------------------------------
-- user_interactions : activity log used by the affinity signal
-- and shown on the Analytics page.
-- interaction_type is one of: like, comment, save
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS user_interactions (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  user_uid         TEXT    NOT NULL REFERENCES users (firebase_uid) ON DELETE CASCADE,
  post_id          INTEGER NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
  author_uid       TEXT    NOT NULL REFERENCES users (firebase_uid) ON DELETE CASCADE,
  interaction_type TEXT    NOT NULL CHECK (interaction_type IN ('like', 'comment', 'save')),
  created_at       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_interactions_user   ON user_interactions (user_uid, author_uid);
CREATE INDEX IF NOT EXISTS idx_interactions_author ON user_interactions (author_uid);
