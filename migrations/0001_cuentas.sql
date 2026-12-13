-- Cuentas con llaves de acceso (passkeys) y copia de las partidas en la nube.

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  -- SHA-256 del código de recuperación (100 bits aleatorios: no hace falta un hash lento).
  recovery_hash TEXT NOT NULL
);

CREATE TABLE credentials (
  id TEXT PRIMARY KEY,               -- id de la llave (base64url)
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  public_key TEXT NOT NULL,          -- clave pública (base64url); el servidor nunca ve la privada
  counter INTEGER NOT NULL DEFAULT 0,
  transports TEXT,
  created_at INTEGER NOT NULL,
  last_used_at INTEGER
);
CREATE INDEX credentials_user ON credentials(user_id);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,       -- SHA-256 del token de la cookie
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);

-- Retos de un solo uso para registrar o usar una llave; caducan en minutos.
CREATE TABLE challenges (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,                -- register | login | add
  challenge TEXT NOT NULL,
  user_id TEXT,
  username TEXT,
  expires_at INTEGER NOT NULL
);

CREATE TABLE games (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  game_id TEXT NOT NULL,
  rev TEXT NOT NULL,                 -- huella del contenido, para saber si cambió
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, game_id)
);

CREATE TABLE settings (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
