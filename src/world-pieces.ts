// Piezas de los mundos (Abismo, Cosmos y Jardín), originales y en un viewBox
// de 100x100. `.gem` es el toque de color del mundo; `.eye` y `.detail`, como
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
