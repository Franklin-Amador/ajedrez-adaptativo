-- Perfil público, amigos, bloqueos, presencia e invitaciones a partidas.

-- Lo único que otras personas (solo amigos) pueden ver de una cuenta. Lo
-- calcula el dispositivo a partir de su historial: nunca hay partidas aquí.
CREATE TABLE profiles (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  banner TEXT NOT NULL,
  stats TEXT NOT NULL,               -- JSON: partidas, G/T/P, precisión
  achievements TEXT NOT NULL,        -- JSON: ids de logros conseguidos
  updated_at INTEGER NOT NULL
);

-- Una fila por pareja, con user_a < user_b para que no haya duplicados.
CREATE TABLE friendships (
  user_a TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_b TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL,              -- pending | accepted
  requested_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_a, user_b)
);
CREATE INDEX friendships_b ON friendships(user_b);

CREATE TABLE blocks (
  blocker_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (blocker_id, blocked_id)
);
CREATE INDEX blocks_blocked ON blocks(blocked_id);

-- Última vez que la app de cada cuenta preguntó por novedades (en línea = hace poco).
CREATE TABLE presence (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  last_seen INTEGER NOT NULL
);

-- Invitación a una sala ya creada; caduca en minutos.
CREATE TABLE invites (
  id TEXT PRIMARY KEY,
  from_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  room_code TEXT NOT NULL,
  status TEXT NOT NULL,              -- pending | declined
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX invites_to ON invites(to_id);
CREATE INDEX invites_from ON invites(from_id);
