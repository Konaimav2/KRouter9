// Per-key rolling request/token windows, concurrency tracking and share links.
// Additive/idempotent so both fresh DBs (declarative schema) and old DBs converge.
const migration = {
  version: 7,
  name: "key-limits-and-share-links",
  up(db) {
    const columns = db.all("PRAGMA table_info(apiKeys)");
    const existing = new Set(columns.map((col) => col.name));
    const additions = [
      ["perHourLimit", "INTEGER DEFAULT 0"],
      ["perDayLimit", "INTEGER DEFAULT 0"],
      ["concurrencyLimit", "INTEGER DEFAULT 0"],
      ["perDayTokenLimit", "INTEGER DEFAULT 0"],
    ];
    for (const [name, definition] of additions) {
      if (!existing.has(name)) {
        db.exec(`ALTER TABLE apiKeys ADD COLUMN ${name} ${definition}`);
      }
    }

    db.exec(`
      CREATE TABLE IF NOT EXISTS keyActivity (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        keyId TEXT NOT NULL,
        ts TEXT NOT NULL
      )
    `);
    db.exec(`CREATE INDEX IF NOT EXISTS idx_ka_key_ts ON keyActivity(keyId, ts)`);
    db.exec(`CREATE INDEX IF NOT EXISTS idx_ka_ts ON keyActivity(ts)`);

    db.exec(`
      CREATE TABLE IF NOT EXISTS shareLinks (
        id TEXT PRIMARY KEY,
        apiKeyId TEXT NOT NULL,
        token TEXT UNIQUE NOT NULL,
        tokenHash TEXT UNIQUE NOT NULL,
        note TEXT,
        expiresAt TEXT,
        isActive INTEGER DEFAULT 1,
        createdAt TEXT NOT NULL,
        lastViewedAt TEXT
      )
    `);
    db.exec(`CREATE INDEX IF NOT EXISTS idx_sl_key ON shareLinks(apiKeyId)`);
    db.exec(`CREATE INDEX IF NOT EXISTS idx_sl_hash ON shareLinks(tokenHash)`);
  },
};

export default migration;
