/**
 * FabLy Fonía — Voice Care Lab
 * Backend endurecido en Google Apps Script para sincronizar la Bitácora Vocal
 * con una hoja privada de Google Sheets (compatible con GitHub Pages).
 *
 * Medidas de seguridad incluidas:
 * - Validación de PIN en tiempo constante + límite anti fuerza bruta (CacheService).
 * - Soporta ping, list y sync_batch por POST para no exponer el PIN en la URL.
 * - Protección contra inyección de fórmulas (=, +, -, @) en Google Sheets.
 * - Validación estricta de tipos, rangos, listas blancas y límite de lote (500 filas).
 * - Sin exposición de trazas internas de error al cliente.
 *
 * Instrucciones rápidas:
 * 1. Crea una hoja de Google Sheets privada.
 * 2. Abre Extensiones > Apps Script y pega todo este archivo.
 * 3. Define una clave/PIN fuerte en SECURITY_PIN (o en Propiedades del script: FABLY_PIN).
 * 4. Haz clic en Implementar > Nueva implementación > Aplicación web:
 *      - Ejecutar como: Yo
 *      - Quién tiene acceso: Cualquier persona
 * 5. Copia la URL terminada en /exec y pégala en la pestaña Perfil de FabLy Fonía.
 */

var SHEET_NAME = 'BitacoraVocal';

// MUY RECOMENDADO: escribe aquí una clave larga (ej. 'Fably-Voz-2026!'),
// o déjala vacía y configúrala en Configuración del proyecto > Propiedades del script > FABLY_PIN.
var SECURITY_PIN = '';

var MAX_BATCH_SIZE = 500;
var MAX_FAILED_ATTEMPTS = 5;
var LOCKOUT_SECONDS = 600; // 10 minutos tras 5 intentos fallidos seguidos

var HEADERS = [
  'id',
  'date',
  'modality',
  'hours',
  'fatigue',
  'routines',
  'alerts',
  'sips',
  'note',
  'deleted',
  'updatedAt'
];

var ALLOWED_MODALITIES = {
  Virtual: true,
  Presencial: true,
  Mixta: true
};

var ALLOWED_ROUTINES = {
  calentamiento: true,
  pausa: true,
  enfriamiento: true,
  rescate: true
};

var SAFE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
var ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function getConfiguredPin_() {
  try {
    var propPin = PropertiesService.getScriptProperties().getProperty('FABLY_PIN');
    if (propPin && String(propPin).trim()) {
      return String(propPin).trim();
    }
  } catch (_) {}
  return String(SECURITY_PIN || '').trim();
}

function constantTimeEquals_(a, b) {
  var sa = String(a || '');
  var sb = String(b || '');
  var len = Math.max(sa.length, sb.length);
  var diff = sa.length ^ sb.length;
  for (var i = 0; i < len; i++) {
    var ca = i < sa.length ? sa.charCodeAt(i) : 0;
    var cb = i < sb.length ? sb.charCodeAt(i) : 0;
    diff |= ca ^ cb;
  }
  return diff === 0;
}

function checkPinWithRateLimit_(incomingPin) {
  var configured = getConfiguredPin_();
  if (!configured) {
    return { ok: true };
  }

  var cache = CacheService.getScriptCache();
  var lockKey = 'fably_pin_lock';
  var failKey = 'fably_pin_fails';

  if (cache.get(lockKey)) {
    return {
      ok: false,
      error: 'Demasiados intentos fallidos. Espera unos minutos e inténtalo de nuevo.'
    };
  }

  var candidate = String(incomingPin || '').trim();
  if (constantTimeEquals_(candidate, configured)) {
    cache.remove(failKey);
    return { ok: true };
  }

  var fails = Number(cache.get(failKey) || 0) + 1;
  cache.put(failKey, String(fails), LOCKOUT_SECONDS);
  if (fails >= MAX_FAILED_ATTEMPTS) {
    cache.put(lockKey, '1', LOCKOUT_SECONDS);
  }
  return { ok: false, error: 'PIN de seguridad incorrecto.' };
}

/**
 * Obtiene o crea automáticamente la hoja BitacoraVocal con sus encabezados.
 */
function getOrCreateSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    sheet.appendRow(HEADERS);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold');
  } else if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold');
  }
  return sheet;
}

function jsonResponse_(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Previene inyección de fórmulas en Google Sheets (=, +, -, @, tab, CR).
 */
function neutralizeFormula_(val) {
  var s = String(val || '').replace(/[\u0000-\u001F\u007F]/g, ' ').trim();
  if (/^[=+\-@\t\r]/.test(s)) {
    return "'" + s;
  }
  return s;
}

function formatDateCell_(val) {
  if (val instanceof Date) {
    return Utilities.formatDate(val, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }
  return String(val || '').replace(/^'/, '').trim();
}

function formatIsoCell_(val) {
  if (val instanceof Date) {
    return val.toISOString();
  }
  return String(val || '').replace(/^'/, '').trim();
}

function rowToEntry_(row) {
  var routinesRaw = String(row[5] || '').replace(/^'/, '').trim();
  var routines = routinesRaw
    ? routinesRaw.split(',').map(function (s) { return s.trim().toLowerCase(); }).filter(function (r) {
        return Boolean(ALLOWED_ROUTINES[r]);
      })
    : [];

  var noteRaw = String(row[8] || '');
  // Si al leer existe una comilla simple protectora al inicio de una fórmula neutralizada, mantener texto limpio
  return {
    id: String(row[0] || '').replace(/^'/, '').trim(),
    date: formatDateCell_(row[1]),
    modality: ALLOWED_MODALITIES[String(row[2] || '').trim()] ? String(row[2]).trim() : 'Virtual',
    hours: Math.max(0, Math.min(10, Number(row[3]) || 0)),
    fatigue: Math.max(1, Math.min(5, Math.round(Number(row[4]) || 2))),
    routines: routines,
    alerts: Math.max(0, Math.min(9999, Math.round(Number(row[6]) || 0))),
    sips: Math.max(0, Math.min(9999, Math.round(Number(row[7]) || 0))),
    note: noteRaw.slice(0, 200),
    deleted: row[9] === true || String(row[9]).toLowerCase() === 'true',
    updatedAt: formatIsoCell_(row[10])
  };
}

function sanitizeIncomingEntry_(entry) {
  if (!entry || typeof entry !== 'object') return null;

  var id = String(entry.id || '').trim();
  if (!SAFE_ID_RE.test(id)) return null;

  var dateStr = String(entry.date || '').trim();
  if (!ISO_DATE_RE.test(dateStr)) {
    dateStr = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }

  var modality = String(entry.modality || 'Virtual').trim();
  if (!ALLOWED_MODALITIES[modality]) modality = 'Virtual';

  var hours = Math.max(0, Math.min(10, Math.round((Number(entry.hours) || 0) * 2) / 2));
  var fatigue = Math.max(1, Math.min(5, Math.round(Number(entry.fatigue) || 2)));
  var alerts = Math.max(0, Math.min(9999, Math.round(Number(entry.alerts) || 0)));
  var sips = Math.max(0, Math.min(9999, Math.round(Number(entry.sips) || 0)));

  var rawRoutines = Array.isArray(entry.routines)
    ? entry.routines
    : typeof entry.routines === 'string'
      ? entry.routines.split(',')
      : [];
  var seenRoutines = {};
  var cleanRoutines = [];
  for (var i = 0; i < rawRoutines.length; i++) {
    var r = String(rawRoutines[i] || '').trim().toLowerCase();
    if (ALLOWED_ROUTINES[r] && !seenRoutines[r]) {
      seenRoutines[r] = true;
      cleanRoutines.push(r);
    }
  }

  var note = neutralizeFormula_(String(entry.note || '').slice(0, 200));
  var updatedAt = String(entry.updatedAt || '').trim();
  if (!updatedAt || isNaN(Date.parse(updatedAt))) {
    updatedAt = new Date().toISOString();
  }

  return {
    id: id,
    updatedAt: updatedAt,
    row: [
      "'" + id,
      "'" + dateStr,
      modality,
      hours,
      fatigue,
      cleanRoutines.join(', '),
      alerts,
      sips,
      note,
      Boolean(entry.deleted),
      "'" + updatedAt
    ]
  };
}

function listAllEntries_(sheet) {
  var lastRow = sheet.getLastRow();
  var entries = [];
  if (lastRow > 1) {
    var values = sheet.getRange(2, 1, lastRow - 1, HEADERS.length).getValues();
    for (var i = 0; i < values.length; i++) {
      if (String(values[i][0] || '').trim()) {
        entries.push(rowToEntry_(values[i]));
      }
    }
  }
  return entries;
}

/**
 * GET: Compatible con lectura (?action=ping o ?action=list).
 * Nota: FabLy Fonía usa POST para ping y list con el fin de no exponer el PIN en la URL.
 */
function doGet(e) {
  try {
    var params = (e && e.parameter) ? e.parameter : {};
    var pinCheck = checkPinWithRateLimit_(params.pin);
    if (!pinCheck.ok) {
      return jsonResponse_({ ok: false, error: pinCheck.error });
    }

    var sheet = getOrCreateSheet_();
    var action = String(params.action || 'list');

    if (action === 'ping') {
      return jsonResponse_({
        ok: true,
        sheet: SHEET_NAME,
        rows: Math.max(0, sheet.getLastRow() - 1),
        serverTime: new Date().toISOString()
      });
    }

    return jsonResponse_({
      ok: true,
      entries: listAllEntries_(sheet),
      serverTime: new Date().toISOString()
    });
  } catch (err) {
    console.error('doGet error:', err);
    return jsonResponse_({ ok: false, error: 'Error interno al consultar la hoja.' });
  }
}

/**
 * POST: Maneja ping, list y sync_batch (insertar o actualizar por `id` sin duplicados).
 * Recibe JSON en cuerpo (Content-Type: text/plain o application/json),
 * manteniendo el PIN fuera de los parámetros de URL.
 */
function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);

    var rawBody = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    var body;
    try {
      body = JSON.parse(rawBody);
    } catch (_) {
      return jsonResponse_({ ok: false, error: 'Formato JSON inválido.' });
    }

    var pinCheck = checkPinWithRateLimit_(body.pin);
    if (!pinCheck.ok) {
      return jsonResponse_({ ok: false, error: pinCheck.error });
    }

    var sheet = getOrCreateSheet_();
    var action = String(body.action || 'sync_batch');

    if (action === 'ping') {
      return jsonResponse_({
        ok: true,
        sheet: SHEET_NAME,
        rows: Math.max(0, sheet.getLastRow() - 1),
        serverTime: new Date().toISOString()
      });
    }

    if (action === 'list') {
      return jsonResponse_({
        ok: true,
        entries: listAllEntries_(sheet),
        serverTime: new Date().toISOString()
      });
    }

    var incoming = [];
    if (Array.isArray(body.entries)) {
      incoming = body.entries;
    } else if (body.entry && typeof body.entry === 'object') {
      incoming = [body.entry];
    }

    if (incoming.length > MAX_BATCH_SIZE) {
      return jsonResponse_({
        ok: false,
        error: 'Se superó el límite máximo de registros por lote (' + MAX_BATCH_SIZE + ').'
      });
    }

    var lastRow = sheet.getLastRow();
    var idToRowIndex = {};
    var idToUpdatedAt = {};

    if (lastRow > 1) {
      var existing = sheet.getRange(2, 1, lastRow - 1, HEADERS.length).getValues();
      for (var i = 0; i < existing.length; i++) {
        var existingId = String(existing[i][0] || '').replace(/^'/, '').trim();
        if (existingId) {
          idToRowIndex[existingId] = i + 2;
          idToUpdatedAt[existingId] = formatIsoCell_(existing[i][10]);
        }
      }
    }

    var inserted = 0;
    var updated = 0;
    var skipped = 0;

    for (var j = 0; j < incoming.length; j++) {
      var clean = sanitizeIncomingEntry_(incoming[j]);
      if (!clean) {
        skipped++;
        continue;
      }

      if (idToRowIndex[clean.id]) {
        var currentUpdatedAt = idToUpdatedAt[clean.id] || '';
        if (!currentUpdatedAt || clean.updatedAt >= currentUpdatedAt) {
          sheet.getRange(idToRowIndex[clean.id], 1, 1, HEADERS.length).setValues([clean.row]);
          idToUpdatedAt[clean.id] = clean.updatedAt;
          updated++;
        } else {
          skipped++;
        }
      } else {
        sheet.appendRow(clean.row);
        var newRowIdx = sheet.getLastRow();
        idToRowIndex[clean.id] = newRowIdx;
        idToUpdatedAt[clean.id] = clean.updatedAt;
        inserted++;
      }
    }

    return jsonResponse_({
      ok: true,
      inserted: inserted,
      updated: updated,
      skipped: skipped,
      serverTime: new Date().toISOString()
    });
  } catch (err) {
    console.error('doPost error:', err);
    return jsonResponse_({ ok: false, error: 'Error interno al procesar la sincronización.' });
  } finally {
    try {
      lock.releaseLock();
    } catch (_) {}
  }
}
