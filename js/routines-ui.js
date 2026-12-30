/**
 * FabLy Fonía — Módulo UI y Reproductor de Rutinas Guiadas (Visual + Audio opcional).
 */

import { ROUTINES, getRoutineById } from './routines.js';
import { getState, updateProfile, markRoutineCompletedToday, subscribe } from './state.js';
import { unlockAudio, playStepChime, playReferenceTone, stopReferenceTone } from './audio.js';

let activeRoutine = null;
let stepIndex = 0;
let stepRemainingSec = 0;
let stepElapsedSec = 0;
let isRunning = false;
let timerId = null;
let lastPhaseSignature = '';
let toastFn = () => {};
let navigateFn = () => {};

const els = {};

function formatClock(sec) {
  const s = Math.max(0, Math.ceil(sec));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export function initRoutinesUI({ showToast, navigateTo }) {
  toastFn = showToast;
  navigateFn = navigateTo;

  els.catalog = document.getElementById('routines-catalog');
  els.player = document.getElementById('routine-player');
  els.completeCard = document.getElementById('routine-complete-card');

  els.backBtn = document.getElementById('player-back-btn');
  els.audioToggle = document.getElementById('player-audio-toggle');
  els.audioLabel = document.getElementById('player-audio-label');
  els.stepCounter = document.getElementById('player-step-counter');
  els.routineName = document.getElementById('player-routine-name');
  els.stepTitle = document.getElementById('player-step-title');
  els.progressFill = document.getElementById('player-progress-fill');
  els.orbCore = document.getElementById('player-orb-core');
  els.phaseLabel = document.getElementById('player-phase-label');
  els.stepTimer = document.getElementById('player-step-timer');
  els.instruction = document.getElementById('player-step-instruction');
  els.tip = document.getElementById('player-step-tip');
  els.resetBtn = document.getElementById('player-reset-btn');
  els.playBtn = document.getElementById('player-play-btn');
  els.skipBtn = document.getElementById('player-skip-btn');
  els.stepsList = document.getElementById('player-steps-list');

  els.completeName = document.getElementById('complete-routine-name');
  els.completeDesc = document.getElementById('complete-routine-desc');
  els.completeLogBtn = document.getElementById('complete-log-btn');
  els.completeDoneBtn = document.getElementById('complete-done-btn');

  renderCatalog();
  syncAudioToggleUI();

  els.backBtn.addEventListener('click', closePlayer);
  els.audioToggle.addEventListener('click', () => {
    const next = !getState().profile.routineAudio;
    updateProfile({ routineAudio: next });
    if (next) {
      unlockAudio();
      playStepChime();
    } else {
      stopReferenceTone();
    }
    syncAudioToggleUI();
  });

  els.playBtn.addEventListener('click', togglePlayPause);
  els.resetBtn.addEventListener('click', resetCurrentStep);
  els.skipBtn.addEventListener('click', () => advanceStep(true));

  els.completeLogBtn.addEventListener('click', () => {
    if (!activeRoutine) return;
    markRoutineCompletedToday(activeRoutine.id);
    toastFn(`«${activeRoutine.name}» registrada en la Bitácora de hoy.`);
    closePlayer();
    navigateFn('bitacora');
  });

  els.completeDoneBtn.addEventListener('click', closePlayer);

  subscribe(() => {
    syncAudioToggleUI();
  });
}

function syncAudioToggleUI() {
  if (!els.audioToggle) return;
  const enabled = Boolean(getState().profile.routineAudio);
  els.audioToggle.setAttribute('aria-pressed', String(enabled));
  els.audioLabel.textContent = enabled ? 'Sonido guía' : 'Silencio';
}

function renderCatalog() {
  els.catalog.innerHTML = ROUTINES.map((r) => {
    const stepsHtml = r.steps
      .map((s) => `<li><span>${s.title}</span></li>`)
      .join('');
    return `
      <article class="card routine-card">
        <div>
          <div class="routine-card-meta">
            <span class="micro-label">${r.tag}</span>
            <span class="status-chip tabular-nums">${r.durationLabel}</span>
          </div>
          <h2 class="card-title">${r.name}</h2>
          <p class="muted-text" style="margin-top:6px;">${r.description}</p>
        </div>
        <ul class="routine-card-steps">${stepsHtml}</ul>
        <button type="button" class="btn btn-primary btn-full" data-start-routine="${r.id}">
          Comenzar rutina
        </button>
      </article>
    `;
  }).join('');

  els.catalog.querySelectorAll('[data-start-routine]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openRoutine(btn.dataset.startRoutine, { autoStart: false });
    });
  });
}

export function openRoutine(routineId, { autoStart = false } = {}) {
  const routine = getRoutineById(routineId);
  if (!routine) return;

  stopTimer();
  stopReferenceTone();

  activeRoutine = routine;
  stepIndex = 0;
  isRunning = false;
  loadStep(0);

  els.catalog.classList.add('is-hidden');
  els.completeCard.classList.add('is-hidden');
  els.player.classList.remove('is-hidden');
  syncAudioToggleUI();

  if (autoStart) {
    startTimer();
  }
}

function closePlayer() {
  stopTimer();
  stopReferenceTone();
  isRunning = false;
  els.player.classList.add('is-hidden');
  els.completeCard.classList.add('is-hidden');
  els.catalog.classList.remove('is-hidden');
}

function loadStep(index) {
  if (!activeRoutine) return;
  stepIndex = index;
  const step = activeRoutine.steps[stepIndex];
  stepRemainingSec = step.durationSec;
  stepElapsedSec = 0;
  lastPhaseSignature = '';

  els.routineName.textContent = activeRoutine.name;
  els.stepCounter.textContent = `PASO ${stepIndex + 1} DE ${activeRoutine.steps.length}`;
  els.stepTitle.textContent = step.title;
  els.instruction.textContent = step.instruction;
  els.tip.textContent = step.tip ? `Sugerencia: ${step.tip}` : '';
  els.stepTimer.textContent = formatClock(stepRemainingSec);

  els.orbCore.dataset.phase = 'ready';
  els.phaseLabel.textContent = isRunning ? step.phases[0].label : 'Listo';
  els.playBtn.textContent = isRunning ? 'Pausar' : 'Iniciar';

  renderStepsList();
  updateProgressBar();
}

function renderStepsList() {
  if (!activeRoutine) return;
  els.stepsList.innerHTML = activeRoutine.steps
    .map((s, idx) => {
      const cls =
        idx === stepIndex ? 'is-current' : idx < stepIndex ? 'is-done' : '';
      return `
        <li class="player-step-item ${cls}">
          <span>${idx + 1}. ${s.title}</span>
          <span class="tabular-nums">${formatClock(s.durationSec)}</span>
        </li>
      `;
    })
    .join('');
}

function updateProgressBar() {
  if (!activeRoutine) return;
  const totalSec = activeRoutine.steps.reduce((acc, s) => acc + s.durationSec, 0);
  const doneBefore = activeRoutine.steps
    .slice(0, stepIndex)
    .reduce((acc, s) => acc + s.durationSec, 0);
  const pct = totalSec > 0 ? Math.min(100, ((doneBefore + stepElapsedSec) / totalSec) * 100) : 0;
  els.progressFill.style.width = `${pct.toFixed(1)}%`;
}

function togglePlayPause() {
  if (isRunning) {
    pauseTimer();
  } else {
    startTimer();
  }
}

function startTimer() {
  if (!activeRoutine) return;
  if (getState().profile.routineAudio) {
    unlockAudio();
  }
  isRunning = true;
  els.playBtn.textContent = 'Pausar';
  updatePhaseVisual();

  let lastTick = performance.now();
  timerId = window.setInterval(() => {
    const now = performance.now();
    const dt = (now - lastTick) / 1000;
    lastTick = now;

    stepElapsedSec += dt;
    stepRemainingSec -= dt;

    if (stepRemainingSec <= 0) {
      advanceStep(false);
      return;
    }

    els.stepTimer.textContent = formatClock(stepRemainingSec);
    updateProgressBar();
    updatePhaseVisual();
  }, 200);
}

function pauseTimer() {
  stopTimer();
  stopReferenceTone();
  isRunning = false;
  els.playBtn.textContent = 'Continuar';
  els.orbCore.dataset.phase = 'ready';
  els.phaseLabel.textContent = 'En pausa';
}

function stopTimer() {
  if (timerId !== null) {
    clearInterval(timerId);
    timerId = null;
  }
}

function resetCurrentStep() {
  stopReferenceTone();
  const wasRunning = isRunning;
  stopTimer();
  isRunning = wasRunning;
  loadStep(stepIndex);
  if (wasRunning) {
    startTimer();
  }
}

function updatePhaseVisual() {
  if (!activeRoutine) return;
  const step = activeRoutine.steps[stepIndex];
  const phases = step.phases || [{ key: 'rest', label: 'Respira', sec: 10 }];
  const cycleLen = phases.reduce((acc, p) => acc + p.sec, 0) || 10;
  const cycleIndex = Math.floor(stepElapsedSec / cycleLen);
  const posInCycle = stepElapsedSec % cycleLen;

  let accum = 0;
  let currentPhase = phases[0];
  let phaseIdx = 0;
  for (let i = 0; i < phases.length; i++) {
    accum += phases[i].sec;
    if (posInCycle < accum) {
      currentPhase = phases[i];
      phaseIdx = i;
      break;
    }
  }

  els.orbCore.dataset.phase = currentPhase.key;
  els.phaseLabel.textContent = currentPhase.label;

  const sig = `${stepIndex}-${cycleIndex}-${phaseIdx}`;
  if (sig !== lastPhaseSignature) {
    lastPhaseSignature = sig;
    if (
      getState().profile.routineAudio &&
      currentPhase.key === 'sound' &&
      (step.audioCue === 'hum' || step.audioCue === 'glide_down')
    ) {
      playReferenceTone(step.audioCue, currentPhase.sec);
    }
  }
}

function advanceStep(manualSkip) {
  stopReferenceTone();
  if (!activeRoutine) return;

  if (stepIndex + 1 < activeRoutine.steps.length) {
    const keepRunning = isRunning;
    stopTimer();
    if (getState().profile.routineAudio && !manualSkip) {
      playStepChime({ double: false });
    }
    loadStep(stepIndex + 1);
    if (keepRunning) {
      startTimer();
    }
  } else {
    // Rutina terminada
    stopTimer();
    isRunning = false;
    if (getState().profile.routineAudio) {
      playStepChime({ double: true });
    }
    els.player.classList.add('is-hidden');
    els.completeName.textContent = `${activeRoutine.name} completada`;
    els.completeDesc.textContent = '¿Quieres marcarla automáticamente en tu Bitácora del día?';
    els.completeCard.classList.remove('is-hidden');
  }
}
