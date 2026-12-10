import { defineConfig } from 'vite';

// base relativa: así el build funciona igual en la raíz o en una subcarpeta
// (por ejemplo GitHub Pages en /ajedrez/).
export default defineConfig({
  base: './',
  server: { port: 5173 },
});
