-- Christmas Gift Draw: Cloudflare D1 schema
-- Run this once against your new D1 database.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS wishlists (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  invite_code TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS gifts (
  id TEXT PRIMARY KEY,
  wishlist_id TEXT NOT NULL REFERENCES wishlists(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  price REAL NOT NULL CHECK(price >= 0),
  product_url TEXT,
  reserved INTEGER NOT NULL DEFAULT 0 CHECK(reserved IN (0,1)),
  reserved_by TEXT,
  reserved_at INTEGER,
  reservation_key TEXT UNIQUE,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_gifts_wishlist_available ON gifts(wishlist_id,reserved,price);

CREATE TABLE IF NOT EXISTS owner_sessions (
  token_hash TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_owner_sessions_expiry ON owner_sessions(expires_at);

CREATE TABLE IF NOT EXISTS draw_sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  wishlist_id TEXT NOT NULL REFERENCES wishlists(id) ON DELETE CASCADE,
  budget REAL NOT NULL CHECK(budget > 0),
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_draw_sessions_token ON draw_sessions(token_hash);

CREATE TABLE IF NOT EXISTS session_gifts (
  session_id TEXT NOT NULL REFERENCES draw_sessions(id) ON DELETE CASCADE,
  gift_id TEXT NOT NULL UNIQUE REFERENCES gifts(id),
  created_at INTEGER NOT NULL,
  PRIMARY KEY(session_id,gift_id)
);
CREATE INDEX IF NOT EXISTS idx_session_gifts_session ON session_gifts(session_id);
