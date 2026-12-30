/**
 * FabLy Fonía — Sintetizador de audio 100 % offline con Web Audio API.
 * Genera campanitas suaves al cambiar de paso y tonos cálidos opcionales
 * de referencia durante humming y deslizamientos descendentes.
 * Nota: Nunca se usa durante el Monitor Silencioso de la pestaña Clase.
 */

let audioCtx = null;
let activeNodes = [];

function getAudioContext() {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!audioCtx) {
    audioCtx = new AudioCtx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function unlockAudio() {
  getAudioContext();
}

export function stopReferenceTone() {
  activeNodes.forEach((node) => {
    try {
      if (node.stop) node.stop();
      if (node.disconnect) node.disconnect();
    } catch (_) {}
  });
  activeNodes = [];
}

/**
 * Campanita cálida y discreta para transición de paso o cierre de rutina.
 */
export function playStepChime({ double = false } = {}) {
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const playBell = (startTime, freq, peakGain = 0.085) => {
    const osc = ctx.createOscillator();
    const overtone = ctx.createOscillator();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, startTime);

    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(freq * 2, startTime);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1600, startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(peakGain, startTime + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 1.15);

    const overGain = ctx.createGain();
    overGain.gain.setValueAtTime(0.18, startTime);

    osc.connect(filter);
    overtone.connect(overGain);
    overGain.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc.start(startTime);
    overtone.start(startTime);
    osc.stop(startTime + 1.2);
    overtone.stop(startTime + 1.2);
  };

  // Intervalo suave tipo quinta cálida (D5 -> A5 en cierre, o E5 suave en paso)
  playBell(now, 523.25, 0.075); // C5 suave
  if (double) {
    playBell(now + 0.24, 659.25, 0.085); // E5
  }
}

/**
 * Tono cálido de referencia para humming o deslizamiento descendente.
 * @param {'hum' | 'glide_down'} mode
 * @param {number} durationSec
 */
export function playReferenceTone(mode, durationSec = 5.5) {
  stopReferenceTone();
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const dur = Math.max(1.5, Math.min(8, durationSec - 0.35));

  const osc = ctx.createOscillator();
  const oscSub = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const masterGain = ctx.createGain();
  const subGain = ctx.createGain();

  osc.type = 'triangle';
  oscSub.type = 'sine';

  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(620, now);

  if (mode === 'glide_down') {
    // Deslizamiento suave desde Mi4 (329 Hz) hacia Sol3 (196 Hz) — rango cómodo femenino
    osc.frequency.setValueAtTime(311.13, now);
    osc.frequency.exponentialRampToValueAtTime(196.0, now + dur);
    oscSub.frequency.setValueAtTime(155.56, now);
    oscSub.frequency.exponentialRampToValueAtTime(98.0, now + dur);
  } else {
    // Humming cómodo alrededor de La3 / Si3 (233 Hz, cálido y sin tensión)
    osc.frequency.setValueAtTime(233.08, now);
    oscSub.frequency.setValueAtTime(116.54, now);
  }

  subGain.gain.setValueAtTime(0.22, now);

  masterGain.gain.setValueAtTime(0.0001, now);
  masterGain.gain.exponentialRampToValueAtTime(0.048, now + 0.45);
  masterGain.gain.setValueAtTime(0.048, now + Math.max(0.55, dur - 0.6));
  masterGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

  osc.connect(filter);
  oscSub.connect(subGain);
  subGain.connect(filter);
  filter.connect(masterGain);
  masterGain.connect(ctx.destination);

  osc.start(now);
  oscSub.start(now);
  osc.stop(now + dur + 0.05);
  oscSub.stop(now + dur + 0.05);

  activeNodes = [osc, oscSub, filter, masterGain, subGain];
}
