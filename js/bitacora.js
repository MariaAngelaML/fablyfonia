/**
 * FabLy Fonía — Bitácora vocal (formulario ≤10s, filtros, historial y gráfico SVG 7 días).
 */

import {
  FATIGUE_LABELS,
  getLocalDateISO,
  formatReadableDate,
  getActiveEntries,
  upsertEntry,
  deleteEntry,
  subscribe
} from './state.js';
import { ROUTINE_LABELS } from './routines.js';

const els = {};
let filterModality = 'Todas';
let filterFatigue = 'all';
let filterPeriod = '30';
let toastFn = () => {};
let onEntryMutated = () => {};

export function initBitacora({ showToast, triggerAutoSync }) {
  toastFn = showToast;
  onEntryMutated = triggerAutoSync;

  els.form = document.getElementById('bitacora-form');
  els.formModeLabel = document.getElementById('log-form-mode-label');
  els.formTitle = document.getElementById('log-form-title');
  els.cancelEditBtn = document.getElementById('log-cancel-edit-btn');
  els.submitBtn = document.getElementById('log-submit-btn');

  els.id = document.getElementById('log-id');
  els.date = document.getElementById('log-date');
  els.modality = document.getElementById('log-modality');
  els.hours = document.getElementById('log-hours');
  els.hoursDisplay = document.getElementById('log-hours-display');
  els.hoursDec = document.getElementById('hours-dec-btn');
  els.hoursInc = document.getElementById('hours-inc-btn');
  els.fatigueInput = document.getElementById('log-fatigue');
  els.fatigueLabel = document.getElementById('log-fatigue-label');
  els.fatigueBtns = Array.from(document.querySelectorAll('.fatigue-btn'));
  els.routineChips = Array.from(document.querySelectorAll('#log-routines-chips .chip-selectable'));
  els.alerts = document.getElementById('log-alerts');
  els.sips = document.getElementById('log-sips');
  els.note = document.getElementById('log-note');

  els.filterPills = Array.from(document.querySelectorAll('#filter-modality-pills .filter-pill'));
  els.filterFatigue = document.getElementById('filter-fatigue');
  els.filterPeriod = document.getElementById('filter-period');

  els.chartContainer = document.getElementById('weekly-chart-container');
  els.weeklyHours = document.getElementById('weekly-total-hours');
  els.weeklyWarmup = document.getElementById('weekly-warmup-days');
  els.weeklyCooldown = document.getElementById('weekly-cooldown-days');
  els.historyList = document.getElementById('bitacora-history-list');

  resetForm();

  // Control de horas (pasos de 0.5h)
  const updateHoursUI = () => {
    const h = Number(els.hours.value) || 0;
    els.hoursDisplay.textContent = `${h.toFixed(1)} h`;
  };
  els.hours.addEventListener('input', updateHoursUI);
  els.hoursDec.addEventListener('click', () => {
    els.hours.value = String(Math.max(0, Number(els.hours.value) - 0.5));
    updateHoursUI();
  });
  els.hoursInc.addEventListener('click', () => {
    els.hours.value = String(Math.min(10, Number(els.hours.value) + 0.5));
    updateHoursUI();
  });

  // Escala visual de fatiga 1–5
  els.fatigueBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      setFatigueValue(Number(btn.dataset.fatigue));
    });
  });

  // Chips de rutinas
  els.routineChips.forEach((chip) => {
    chip.addEventListener('click', () => {
      const pressed = chip.getAttribute('aria-pressed') === 'true';
      chip.setAttribute('aria-pressed', String(!pressed));
    });
  });

  els.cancelEditBtn.addEventListener('click', resetForm);

  els.form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const selectedRoutines = els.routineChips
      .filter((c) => c.getAttribute('aria-pressed') === 'true')
      .map((c) => c.dataset.routine);

    const payload = {
      ...(els.id.value ? { id: els.id.value } : {}),
      date: els.date.value || getLocalDateISO(),
      modality: els.modality.value,
      hours: Number(els.hours.value) || 0,
      fatigue: Number(els.fatigueInput.value) || 2,
      routines: selectedRoutines,
      alerts: Number(els.alerts.value) || 0,
      sips: Number(els.sips.value) || 0,
      note: els.note.value.trim()
    };

    const wasEdit = Boolean(els.id.value);
    upsertEntry(payload);
    resetForm();
    toastFn(wasEdit ? 'Registro actualizado en la Bitácora.' : 'Jornada guardada en tu Bitácora.');
    onEntryMutated();
  });

  // Filtros
  els.filterPills.forEach((pill) => {
    pill.addEventListener('click', () => {
      filterModality = pill.dataset.modality;
      els.filterPills.forEach((p) => p.classList.toggle('is-active', p === pill));
      renderHistory();
    });
  });

  els.filterFatigue.addEventListener('change', () => {
    filterFatigue = els.filterFatigue.value;
    renderHistory();
  });

  els.filterPeriod.addEventListener('change', () => {
    filterPeriod = els.filterPeriod.value;
    renderHistory();
  });

  subscribe(() => {
    renderWeeklySummary();
    renderHistory();
  });

  renderWeeklySummary();
  renderHistory();
}

function setFatigueValue(val) {
  const clamped = Math.max(1, Math.min(5, Number(val) || 2));
  els.fatigueInput.value = String(clamped);
  els.fatigueLabel.textContent = `${clamped} · ${FATIGUE_LABELS[clamped]}`;
  els.fatigueBtns.forEach((btn) => {
    const active = Number(btn.dataset.fatigue) === clamped;
    btn.classList.toggle('is-selected', active);
    btn.setAttribute('aria-pressed', String(active));
  });
}

function setSelectedRoutines(list = []) {
  const set = new Set(list);
  els.routineChips.forEach((chip) => {
    chip.setAttribute('aria-pressed', String(set.has(chip.dataset.routine)));
  });
}

function resetForm() {
  els.id.value = '';
  els.date.value = getLocalDateISO();
  els.modality.value = 'Virtual';
  els.hours.value = '5';
  els.hoursDisplay.textContent = '5.0 h';
  setFatigueValue(2);
  setSelectedRoutines([]);
  els.alerts.value = '0';
  els.sips.value = '0';
  els.note.value = '';

  els.formModeLabel.textContent = 'REGISTRO RÁPIDO';
  els.formTitle.textContent = 'Nueva entrada';
  els.submitBtn.textContent = 'Guardar en bitácora';
  els.cancelEditBtn.classList.add('is-hidden');
}

/**
 * Autocompleta el formulario desde el cierre de sesión del Monitor Silencioso.
 */
export function prefillBitacoraFromMonitor({ hours, alerts, sips, modality = 'Virtual' }) {
  resetForm();
  els.date.value = getLocalDateISO();
  els.modality.value = modality;
  els.hours.value = String(hours);
  els.hoursDisplay.textContent = `${Number(hours).toFixed(1)} h`;
  els.alerts.value = String(alerts);
  els.sips.value = String(sips);
  els.formModeLabel.textContent = 'DATOS DEL MONITOR';
  els.formTitle.textContent = 'Completar registro de hoy';
  toastFn('Datos de tu clase cargados. Indica tu fatiga y guarda.');
  els.form.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function startEditEntry(entry) {
  els.id.value = entry.id;
  els.date.value = entry.date;
  els.modality.value = entry.modality;
  els.hours.value = String(entry.hours);
  els.hoursDisplay.textContent = `${entry.hours.toFixed(1)} h`;
  setFatigueValue(entry.fatigue);
  setSelectedRoutines(entry.routines);
  els.alerts.value = String(entry.alerts);
  els.sips.value = String(entry.sips);
  els.note.value = entry.note || '';

  els.formModeLabel.textContent = 'EDITANDO ENTRADA';
  els.formTitle.textContent = formatReadableDate(entry.date);
  els.submitBtn.textContent = 'Actualizar registro';
  els.cancelEditBtn.classList.remove('is-hidden');
  els.form.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function getFatigueChipClass(fatigue) {
  if (fatigue <= 2) return 'is-sage';
  if (fatigue === 3) return 'is-amber';
  return 'is-coral';
}

export function renderSessionCardHTML(entry, { showActions = false } = {}) {
  const routinesText = entry.routines.length
    ? entry.routines.map((r) => ROUTINE_LABELS[r] || r).join(' · ')
    : 'Sin rutinas marcadas';

  const safeId = escapeHtml(entry.id);
  const safeModality = escapeHtml(String(entry.modality || 'Virtual').toUpperCase());
  const safeDate = escapeHtml(formatReadableDate(entry.date));
  const safeFatigueWord = escapeHtml(FATIGUE_LABELS[entry.fatigue] || String(entry.fatigue));
  const safeRoutines = escapeHtml(routinesText);

  return `
    <article class="card session-card">
      <div class="session-card-top">
        <div>
          <span class="micro-label">${safeModality}</span>
          <h3 class="session-date-title">${safeDate}</h3>
        </div>
        <span class="status-chip ${getFatigueChipClass(entry.fatigue)} tabular-nums">
          Fatiga ${Number(entry.fatigue)}/5
        </span>
      </div>

      <div class="metric-strip-3">
        <div class="metric-cell">
          <span class="micro-label">MODALIDAD / HORAS</span>
          <strong class="metric-value tabular-nums">${Number(entry.hours).toFixed(1)} h</strong>
        </div>
        <div class="metric-cell">
          <span class="micro-label">FATIGA</span>
          <strong class="metric-value">${safeFatigueWord}</strong>
        </div>
        <div class="metric-cell">
          <span class="micro-label">SORBOS / ALERTAS</span>
          <strong class="metric-value tabular-nums">${Number(entry.sips)} / ${Number(entry.alerts)}</strong>
        </div>
      </div>

      ${entry.note ? `<p class="session-note">«${escapeHtml(entry.note)}»</p>` : ''}

      <div class="session-card-footer">
        <span class="muted-small">${safeRoutines}</span>
        ${
          showActions
            ? `<div class="session-card-actions">
                <button type="button" class="btn btn-ghost btn-sm" data-edit-id="${safeId}">Editar</button>
                <button type="button" class="btn btn-danger-ghost btn-sm" data-delete-id="${safeId}">Eliminar</button>
              </div>`
            : ''
        }
      </div>
    </article>
  `;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderHistory() {
  const entries = getActiveEntries();
  const now = new Date();
  now.setHours(0, 0, 0, 0);

  const filtered = entries.filter((e) => {
    if (filterModality !== 'Todas' && e.modality !== filterModality) return false;
    if (filterFatigue === 'low' && e.fatigue > 2) return false;
    if (filterFatigue === 'mid' && e.fatigue !== 3) return false;
    if (filterFatigue === 'high' && e.fatigue < 4) return false;
    if (filterPeriod !== 'all') {
      const days = Number(filterPeriod);
      const [y, m, d] = e.date.split('-').map(Number);
      const entryDate = new Date(y, m - 1, d);
      const diffDays = (now - entryDate) / 86400000;
      if (diffDays > days - 1) return false;
    }
    return true;
  });

  if (!filtered.length) {
    els.historyList.innerHTML = `
      <div class="empty-state">
        No hay registros que coincidan con este filtro. Registra tu jornada arriba o cambia los filtros.
      </div>
    `;
    return;
  }

  els.historyList.innerHTML = filtered
    .map((entry) => renderSessionCardHTML(entry, { showActions: true }))
    .join('');

  els.historyList.querySelectorAll('[data-edit-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const found = entries.find((x) => x.id === btn.dataset.editId);
      if (found) startEditEntry(found);
    });
  });

  els.historyList.querySelectorAll('[data-delete-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.deleteId;
      deleteEntry(id);
      toastFn('Registro eliminado de la Bitácora.');
      onEntryMutated();
    });
  });
}

function renderWeeklySummary() {
  const entries = getActiveEntries();
  const days = [];
  const weekdayFmt = new Intl.DateTimeFormat('es-ES', { weekday: 'short' });

  for (let i = 6; i >= 0; i--) {
    const dt = new Date();
    dt.setDate(dt.getDate() - i);
    const iso = getLocalDateISO(dt);
    const dayEntries = entries.filter((e) => e.date === iso);
    const hours = dayEntries.reduce((acc, e) => acc + e.hours, 0);
    const avgFatigue = dayEntries.length
      ? dayEntries.reduce((acc, e) => acc + e.fatigue, 0) / dayEntries.length
      : null;
    const hasWarmup = dayEntries.some((e) => e.routines.includes('calentamiento'));
    const hasCooldown = dayEntries.some((e) => e.routines.includes('enfriamiento'));

    const rawLabel = weekdayFmt.format(dt).replace('.', '');
    const label = rawLabel.charAt(0).toUpperCase() + rawLabel.slice(1, 3);
    days.push({ iso, label, hours, avgFatigue, hasWarmup, hasCooldown });
  }

  const totalHours = days.reduce((acc, d) => acc + d.hours, 0);
  const warmupDays = days.filter((d) => d.hasWarmup).length;
  const cooldownDays = days.filter((d) => d.hasCooldown).length;

  els.weeklyHours.textContent = `${totalHours.toFixed(1)} h`;
  els.weeklyWarmup.textContent = `${warmupDays} d`;
  els.weeklyCooldown.textContent = `${cooldownDays} d`;

  // Gráfico SVG limpio y responsivo
  const W = 420;
  const H = 166;
  const padL = 26;
  const padR = 26;
  const padT = 18;
  const padB = 28;
  const chartW = W - padL - padR;
  const chartH = H - padT - padB;
  const maxHours = Math.max(6, ...days.map((d) => d.hours));
  const stepX = chartW / days.length;

  const gridLines = [0.25, 0.5, 0.75, 1]
    .map((f) => {
      const y = padT + chartH * (1 - f);
      return `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="var(--subsurface-border)" stroke-dasharray="3 4" stroke-width="1"/>`;
    })
    .join('');

  // Puntos de fatiga (escala 1–5) calculados primero para evitar choques con etiquetas de horas
  const fatiguePoints = [];
  const fatigueYByIndex = new Map();
  days.forEach((d, i) => {
    if (d.avgFatigue !== null) {
      const cx = padL + stepX * i + stepX / 2;
      const fy = padT + chartH - ((d.avgFatigue - 0.5) / 5) * chartH;
      fatiguePoints.push({ x: cx, y: fy, val: d.avgFatigue });
      fatigueYByIndex.set(i, fy);
    }
  });

  const bars = days
    .map((d, i) => {
      const cx = padL + stepX * i + stepX / 2;
      const bw = 20;
      const bh = (d.hours / maxHours) * chartH;
      const y = padT + chartH - bh;
      const barRect =
        d.hours > 0
          ? `<rect x="${(cx - bw / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${bw}" height="${Math.max(4, bh).toFixed(1)}" rx="6" fill="var(--accent)" opacity="0.82"/>`
          : `<rect x="${(cx - bw / 2).toFixed(1)}" y="${(padT + chartH - 3).toFixed(1)}" width="${bw}" height="3" rx="1.5" fill="var(--subsurface-border)"/>`;

      let labelY = Math.max(12, y - 6);
      const fy = fatigueYByIndex.get(i);
      if (fy !== undefined && Math.abs(labelY - fy) < 13) {
        // Colocar encima del punto de fatiga si hay espacio, o dentro de la barra si es alta
        labelY = fy - 11 >= 11 ? fy - 11 : Math.min(padT + chartH - 6, y + 14);
      }

      const hourLabel =
        d.hours > 0
          ? `<text x="${cx.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="600" fill="var(--text-muted)" class="tabular-nums">${d.hours.toFixed(1)}h</text>`
          : '';
      const dayLabel = `<text x="${cx.toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="10.5" font-weight="600" fill="var(--text-muted)">${d.label}</text>`;
      return barRect + hourLabel + dayLabel;
    })
    .join('');

  const polyline =
    fatiguePoints.length > 1
      ? `<polyline fill="none" stroke="var(--sem-amber)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" points="${fatiguePoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}"/>`
      : '';

  const dots = fatiguePoints
    .map(
      (p) =>
        `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4.2" fill="var(--surface)" stroke="var(--sem-amber)" stroke-width="2.4"/>`
    )
    .join('');

  els.chartContainer.innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" class="weekly-svg" role="img" aria-label="Resumen de los últimos 7 días">
      ${gridLines}
      ${bars}
      ${polyline}
      ${dots}
    </svg>
  `;
}
