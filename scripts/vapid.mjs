// Crea una llave nueva para los avisos (secreto VAPID_KEY: "pública.privada").
//
//   Publicada:  node scripts/vapid.mjs | npx wrangler secret put VAPID_KEY
//   En local:   node scripts/vapid.mjs --dev   (la añade a .dev.vars, que git ignora)
//
// No hace falta guardar copia: si se cambia, cada navegador se vuelve a
// apuntar solo al abrir la app.
import { appendFileSync, existsSync, readFileSync } from 'node:fs';

const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const pub = Buffer.from(await crypto.subtle.exportKey('raw', pair.publicKey)).toString('base64url');
const { d } = await crypto.subtle.exportKey('jwk', pair.privateKey);
const key = `${pub}.${d}`;

if (process.argv.includes('--dev')) {
  const file = new URL('../.dev.vars', import.meta.url);
  const old = existsSync(file) ? readFileSync(file, 'utf8') : '';
  if (/^VAPID_KEY=/m.test(old)) console.log('.dev.vars ya tiene VAPID_KEY: no se toca.');
  else {
    appendFileSync(file, `${old && !old.endsWith('\n') ? '\n' : ''}VAPID_KEY=${key}\n`);
    console.log('VAPID_KEY añadida a .dev.vars.');
  }
} else process.stdout.write(key);
