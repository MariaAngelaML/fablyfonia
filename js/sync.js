/**
 * FabLy Fonía — Sincronización bidireccional offline-first con Google Sheets
 * vía Google Apps Script Web App.
 *
 * Seguridad:
 * - Solo permite URLs HTTPS válidas de Google Apps Script (/macros/s/.../exec).
 * - Envía todas las operaciones (ping, list, sync_batch) en el cuerpo POST
 *   (Content-Type: text/plain;charset=utf-8) para evitar preflight CORS y
 *   nunca exponer el PIN en parámetros de URL ni historiales.
 */

import {
  getState,
  updateSyncConfig,
  clearSyncQueueIds,
  mergeRemoteEntries
} from './state.js';

const GAS_WEBAPP_URL_RE = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{10,}\/exec$/;

let syncInFlight = false;

export function validateSheetsUrl(rawUrl) {
  const cleaned = String(rawUrl || '').trim();
  if (!cleaned) {
    throw new Error('Pega primero la URL de tu Google Apps Script Web App.');
  }
  if (!GAS_WEBAPP_URL_RE.test(cleaned)) {
    throw new Error(
      'URL inválida. Debe empezar con https://script.google.com/macros/s/… y terminar en /exec.'
    );
  }
  return cleaned;
}

export function getSyncVisualState() {
  const { sync, syncQueue } = getState();
  const hasUrl = Boolean(sync.url && sync.url.trim());
  if (!hasUrl) {
    return {
      code: 'local',
      badge: 'Solo local',
      title: 'Modo solo local (sin Google Sheets conectado)'
    };
  }
  if (!navigator.onLine || syncQueue.length > 0 || sync.lastError) {
    return {
      code: 'pending',
      badge: !navigator.onLine
        ? 'Sin conexión'
        : syncQueue.length > 0
          ? `${syncQueue.length} pendiente(s)`
          : 'Revisar conexión',
      title: !navigator.onLine
        ? 'Sin conexión: los cambios se sincronizarán al volver internet'
        : syncQueue.length > 0
          ? `Cambios pendientes de sincronizar (${syncQueue.length})`
          : 'Última sincronización con aviso pendiente'
    };
  }
  return {
    code: 'synced',
    badge: 'Sincronizado',
    title: 'Sincronizado con Google Sheets'
  };
}

async function postToAppsScript(url, payload) {
  const safeUrl = validateSheetsUrl(url);
  const res = await fetch(safeUrl, {
    method: 'POST',
    redirect: 'follow',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8'
    },
    body: JSON.stringify(payload)
  });

  if (!res.ok) {
    throw new Error(`El servidor respondió con estado ${res.status}.`);
  }

  let data;
  try {
    data = await res.json();
  } catch (_) {
    throw new Error('La respuesta no es JSON válido. Revisa que la Web App esté publicada para «Cualquier persona».');
  }

  if (!data || data.ok !== true) {
    throw new Error(data?.error || 'Respuesta inesperada del script.');
  }
  return data;
}

export async function testSheetsConnection(customUrl, customPin) {
  const { sync } = getState();
  const url = validateSheetsUrl(customUrl ?? sync.url ?? '');
  const pin = String(customPin ?? sync.pin ?? '').trim();

  if (!navigator.onLine) {
    throw new Error('No hay conexión a internet en este momento.');
  }

  return postToAppsScript(url, { action: 'ping', pin });
}

/**
 * Sincronización bidireccional segura (PIN siempre en cuerpo POST, nunca en URL):
 * 1) Envía cambios locales en cola (o todas las entradas si es la primera vez).
 * 2) Solicita el listado remoto y fusiona por `id` + `updatedAt`.
 */
export async function syncNow({ silent = false } = {}) {
  const state = getState();
  const rawUrl = (state.sync.url || '').trim();
  const pin = (state.sync.pin || '').trim();

  if (!rawUrl) {
    return { ok: false, reason: 'no_url', message: 'Configura la URL de Google Sheets en Perfil.' };
  }
  if (!navigator.onLine) {
    return { ok: false, reason: 'offline', message: 'Sin internet. Tus cambios siguen seguros en el dispositivo.' };
  }
  if (syncInFlight) {
    return { ok: false, reason: 'busy', message: 'Sincronización en curso…' };
  }

  syncInFlight = true;
  try {
    const url = validateSheetsUrl(rawUrl);

    // 1. Preparar y subir registros locales pendientes
    const isFirstSync = !state.sync.lastSyncAt;
    const queuedIds = new Set(state.syncQueue.map((q) => q.id));
    const entriesToPush = isFirstSync
      ? state.entries
      : state.entries.filter((e) => queuedIds.has(e.id));

    let pushedCount = 0;
    if (entriesToPush.length > 0) {
      await postToAppsScript(url, {
        action: 'sync_batch',
        pin,
        entries: entriesToPush
      });
      pushedCount = entriesToPush.length;
      clearSyncQueueIds(entriesToPush.map((e) => e.id));
    }

    // 2. Descargar registros desde Google Sheets vía POST (sin exponer PIN en URL)
    const listData = await postToAppsScript(url, {
      action: 'list',
      pin
    });

    const pulledChanges = mergeRemoteEntries(Array.isArray(listData.entries) ? listData.entries : []);
    updateSyncConfig({
      lastSyncAt: new Date().toISOString(),
      lastError: null
    });

    return {
      ok: true,
      pushedCount,
      pulledChanges,
      message:
        pushedCount || pulledChanges
          ? `Sincronizado (${pushedCount} enviados, ${pulledChanges} actualizados).`
          : 'Todo al día con Google Sheets.'
    };
  } catch (err) {
    const msg = err?.message || 'Error de sincronización.';
    updateSyncConfig({ lastError: msg });
    if (!silent) {
      console.warn('Sync error:', err);
    }
    return { ok: false, reason: 'error', message: msg };
  } finally {
    syncInFlight = false;
  }
}
