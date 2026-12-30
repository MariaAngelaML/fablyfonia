/**
 * FabLy Fonía — Monitor silencioso de voz (Web Audio API 100 % local)
 * + Calibración en 5 s + Modo Prueba + Screen Wake Lock + Hidratación.
 *
 * REGLA ESTRICTA: Nunca emite sonidos ni pitidos durante el monitoreo
 * para no filtrarse en el micrófono de Zoom / Meet.
 */

import { getState, updateProfile, subscribe } from './state.js';

const els = {};

let isMonitoring = false;
let isCalibrating = false;
let mediaStream = null;
let audioCtx = null;
let analyser = null;
let timeData = null;
let rafId = null;
let clockTimerId = null;

// Estado de sesión actual
let sessionStartMs = null;
let sessionElapsedSec = 0;
let sessionAlerts = 0;
let sessionSips = 0;

// Suavizado y control de alertas sostenidas
let smoothedRms = 0;
let currentZone = 'idle'; // 'idle' | 'sage' | 'amber' | 'coral' | 'calibrating'
let highSustainedMs = 0;
let lastFrameMs = 0;
let alertCooldownUntil = 0;

// Wake Lock
let wakeLockSentinel = null;

// Hidratación
let waterRemainingSec = 20 * 60;
let waterReminderActive = false;

// Callbacks externos
let toastFn = () => {};
let onSendToBitacora = () => {};

function formatClock(sec) {
  const s = Math.max(0, Math.floor(sec));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export function initMonitor({ showToast, sendSummaryToBitacora }) {
  toastFn = showToast;
  onSendToBitacora = sendSummaryToBitacora;

  els.modeBadge = document.getElementById('monitor-mode-badge');
  els.sessionClock = document.getElementById('monitor-session-clock');
  els.haloOuter = document.getElementById('monitor-halo-outer');
  els.haloMiddle = document.getElementById('monitor-halo-middle');
  els.haloInner = document.getElementById('monitor-halo-inner');
  els.zoneLabel = document.getElementById('monitor-zone-label');
  els.zoneHint = document.getElementById('monitor-zone-hint');
  els.levelReadout = document.getElementById('monitor-level-readout');
  els.levelBar = document.getElementById('monitor-level-bar');

  els.toggleBtn = document.getElementById('monitor-toggle-btn');
  els.calibrateBtn = document.getElementById('monitor-calibrate-btn');
  els.finishBtn = document.getElementById('monitor-finish-btn');
  els.banner = document.getElementById('monitor-status-banner');

  els.sensitivity = document.getElementById('monitor-sensitivity');
  els.sensitivityVal = document.getElementById('monitor-sensitivity-val');
  els.vibrateToggle = document.getElementById('monitor-vibrate-toggle');
  els.simToggle = document.getElementById('monitor-sim-toggle');
  els.simPanel = document.getElementById('monitor-sim-panel');
  els.simSlider = document.getElementById('monitor-sim-slider');
  els.simVal = document.getElementById('monitor-sim-val');

  els.wakeDot = document.getElementById('wakelock-dot');
  els.wakeStatus = document.getElementById('wakelock-status');

  els.waterSelect = document.getElementById('water-interval-select');
  els.waterBanner = document.getElementById('water-reminder-banner');
  els.waterAckBtn = document.getElementById('water-reminder-ack');
  els.sipsCount = document.getElementById('monitor-sips-count');
  els.waterCountdown = document.getElementById('water-countdown');
  els.alertsCount = document.getElementById('monitor-alerts-count');
  els.addSipBtn = document.getElementById('monitor-add-sip-btn');
  els.resetWaterBtn = document.getElementById('water-reset-timer-btn');

  els.summaryCard = document.getElementById('monitor-summary-card');
  els.summaryDuration = document.getElementById('summary-duration');
  els.summaryAlerts = document.getElementById('summary-alerts');
  els.summarySips = document.getElementById('summary-sips');
  els.summarySendBtn = document.getElementById('summary-send-bitacora-btn');
  els.summaryDismissBtn = document.getElementById('summary-dismiss-btn');

  syncControlsFromState();
  resetWaterTimer(false);
  updateWakeLockInfo();

  els.toggleBtn.addEventListener('click', () => {
    if (isMonitoring) {
      pauseMonitoring();
    } else {
      startMonitoring();
    }
  });

  els.calibrateBtn.addEventListener('click', runCalibration);
  els.finishBtn.addEventListener('click', finishSession);

  els.sensitivity.addEventListener('input', () => {
    const val = Number(els.sensitivity.value);
    updateProfile({ micSensitivity: val });
    updateSensitivityLabel(val);
  });

  els.vibrateToggle.addEventListener('change', () => {
    updateProfile({ vibrateOnAlert: els.vibrateToggle.checked });
  });

  els.simToggle.addEventListener('change', () => {
    const simOn = els.simToggle.checked;
    els.simPanel.classList.toggle('is-hidden', !simOn);
    if (simOn && isMonitoring) {
      releaseMicrophone();
      els.modeBadge.textContent = 'Simulación activa';
    } else if (!simOn && isMonitoring) {
      startMicrophone().catch((err) => {
        showBanner(err.message, true);
        els.simToggle.checked = true;
        els.simPanel.classList.remove('is-hidden');
      });
    }
  });

  els.simSlider.addEventListener('input', () => {
    els.simVal.textContent = `${els.simSlider.value}%`;
  });

  els.waterSelect.addEventListener('change', () => {
    const min = Number(els.waterSelect.value) || 20;
    updateProfile({ waterIntervalMin: min });
    resetWaterTimer(false);
  });

  const handleAddSip = () => {
    sessionSips += 1;
    els.sipsCount.textContent = String(sessionSips);
    dismissWaterReminder();
    resetWaterTimer(false);
    toastFn('Sorbo registrado. Mantén tus hombros sueltos.');
  };

  els.addSipBtn.addEventListener('click', handleAddSip);
  els.waterAckBtn.addEventListener('click', handleAddSip);
  els.resetWaterBtn.addEventListener('click', () => {
    dismissWaterReminder();
    resetWaterTimer(true);
  });

  els.summarySendBtn.addEventListener('click', () => {
    const roundedHours = Math.max(0.5, Math.round((sessionElapsedSec / 3600) * 2) / 2);
    onSendToBitacora({
      hours: sessionElapsedSec < 600 ? 0.5 : Math.min(10, roundedHours),
      alerts: sessionAlerts,
      sips: sessionSips,
      modality: 'Virtual'
    });
    els.summaryCard.classList.add('is-hidden');
    resetSessionCounters();
  });

  els.summaryDismissBtn.addEventListener('click', () => {
    els.summaryCard.classList.add('is-hidden');
    resetSessionCounters();
  });

  // Reactivar Wake Lock al volver a la pestaña
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && isMonitoring) {
      requestWakeLock();
    }
  });

  subscribe(syncControlsFromState);
}

function syncControlsFromState() {
  const { profile } = getState();
  if (els.sensitivity) {
    els.sensitivity.value = String(profile.micSensitivity);
    updateSensitivityLabel(profile.micSensitivity);
  }
  if (els.vibrateToggle) {
    els.vibrateToggle.checked = Boolean(profile.vibrateOnAlert);
  }
  if (els.waterSelect && Number(els.waterSelect.value) !== profile.waterIntervalMin) {
    els.waterSelect.value = String(profile.waterIntervalMin);
    if (!isMonitoring) {
      waterRemainingSec = profile.waterIntervalMin * 60;
      els.waterCountdown.textContent = formatClock(waterRemainingSec);
    }
  }
}

function updateSensitivityLabel(val) {
  const tag = val < 0.85 ? 'Baja' : val > 1.25 ? 'Alta' : 'Media';
  els.sensitivityVal.textContent = `${tag} (${Number(val).toFixed(2)}×)`;
}

function showBanner(text, isWarn = false) {
  if (!text) {
    els.banner.classList.add('is-hidden');
    return;
  }
  els.banner.textContent = text;
  els.banner.classList.toggle('is-warn', isWarn);
  els.banner.classList.remove('is-hidden');
}

async function startMicrophone() {
  if (mediaStream && analyser) return;

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error('Tu navegador no permite acceso al micrófono aquí. Activa «Modo prueba» para simular.');
  }

  try {
    mediaStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false
      },
      video: false
    });
  } catch (err) {
    if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
      throw new Error('Permiso de micrófono denegado. Concédelo en el navegador o usa «Modo prueba».');
    }
    throw new Error('No se encontró micrófono disponible. Puedes usar «Modo prueba» para probar la interfaz.');
  }

  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  audioCtx = new AudioCtx();
  if (audioCtx.state === 'suspended') {
    await audioCtx.resume();
  }
  const source = audioCtx.createMediaStreamSource(mediaStream);
  analyser = audioCtx.createAnalyser();
  analyser.fftSize = 1024;
  analyser.smoothingTimeConstant = 0.25;
  source.connect(analyser);
  timeData = new Float32Array(analyser.fftSize);
}

function releaseMicrophone() {
  if (mediaStream) {
    mediaStream.getTracks().forEach((t) => t.stop());
    mediaStream = null;
  }
  if (audioCtx) {
    audioCtx.close().catch(() => {});
    audioCtx = null;
  }
  analyser = null;
  timeData = null;
}

function computeInstantRms() {
  if (els.simToggle.checked) {
    // Mapeo suave de 0-100% simulado en torno a la línea base
    const pct = Number(els.simSlider.value) / 100;
    const base = getState().profile.micBaselineRms || 0.045;
    return pct * base * 2.55;
  }
  if (!analyser || !timeData) return 0;
  analyser.getFloatTimeDomainData(timeData);
  let sum = 0;
  for (let i = 0; i < timeData.length; i++) {
    sum += timeData[i] * timeData[i];
  }
  return Math.sqrt(sum / timeData.length);
}

export async function startMonitoring() {
  if (isMonitoring) return;
  showBanner('');
  els.summaryCard.classList.add('is-hidden');

  if (!els.simToggle.checked) {
    try {
      await startMicrophone();
    } catch (err) {
      showBanner(err.message, true);
      toastFn('No se pudo abrir el micrófono. Puedes activar Modo prueba.', 'warn');
      return;
    }
  }

  isMonitoring = true;
  if (!sessionStartMs) {
    sessionStartMs = Date.now();
  }
  lastFrameMs = performance.now();
  highSustainedMs = 0;

  els.toggleBtn.textContent = 'Pausar monitor';
  els.finishBtn.disabled = false;
  els.modeBadge.textContent = els.simToggle.checked ? 'Simulación activa' : 'Escuchando en local';
  els.modeBadge.className = 'status-chip is-sage';

  await requestWakeLock();
  startSessionClock();
  monitorLoop();
}

function pauseMonitoring() {
  isMonitoring = false;
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
  stopSessionClock();
  releaseMicrophone();
  releaseWakeLock();

  els.toggleBtn.textContent = 'Reanudar monitor';
  els.modeBadge.textContent = 'En pausa';
  els.modeBadge.className = 'status-chip';
  setZoneVisual('idle', 'En pausa', 'Toca reanudar cuando vuelvas a hablar', '—');
  els.levelBar.style.width = '0%';
}

function startSessionClock() {
  stopSessionClock();
  clockTimerId = window.setInterval(() => {
    sessionElapsedSec += 1;
    els.sessionClock.textContent = formatClock(sessionElapsedSec);

    if (!waterReminderActive) {
      waterRemainingSec = Math.max(0, waterRemainingSec - 1);
      els.waterCountdown.textContent = formatClock(waterRemainingSec);
      if (waterRemainingSec <= 0) {
        triggerWaterReminder();
      }
    }
  }, 1000);
}

function stopSessionClock() {
  if (clockTimerId !== null) {
    clearInterval(clockTimerId);
    clockTimerId = null;
  }
}

function triggerWaterReminder() {
  waterReminderActive = true;
  els.waterBanner.classList.remove('is-hidden');
  els.waterCountdown.textContent = 'Ahora';
  if (getState().profile.vibrateOnAlert && typeof navigator.vibrate === 'function') {
    navigator.vibrate([60, 80, 60]);
  }
}

function dismissWaterReminder() {
  waterReminderActive = false;
  els.waterBanner.classList.add('is-hidden');
}

function resetWaterTimer(notify = false) {
  const min = getState().profile.waterIntervalMin || 20;
  waterRemainingSec = min * 60;
  els.waterCountdown.textContent = formatClock(waterRemainingSec);
  if (notify) {
    toastFn(`Aviso de agua reiniciado a ${min} min.`);
  }
}

function monitorLoop() {
  if (!isMonitoring) return;

  const now = performance.now();
  const dt = Math.min(200, now - lastFrameMs);
  lastFrameMs = now;

  const rawRms = computeInstantRms();
  const { profile } = getState();
  const sensitivity = profile.micSensitivity || 1.0;
  const baseline = Math.max(0.008, profile.micBaselineRms || 0.045);

  // Suavizado exponencial para evitar parpadeos por ruidos breves
  const effectiveRms = rawRms * sensitivity;
  smoothedRms = smoothedRms * 0.84 + effectiveRms * 0.16;

  // Relación respecto a la voz cómoda calibrada (1.0 = tono cómodo)
  const ratio = smoothedRms / baseline;
  const barPct = Math.max(0, Math.min(100, (ratio / 2.25) * 100));
  els.levelBar.style.width = `${barPct.toFixed(1)}%`;

  let nextZone = 'sage';
  if (ratio >= 1.72) {
    nextZone = 'coral';
  } else if (ratio >= 1.26) {
    nextZone = 'amber';
  } else {
    nextZone = 'sage';
  }

  // Contar alerta solo si se sostiene en zona coral >= 1.4 s (con enfriamiento de 7 s)
  if (nextZone === 'coral') {
    highSustainedMs += dt;
    if (highSustainedMs >= 1400 && now >= alertCooldownUntil) {
      sessionAlerts += 1;
      els.alertsCount.textContent = String(sessionAlerts);
      alertCooldownUntil = now + 7000;
      if (profile.vibrateOnAlert && typeof navigator.vibrate === 'function') {
        navigator.vibrate(90);
      }
    }
  } else {
    highSustainedMs = Math.max(0, highSustainedMs - dt * 1.5);
  }

  const relativePct = Math.round(ratio * 100);
  if (nextZone === 'coral') {
    setZoneVisual('coral', 'Bajar un punto', 'Suelta hombros y acerca la voz', `${relativePct}% base`);
    els.levelBar.style.backgroundColor = 'var(--sem-coral)';
  } else if (nextZone === 'amber') {
    setZoneVisual('amber', 'Subiendo', 'Mantén tu ritmo cómodo', `${relativePct}% base`);
    els.levelBar.style.backgroundColor = 'var(--sem-amber)';
  } else {
    const quiet = ratio < 0.25;
    setZoneVisual(
      'sage',
      quiet ? 'Silencio' : 'Voz cómoda',
      quiet ? 'En calma · escuchando local' : 'Volumen equilibrado',
      `${relativePct}% base`
    );
    els.levelBar.style.backgroundColor = 'var(--sem-sage)';
  }

  rafId = requestAnimationFrame(monitorLoop);
}

function setZoneVisual(zone, label, hint, meterText) {
  if (currentZone !== zone) {
    currentZone = zone;
    els.haloOuter.dataset.zone = zone;
    els.haloMiddle.dataset.zone = zone;
    els.haloInner.dataset.zone = zone;
  }
  els.zoneLabel.textContent = label;
  els.zoneHint.textContent = hint;
  els.levelReadout.textContent = meterText;
}

async function runCalibration() {
  if (isCalibrating) return;
  const wasMonitoring = isMonitoring;
  if (wasMonitoring) pauseMonitoring();

  showBanner('');
  const useSim = els.simToggle.checked;

  if (!useSim) {
    try {
      await startMicrophone();
    } catch (err) {
      showBanner(err.message, true);
      return;
    }
  }

  isCalibrating = true;
  els.calibrateBtn.disabled = true;
  els.toggleBtn.disabled = true;

  const samples = [];
  let remaining = 5;
  setZoneVisual('calibrating', 'Calibrando…', 'Habla en tu tono cómodo normal', `${remaining} s`);
  showBanner('Habla como en clase durante 5 segundos en tu volumen más cómodo.');

  const sampleInterval = window.setInterval(() => {
    const rms = computeInstantRms();
    if (rms > 0.002) samples.push(rms);
  }, 80);

  const countInterval = window.setInterval(() => {
    remaining -= 1;
    if (remaining > 0) {
      els.levelReadout.textContent = `${remaining} s`;
    } else {
      clearInterval(sampleInterval);
      clearInterval(countInterval);
      finishCalibration(samples, wasMonitoring, useSim);
    }
  }, 1000);
}

function finishCalibration(samples, wasMonitoring, useSim) {
  isCalibrating = false;
  els.calibrateBtn.disabled = false;
  els.toggleBtn.disabled = false;

  if (!useSim && !wasMonitoring) {
    releaseMicrophone();
  }

  if (samples.length < 4) {
    showBanner('No se detectó suficiente voz durante la calibración. Intenta acercarte un poco más.', true);
    setZoneVisual('idle', 'Listo', 'Toca iniciar para cuidar tu volumen', '—');
    return;
  }

  // Usar percentil 65 para representar el nivel normal de habla (ignorando pausas)
  samples.sort((a, b) => a - b);
  const p65 = samples[Math.floor(samples.length * 0.65)];
  const calibratedRms = Math.max(0.01, Math.min(0.35, p65));

  updateProfile({
    micBaselineRms: Number(calibratedRms.toFixed(4)),
    micCalibratedAt: new Date().toISOString()
  });

  showBanner('Calibración guardada. Tu línea base personal ya está activa.');
  toastFn('Tono normal calibrado correctamente.');
  setZoneVisual('idle', 'Calibrado', 'Toca iniciar para abrir el monitor', '100% base');

  if (wasMonitoring) {
    startMonitoring();
  }
}

function finishSession() {
  if (isMonitoring) {
    pauseMonitoring();
  }
  const mins = Math.max(1, Math.round(sessionElapsedSec / 60));
  els.summaryDuration.textContent = sessionElapsedSec < 60 ? `${sessionElapsedSec} s` : `${mins} min`;
  els.summaryAlerts.textContent = String(sessionAlerts);
  els.summarySips.textContent = String(sessionSips);
  els.summaryCard.classList.remove('is-hidden');
  els.summaryCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function resetSessionCounters() {
  sessionStartMs = null;
  sessionElapsedSec = 0;
  sessionAlerts = 0;
  sessionSips = 0;
  els.sessionClock.textContent = '00:00';
  els.alertsCount.textContent = '0';
  els.sipsCount.textContent = '0';
  els.toggleBtn.textContent = 'Iniciar monitor silencioso';
  els.finishBtn.disabled = true;
  dismissWaterReminder();
  resetWaterTimer(false);
}

/* Screen Wake Lock API */
async function requestWakeLock() {
  if (!('wakeLock' in navigator)) {
    updateWakeLockInfo(false);
    return;
  }
  try {
    wakeLockSentinel = await navigator.wakeLock.request('screen');
    wakeLockSentinel.addEventListener('release', () => {
      updateWakeLockInfo(false);
    });
    updateWakeLockInfo(true);
  } catch (_) {
    updateWakeLockInfo(false);
  }
}

function releaseWakeLock() {
  if (wakeLockSentinel) {
    wakeLockSentinel.release().catch(() => {});
    wakeLockSentinel = null;
  }
  updateWakeLockInfo(false);
}

function updateWakeLockInfo(active = false) {
  if (!els.wakeStatus || !els.wakeDot) return;
  if (!('wakeLock' in navigator)) {
    els.wakeDot.classList.remove('is-active');
    els.wakeStatus.textContent = 'Aviso: este navegador no soporta bloqueo de pantalla activa (ajusta el apagado automático).';
    return;
  }
  if (active) {
    els.wakeDot.classList.add('is-active');
    els.wakeStatus.textContent = 'Pantalla siempre activa: encendida durante tu clase.';
  } else {
    els.wakeDot.classList.remove('is-active');
    els.wakeStatus.textContent = 'Pantalla siempre activa: se activará al iniciar el monitor.';
  }
}
