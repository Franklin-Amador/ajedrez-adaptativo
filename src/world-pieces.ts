// Piezas con mundo propio (abismo, cosmos, jardín, bosque, templo, tesoro,
// robots, runas, invierno, dulces y desierto), originales y en un viewBox de 100x100. `.gem` es el toque de color del mundo; `.eye` y `.detail`, como
// en el resto de juegos (ver pieces.ts).

import type { PieceType } from './pieces';

const SAND = '<path d="M18 90c4-8 16-11 32-11s28 3 32 11z"/>';
export const MAR: Record<PieceType, string> = {
  // Concha con perla
  p: SAND + '<path d="M50 80 29 58c-1-14 8-24 21-24s22 10 21 24z"/><path class="detail" d="M50 78V38M50 78 38 42M50 78 62 42"/><circle class="gem" cx="50" cy="72" r="6"/>',
  // Torre de coral
  r: SAND + '<path d="M36 80c3-10 2-18 0-26-9 0-13-8-12-18 0-7 10-7 10 0 0 4 1 6 4 6V22c0-7 9-7 9 0v14h6V22c0-7 9-7 9 0v20c3 0 4-2 4-6 0-7 10-7 10 0 1 10-3 18-12 18-2 8-3 16 0 26z"/><circle class="eye" cx="46" cy="60" r="2.6"/><circle class="eye" cx="55" cy="68" r="2.6"/><circle class="eye" cx="54" cy="51" r="2.2"/>',
  // Caballito de mar
  n: SAND + '<path d="M56 11c-5 1-8 4-10 8-8 1-12 5-15 10l-11 7c-3 2-1 8 3 7l15-2c3 0 5 2 5 5-6 9-6 20 2 27 6 5 7 9 3 11-4 1-6-3-3-6l-6-4c-7 7-1 17 9 15 12-2 14-14 8-24 10-3 16-12 14-24 5 1 6-3 3-6 3-1 3-6-1-7 1-4-2-7-6-7-1-5-5-9-10-10z"/><path class="detail" d="M52 47c6 3 9 8 9 14M49 54c4 2 6 5 6 9"/><circle class="eye" cx="45" cy="29" r="3.4"/>',
  // Calamar
  b: SAND + '<path d="M36 58c-5 8 3 12-2 21h7c3-6 0-12 2-18l4 1c-1 7 2 11 0 17h6c-2-6 1-10 0-17l4-1c2 6-1 12 2 18h7c-5-9 3-13-2-21z"/><path d="M50 7C62 17 70 25 74 36c-4 1-7 0-9-2 2 10 2 18-1 26H36c-3-8-3-16-1-26-2 2-5 3-9 2C30 25 38 17 50 7z"/><circle class="gem" cx="43" cy="50" r="4.5"/><circle class="gem" cx="57" cy="50" r="4.5"/><path class="detail" d="M50 18v14"/>',
  // Medusa reina
  q: SAND + '<path d="M31 50c4 10-5 16 1 29h6c-5-11 4-17 1-28zM46 51c4 10-4 17 0 28h8c4-11-4-18 0-28zM61 51c-3 11 6 17 1 28h6c6-13-3-19 1-29z"/><path d="M20 50C17 34 25 25 32 24l-2-11 11 7 9-14 9 14 11-7-2 11c7 1 15 10 12 26-5 5-8 4-11 0-4 6-10 5-13 1-4 5-10 5-14 0-4 4-9 4-13-1-3 4-6 5-9-1z"/><circle class="gem" cx="50" cy="9" r="4"/><circle class="gem" cx="30" cy="14" r="3.4"/><circle class="gem" cx="70" cy="14" r="3.4"/><path class="detail" d="M34 38q16-10 32 0"/>',
  // Pulpo rey con tridente
  k: SAND + '<path d="M46.5 33V21H36V6h6v9h4.500V3h7v12H58V6h6v15H53.500v12z"/><path d="M31 48c0-13 8-20 19-20s19 7 19 20c0 7-3 11-3 15 0 6 6 5 7 0 6 1 6 9 1 13-6 4-13 3-16-2-1 6-4 7-8 7s-7-1-8-7c-3 5-10 6-16 2-5-4-5-12 1-13 1 5 7 6 7 0 0-4-3-8-3-15z"/><circle class="gem" cx="42" cy="50" r="5"/><circle class="gem" cx="58" cy="50" r="5"/><path class="detail" d="M45 62q5 4 10 0"/>',
};
const ORB = '<ellipse cx="50" cy="86" rx="31" ry="5.5"/>';
export const COSMOS: Record<PieceType, string> = {
  p: ORB + '<circle cx="50" cy="59" r="19"/><circle class="detail" cx="43" cy="53" r="4.5"/><circle class="detail" cx="57" cy="65" r="5.5"/><circle class="eye" cx="58" cy="50" r="2.4"/>',
  // Cohete
  r: ORB + '<path d="M36 50 22 66v14l14-7zM64 50l14 16v14l-14-7z"/><path class="gem" d="M42 76h16l-8 14z"/><path d="M50 7c12 10 16 24 16 38 0 13-3 24-6 31H40c-3-7-6-18-6-31C34 31 38 17 50 7z"/><circle class="gem" cx="50" cy="40" r="7"/><path class="detail" d="M37 58h26M42 21q8-3 16 0"/>',
  // Caballo cometa: la crin es la cola
  n: ORB + '<path class="gem" d="M56 18C70 14 82 18 92 12c-4 9-10 13-16 15 6 1 11 0 16-2-5 9-12 12-18 13 5 2 9 2 13 1-6 8-13 10-19 9z"/><path d="M34 80c-1-9 4-15 8-21-6-2-9 1-14 3-6-1-8-6-7-11l15-17c2-6 5-9 8-11l1-13 9 10c13 5 19 17 18 32-1 11-2 19-1 28z"/><path class="eye" d="m43 33 1.6 3.6 3.9.4-2.9 2.6.8 3.9-3.4-2-3.4 2 .8-3.9-2.9-2.6 3.9-.4z"/><path class="detail" d="M57 32c5 7 6 15 4 24"/>',
  // Luna con estrella
  b: ORB + '<path d="M59 12C39 15 27 29 27 47s14 33 33 33c6 0 11-1 15-4-19-1-30-13-30-29 0-15 5-27 14-35z"/><path class="gem" d="m66 30 4 10 11 1-8 7 2 11-9-6-9 6 2-11-8-7 11-1z"/><circle class="eye" cx="36" cy="44" r="2.6"/><circle class="eye" cx="42" cy="61" r="3.2"/>',
  // Estrella de ocho puntas: sus ocho direcciones
  q: ORB + '<path d="m50 4 7 21 18-11-9 20 23 7-22 8 10 20-20-9-7 22-7-22-20 9 10-20-22-8 23-7-9-20 18 11z"/><circle class="gem" cx="50" cy="41" r="9"/>',
  // Planeta con anillo y corona
  k: ORB + '<g transform="rotate(-9 50 52)"><ellipse class="gem" cx="50" cy="53" rx="41" ry="13"/></g><path d="M36 27 32 9l10 8 8-13 8 13 10-8-4 18z"/><circle cx="50" cy="51" r="26"/><path class="detail" d="M28 38q22 8 44 0"/><g transform="rotate(-9 50 52)"><path class="gem" d="M9 53c0 18 82 18 82 0l-11 0c0 9-60 9-60 0z"/></g>',
};
const LEAF = '<path d="M14 87c14-10 58-12 72-1-14 9-58 10-72 1z"/>';
export const BICHOS: Record<PieceType, string> = {
  // Mariquita
  p: LEAF + '<path class="detail" d="M43 34l-6-8M57 34l6-8"/><path d="M36 42c0-9 6-13 14-13s14 4 14 13z"/><circle cx="50" cy="59" r="20"/><path class="detail" d="M50 40v38"/><circle class="gem" cx="41" cy="53" r="4"/><circle class="gem" cx="59" cy="53" r="4"/><circle class="gem" cx="42" cy="67" r="3.6"/><circle class="gem" cx="58" cy="67" r="3.6"/>',
  // Escarabajo torre
  r: LEAF + '<path class="detail" d="M30 48 19 42v-8M30 60H18M31 70l-11 8M70 48l11-6v-8M70 60h12M69 70l11 8"/><path d="M29 42h42v26c0 9-8 14-21 14s-21-5-21-14z"/><path d="M31 42V18h9v8h5v-8h10v8h5v-8h9v24z"/><path class="detail" d="M50 42v40"/><path class="gem" d="M36 50h8v18q-7-1-8-7zM64 50h-8v18q7-1 8-7z"/>',
  // Saltamontes: la pata de saltar, bien plegada
  n: LEAF + '<path class="detail" d="M22 32C17 20 22 10 33 6M28 30c-2-10 4-18 14-19M34 58l-5 12 4 10M44 62l-3 9 5 9"/><path d="M17 45c-2-10 5-17 14-17 8 0 12 5 14 9 16 2 31 11 43 24-14 6-32 6-46 2-6 1-11-1-14-5-6-1-10-6-11-13z"/><path class="detail" d="M45 37c-2 8-1 17 3 24"/><path d="M50 58 68 21c2-5 9-3 8 2l-5 21 15 33-4 6h-8l3-5-11-28-7 12z"/><circle class="gem" cx="27" cy="40" r="5"/>',
  // Libélula: sus alas van en diagonal
  b: LEAF + '<path class="wing" d="M46 34C34 18 20 12 13 16s0 18 33 27zM54 34c12-16 26-22 33-18s0 18-33 27zM46 45C30 44 17 50 17 58s15 6 30-6zM54 45c16-1 29 5 29 13s-15 6-30-6z"/><path d="M45 30h10l-1 24-2 30h-4l-2-30z"/><circle cx="50" cy="23" r="10"/><circle class="gem" cx="44" cy="21" r="4.4"/><circle class="gem" cx="56" cy="21" r="4.4"/>',
  // Mariposa reina
  q: LEAF + '<path class="detail" d="M48 28C44 16 38 10 30 9M52 28c4-12 10-18 18-19"/><circle class="gem" cx="29" cy="9" r="4"/><circle class="gem" cx="71" cy="9" r="4"/><path d="M47 42C38 22 20 18 11 25c-6 8 1 24 16 29-9 5-9 18 0 24 10 3 18-6 20-20zM53 42c9-20 27-24 36-17 6 8-1 24-16 29 9 5 9 18 0 24-10 3-18-6-20-20z"/><circle class="gem" cx="27" cy="36" r="6.5"/><circle class="gem" cx="73" cy="36" r="6.5"/><path d="M46 32q4-8 8 0l1 26-5 22-5-22z"/>',
  // Ciervo volante: las mandíbulas son la corona
  k: LEAF + '<path class="detail" d="M32 52 18 46v-8M31 63H17M33 73l-12 8M68 52l14-6v-8M69 63h14M67 73l12 8"/><path d="M42 31C28 28 23 17 29 5c2 5 4 8 8 9l-1-7c5 3 9 9 10 18zM58 31c14-3 19-14 13-26-2 5-4 8-8 9l1-7c-5 3-9 9-10 18z"/><path d="M37 42c-2-10 4-17 13-17s15 7 13 17z"/><path d="M31 42h38c4 16 0 40-19 40S27 58 31 42z"/><path class="detail" d="M50 43v38"/><path class="gem" d="M50 47l8 9-8 14-8-14z"/>',
};

const flip = (s: string) => `<g transform="translate(100 0) scale(-1 1)">${s}</g>`;
const both = (s: string) => s + flip(s);

// Madera: el bosque
const MONTE = '<path d="M14 90c4-7 18-11 36-11s32 4 36 11z"/>';
const antler = '<path d="M43 36C34 33 26 26 24 7c5 2 7 6 9 11l2-11c4 4 5 10 4 16 2-2 4-3 7-3 0 5-2 8-4 11 2 1 4 3 6 5z"/>';
export const BOSQUE: Record<PieceType, string> = {
  // Bellota
  p: MONTE + '<path class="detail" d="M50 37c0-5 2-8 6-10"/><path class="gem" d="M34 53h32c0 14-7 23-16 28-9-5-16-14-16-28z"/><path d="M30 54c0-12 9-18 20-18s20 6 20 18q-20 5-40 0z"/><path class="detail" d="M39 50l6-9M49 52l6-12M60 51l4-6"/>',
  // Tocón con almenas y puerta
  r: MONTE + '<path d="M29 82c4-8 5-16 4-26V22h9v8h5v-8h9v8h5v-8h9v34c-1 10 0 18 4 26z"/><path class="gem" d="M43 82V66c0-9 14-9 14 0v16z"/><path class="detail" d="M42 38v12M58 40v10M50 36v8"/><path class="gem" d="M69 47c3-9 12-12 19-10-1 8-10 14-19 10z"/>',
  // Liebre: salta
  n: MONTE + '<path d="M39 34C31 20 31 7 38 6c6 0 9 13 9 26zM49 33c0-14 6-26 13-25 6 3 0 18-7 28z"/><circle class="gem" cx="77" cy="71" r="7"/><path d="M33 83c-2-10 0-18 5-24 8-10 24-10 32 0 6 8 7 16 6 24z"/><path d="M21 48c2-11 13-18 25-16 11 2 15 11 11 20-4 8-14 12-24 9-8-2-13-6-12-13z"/><path class="detail" d="M74 82c-12 1-20-7-15-17M40 82V70"/><circle class="eye" cx="38" cy="45" r="3.4"/>',
  // Seta: capucha en punta
  b: MONTE + '<path d="M42 50c3 12 1 22-5 32h26c-6-10-8-20-5-32z"/><path d="M50 9c15 9 25 24 27 40-16 7-38 7-54 0 2-16 12-31 27-40z"/><circle class="gem" cx="50" cy="26" r="5"/><circle class="gem" cx="38" cy="41" r="5"/><circle class="gem" cx="61" cy="42" r="5.5"/><path class="detail" d="M42 56q8 5 16 0"/>',
  // Búho coronado
  q: MONTE + '<path d="M26 26c5 0 9 2 13 6q11-4 22 0c4-4 8-6 13-6-1 6-1 11 0 18 2 22-6 34-24 40-18-6-26-18-24-40 1-7 1-12 0-18z"/><path class="gem" d="M39 27 35 9l9 7 6-10 6 10 9-7-4 18q-11-4-22 0z"/><circle class="gem" cx="40" cy="44" r="8.5"/><circle class="gem" cx="60" cy="44" r="8.5"/><circle class="eye" cx="40" cy="44" r="3.4"/><circle class="eye" cx="60" cy="44" r="3.4"/><path class="eye" d="M46 51h8l-4 8z"/><path class="detail" d="M40 65q4 5 8 0M52 65q4 5 8 0M46 73q4 4 8 0"/>',
  // Ciervo: la cornamenta es la corona
  k: MONTE + '<path d="M36 83c2-8 5-12 8-16h12c3 4 6 8 8 16z"/>' + both(antler) + '<path d="M38 42c-9 1-15-1-18-7 7-3 14-2 19 2q11-6 22 0c5-4 12-5 19-2-3 6-9 8-18 7 1 12-2 21-5 27-4 6-10 6-14 0-3-6-6-15-5-27z"/><path class="gem" d="M50 37l6 8-6 9-6-9z"/><circle class="eye" cx="42.5" cy="52" r="2.8"/><circle class="eye" cx="57.5" cy="52" r="2.8"/><path class="eye" d="M45 66h10l-5 5z"/>',
};

// Jade: el templo
const PLINTO = '<path d="M17 90v-6h7v-5h52v5h7v6z"/>';
const petal =
  '<path d="M27 21c14 5 21 19 21 38-17-4-26-20-21-38z"/>';
const outer = '<path d="M9 42c15-3 30 6 38 23-16 5-33-5-38-23z"/>';
const curls = Array.from({ length: 11 }, (_, i) => { const a = (i / 11) * 2 * Math.PI - Math.PI / 2; return `<circle cx="${(50 + Math.cos(a) * 22).toFixed(1)}" cy="${(52 + Math.sin(a) * 21).toFixed(1)}" r="8"/>`; }).join('');
export const TEMPLO: Record<PieceType, string> = {
  // Disco de jade
  p: PLINTO + '<circle cx="50" cy="58" r="21"/><circle class="gem" cx="50" cy="58" r="7.5"/><path class="detail" d="M38 49a15 15 0 0 1 12-6M62 67a15 15 0 0 1-12 6"/>',
  // Pagoda
  r: PLINTO + '<path d="M33 80V64h34v16z"/><path class="gem" d="M44 80v-6c0-7 12-7 12 0v6z"/><path d="M19 66c9-2 14-7 16-13h30c2 6 7 11 16 13z"/><path d="M38 53V43h24v10z"/><path d="M24 45c8-2 12-6 14-12h24c2 6 6 10 14 12z"/><path d="M42 33v-9h16v9z"/><path d="M30 25c7-2 10-6 11-12h18c1 6 4 10 11 12z"/><path class="detail" d="M46 48h8"/>',
  // Caballo dragón
  n: PLINTO + '<path class="gem" d="M52 18 66 9l-2 11 13-1-5 11 12 3-8 8 8 8-10 4 5 10-10 1 2 10H60z"/><path d="M33 80c0-9 4-15 9-21-6-2-10 1-15 3-6-1-9-6-8-11l15-17c2-6 5-9 8-11l1-14 10 11c12 6 17 18 16 32-1 11-2 20-1 28z"/><circle class="eye" cx="42" cy="36" r="3.2"/><path class="detail" d="M20 50C10 48 8 40 12 34M57 32c5 7 6 15 4 24M27 53l5 2"/>',
  // Monje con sombrero de paja y bastón
  b: PLINTO + '<path d="M31 80c0-18 6-30 19-30s19 12 19 30z"/><path d="M39 40h22c1 9-4 16-11 16s-12-7-11-16z"/><path d="M16 42c10-10 22-20 34-31 12 11 24 21 34 31-20 8-48 8-68 0z"/><path class="detail" d="M50 14v30M50 14 34 43M50 14l16 29"/><circle class="gem" cx="50" cy="67" r="5.5"/>',
  // Loto
  q: PLINTO + '<path d="M36 80l8-18h12l8 18z"/>' + both(petal) + '<path d="M50 10c13 14 14 36 0 52-14-16-13-38 0-52z"/>' + both(outer) + '<circle class="gem" cx="50" cy="59" r="7"/><path class="detail" d="M50 24v18"/>',
  // León guardián
  k: PLINTO + `${curls}<path d="M30 80c0-6 4-9 9-10h22c5 1 9 4 9 10z"/><circle cx="50" cy="53" r="21"/><path class="gem" d="M35 31 31 9l11 8 8-13 8 13 11-8-4 22q-15-6-30 0z"/><path class="detail" d="M34 44q6-5 12 0M54 44q6-5 12 0"/><circle class="eye" cx="41" cy="49" r="3"/><circle class="eye" cx="59" cy="49" r="3"/><path d="M38 61c0-7 6-8 12-4 6-4 12-3 12 4 0 8-24 8-24 0z"/><path class="eye" d="M45 53h10l-5 5z"/>`,
};

// Oro y plata: el tesoro
const COJIN = '<path d="M20 78q30-6 60 0c-3 4-3 8 1 12H19c4-4 4-8 1-12z"/>';
export const TESORO: Record<PieceType, string> = {
  // Moneda
  p: COJIN + '<circle cx="50" cy="56" r="21"/><circle class="detail" cx="50" cy="56" r="15"/><path class="gem" d="M50 47l7 9-7 9-7-9z"/>',
  // Torre cofre
  r: COJIN + '<path d="M30 77V44h40v33z"/><path d="M25 45V20h11v9h8v-9h12v9h8v-9h11v25z"/><path class="detail" d="M30 58h40M38 45v32M62 45v32"/><path class="gem" d="M43 50h14v9c0 9-14 9-14 0z"/><circle class="eye" cx="50" cy="56" r="2.6"/>',
  // Caballo con brida y penacho
  n: COJIN + '<path class="gem" d="M51 20C52 7 66 2 78 7c-6 1-7 4-7 7 5 0 8 3 9 7-10-2-17 2-22 9z"/><path d="M31 77c1-8 5-14 9-19-6-2-9 1-14 3-6-1-9-6-8-11l15-17c2-6 5-9 8-11l1-13 9 10c14 5 21 19 20 34-1 10-2 17 0 24z"/><path class="detail" d="M30 37l8 21M34 47l27-9M60 38c4 8 4 18 2 28"/><circle class="gem" cx="35" cy="47" r="4"/><circle class="eye" cx="45" cy="32" r="3"/>',
  // Cáliz
  b: COJIN + '<path d="M45 52h10v14c2 5 7 7 9 11H36c2-4 7-6 9-11z"/><path d="M31 18h38c3 20-5 37-19 40-14-3-22-20-19-40z"/><ellipse cx="50" cy="18" rx="19" ry="5"/><path class="gem" d="M50 28l8 10-8 11-8-11z"/><path class="detail" d="M43 66h14"/>',
  // Diadema
  q: COJIN + '<path d="M27 77 15 34l18 15 2-28 15 24 15-24 2 28 18-15-12 43z"/><circle class="gem" cx="15" cy="31" r="5"/><circle class="gem" cx="35" cy="17" r="5"/><circle class="gem" cx="65" cy="17" r="5"/><circle class="gem" cx="85" cy="31" r="5"/><path class="gem" d="M50 47l7 9-7 9-7-9z"/><path class="detail" d="M26 70h48"/>',
  // Corona cerrada con cruz
  k: COJIN + '<path d="M27 77V63C13 48 22 28 38 32c4-7 20-7 24 0 16-4 25 16 11 31v14z"/><path d="M46 28v-7h-7v-8h7V5h8v8h7v8h-7v7z"/><path class="detail" d="M27 63q23-7 46 0M50 28v31M38 32c-4 9-4 18-1 28M62 32c4 9 4 18 1 28"/><circle class="gem" cx="37" cy="69" r="4"/><circle class="gem" cx="50" cy="67.5" r="4.5"/><circle class="gem" cx="63" cy="69" r="4"/>',
};

// Neón: los robots
const RAMPA = '<path d="M26 80h48l9 10H17z"/>';
export const ROBOTS: Record<PieceType, string> = {
  p: RAMPA + '<path class="detail" d="M50 42V31"/><circle class="gem" cx="50" cy="29" r="4"/><path d="M31 80V61c0-26 38-26 38 0v19z"/><path class="gem" d="M37 56h26v10H37z"/>',
  r: RAMPA + '<path d="M32 80V44h36v36z"/><path d="M25 46V20h12v10h7V20h12v10h7V20h12v26z"/><path class="gem" d="M37 52h26v9H37z"/><path class="detail" d="M40 71h20"/>',
  n: RAMPA + '<path d="M33 80V67l10-13-16 6-10-9 4-12 20-19 2-14 11 11 14 6 8 17v40z"/><path class="gem" d="M37 31h11v7H37z"/><path class="detail" d="M60 23v13h15M62 48h14M62 60h14M22 50h8"/>',
  b: RAMPA + '<path d="M42 58h16l8 22H34z"/><path d="M50 9l19 27-8 22H39l-8-22z"/><circle class="gem" cx="50" cy="38" r="8"/><path class="detail" d="M50 14v10M42 70h16"/>',
  q: RAMPA + '<path d="M36 58h28l6 22H30z"/><path d="M29 58 19 24l17 13L50 13l14 24 17-13-10 34z"/><circle class="gem" cx="19" cy="22" r="4.5"/><circle class="gem" cx="50" cy="11" r="4.5"/><circle class="gem" cx="81" cy="22" r="4.5"/><path class="gem" d="M36 44h28v8H36z"/><path class="detail" d="M42 69h16"/>',
  k: RAMPA + '<path d="M36 62h28l6 18H30z"/><path d="M45 32v-7h-8v-9h8V6h10v10h8v9h-8v7z"/><path d="M27 32h46v30H27z"/><path d="M27 40h-6v14h6zM73 40h6v14h-6z"/><circle class="gem" cx="40" cy="45" r="5.5"/><circle class="gem" cx="60" cy="45" r="5.5"/><path class="detail" d="M41 55h18"/>',
};
// Runas: piedras con silueta propia y, encendido, cómo se mueve cada pieza
// (casilla, asterisco, cruz, aspa, L y flecha).
const HIERBA = '<ellipse cx="50" cy="86" rx="33" ry="5"/>';
export const RUNAS: Record<PieceType, string> = {
  p: HIERBA + '<path d="M31 86c-3-18-1-32 7-37 7-4 19-4 25 1 7 6 9 20 6 36z"/><path class="rune" d="M50 77V59M42 66l8-8 8 8"/>',
  r: HIERBA + '<path d="M29 86c1-20 0-40-1-62l12-3 2 9h7l1-10 12 1v9h7l3-8 5 1c-3 22-4 42-5 63z"/><path class="rune" d="M50 42v28M36 56h28"/>',
  n: HIERBA + '<path d="M32 86c0-12 2-20 6-27L20 58l-2-10 20-22 8-13 12 9c10 8 14 20 13 34-1 12-1 20 0 30z"/><path class="rune" d="M48 38v30h13"/>',
  b: HIERBA + '<path d="M30 86c0-26 4-52 18-73 4-3 7 1 9 5 11 20 15 44 14 68z"/><path class="rune" d="M41 45l19 22M60 45 41 67"/>',
  q: HIERBA + '<path d="M28 86c1-20-2-42-8-62l14 10 6-18 11 13 11-15 5 19 14-9c-7 20-9 42-9 62z"/><path class="rune" d="M50 41v32M35 57h30M40 47l20 20M60 47 40 67"/>',
  k: HIERBA + '<path d="M29 86c-1-18 0-36 3-52l10-3V21l-9-1 1-10h9l1-6h12l1 7 9 1-1 10-9 1v9l12 3c4 18 4 34 3 51z"/><path class="rune" d="M43 49h14v14H43zM50 41v-3M50 71v4M35 56h-2M65 56h2"/>',
};

// Hielo: el invierno
const NIEVE = '<path d="M13 90c2-7 9-10 16-8 5-5 13-5 18-1 6-4 15-4 20 1 9-2 18 1 20 8z"/>';
const flakeArm = '<path d="M45 43V21l-9-6 5-7 9 6 9-6 5 7-9 6v21z"/>';
export const INVIERNO: Record<PieceType, string> = {
  // Muñeco de nieve
  p: NIEVE + '<circle cx="50" cy="65" r="17"/><circle cx="50" cy="40" r="12.5"/><path class="gem" d="M37 49q13 7 26 0l1 6q-14 7-28 0z"/><path class="gem" d="M56 53l9 12-7 3-7-13z"/><circle class="eye" cx="46" cy="37" r="2.2"/><circle class="eye" cx="55" cy="37" r="2.2"/><circle class="eye" cx="48" cy="72" r="2.2"/>',
  // Torre de hielo
  r: NIEVE + '<path d="M31 83 34 46h32l3 37z"/><path d="M27 20h11v9h7v-9h10v9h7v-9h11v26l-4 10-5-10-6 14-6-14-5 9-5-9-6 13-6-13h-3z"/><path class="gem" d="M43 83V71c0-9 14-9 14 0v12z"/>',
  // Narval
  n: NIEVE + '<path class="gem" d="M30 45 7 9l31 28z"/><path d="M68 47c5-8 5-16-1-23 8-1 13 2 15 7 3-5 8-7 14-6-3 7-7 10-12 11 1 9-1 16-5 21z"/><path d="M20 60c0-17 13-28 30-28 20 0 34 13 33 30-1 9-4 16-9 21H36c3-3 4-6 4-9-10 1-19-4-20-14z"/><path d="M50 66c8 1 12 6 11 15-8 0-13-6-11-15z"/><path class="detail" d="M22 64q7 3 13-1M17 20l7-3M22 29l8-4"/><circle class="eye" cx="35" cy="53" r="3.2"/>',
  // Pingüino
  b: NIEVE + both('<path d="M32 42 17 63c4 3 9 2 14-2z"/>') + '<path d="M50 20c14 0 19 10 20 23 1 8 3 14 1 23-2 10-8 15-21 15s-19-5-21-15c-2-9 0-15 1-23 1-13 6-23 20-23z"/><path class="detail" d="M50 44c-8-6-14 0-13 10 0 14 4 21 13 21s13-7 13-21c1-10-5-16-13-10z"/><path class="gem" d="M34 26 50 6l16 20q-16-6-32 0z"/><circle cx="50" cy="7" r="4.5"/><path class="gem" d="M44 41h12l-6 8z"/><circle class="eye" cx="42" cy="34" r="2.6"/><circle class="eye" cx="58" cy="34" r="2.6"/>',
  // Copo de nieve: sus seis brazos
  q: NIEVE + [0, 60, 120, 180, 240, 300].map((a) => `<g transform="rotate(${a} 50 43)">${flakeArm}</g>`).join('') + '<path d="M50 28l13 7.5v15L50 58l-13-7.5v-15z"/><circle class="gem" cx="50" cy="43" r="7"/>',
  // Oso polar
  k: NIEVE + '<circle cx="29" cy="37" r="9"/><circle cx="71" cy="37" r="9"/><path class="gem" d="M35 32 31 9l11 8 8-14 8 14 11-8-4 23q-15-7-30 0z"/><path d="M23 56c0-18 12-28 27-28s27 10 27 28c0 17-11 27-27 27S23 73 23 56z"/><ellipse cx="50" cy="65" rx="13" ry="10"/><path class="eye" d="M44 58h12l-6 7z"/><path class="detail" d="M50 64v5M44 71q6 3 12 0"/><circle class="eye" cx="39" cy="49" r="3.2"/><circle class="eye" cx="61" cy="49" r="3.2"/>',
};

// Dulces: la pastelería
const BLONDA = '<path d="M18 81h64l6 5q-4 5-8 2-4 4-8 0-4 4-8 0-5 4-9 0-5 4-10 0-4 4-9 0-4 4-8 0-4 4-8 0-4 3-8-2z"/>';
export const DULCES: Record<PieceType, string> = {
  // Magdalena
  p: BLONDA + '<path d="M33 60h34l-5 22H38z"/><path class="detail" d="M43 62l2 19M50 62v19M57 62l-2 19"/><path d="M29 61c-3-8 3-13 8-13 0-9 6-13 13-13s13 4 13 13c5 0 11 5 8 13z"/><path class="detail" d="M38 49q9 5 17 1"/><circle class="gem" cx="50" cy="31" r="7"/>',
  // Torre de tarta
  r: BLONDA + '<path d="M30 82V46h40v36z"/><path d="M26 46V20h11v9h8v-9h10v9h8v-9h11v26z"/><path class="gem" d="M26 41h48v9q-4 7-8 0-4 12-8 0-4 7-8 0-4 12-8 0-4 7-8 0-4 8-8 0z"/><path class="detail" d="M30 71h40"/><circle class="eye" cx="40" cy="64" r="2.2"/><circle class="eye" cx="50" cy="64" r="2.2"/><circle class="eye" cx="60" cy="64" r="2.2"/>',
  // Caballo con crin de merengue
  n: BLONDA + '<path d="M32 82c0-10 5-15 9-21-7 0-10 3-15 3-6-1-9-7-7-12l17-18c2-7 6-10 10-12l3-13 10 12c12 6 18 20 17 36-1 9-1 17 0 25z"/><circle class="gem" cx="62" cy="21" r="6.5"/><circle class="gem" cx="71" cy="31" r="7"/><circle class="gem" cx="76" cy="44" r="7"/><circle class="gem" cx="78" cy="58" r="7"/><circle class="gem" cx="78" cy="72" r="7"/><path class="detail" d="M22 55l8 1M38 78l5-5 5 5 5-5 5 5 5-5"/><circle class="eye" cx="45" cy="34" r="3.2"/><circle class="eye" cx="26" cy="49" r="1.8"/>',
  // Helado
  b: BLONDA + '<path d="M35 60h30l-6 22H41z"/><path class="detail" d="M40 62l15 19M60 62 45 81"/><path d="M30 61c-4-10 3-14 7-14-3-9 3-13 7-13-3-10 2-18 9-27 0 9 9 14 4 26 6 1 9 8 6 14 6 0 11 6 7 14z"/><path class="detail" d="M37 48q12 6 25 0M44 35q7 4 12-1"/><circle class="gem" cx="41" cy="54" r="2.6"/><circle class="gem" cx="52" cy="56" r="2.6"/><circle class="gem" cx="61" cy="54" r="2.6"/><circle class="gem" cx="47" cy="42" r="2.6"/><circle class="gem" cx="56" cy="43" r="2.6"/>',
  // Fresa
  q: BLONDA + '<path d="M50 83C30 75 20 58 24 45c3-10 14-12 26-8 12-4 23-2 26 8 4 13-6 30-26 38z"/><path class="gem" d="M50 41 34 47l3-14-16-5 16-5-3-15 12 9 4-14 4 14 12-9-3 15 16 5-16 5 3 14z"/><ellipse class="eye" cx="33" cy="55" rx="1.8" ry="2.8"/><ellipse class="eye" cx="43" cy="62" rx="1.8" ry="2.8"/><ellipse class="eye" cx="57" cy="62" rx="1.8" ry="2.8"/><ellipse class="eye" cx="67" cy="55" rx="1.8" ry="2.8"/><ellipse class="eye" cx="50" cy="72" rx="1.8" ry="2.8"/><ellipse class="eye" cx="39" cy="71" rx="1.8" ry="2.8"/><ellipse class="eye" cx="61" cy="71" rx="1.8" ry="2.8"/><ellipse class="eye" cx="50" cy="52" rx="1.8" ry="2.8"/>',
  // Galleta de jengibre
  k: BLONDA + '<path d="M41 47h18c9 0 19-3 23 3s-3 11-13 10l-4 1 4 15c1 8-11 9-13 2l-6-9-6 9c-2 7-14 6-13-2l4-15-4-1c-10 1-17-4-13-10s14-3 23-3z"/><circle cx="50" cy="37" r="15.5"/><path class="gem" d="M36 27 32 6l10 8 8-13 8 13 10-8-4 21q-14-6-28 0z"/><circle class="eye" cx="44" cy="37" r="2.6"/><circle class="eye" cx="56" cy="37" r="2.6"/><path class="detail" d="M43 44q7 5 14 0M22 53l4 4M78 53l-4 4"/><circle class="gem" cx="50" cy="57" r="3"/><circle class="gem" cx="50" cy="66" r="3"/>',
};

// Desierto
const DUNA = '<path d="M9 90c8-9 21-12 35-10 11 2 17 0 24-1 11-1 20 4 23 11z"/>';
export const DESIERTO: Record<PieceType, string> = {
  // Ánfora
  p: DUNA + '<path d="M42 40h16c-1 6 13 10 13 23 0 10-8 16-13 19H42c-5-3-13-9-13-19 0-13 14-17 13-23z"/><path class="gem" d="M30 57h40q3 7-1 13H31q-4-6-1-13z"/><rect x="37" y="34" width="26" height="7" rx="3"/><path class="detail" d="M38 39c-11-1-16 8-10 17M62 39c11-1 16 8 10 17M34 67l5-6 5.5 6 5.5-6 5.5 6 5.5-6 5 6"/>',
  // Torreón
  r: DUNA + '<path d="M29 83 34 45h32l5 38z"/><path d="M28 46V20h10v9h7v-9h10v9h7v-9h10v26z"/><path class="detail" d="M23 53h12M65 53h12"/><path class="gem" d="M43 83V70c0-9 14-9 14 0v13z"/><circle class="eye" cx="50" cy="54" r="3.6"/>',
  // Dromedario
  n: DUNA + '<path d="M12 33c1-8 8-13 17-13l3-9 6 9c5 4 7 9 6 15 1 11 3 19 8 21 1-16 8-26 16-26 9 0 15 11 17 27 1 11 1 19 0 27H74l-3-13H52l-2 13H38l-2-17c-6-8-9-17-9-26-5 2-11 2-14-1-2-2-2-5-1-7z"/><path class="gem" d="M54 45c4-11 9-15 14-15s10 5 14 16l2 12q-16 7-32 0z"/><path class="detail" d="M13 35l9-1"/><circle class="eye" cx="29" cy="28" r="3"/>',
  // Cobra
  b: DUNA + '<path d="M73 74c9 0 15-6 12-15-4 4-9 4-13 2z"/><path d="M22 83c-4-10 3-17 13-17h30c10 0 17 7 13 17z"/><path d="M50 7c8 0 12 5 13 12 11 5 16 15 13 25-3 9-12 14-13 26H37c-1-12-10-17-13-26-3-10 2-20 13-25 1-7 5-12 13-12z"/><path class="gem" d="M42 36h16l3 11-4 23H43l-4-23z"/><path class="detail" d="M40 47h20M41 55h18M43 63h14M31 34q-3 8 5 15M69 34q3 8-5 15M50 25v5l-4 4M50 30l4 4M27 76h40"/><circle class="eye" cx="44" cy="18" r="2.6"/><circle class="eye" cx="56" cy="18" r="2.6"/>',
  // Zorro fénec
  q: DUNA + '<path d="M50 82C33 82 24 70 25 57L11 9c15 4 26 15 31 28q8-2 16 0C63 24 74 13 89 9L75 57c1 13-8 25-25 25z"/>' + both('<path class="gem" d="M19 18c8 5 14 13 17 23l-7 9z"/>') + '<path class="gem" d="M50 36l6 8-6 9-6-9z"/><path class="detail" d="M28 63q12 0 19 9M72 63q-12 0-19 9"/><circle class="eye" cx="38" cy="57" r="3.6"/><circle class="eye" cx="62" cy="57" r="3.6"/><path class="eye" d="M45 71h10l-5 6z"/>',
  // Faraón
  k: DUNA + '<path d="M50 13c17 0 25 10 26 25l11 45H66l-3-14H37l-3 14H13l11-45c1-15 9-25 26-25z"/><path class="detail" d="M27 33l8 5M24 45l10 3M22 56l12 2M19 68l14-1M73 33l-8 5M76 45l-10 3M78 56l-12 2M81 68l-14-1"/><path d="M35 38q15-10 30 0v16c0 11-7 18-15 18s-15-7-15-18z"/><path class="gem" d="M50 2c6 4 8 9 6 15l-2 9h-8l-2-9c-2-6 0-11 6-15z"/><path class="gem" d="M45 70h10l-1 16h-8z"/><path class="eye" d="M38 48q5-5 10 0-5 4-10 0zM52 48q5-5 10 0-5 4-10 0z"/><path class="detail" d="M45 62q5 3 10 0"/>',
};
