/**
 * seed.js - creates the SQLite database and fills it with clearly-labelled
 * SAMPLE data so the feed and the ranking algorithm can be demonstrated
 * immediately.
 *
 *   npm run db:init    create the file + schema, add sample data if empty
 *   npm run db:reset   empty every table and seed the sample data again
 *
 * Every sample post is stored with is_sample = 1 and is shown with a
 * "Sample data" badge in the interface.
 */
const RESET = process.argv.includes('--reset');

const { getDb, isDatabaseEmpty } = require('../server/db');

const db = getDb();

if (RESET) {
  // Deleting rows (instead of deleting the file) also works on Windows while
  // the Node server is still running and has the database open.
  const tables = [
    'likes', 'comments', 'saved_posts', 'follows', 'user_interactions',
    'posts', 'algorithm_settings', 'users'
  ];
  const clear = db.transaction(() => {
    tables.forEach((table) => db.prepare(`DELETE FROM ${table}`).run());
  });
  clear();
  console.log('Emptied every table in database/project.db.');
}

if (!isDatabaseEmpty(db) && !RESET) {
  console.log('Database already contains users - nothing was seeded.');
  console.log('Run "npm run db:reset" if you want fresh sample data.');
  process.exit(0);
}

/** ISO timestamp for "n hours ago", so recency scores stay meaningful. */
function hoursAgo(hours) {
  return new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
}

/* ------------------------------------------------------------------ */
/* Sample people                                                       */
/* ------------------------------------------------------------------ */
const people = [
  { uid: 'demo:priya', name: 'Priya Sharma', username: 'priya.codes', email: 'priya@demo.local',
    bio: 'Front-end developer. CSS is my love language.', image: null },
  { uid: 'demo:arjun', name: 'Arjun Mehta', username: 'arjunbuilds', email: 'arjun@demo.local',
    bio: 'Backend + databases. Building small things that work.', image: null },
  { uid: 'demo:sara', name: 'Sara Khan', username: 'sara.designs', email: 'sara@demo.local',
    bio: 'UI/UX design student. Sketching interfaces all day.', image: null },
  { uid: 'demo:dev', name: 'Dev Patel', username: 'devops.dev', email: 'dev@demo.local',
    bio: 'Automating everything, one script at a time.', image: null },
  { uid: 'demo:neha', name: 'Neha Rao', username: 'neha.notes', email: 'neha@demo.local',
    bio: 'Final year CS student. Notes, coffee, repeat.', image: null }
];

/* ------------------------------------------------------------------ */
/* Sample posts (hoursAgo controls the recency score)                  */
/* ------------------------------------------------------------------ */
const posts = [
  {
    author: 'demo:priya', hours: 0.8, shares: 6,
    content: 'Shipped the final build of our campus event app today. The dark-mode toggle took three attempts but the gradient finally looks right. Small wins!',
    image: 'assets/images/post-desk.svg',
    likers: ['demo:arjun', 'demo:sara', 'demo:neha', 'demo:dev'],
    comments: [
      { by: 'demo:sara', text: 'That gradient is so smooth - what palette did you use?' },
      { by: 'demo:arjun', text: 'Congrats on shipping! Deploying is always the scary part.' }
    ]
  },
  {
    author: 'demo:sara', hours: 2.5, shares: 2,
    content: 'Redesigned our library app home screen around one question: what does the student want to do in the next 10 seconds? Reduced the home screen from 11 buttons to 4.',
    image: 'assets/images/post-sketches.svg',
    likers: ['demo:priya', 'demo:neha'],
    comments: [{ by: 'demo:priya', text: 'Fewer buttons is always the right answer.' }]
  },
  {
    author: 'demo:arjun', hours: 5, shares: 9,
    content: 'Spent the morning replacing a slow JOIN with a couple of indexes and the query went from 480 ms to 12 ms. Indexes are the most underrated part of SQL.',
    image: null,
    likers: ['demo:dev', 'demo:priya', 'demo:neha'],
    comments: [
      { by: 'demo:dev', text: 'The EXPLAIN QUERY PLAN habit changed my life.' },
      { by: 'demo:priya', text: 'Saving this for my databases viva.' }
    ]
  },
  {
    author: 'demo:neha', hours: 9, shares: 1,
    content: 'Study group notes for Unit 4 (recommendation systems) are finally complete. 14 pages, 3 diagrams, one very tired brain.',
    image: 'assets/images/post-notes.svg',
    likers: ['demo:sara'],
    comments: [{ by: 'demo:sara', text: 'Please share the diagrams, they look amazing.' }]
  },
  {
    author: 'demo:dev', hours: 13, shares: 4,
    content: 'Wrote a tiny script that backs up our project database every night at 2 AM. 40 lines, zero dependencies, endless peace of mind.',
    image: null,
    likers: ['demo:arjun', 'demo:neha'],
    comments: []
  },
  {
    author: 'demo:priya', hours: 20, shares: 0,
    content: 'Hot take: a feed that only sorts by newest is not a recommendation system, it is a reverse-ordered list. Context and interest have to count for something.',
    image: null,
    likers: ['demo:arjun', 'demo:sara', 'demo:dev', 'demo:neha'],
    comments: [
      { by: 'demo:arjun', text: 'Exactly what we are building in our mini project.' },
      { by: 'demo:dev', text: 'Engagement weight says hello.' }
    ]
  },
  {
    author: 'demo:sara', hours: 27, shares: 1,
    content: 'Colour accessibility check: our new dashboard passes AA contrast on every text style. It took four shades of grey to get there.',
    image: 'assets/images/post-colour.svg',
    likers: ['demo:priya'],
    comments: []
  },
  {
    author: 'demo:arjun', hours: 38, shares: 3,
    content: 'Reading about logarithmic normalisation today. Turns out a viral post with 500 likes and a small post with 8 likes do not have to live in totally different score ranges.',
    image: null,
    likers: ['demo:neha', 'demo:priya', 'demo:dev', 'demo:sara'],
    comments: [{ by: 'demo:neha', text: 'This is going straight into our theory section.' }]
  },
  {
    author: 'demo:neha', hours: 55, shares: 0,
    content: 'Reminder to my future self: always read the assignment rubric before writing 600 lines of code. Two features were not even required.',
    image: null,
    likers: ['demo:sara', 'demo:arjun'],
    comments: [{ by: 'demo:dev', text: 'We have all been there.' }]
  }
];

/* ------------------------------------------------------------------ */
/* Insert everything inside one transaction                            */
/* ------------------------------------------------------------------ */
const insertUser = db.prepare(`
  INSERT INTO users (firebase_uid, full_name, email, username, profile_image, bio, created_at)
  VALUES (@uid, @name, @email, @username, @image, @bio, @created_at)
`);
const insertPost = db.prepare(`
  INSERT INTO posts (author_uid, content, image_url, shares_count, is_sample, created_at)
  VALUES (@author, @content, @image, @shares, 1, @created_at)
`);
const insertLike = db.prepare(`
  INSERT OR IGNORE INTO likes (post_id, user_uid, created_at) VALUES (?, ?, ?)
`);
const insertComment = db.prepare(`
  INSERT INTO comments (post_id, user_uid, comment_text, created_at) VALUES (?, ?, ?, ?)
`);
const insertFollow = db.prepare(`
  INSERT OR IGNORE INTO follows (follower_uid, following_uid, created_at) VALUES (?, ?, ?)
`);
const insertSaved = db.prepare(`
  INSERT OR IGNORE INTO saved_posts (user_uid, post_id, created_at) VALUES (?, ?, ?)
`);
const insertInteraction = db.prepare(`
  INSERT INTO user_interactions (user_uid, post_id, author_uid, interaction_type, created_at)
  VALUES (?, ?, ?, ?, ?)
`);
const insertSettings = db.prepare(`
  INSERT OR IGNORE INTO algorithm_settings (user_uid, recency_weight, engagement_weight, affinity_weight, updated_at)
  VALUES (?, 40, 35, 25, ?)
`);

const seed = db.transaction(() => {
  const created = hoursAgo(24 * 30);
  for (const person of people) {
    insertUser.run({ ...person, created_at: created });
    insertSettings.run(person.uid, created);
  }

  const postIds = [];
  for (const post of posts) {
    const createdAt = hoursAgo(post.hours);
    const info = insertPost.run({
      author: post.author,
      content: post.content,
      image: post.image,
      shares: post.shares || 0,
      created_at: createdAt
    });
    const postId = info.lastInsertRowid;
    postIds.push(postId);

    for (const liker of post.likers) {
      insertLike.run(postId, liker, createdAt);
      insertInteraction.run(liker, postId, post.author, 'like', createdAt);
    }
    for (const comment of post.comments) {
      const commentedAt = hoursAgo(Math.max(0.1, post.hours - 0.5));
      insertComment.run(postId, comment.by, comment.text, commentedAt);
      insertInteraction.run(comment.by, postId, post.author, 'comment', commentedAt);
    }
  }

  // Keep the cached counters equal to the real rows.
  db.exec(`
    UPDATE posts SET
      likes_count    = (SELECT COUNT(*) FROM likes    WHERE likes.post_id    = posts.id),
      comments_count = (SELECT COUNT(*) FROM comments WHERE comments.post_id = posts.id)
  `);

  // A small social graph so the affinity signal has something to work with.
  const follows = [
    ['demo:priya', 'demo:sara'],
    ['demo:priya', 'demo:arjun'],
    ['demo:priya', 'demo:dev'],
    ['demo:arjun', 'demo:priya'],
    ['demo:arjun', 'demo:dev'],
    ['demo:sara', 'demo:priya'],
    ['demo:sara', 'demo:neha'],
    ['demo:dev', 'demo:arjun'],
    ['demo:neha', 'demo:priya'],
    ['demo:neha', 'demo:sara']
  ];
  for (const [follower, following] of follows) {
    insertFollow.run(follower, following, hoursAgo(24 * 10));
  }

  // Priya saved two posts, which also feeds her affinity score.
  const savedByPriya = [postIds[1], postIds[2]];
  savedByPriya.forEach((postId, i) => {
    insertSaved.run('demo:priya', postId, hoursAgo(12 - i));
    const author = db.prepare('SELECT author_uid FROM posts WHERE id = ?').get(postId).author_uid;
    insertInteraction.run('demo:priya', postId, author, 'save', hoursAgo(12 - i));
  });
});

seed();

const counts = {
  users: db.prepare('SELECT COUNT(*) AS n FROM users').get().n,
  posts: db.prepare('SELECT COUNT(*) AS n FROM posts').get().n,
  likes: db.prepare('SELECT COUNT(*) AS n FROM likes').get().n,
  comments: db.prepare('SELECT COUNT(*) AS n FROM comments').get().n,
  follows: db.prepare('SELECT COUNT(*) AS n FROM follows').get().n
};

console.log('Sample data inserted into database/project.db');
console.log(counts);
console.log('Demo logins on the login page (demo mode): priya.codes, arjunbuilds, sara.designs, devops.dev, neha.notes');
