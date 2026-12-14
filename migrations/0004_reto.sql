-- Reto diario: un resultado por cuenta y día (fecha local del teléfono).
-- Lo ven tus amigos (quién resolvió el de hoy y en cuántos intentos) y sirve
-- para recuperar la racha en otro teléfono. Nunca guarda las jugadas.
CREATE TABLE daily (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day TEXT NOT NULL,                 -- AAAA-MM-DD
  attempts INTEGER NOT NULL,
  solved INTEGER NOT NULL,           -- 1 resuelto, 0 rendido
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, day)
);
