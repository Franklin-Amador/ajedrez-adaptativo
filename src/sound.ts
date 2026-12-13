// Sonidos sintetizados con Web Audio: nada que descargar ni licencias de
// terceros. Suaves y cortos, para no cansar. Se pueden silenciar.

export type SoundKind = 'move' | 'capture' | 'check' | 'castle' | 'win' | 'lose' | 'draw' | 'achievement' | 'notify';

const KEY = 'ajedrez.sound';
let ctx: AudioContext | null = null;
let enabled = localStorage.getItem(KEY) !== 'off';

export function soundEnabled(): boolean {
  return enabled;
}

export function setSoundEnabled(on: boolean) {
  enabled = on;
  localStorage.setItem(KEY, on ? 'on' : 'off');
}

/**
 * El navegador solo deja sonar audio tras un gesto del usuario: el contexto
 * se crea (o se reanuda) en el primer toque.
 */
export function unlockAudio() {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    ctx = null; // sin Web Audio: la app sigue, en silencio
  }
}

/** Golpe de madera: ruido filtrado muy corto con un tono grave debajo. */
function knock(t: number, freq: number, gain: number, length = 0.07) {
  const c = ctx!;
  const noise = c.createBuffer(1, Math.ceil(c.sampleRate * length), c.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3;
  const src = c.createBufferSource();
  src.buffer = noise;
  const bp = c.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = freq * 4;
  bp.Q.value = 1.2;
  const g = c.createGain();
  g.gain.value = gain;
  src.connect(bp).connect(g).connect(c.destination);
  src.start(t);
  tone(t, freq, gain * 0.6, length * 1.4, 'sine');
}

function tone(t: number, freq: number, gain: number, length: number, type: OscillatorType = 'triangle') {
  const c = ctx!;
  const osc = c.createOscillator();
  osc.type = type;
  osc.frequency.value = freq;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + length);
  osc.connect(g).connect(c.destination);
  osc.start(t);
  osc.stop(t + length + 0.02);
}

const notes = (t: number, freqs: number[], step: number, gain: number, length: number) =>
  freqs.forEach((f, i) => tone(t + i * step, f, gain, length));

export function play(kind: SoundKind) {
  if (!enabled || !ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime + 0.005;
  switch (kind) {
    case 'move':
      return knock(t, 180, 0.5);
    case 'castle':
      knock(t, 180, 0.45);
      return knock(t + 0.09, 200, 0.4);
    case 'capture':
      knock(t, 140, 0.7, 0.09);
      return knock(t + 0.035, 260, 0.35);
    case 'check':
      knock(t, 180, 0.5);
      return notes(t + 0.02, [660, 880], 0.08, 0.12, 0.16);
    case 'win':
      return notes(t, [523, 659, 784, 1047], 0.1, 0.16, 0.35);
    case 'lose':
      return notes(t, [392, 330, 262], 0.14, 0.14, 0.4);
    case 'draw':
      return notes(t, [440, 440], 0.16, 0.12, 0.3);
    case 'achievement':
      return notes(t, [784, 988, 1175, 1568], 0.07, 0.12, 0.3);
    case 'notify':
      return notes(t, [880, 660], 0.12, 0.1, 0.22);
  }
}
