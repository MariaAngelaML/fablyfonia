/**
 * FabLy Fonía — Estado local offline-first, persistencia y cola de sincronización.
 */

const STORAGE_KEY = 'fably_fonia_state_v1';

export const FATIGUE_LABELS = {
  1: 'Fresca',
  2: 'Ligera',
  3: 'Moderada',
  4: 'Cansada',
  5: 'Muy fatigada'
};

export function getLocalDateISO(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatReadableDate(isoDate) {
  if (!isoDate) return '';
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3) return isoDate;
  const date = new Date(parts[0], parts[1] - 1, parts[2]);
  const today = getLocalDateISO();
  const yesterdayDate = new Date();
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  const yesterday = getLocalDateISO(yesterdayDate);

  const formatted = new Intl.DateTimeFormat('es-ES', {
    weekday: 'short',
    day: 'numeric',
    month: 'short'
  }).format(date);

  const cap = formatted.charAt(0).toUpperCase() + formatted.slice(1);
  if (isoDate === today) return `Hoy · ${cap}`;
  if (isoDate === yesterday) return `Ayer · ${cap}`;
  return cap;
}

export function generateId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `ff-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

function createDefaultState() {
  return {
    version: 1,
    profile: {
      name: 'Mari',
      theme: 'dark',
      waterIntervalMin: 20,
      routineAudio: false,
      micSensitivity: 1.0,
      micBaselineRms: 0.045,
      micCalibratedAt: null,
      vibrateOnAlert: false
    },
    sync: {
      url: '',
      pin: '',
      lastSyncAt: null,
      lastError: null
    },
    entries: [],
    syncQueue: [] // [{ action: 'upsert' | 'delete', id: string, updatedAt: string }]
  };
}

let state = loadInitialState();
const listeners = new Set();

function loadInitialState() {
  const defaults = createDefaultState();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    return {
      version: 1,
      profile: { ...defaults.profile, ...(parsed.profile || {}) },
      sync: { ...defaults.sync, ...(parsed.sync || {}) },
      entries: Array.isArray(parsed.entries) ? parsed.entries.map(normalizeEntry) : [],
      syncQueue: Array.isArray(parsed.syncQueue) ? parsed.syncQueue : []
    };
  } catch (err) {
    console.warn('No se pudo leer el estado local:', err);
    return defaults;
  }
}

const ALLOWED_ROUTINES = new Set(['calentamiento', 'pausa', 'enfriamiento', 'rescate']);
const ALLOWED_WATER_INTERVALS = new Set([15, 20, 25, 30]);
const SAFE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function normalizeEntry(raw = {}) {
  const now = new Date().toISOString();
  const rawRoutines = Array.isArray(raw.routines)
    ? raw.routines
    : typeof raw.routines === 'string' && raw.routines.trim()
      ? raw.routines.split(',')
      : [];

  const routines = Array.from(
    new Set(
      rawRoutines
        .map((s) => String(s || '').trim().toLowerCase())
        .filter((r) => ALLOWED_ROUTINES.has(r))
    )
  );

  const rawId = String(raw.id || '').trim();
  const safeId = SAFE_ID_RE.test(rawId) ? rawId : generateId();

  const rawDate = String(raw.date || '').trim();
  const safeDate = ISO_DATE_RE.test(rawDate) ? rawDate : getLocalDateISO();

  const rawUpdated = String(raw.updatedAt || '').trim();
  const safeUpdated = rawUpdated && !Number.isNaN(Date.parse(rawUpdated)) ? rawUpdated : now;

  return {
    id: safeId,
    date: safeDate,
    modality: ['Virtual', 'Presencial', 'Mixta'].includes(raw.modality) ? raw.modality : 'Virtual',
    hours: Math.max(0, Math.min(10, Math.round((Number(raw.hours) || 0) * 2) / 2)),
    fatigue: Math.max(1, Math.min(5, Math.round(Number(raw.fatigue) || 2))),
    routines,
    alerts: Math.max(0, Math.min(9999, Math.round(Number(raw.alerts) || 0))),
    sips: Math.max(0, Math.min(9999, Math.round(Number(raw.sips) || 0))),
    note: String(raw.note || '').replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, 200),
    deleted: Boolean(raw.deleted),
    updatedAt: safeUpdated
  };
}

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    console.error('Error guardando estado en localStorage:', err);
  }
  listeners.forEach((fn) => {
    try {
      fn(state);
    } catch (err) {
      console.error('Error en listener de estado:', err);
    }
  });
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getState() {
  return state;
}

export function getActiveEntries() {
  return state.entries
    .filter((e) => !e.deleted)
    .sort((a, b) => {
      if (b.date !== a.date) return b.date.localeCompare(a.date);
      return b.updatedAt.localeCompare(a.updatedAt);
    });
}

export function updateProfile(patch) {
  state.profile = { ...state.profile, ...patch };
  persist();
}

export function updateSyncConfig(patch) {
  state.sync = { ...state.sync, ...patch };
  persist();
}

function enqueueSync(action, id, updatedAt) {
  // Reemplaza operación previa pendiente para el mismo id
  state.syncQueue = state.syncQueue.filter((item) => item.id !== id);
  state.syncQueue.push({ action, id, updatedAt });
}

export function upsertEntry(entryInput, { skipQueue = false } = {}) {
  const entry = normalizeEntry({
    ...entryInput,
    updatedAt: entryInput.updatedAt || new Date().toISOString()
  });
  const idx = state.entries.findIndex((e) => e.id === entry.id);
  if (idx >= 0) {
    state.entries[idx] = entry;
  } else {
    state.entries.unshift(entry);
  }
  if (!skipQueue) {
    enqueueSync(entry.deleted ? 'delete' : 'upsert', entry.id, entry.updatedAt);
  }
  persist();
  return entry;
}

export function deleteEntry(id) {
  const idx = state.entries.findIndex((e) => e.id === id);
  if (idx < 0) return;
  const now = new Date().toISOString();
  state.entries[idx] = { ...state.entries[idx], deleted: true, updatedAt: now };
  enqueueSync('delete', id, now);
  persist();
}

/**
 * Registra automáticamente una rutina completada en la entrada más reciente de hoy,
 * o crea una entrada ligera para hoy si todavía no existe ninguna.
 */
export function markRoutineCompletedToday(routineId) {
  const today = getLocalDateISO();
  const todayEntry = getActiveEntries().find((e) => e.date === today);
  if (todayEntry) {
    const routines = Array.from(new Set([...todayEntry.routines, routineId]));
    return upsertEntry({ ...todayEntry, routines });
  }
  return upsertEntry({
    date: today,
    modality: 'Virtual',
    hours: 0,
    fatigue: 1,
    routines: [routineId],
    alerts: 0,
    sips: 0,
    note: ''
  });
}

export function getTodaySummary() {
  const today = getLocalDateISO();
  const todays = getActiveEntries().filter((e) => e.date === today);
  const hours = todays.reduce((acc, e) => acc + e.hours, 0);
  const sips = todays.reduce((acc, e) => acc + e.sips, 0);
  const alerts = todays.reduce((acc, e) => acc + e.alerts, 0);
  const routines = new Set();
  todays.forEach((e) => e.routines.forEach((r) => routines.add(r)));
  const maxFatigue = todays.length ? Math.max(...todays.map((e) => e.fatigue)) : null;

  return {
    date: today,
    count: todays.length,
    hours,
    sips,
    alerts,
    routines: Array.from(routines),
    maxFatigue
  };
}

export function clearSyncQueueIds(ids) {
  const idSet = new Set(ids);
  state.syncQueue = state.syncQueue.filter((item) => !idSet.has(item.id));
  persist();
}

/**
 * Fusión bidireccional sin duplicados usando `id` y `updatedAt`.
 */
export function mergeRemoteEntries(remoteEntries = []) {
  let changed = 0;
  remoteEntries.forEach((raw) => {
    const remote = normalizeEntry(raw);
    const localIdx = state.entries.findIndex((e) => e.id === remote.id);
    if (localIdx < 0) {
      state.entries.push(remote);
      changed++;
    } else {
      const local = state.entries[localIdx];
      if (remote.updatedAt > local.updatedAt) {
        state.entries[localIdx] = remote;
        // Si el remoto es más reciente, limpiar cualquier pendiente antiguo de ese id
        state.syncQueue = state.syncQueue.filter((q) => q.id !== remote.id);
        changed++;
      }
    }
  });
  if (changed > 0) {
    persist();
  }
  return changed;
}

/* Exportar / Importar respaldo local */
function neutralizeFormulaCell(str) {
  // Previene CSV / Spreadsheet Formula Injection (=, +, -, @, tab, CR)
  return /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
}

export function exportEntriesToCSV() {
  const rows = getActiveEntries();
  const header = ['id', 'fecha', 'modalidad', 'horas', 'fatiga', 'rutinas', 'alertas_volumen', 'sorbos_agua', 'nota', 'actualizado'];
  const escapeCsv = (val) => {
    const s = neutralizeFormulaCell(String(val ?? ''));
    if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const lines = [header.join(',')];
  rows.forEach((e) => {
    lines.push([
      e.id,
      e.date,
      e.modality,
      e.hours.toFixed(1),
      e.fatigue,
      e.routines.join('; '),
      e.alerts,
      e.sips,
      e.note,
      e.updatedAt
    ].map(escapeCsv).join(','));
  });
  return '\uFEFF' + lines.join('\r\n');
}

export function exportStateToJSON() {
  return JSON.stringify(
    {
      app: 'FabLy Fonía — Voice Care Lab',
      exportedAt: new Date().toISOString(),
      profile: state.profile,
      entries: getActiveEntries()
    },
    null,
    2
  );
}

export function importStateFromJSON(jsonText) {
  if (typeof jsonText !== 'string' || jsonText.length > 2 * 1024 * 1024) {
    throw new Error('El archivo JSON supera el tamaño máximo permitido (2 MB).');
  }

  const parsed = JSON.parse(jsonText);
  const incomingEntries = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.entries)
      ? parsed.entries
      : null;

  if (!incomingEntries) {
    throw new Error('El archivo JSON no contiene un listado válido de registros.');
  }
  if (incomingEntries.length > 5000) {
    throw new Error('El respaldo excede el límite de 5000 registros por importación.');
  }

  let imported = 0;
  incomingEntries.forEach((raw) => {
    if (!raw || typeof raw !== 'object') return;
    const entry = normalizeEntry(raw);
    const existing = state.entries.find((e) => e.id === entry.id);
    if (!existing || entry.updatedAt >= existing.updatedAt) {
      upsertEntry(entry);
      imported++;
    }
  });

  if (parsed && !Array.isArray(parsed) && parsed.profile && typeof parsed.profile === 'object') {
    const { name, waterIntervalMin, routineAudio, micSensitivity } = parsed.profile;
    const patch = {};
    if (typeof name === 'string' && name.trim()) {
      patch.name = name.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 24);
    }
    if (ALLOWED_WATER_INTERVALS.has(Number(waterIntervalMin))) {
      patch.waterIntervalMin = Number(waterIntervalMin);
    }
    if (typeof routineAudio === 'boolean') {
      patch.routineAudio = routineAudio;
    }
    const sens = Number(micSensitivity);
    if (Number.isFinite(sens) && sens >= 0.5 && sens <= 2.0) {
      patch.micSensitivity = Math.round(sens * 20) / 20;
    }
    if (Object.keys(patch).length > 0) {
      updateProfile(patch);
    }
  }

  return imported;
}
