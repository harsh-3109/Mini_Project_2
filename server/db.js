/**
 * db.js - one shared SQLite connection for the whole Node.js server.
 *
 * The database file lives in database/project.db and is NEVER served to the
 * browser. The browser can only read data through the JSON APIs in server.js.
 */
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const SCHEMA_PATH = path.join(__dirname, '..', 'database', 'schema.sql');
const DB_PATH = process.env.DB_PATH
  ? path.resolve(process.env.DB_PATH)
  : path.join(__dirname, '..', 'database', 'project.db');

let connection = null;

/** Open (once) and return the SQLite connection. */
function getDb() {
  if (connection) return connection;

  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  connection = new Database(DB_PATH);
  connection.pragma('journal_mode = WAL');
  connection.pragma('foreign_keys = ON');

  // The schema uses CREATE TABLE IF NOT EXISTS, so it is safe to run on
  // every start. That also means a fresh clone only needs "npm start".
  const schema = fs.readFileSync(SCHEMA_PATH, 'utf8');
  connection.exec(schema);

  return connection;
}

/** True when the database file was created by this process (empty project). */
function isDatabaseEmpty(db) {
  const row = db.prepare('SELECT COUNT(*) AS n FROM users').get();
  return row.n === 0;
}

module.exports = { getDb, isDatabaseEmpty, DB_PATH, SCHEMA_PATH };
