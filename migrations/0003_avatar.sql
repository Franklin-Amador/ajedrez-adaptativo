-- Avatar del perfil público (emblema de src/avatars.ts). Las filas que ya
-- existen se quedan con el de serie.
ALTER TABLE profiles ADD COLUMN avatar TEXT NOT NULL DEFAULT 'brote';
