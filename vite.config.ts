import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/** Todos los archivos de una carpeta, con rutas relativas a ella. */
function listFiles(dir: string, root = dir): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? listFiles(full, root) : [relative(root, full).split(sep).join('/')];
  });
}

/**
 * Completa dist/sw.js al compilar: la lista de archivos que guarda para
 * jugar sin conexión y un nombre de caché distinto por compilación (huella
 * del contenido), así el teléfono descarta la versión anterior.
 */
function serviceWorkerManifest(): Plugin {
  let outDir = 'dist';
  return {
    name: 'sw-manifest',
    apply: 'build',
    configResolved(c) {
      outDir = c.build.outDir;
    },
    closeBundle() {
      const files = listFiles(outDir).filter((f) => f !== 'sw.js' && f !== '_headers').sort(); // _headers no se sirve
      const hash = createHash('sha256');
      for (const f of files) hash.update(f).update(readFileSync(join(outDir, f)));
      const precache = ['./', ...files.filter((f) => f !== 'index.html').map((f) => `./${f}`)];
      const swPath = join(outDir, 'sw.js');
      const sw = readFileSync(swPath, 'utf8');
      if (!sw.includes('/*BUILD*/dev') || !sw.includes("/*PRECACHE*/['./']")) throw new Error('sw.js sin marcadores');
      writeFileSync(
        swPath,
        sw.replace('/*BUILD*/dev', hash.digest('hex').slice(0, 12)).replace("/*PRECACHE*/['./']", JSON.stringify(precache)),
      );
    },
  };
}

// base relativa: así el build funciona igual en la raíz o en una subcarpeta
// (por ejemplo GitHub Pages en /ajedrez/).
export default defineConfig({
  base: './',
  plugins: [serviceWorkerManifest()],
  server: {
    port: 5173,
    // En desarrollo, los WebSockets van al servidor de partidas (npm run serve).
    proxy: { '/ws': { target: 'ws://localhost:8787', ws: true } },
  },
});
