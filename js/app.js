/**
 * FabLy Fonía — Voice Care Lab
 * Punto de entrada principal: Splash, tema, cabecera, navegación, Voice Lab y PWA SW.
 */

import {
  FATIGUE_LABELS,
  getState,
  updateProfile,
  getTodaySummary,
  getActiveEntries,
  formatReadableDate,
  subscribe
} from './state.js';
import { getSyncVisualState, syncNow } from './sync.js';
import { initRoutinesUI, openRoutine } from './routines-ui.js';
import { initMonitor } from './monitor.js';
import { initBitacora, prefillBitacoraFromMonitor, renderSessionCardHTML } from './bitacora.js';
import { initProfile } from './profile.js';

const TABS = ['home', 'rutinas', 'clase', 'bitacora', 'perfil'];
let activeTab = 'home';

function showToast(message, tone = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const el = document.createElement('div');
  el.className = `toast ${tone === 'warn' ? 'is-warn' : tone === 'error' ? 'is-error' : ''}`;
  el.textContent = message;
  container.appendChild(el);
  window.setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(6px)';
    el.style.transition = 'opacity 0.25s ease, transform 0.25s ease';
    window.setTimeout(() => el.remove(), 260);
  }, 3200);
}

function applyTheme(theme) {
  const valid = theme === 'light' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', valid);
  const meta = document.getElementById('meta-theme-color');
  if (meta) {
    meta.setAttribute('content', valid === 'light' ? '#F6F5F0' : '#111716');
  }
  const toggleBtn = document.getElementById('theme-toggle-btn');
  if (toggleBtn) {
    toggleBtn.setAttribute(
      'aria-label',
      valid === 'light' ? 'Cambiar a modo oscuro Eucalipto Nocturno' : 'Cambiar a modo día'
    );
  }
  if (getState().profile.theme !== valid) {
    updateProfile({ theme: valid });
  }
}

function navigateTo(tabName) {
  if (!TABS.includes(tabName)) return;
  activeTab = tabName;

  TABS.forEach((t) => {
    const view = document.getElementById(`tab-${t}`);
    if (view) view.classList.toggle('is-active', t === tabName);
  });

  document.querySelectorAll('.nav-item').forEach((btn) => {
    const isCurrent = btn.dataset.nav === tabName;
    btn.classList.toggle('is-active', isCurrent);
    if (isCurrent) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });

  const centerBtn = document.querySelector('.nav-center-btn');
  const centerSlot = document.querySelector('.nav-center-slot');
  if (centerBtn && centerSlot) {
    const isClase = tabName === 'clase';
    centerBtn.classList.toggle('is-active', isClase);
    centerSlot.classList.toggle('is-active', isClase);
  }

  window.scrollTo({ top: 0, behavior: 'instant' });
}

function renderHeader() {
  const { profile } = getState();
  const userNameEl = document.getElementById('header-user-name');
  if (userNameEl) userNameEl.textContent = profile.name || 'Mari';

  const dotBtn = document.getElementById('sync-dot-btn');
  if (dotBtn) {
    const visual = getSyncVisualState();
    dotBtn.dataset.syncState = visual.code;
    dotBtn.title = visual.title;
    dotBtn.setAttribute('aria-label', `Estado de sincronización: ${visual.title}`);
  }
}

function renderHomeView() {
  const today = getTodaySummary();

  document.getElementById('today-date-label').textContent = formatReadableDate(today.date);
  document.getElementById('today-hours').textContent = `${today.hours.toFixed(1)} h`;
  document.getElementById('today-sips').textContent = String(today.sips);

  const coreRoutines = ['calentamiento', 'pausa', 'enfriamiento'];
  const completedCore = coreRoutines.filter((id) => today.routines.includes(id)).length;
  document.getElementById('today-routines-count').textContent = `${completedCore} / 3`;

  const fatigueChip = document.getElementById('today-fatigue-chip');
  if (today.maxFatigue) {
    fatigueChip.textContent = `Fatiga ${today.maxFatigue}/5 · ${FATIGUE_LABELS[today.maxFatigue]}`;
    fatigueChip.className =
      today.maxFatigue <= 2
        ? 'status-chip is-sage'
        : today.maxFatigue === 3
          ? 'status-chip is-amber'
          : 'status-chip is-coral';
  } else {
    fatigueChip.textContent = 'Sin registro aún';
    fatigueChip.className = 'status-chip';
  }

  const badgesEl = document.getElementById('today-routines-badges');
  const labels = [
    { id: 'calentamiento', text: 'Calentamiento' },
    { id: 'pausa', text: 'Pausa' },
    { id: 'enfriamiento', text: 'Enfriamiento' },
    { id: 'rescate', text: 'Rescate' }
  ];
  badgesEl.innerHTML = labels
    .map((item) => {
      const done = today.routines.includes(item.id);
      return `
        <span class="routine-mini-pill ${done ? 'is-done' : ''}">
          <span class="check-dot" aria-hidden="true"></span>
          <span>${item.text}</span>
        </span>
      `;
    })
    .join('');

  // Vista previa de las últimas 3 sesiones
  const recent = getActiveEntries().slice(0, 3);
  const recentList = document.getElementById('home-recent-list');
  if (!recent.length) {
    recentList.innerHTML = `
      <div class="empty-state">
        Aún no hay jornadas registradas. Completa una rutina, inicia tu <strong>Modo Clase</strong> o guarda tu primer día en la <strong>Bitácora</strong>.
      </div>
    `;
  } else {
    recentList.innerHTML = recent
      .map((entry) => renderSessionCardHTML(entry, { showActions: false }))
      .join('');
  }
}

function setupQuickNameModal() {
  const modal = document.getElementById('name-modal');
  const input = document.getElementById('quick-name-input');
  const pillBtn = document.getElementById('user-pill-btn');
  const cancelBtn = document.getElementById('name-modal-cancel');
  const saveBtn = document.getElementById('name-modal-save');

  const openModal = () => {
    input.value = getState().profile.name || 'Mari';
    modal.classList.remove('is-hidden');
    setTimeout(() => input.focus(), 40);
  };

  const closeModal = () => {
    modal.classList.add('is-hidden');
  };

  const saveName = () => {
    const clean = input.value.trim() || 'Mari';
    updateProfile({ name: clean });
    closeModal();
    showToast(`¡Hola, ${clean}!`);
  };

  pillBtn.addEventListener('click', openModal);
  cancelBtn.addEventListener('click', closeModal);
  saveBtn.addEventListener('click', saveName);
  modal.addEventListener('click', (ev) => {
    if (ev.target === modal) closeModal();
  });
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') saveName();
    if (ev.key === 'Escape') closeModal();
  });
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch((err) => {
        console.warn('Service Worker no registrado:', err);
      });
    });
  }
}

function hideSplashSmoothly() {
  const splash = document.getElementById('splash-screen');
  if (!splash) return;
  window.setTimeout(() => {
    splash.classList.add('is-fading');
    window.setTimeout(() => splash.remove(), 600);
  }, 650);
}

function triggerBackgroundSync() {
  const { sync } = getState();
  if (sync.url && navigator.onLine) {
    syncNow({ silent: true }).then(() => renderHeader());
  }
}

function bootstrap() {
  // Aplicar tema persistido
  applyTheme(getState().profile.theme);

  // Navegación
  document.querySelectorAll('[data-nav]').forEach((el) => {
    el.addEventListener('click', () => navigateTo(el.dataset.nav));
  });

  // Botón tema cabecera
  document.getElementById('theme-toggle-btn').addEventListener('click', () => {
    const next = getState().profile.theme === 'light' ? 'dark' : 'light';
    applyTheme(next);
  });

  // Botón puntito de sincronización -> abre Perfil o sincroniza
  document.getElementById('sync-dot-btn').addEventListener('click', async () => {
    const { sync } = getState();
    if (!sync.url) {
      navigateTo('perfil');
      showToast('Conecta Google Sheets en Perfil para sincronizar en la nube.');
      return;
    }
    const res = await syncNow({ silent: false });
    showToast(res.message, res.ok ? 'info' : 'warn');
  });

  // Accesos directos de Voice Lab
  document.getElementById('qa-start-class').addEventListener('click', () => {
    navigateTo('clase');
  });
  document.getElementById('qa-warmup').addEventListener('click', () => {
    navigateTo('rutinas');
    openRoutine('calentamiento', { autoStart: false });
  });
  document.getElementById('qa-cooldown').addEventListener('click', () => {
    navigateTo('rutinas');
    openRoutine('enfriamiento', { autoStart: false });
  });

  setupQuickNameModal();

  // Inicializar módulos de cada pestaña
  initRoutinesUI({ showToast, navigateTo });
  initMonitor({
    showToast,
    sendSummaryToBitacora: (summary) => {
      navigateTo('bitacora');
      prefillBitacoraFromMonitor(summary);
    }
  });
  initBitacora({ showToast, triggerAutoSync: triggerBackgroundSync });
  initProfile({ showToast, applyTheme });

  // Render inicial + reactividad
  renderHeader();
  renderHomeView();
  subscribe(() => {
    renderHeader();
    renderHomeView();
  });

  // Reaccionar al estado de red para sincronizar pendientes al volver online
  window.addEventListener('online', () => {
    renderHeader();
    triggerBackgroundSync();
  });
  window.addEventListener('offline', () => {
    renderHeader();
  });

  registerServiceWorker();
  hideSplashSmoothly();
}

document.addEventListener('DOMContentLoaded', bootstrap);
