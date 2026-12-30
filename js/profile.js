/**
 * FabLy Fonía — Pestaña Perfil (Preferencias locales, Google Sheets y Respaldo).
 */

import {
  getState,
  updateProfile,
  updateSyncConfig,
  exportEntriesToCSV,
  exportStateToJSON,
  importStateFromJSON,
  getLocalDateISO,
  subscribe
} from './state.js';
import { testSheetsConnection, syncNow, getSyncVisualState } from './sync.js';

const els = {};
let toastFn = () => {};
let applyThemeFn = () => {};

function downloadFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function initProfile({ showToast, applyTheme }) {
  toastFn = showToast;
  applyThemeFn = applyTheme;

  els.nameInput = document.getElementById('profile-name');
  els.themeSelect = document.getElementById('profile-theme');
  els.waterSelect = document.getElementById('profile-water-interval');
  els.routineAudio = document.getElementById('profile-routine-audio');
  els.micSensitivity = document.getElementById('profile-mic-sensitivity');
  els.micSensitivityVal = document.getElementById('profile-mic-sensitivity-val');
  els.calibrationInfo = document.getElementById('profile-calibration-info');
  els.resetCalibrationBtn = document.getElementById('profile-reset-calibration-btn');

  els.syncBadge = document.getElementById('profile-sync-badge');
  els.syncUrl = document.getElementById('sync-url-input');
  els.syncPin = document.getElementById('sync-pin-input');
  els.syncPending = document.getElementById('sync-pending-count');
  els.syncLastTime = document.getElementById('sync-last-time');
  els.syncTestBtn = document.getElementById('sync-test-btn');
  els.syncNowBtn = document.getElementById('sync-now-btn');

  els.exportCsvBtn = document.getElementById('export-csv-btn');
  els.exportJsonBtn = document.getElementById('export-json-btn');
  els.importJsonInput = document.getElementById('import-json-input');

  renderProfileFields();

  els.nameInput.addEventListener('change', () => {
    const clean = els.nameInput.value.trim() || 'Mari';
    els.nameInput.value = clean;
    updateProfile({ name: clean });
    toastFn(`Nombre actualizado a ${clean}.`);
  });

  els.themeSelect.addEventListener('change', () => {
    applyThemeFn(els.themeSelect.value);
  });

  els.waterSelect.addEventListener('change', () => {
    updateProfile({ waterIntervalMin: Number(els.waterSelect.value) || 20 });
    toastFn(`Recordatorio de agua ajustado a cada ${els.waterSelect.value} min.`);
  });

  els.routineAudio.addEventListener('change', () => {
    updateProfile({ routineAudio: els.routineAudio.checked });
  });

  els.micSensitivity.addEventListener('input', () => {
    const val = Number(els.micSensitivity.value);
    els.micSensitivityVal.textContent = `${val.toFixed(2)}×`;
    updateProfile({ micSensitivity: val });
  });

  els.resetCalibrationBtn.addEventListener('click', () => {
    updateProfile({
      micBaselineRms: 0.045,
      micCalibratedAt: null,
      micSensitivity: 1.0
    });
    toastFn('Calibración de micrófono restablecida al valor estándar.');
  });

  // Guardar URL y PIN al editar
  els.syncUrl.addEventListener('change', () => {
    updateSyncConfig({ url: els.syncUrl.value.trim(), lastError: null });
  });

  els.syncPin.addEventListener('change', () => {
    updateSyncConfig({ pin: els.syncPin.value.trim() });
  });

  els.syncTestBtn.addEventListener('click', async () => {
    const url = els.syncUrl.value.trim();
    const pin = els.syncPin.value.trim();
    updateSyncConfig({ url, pin });

    els.syncTestBtn.disabled = true;
    els.syncTestBtn.textContent = 'Probando…';
    try {
      await testSheetsConnection(url, pin);
      updateSyncConfig({ lastError: null });
      toastFn('Conexión exitosa con Google Sheets.');
    } catch (err) {
      updateSyncConfig({ lastError: err.message });
      toastFn(err.message, 'error');
    } finally {
      els.syncTestBtn.disabled = false;
      els.syncTestBtn.textContent = 'Probar conexión';
    }
  });

  els.syncNowBtn.addEventListener('click', async () => {
    updateSyncConfig({
      url: els.syncUrl.value.trim(),
      pin: els.syncPin.value.trim()
    });
    els.syncNowBtn.disabled = true;
    els.syncNowBtn.textContent = 'Sincronizando…';
    const result = await syncNow({ silent: false });
    els.syncNowBtn.disabled = false;
    els.syncNowBtn.textContent = 'Sincronizar ahora';
    toastFn(result.message, result.ok ? 'info' : 'warn');
  });

  // Respaldo local
  els.exportCsvBtn.addEventListener('click', () => {
    const csv = exportEntriesToCSV();
    downloadFile(`fably-fonia-bitacora-${getLocalDateISO()}.csv`, csv, 'text/csv;charset=utf-8');
    toastFn('Archivo CSV exportado.');
  });

  els.exportJsonBtn.addEventListener('click', () => {
    const json = exportStateToJSON();
    downloadFile(`fably-fonia-respaldo-${getLocalDateISO()}.json`, json, 'application/json;charset=utf-8');
    toastFn('Respaldo JSON exportado.');
  });

  els.importJsonInput.addEventListener('change', async () => {
    const file = els.importJsonInput.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const count = importStateFromJSON(text);
      toastFn(`Respaldo importado (${count} registro(s) integrados).`);
    } catch (err) {
      toastFn(err?.message || 'No se pudo leer el archivo JSON.', 'error');
    } finally {
      els.importJsonInput.value = '';
    }
  });

  subscribe(renderProfileFields);
}

function renderProfileFields() {
  const { profile, sync, syncQueue } = getState();

  if (document.activeElement !== els.nameInput) {
    els.nameInput.value = profile.name;
  }
  els.themeSelect.value = profile.theme;
  els.waterSelect.value = String(profile.waterIntervalMin);
  els.routineAudio.checked = Boolean(profile.routineAudio);
  els.micSensitivity.value = String(profile.micSensitivity);
  els.micSensitivityVal.textContent = `${Number(profile.micSensitivity).toFixed(2)}×`;

  if (profile.micCalibratedAt) {
    const dt = new Date(profile.micCalibratedAt);
    const fmt = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(dt);
    els.calibrationInfo.textContent = `Línea base personal calibrada (${fmt}).`;
  } else {
    els.calibrationInfo.textContent = 'Línea base: estándar (calíbrala en 5 s desde Modo Clase).';
  }

  if (document.activeElement !== els.syncUrl) {
    els.syncUrl.value = sync.url || '';
  }
  if (document.activeElement !== els.syncPin) {
    els.syncPin.value = sync.pin || '';
  }

  els.syncPending.textContent = String(syncQueue.length);
  if (sync.lastSyncAt) {
    const dt = new Date(sync.lastSyncAt);
    els.syncLastTime.textContent = new Intl.DateTimeFormat('es-ES', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit'
    }).format(dt);
  } else {
    els.syncLastTime.textContent = 'Nunca';
  }

  const visual = getSyncVisualState();
  els.syncBadge.textContent = visual.badge;
  els.syncBadge.className =
    visual.code === 'synced'
      ? 'status-chip is-sage'
      : visual.code === 'pending'
        ? 'status-chip is-amber'
        : 'status-chip';
}
