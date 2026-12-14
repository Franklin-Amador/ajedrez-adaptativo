-- Llama de racha: la racha de cada resultado del reto, calculada por el
-- servidor al guardarlo (POST /api/daily), para que la consulta de amigos la
-- lea de la última fila sin recorrer el historial.
--   Resuelto: días seguidos resueltos que acaban ese día.
--   Rendido: los que acababan el día anterior (la racha sigue viva ese día).
ALTER TABLE daily ADD COLUMN streak INTEGER NOT NULL DEFAULT 0;
