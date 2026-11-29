# Recommendation-Ranked Social Feed Studio

A college mini project that builds a small social feed and then **ranks it with an
explainable recommendation algorithm** based on three signals:

| Signal | Question it answers | Formula |
| --- | --- | --- |
| **Recency (R)** | How new is the post? | `R = 100 × 2^(−t / 24h)` |
| **Engagement (E)** | How much reaction did it get? | `E = 100 × log(1+p) / log(1+p_max)`, `p = likes + 2×comments + 3×shares` |
| **Affinity (A)** | How close is the viewer to the author? | follows + earlier likes + comments + saves (0–100) |

Final score = **R × wR + E × wE + A × wA**, where the three weights always add up to 100 %.
Move the sliders and the entire feed is re-scored and re-ordered instantly, with the full
breakdown of every post visible — so you can explain *exactly* why a post is on top.

> This is our own **educational** algorithm. It is not Instagram's (or anyone's) real
> proprietary ranking system.

---

## 1. What the project contains

- **Public landing page** explaining the three signals with a live worked example.
- **Authentication** with Firebase Authentication (register, login, logout, forgot
  password, persistent sessions) — plus a clearly-labelled **demo mode** so the app can
  be demonstrated before a Firebase project exists.
- **Dashboard** with real numbers from SQLite: your posts, likes received, comments
  received, followers, following, recent posts and quick navigation.
- **Ranked feed** with post creation, editing, deletion, likes, comments, saves,
  follow/unfollow, search, a chronological option, "sample data" badges and a
  **"Why this rank?"** panel on every post.
- **Algorithm Studio** (React) with three normalising sliders, presets
  (Chronological / Popularity Based / Personalized), reset, live re-ranking, per-post
  score breakdowns, a final-score chart and a chronological-vs-engagement-vs-personalised
  order comparison. Weights are saved per user in SQLite.
- **Analytics** page computed from the database: totals, most popular posts, highest
  engagement posts, score distribution, comparison table, your account stats and your
  affinity leaders.
- **Profile** page with avatar, name, username, bio, stats, own posts and profile editing.

Nothing on the site is hardcoded demo data in the UI: every number is read from SQLite.

---

## 2. Technology stack (and why)

| Layer | Technology | Notes |
| --- | --- | --- |
| Pages | HTML5 + CSS3 | 8 pages, one stylesheet set, responsive down to phone width |
| Interaction | Vanilla JavaScript | `js/feed.js`, `js/dashboard.js`, … |
| Interactive widgets | React 18 (JSX → prebuilt bundles) | Only Algorithm Studio + the ranking chart |
| Authentication | Firebase Authentication | Email/password, reset email, session persistence |
| Database | SQLite (`better-sqlite3`) | `database/project.db`, never served to the browser |
| Backend | Node.js **built-in `http` module** | No Express, no framework |
| Token verification | Firebase Admin SDK | UID is derived from the verified ID token, never from the browser |

No Python, PHP, Java, Next.js, Firestore, Realtime Database, Supabase, MongoDB or
PostgreSQL is used anywhere.

**Why React is bundled instead of loaded from a CDN:** the two React components are
compiled by esbuild into `js/algorithm-studio.bundle.js` and `js/ranking-chart.bundle.js`.
They are ordinary `<script>` files, so the pages stay plain HTML and everything works
offline. If you edit a `.jsx` file, rebuild with `npm run build`.

---

## 3. Folder structure

```
Mini_Project2/
├── index.html                 Public landing page (explains R, E, A)
├── login.html                 Login + forgot-password + demo sign-in
├── register.html              Registration
├── dashboard.html             Private dashboard
├── feed.html                  Ranked social feed
├── algorithm-studio.html      Slider playground (mounts React)
├── analytics.html             Analytics from real data
├── profile.html               Profile (own or ?u=username)
│
├── css/
│   ├── style.css              Design tokens, shell, buttons, cards, forms
│   ├── auth.css               Login / register layout
│   ├── dashboard.css          Dashboard, analytics, profile, studio layout
│   ├── feed.css               Feed, post cards, score breakdown, charts
│   └── responsive.css         Tablet + phone layouts, bottom nav
│
├── js/
│   ├── firebase-config.js     ← paste your Firebase web config here
│   ├── auth.js                Firebase auth + demo session handling + page guards
│   ├── api.js                 fetch wrapper + shared UI helpers (shell, toasts…)
│   ├── ranking-core.js        THE algorithm (used by the browser AND the server)
│   ├── feed.js                Feed page logic
│   ├── dashboard.js           Dashboard logic
│   ├── algorithm.js           Bridges the page with the React Studio
│   ├── analytics.js           Analytics page logic
│   ├── profile.js             Profile page logic
│   ├── algorithm-studio.bundle.js   built from react/AlgorithmStudio.jsx
│   ├── ranking-chart.bundle.js      built from react/RankingChart.jsx
│   └── vendor/                Firebase compat SDK files (downloaded by npm run vendor)
│
├── react/
│   ├── AlgorithmStudio.jsx    Sliders, presets, breakdowns, comparison table
│   └── RankingChart.jsx       Small SVG bar chart
│
├── server/
│   ├── server.js              HTTP server + JSON API + static files + auth
│   ├── db.js                  SQLite connection + schema bootstrap
│   └── serviceAccountKey.json (you create this — gitignored)
│
├── database/
│   ├── schema.sql             Tables, constraints, indexes
│   ├── seed.js                Creates the DB and inserts sample data
│   └── project.db             Created locally (gitignored)
│
├── scripts/vendor.js          Downloads the Firebase browser SDK
├── package.json
└── README.md
```

---

## 4. Prerequisites

- **Node.js 18 or newer** (tested with Node 22) and npm — <https://nodejs.org>
- **VS Code** with its integrated terminal (recommended)
- A modern browser (Chrome / Edge / Firefox)
- *Optional:* a Firebase project (free Spark plan is enough) for real authentication
- *Optional:* DB Browser for SQLite (<https://sqlitebrowser.org>) to look inside the database

Check your versions in the VS Code terminal (`Terminal → New Terminal`):

```powershell
node -v
npm -v
```

---

## 5. Quick start (demo mode — 2 minutes)

Demo mode is the **default** when `js/firebase-config.js` has no `apiKey`. It lets you
sign in as a seeded sample account so the feed and the algorithm can be demonstrated
without any Firebase project. It is labelled in the UI, and no passwords are stored.

Open the project folder in VS Code (`File → Open Folder…`), then run:

```powershell
npm install
npm run db:init
npm start
```

You should see:

```
  Recommendation-Ranked Social Feed Studio
  ---------------------------------------
  Local server : http://127.0.0.1:3000
  Database     : database/project.db
  Firebase Auth: not configured
    -> Service account key not found (server\serviceAccountKey.json). Firebase accounts cannot be verified yet.
  Demo mode    : ON (local demo sessions, no passwords)
```

Open <http://127.0.0.1:3000> in your browser and click **Sign in**. Because Firebase is not
configured yet, a **Demo mode** panel appears below the sign-in form.

### Demo accounts (seeded in SQLite)

| Username | Name |
| --- | --- |
| `priya.codes` | Priya Sharma |
| `arjunbuilds` | Arjun Mehta |
| `sara.designs` | Sara Khan |
| `devops.dev` | Dev Patel |
| `neha.notes` | Neha Rao |

On the login page, click a username chip in the **Demo mode** panel (or type one into the
field) and press **Continue in demo mode**. The registration form also works in demo mode:
no password is stored, and the username you choose is written to SQLite.

**What demo mode does NOT do:** it does not create Firebase accounts or verify ID tokens.
It exists so the college demonstration never fails because of a missing cloud project.
The server still signs the demo session itself (HMAC, stored in `database/.demo-secret`),
so a browser can never claim to be another user.

Useful extra commands:

```powershell
npm run dev       # same server with auto-restart on file changes
npm run db:reset  # wipe every table and re-insert the sample data
npm run build     # rebuild the React bundles after editing react/*.jsx
```

Stop the server with `Ctrl + C` in the terminal.

---

## 6. Connect real Firebase Authentication

You only need this for real email/password accounts. Everything else already works.

### Step 1 — Create the project

1. Go to <https://console.firebase.google.com> and click **Add project**.
2. Name it (e.g. `rankedfeed-studio`), disable Google Analytics if you like, click **Create**.

### Step 2 — Enable Email/Password sign-in

1. In the left menu open **Build → Authentication** → **Get started**.
2. Open the **Sign-in method** tab → **Email/Password** → toggle **Enable** → **Save**.
3. (Optional) On the **Templates** tab, check the password-reset email text.

### Step 3 — Add a web app and copy the config

1. **Project settings** (gear icon) → **General** → scroll to **Your apps** →
   **</> Web**.
2. Register the app (nickname `rankedfeed-web`), skip Hosting.
3. Copy the `firebaseConfig` object it shows.
4. Paste the six values into **`js/firebase-config.js`**:

```js
window.FIREBASE_CONFIG = {
  apiKey: 'AIza…',
  authDomain: 'rankedfeed-studio.firebaseapp.com',
  projectId: 'rankedfeed-studio',
  storageBucket: 'rankedfeed-studio.appspot.com',
  messagingSenderId: '1234567890',
  appId: '1:1234567890:web:abcdef123456'
};
```

These web values are **public by design** (they identify the project, they are not
secrets). Never paste a *service account* key into this file.

### Step 4 — Create the Admin service account key

The Node server needs this to verify ID tokens on every protected API call.

1. **Project settings → Service accounts → Generate new private key** → **Generate key**.
2. A `.json` file downloads. Rename it to **`serviceAccountKey.json`** and move it into
   the **`server/`** folder:

```
Mini_Project2/
└── server/
    └── serviceAccountKey.json   ← here
```

3. That path is already in `.gitignore`. **Never commit, screenshot or share this file.**

### Step 5 — Restart and register

```powershell
npm start
```

Visit `http://127.0.0.1:3000/api/health` — you should now see
`"firebaseConfigured": true`. Open `register.html`, create an account, and the profile row
is written to SQLite with the Firebase UID.

If you want demo sign-in gone, create a `.env` file (copy `.env.example`) and set:

```
DEMO_MODE=false
```

### Where passwords live

Passwords are handled **only** by Firebase Authentication. SQLite stores the profile
(full name, username, email, bio, avatar URL) keyed by `firebase_uid` — never a password
or password hash.

---

## 7. How the algorithm works

All of it lives in **`js/ranking-core.js`** — one file, used by the browser (instant
re-ranking) and by the server (authoritative scores), so both always agree.

### 7.1 Recency

```
R = 100 × 2^(−t / H)        t = post age in hours, H = half-life = 24 h
```

A post that is 24 h old keeps exactly half of its recency score; one 48 h old keeps a
quarter. R is always between 0 and 100.

### 7.2 Engagement

```
p = likes + 2 × comments + 3 × shares
E = 100 × log(1 + p) / log(1 + p_max)
```

`p_max` is the engagement points of the **most engaging post in the database**, so a post's
score is the same on the feed, the profile and the analytics page. Logarithmic
normalisation stops one viral post from flattening every other post's score. If a post has
no shares, shares are treated as 0. If the database has no engagement at all, E = 0.

### 7.3 Affinity (transparent, additive, capped at 100)

| Rule | Points |
| --- | --- |
| You follow the author | **+40** |
| Each of the author's posts you liked (max 4 posts) | +6 (max +20) |
| Each comment you wrote on the author's posts (max 4) | +6 (max +20) |
| Each of the author's posts you saved (max 4) | +5 (max +20) |

A = MIN(100, sum of the above). Every card and the Studio list the exact points used.

### 7.4 Final score

```
Final = (R × wR) + (E × wE) + (A × wA)
```

Weights arrive as any three numbers (for example the raw slider values 50/50/50), and
`normalizeWeights()` rescales them so they always total exactly 100 %:

```
w' = 100 × w / (wR + wE + wA)      50 / 50 / 50  →  33.3 / 33.3 / 33.4
```

Posts are sorted by Final score (descending); equal scores fall back to the newer post.

### 7.5 Worked example (default weights 40 / 35 / 25)

A post by an author you follow, 5 hours old, with 3 likes, 2 comments and 9 shares:

```
p = 3 + 2×2 + 3×9 = 34          (34 is the database maximum, so E = 100)
R = 100 × 2^(−5/24) = 86.5
A = 40 (follow) + 12 (2 earlier likes) + 6 (1 comment) + 5 (1 save) = 63.0

Recency contribution   86.5 × 0.40 = 34.6
Engagement contribution 100.0 × 0.35 = 35.0
Affinity contribution    63.0 × 0.25 = 15.8
Final score                          = 85.4
```

That is exactly the breakdown the feed's **Why this rank?** panel and the Studio cards
show.

### 7.6 Presets

| Preset | Weights (R / E / A) | What you see |
| --- | --- | --- |
| Chronological | 100 / 0 / 0 | Newest first — proves the recency formula alone reproduces time order |
| Popularity Based | 0 / 100 / 0 | Ordered purely by engagement points |
| Personalized | 40 / 35 / 25 | The default balanced mix |
| Reset | 40 / 35 / 25 | Restores the default and saves it |

Moving one slider rebalances the other two so the total stays 100 %, then every post is
re-scored in the browser — no reload, no API call. The weights are then saved with
`PUT /api/algorithm-settings` (debounced) into the `algorithm_settings` table and loaded
again on your next visit.

---

## 8. Database design (`database/schema.sql`)

| Table | Columns | Rules |
| --- | --- | --- |
| `users` | id, firebase_uid, full_name, email, username, profile_image, bio, created_at | `firebase_uid` and `username` unique |
| `posts` | id, author_uid, content, image_url, likes_count, comments_count, shares_count, created_at | FK → users, `is_sample` flag for seed data |
| `likes` | id, post_id, user_uid, created_at | UNIQUE(post_id, user_uid) |
| `comments` | id, post_id, user_uid, comment_text, created_at | FK → posts, users |
| `follows` | id, follower_uid, following_uid, created_at | UNIQUE pair + `CHECK (follower_uid <> following_uid)` |
| `saved_posts` | id, user_uid, post_id, created_at | UNIQUE(post_id, user_uid) |
| `algorithm_settings` | id, user_uid, recency_weight, engagement_weight, affinity_weight, updated_at | one row per user |
| `user_interactions` | id, user_uid, post_id, author_uid, interaction_type, created_at | interaction log: `like`, `comment` or `save` |

Every query uses **bound parameters** (`?`) — no string concatenation — and every write
checks ownership: the API derives your UID from the verified token, so you cannot edit or
delete someone else's post (verified in testing: 403).

Inspect the data yourself:

```powershell
# with the sqlite3 CLI installed
sqlite3 database/project.db "SELECT id, author_uid, likes_count FROM posts;"
```

or open `database/project.db` in DB Browser for SQLite. The file is **never** served by
the web server (`GET /database/project.db` returns 404), and it is gitignored.

---

## 9. API reference (Node `http`, JSON only)

All protected routes require `Authorization: Bearer <Firebase ID token>` (or the signed
demo token) and derive the user from that token.

| Method | Route | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Server status, Firebase configured?, demo mode? |
| GET | `/api/config` | Public runtime config for the frontend |
| GET | `/api/users/check-username?username=` | Live username availability |
| POST | `/api/demo/session` | Demo login (only while Firebase is not configured) |
| POST | `/api/users/sync` | Create/update the SQLite profile after Firebase sign-up |
| GET / PATCH | `/api/me` | Read or update your profile |
| GET | `/api/profile?username=` | Public profile, stats, follow state, posts |
| GET | `/api/feed?sort=recommended\|chronological&search=` | Scored feed |
| GET | `/api/saved` | Your saved posts |
| POST | `/api/posts` | Create a post |
| PATCH / DELETE | `/api/posts/:id` | Edit / delete **your** post |
| POST / DELETE | `/api/posts/:id/like` | Like / unlike |
| GET / POST | `/api/posts/:id/comments` | List / add comments |
| POST / DELETE | `/api/users/:uid/follow` | Follow / unfollow |
| POST / DELETE | `/api/posts/:id/save` | Save / unsave |
| GET / PUT | `/api/algorithm-settings` | Load / save your weights |
| GET | `/api/dashboard` | Counters + recent posts + top picks |
| GET | `/api/analytics` | Totals, leaders, distribution, comparisons |
| GET | `/api/search?q=` | Search posts and usernames |

Errors are JSON with a machine-readable `code` (`unauthenticated`, `username_taken`,
`profile_missing`, `auth_not_configured`, …) and a readable `message`.

---

## 10. Testing checklist

Run through this before the viva. Each row is a real behaviour, not a mock.

| # | Test | Expected |
| --- | --- | --- |
| 1 | Register (Firebase mode) | Profile row created, redirected to dashboard |
| 2 | Login / logout | Logged-in pages load; after logout a private page redirects to `login.html?next=…` |
| 3 | Refresh while logged in | Still logged in (Firebase persistence / demo token) |
| 4 | Edit profile | New name, username or bio appears immediately; duplicate username shows an error |
| 5 | Create / edit / delete a post | Post appears at the top; edit keeps the score; delete confirms first |
| 6 | Like / unlike | Count changes, button state changes, score badge updates, no duplicate rows |
| 7 | Comment | Appears instantly, count increases, engagement score increases |
| 8 | Follow / unfollow | Follower count changes and the author's posts jump/drop in score (affinity) |
| 9 | Save / unsave | Saved tab fills/empties; unsaving in the Saved tab removes the card |
| 10 | Recency | Chronological preset reproduces newest-first order exactly |
| 11 | Engagement | Popularity preset orders posts by `likes + 2×comments + 3×shares` |
| 12 | Affinity | Following an author raises their posts' affinity to at least 40 |
| 13 | Final score | Panel shows `R×wR + E×wE + A×wA` = final score (check one by hand) |
| 14 | Slider re-ranking | Moving a slider changes order instantly without a page reload |
| 15 | Save / load weights | Reload the Studio: the sliders keep your values (also in `algorithm_settings`) |
| 16 | Analytics | Totals match the SQLite rows; distribution buckets add up to the post count |
| 17 | Responsive | At phone width the sidebar becomes a bottom bar and nothing is cut off |

Also check the browser console: the only expected message is React DevTools' development
notice. No failed API requests should appear.

The backend was additionally tested with an automated script covering 37 checks
(auth gating, CRUD, double-like prevention, self-follow rejection, cross-user
edit/delete → 403, weight normalisation, analytics totals, database file not exposed).
Real Firebase sign-in requires your own project and service-account key (step 6).

---

## 11. Troubleshooting

| Symptom | Fix |
| --- | --- |
| `EADDRINUSE` on start | Another process uses port 3000. Change `PORT` in `.env` or stop the other app. |
| `better-sqlite3` install error | Use Node 18+ (check with `node -v`). On Windows, install the "Desktop development with C++" workload from Visual Studio Build Tools, then `npm install` again. |
| `Service account key not found` | Expected until you add `server/serviceAccountKey.json`; login falls back to demo mode. |
| `auth_not_configured` on login | The web config is filled in but the server key is missing — do step 6.4. |
| "Firebase is not configured yet" banner | Fill in `js/firebase-config.js` (step 6.3) and refresh. |
| Login page still offers demo mode | Set `DEMO_MODE=false` in `.env` and restart. |
| Database looks empty | `npm run db:init` (creates + seeds). `npm run db:reset` wipes and reseeds. |
| Edited a `.jsx` file but nothing changed | `npm run build`, then refresh (hard-refresh with `Ctrl + F5`). |
| Forgot-password email never arrives | Check spam; it needs a real Firebase project (demo mode has no email sending). |

---

## 12. Good to know

- **Sample data is labelled.** The five seed users and nine seed posts carry
  `posts.is_sample = 1` and show a "Sample data" badge. Anything you create yourself is
  shown without the badge — the analytics page states how many sample posts exist.
- **No secrets in Git.** `database/project.db`, `server/serviceAccountKey.json`,
  `database/.demo-secret` and `.env` are all in `.gitignore`. Only `js/firebase-config.js`
  (public web config) is committed.
- **Instagram Graph API (optional).** Not wired in, because it needs an approved Meta app,
  a business account and a server-side access token. If you add it, keep the token on the
  server, fetch media there, and insert the results as normal posts — never invent
  Instagram data and never call it sample data. Without credentials, no Instagram data is
  shown anywhere.
- **Security model in one line:** Firebase proves *who* you are; the server verifies that
  proof and then decides *what* you may read or change; SQLite stores the content.

---

## 13. Five-minute viva script

1. **Landing page** — read the three formulas and the worked example out loud.
2. **Log in** as `priya.codes` (demo) → **Dashboard**: totals come from SQLite.
3. **Feed** — point at `#1`: open **Why this rank?** and read R, E, A, the contributions
   and the arithmetic.
4. Like the post, add a comment, then reopen the panel: the engagement score and final
   score moved.
5. Follow a new author: their posts rise because affinity gained +40.
6. **Algorithm Studio** — drag Recency to 100 %: the order becomes newest-first
   (Chronological preset does the same). Drag Engagement to 100 %: the order becomes
   engagement order. Back to Personalized: reload the page to prove the weights were saved.
7. **Analytics** — totals, leaders, distribution and the three-way order comparison.
8. **Profile** — edit the bio, show it saved, then open another user's profile and follow.
9. Resize the window to phone width to show the responsive layout.



---

## 14. Quality Assurance Contribution & Integration Validation

### Integration Validation

The application contains multiple connected components.
The following integration areas are important to verify:

- Frontend and backend communication through API requests.
- Node.js server connectivity with the SQLite database.
- User authentication and session handling.
- Communication between the ranking algorithm and feed interface.
- Saving and loading user ranking preferences.

### Functional Validation

The following features should be checked:

- Login and registration functionality.
- Post creation, editing and deletion.
- Like, comment, save and follow operations.
- Recency, Engagement and Affinity calculations.
- Dynamic feed re-ranking when slider values change.
- Dashboard and analytics data consistency.

### Quality Assurance Process

1. Identify the feature or module to be tested.
2. Define the expected behaviour.
3. Execute the test and observe the actual result.
4. Compare actual and expected results.
5. Record any issue found.
6. Verify the issue again after a fix.

### Issue Tracking Format

| Test ID | Feature | Issue Description | Status |
|---|---|---|---|
| QA-01 | Login | Pending verification | Not Tested |
| QA-02 | Feed Ranking | Pending verification | Not Tested |
| QA-03 | Algorithm Sliders | Pending verification | Not Tested |
| QA-04 | Analytics | Pending verification | Not Tested |

### Quality Goal

The goal of quality assurance is to improve
application reliability, correct data flow,
consistent ranking results and a smooth user experience.

