-- Avisos de invitación con la app cerrada (Web Push). Una fila por navegador
-- que los activó. La dirección (endpoint) la da el servicio de avisos del
-- navegador; no se guardan claves de cifrado porque los avisos van vacíos.
-- Cada fila cuelga de la sesión: al cerrarla (o caducar) deja de avisar.
CREATE TABLE push_subs (
  endpoint TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_hash TEXT NOT NULL REFERENCES sessions(token_hash) ON DELETE CASCADE,
  created_at INTEGER NOT NULL
);
CREATE INDEX push_subs_user ON push_subs(user_id);
CREATE INDEX push_subs_session ON push_subs(session_hash);
