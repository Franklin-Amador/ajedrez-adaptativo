# Ajedrez Adaptativo

Ajedrez para PC y teléfono (PWA) contra una IA basada en Stockfish que guarda
cada partida con tiempos y evaluaciones, como base para que la IA aprenda tu
forma de jugar. Diseño y piezas originales.

Plan completo y fases siguientes: [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md).

## Uso

```powershell
npm install
npm run dev        # http://localhost:5173 (y en la red local por tu IP)
npm test           # pruebas unitarias
npm run build      # genera dist/ para publicar
npm run preview    # sirve dist/ localmente
```

En el teléfono, en el mismo Wi-Fi, abre `http://<IP-del-PC>:5173`. Para
**instalarla** como app hace falta HTTPS: publica `dist/` en un hosting estático
(ver la arquitectura).

## Estado (fase 1, MVP)

- Partida contra la IA, 8 niveles, juegas con blancas, negras o al azar.
- Tablero táctil: tocar-tocar o arrastrar; coronación con elección de pieza.
- Registro por jugada en IndexedDB: tiempo, evaluación antes/después y mejor
  jugada. La partida se reanuda si se cierra la app.
- Historial con estadísticas y exportación a JSON/PGN.

## Estructura

```
src/
  main.ts      interfaz y flujo de pantallas
  game.ts      partida: turnos, cronómetro, análisis y guardado
  engine.ts    Stockfish WASM en un Web Worker (UCI)
  board.ts     tablero SVG con entrada táctil
  pieces.ts    piezas originales en SVG
  storage.ts   IndexedDB y exportación
  stats.ts     resumen del jugador
  score.ts     evaluaciones y clasificación de jugadas
public/
  engine/      Stockfish 19 lite single-thread (GPLv3)
  sw.js        service worker (sin conexión)
scripts/make_icons.py   genera los iconos PNG
```

## Licencia

GPL-3.0-or-later, por incluir Stockfish (GPLv3).
