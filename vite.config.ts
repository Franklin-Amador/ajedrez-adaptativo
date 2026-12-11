import { defineConfig } from 'vite';

// base relativa: así el build funciona igual en la raíz o en una subcarpeta
// (por ejemplo GitHub Pages en /ajedrez/).
export default defineConfig({
  base: './',
  server: {
    port: 5173,
    // En desarrollo, los WebSockets van al servidor de partidas (npm run serve).
    proxy: { '/ws': { target: 'ws://localhost:8787', ws: true } },
  },
});
