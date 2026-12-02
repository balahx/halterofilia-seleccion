/* App Halterofilia · selección. Código de la aplicación (sin paso de compilación). Módulo ES: lógica pura en js/logic.js, datos base en js/data.js, íconos en js/icons.js y gráficos en js/charts.js. */
import { DAYS_SHORT, DAYS_LONG, PLATES, PLATE_COLOR, ZONES, esc, parseNum, roundTo, fmtNum, fmtTime, fmtClock, fmtDur, ymd, parseYmd, addDays, weekdayIdx, mondayOf, daysBetween, uid, mulberry32, parseReps, kRep, e1rm, weightForReps, zoneOf, platesFor, setE1rm, setTon, sessionStats, WEIGHT_CATS, SEX_LABEL, catOptions, categoryOf, catText, catSortKey, sessionDurMin, sessionRpe, sessionLoad, doneSets, planCount, periodStats, complianceByExercise, RATIOS, ratiosOf, goalInfo, weeklyBest, topSingle, bestSetE1rm, project, shortDate, weekSummary, recordsTimeline, lastSessionsOf, bestSetOf, sparkPoints, trendText } from './js/logic.js';
import { svg, emptyHTML, errorHTML } from './js/icons.js';
import { drawLine, drawBars } from './js/charts.js';
import { FORMATS, drawRecord, shareText, toBlob } from './js/share.js';
import { videoOf, defaultVideo, cleanVideoUrl } from './js/videos.js';
import { CATS, MEAS, measOf, parseSecs, secsIn, fmtSecs, setReady, REST_OPTS, DEFAULT_PROFILE, EN_NAMES, defaultExercises, freshState, demoState, normalize } from './js/data.js';
(function () {
'use strict';

/* ===== Estado, persistencia, datos de ejemplo, temporizador ===== */
let KEY = 'halterofilia.v1.local';
let APP = { requireSex: false, tabs: [], nav: null, more: null, accountHTML: null, onAct: null, onSave: null, cloud: false }; // lo define cloud.js al iniciar

const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
function setText(el, t) { if (el && el.textContent !== t) el.textContent = t; }
function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

/* Nombres de los ejercicios: inglés principal y español debajo (o al revés, según el ajuste de cada atleta) */
function exNames(e) {
  const en = e.en || EN_NAMES[e.id] || '', es = e.es || e.name || '';
  if (!en || en === es) return { p: es || en || e.name, s: '' };
  return S && S.profile.exLang === 'es' ? { p: es, s: en } : { p: en, s: es };
}
const nm = e => exNames(e).p;
const nmSub = e => { const x = exNames(e).s; return x ? '<small class="exsub">' + esc(x) + '</small>' : ''; };

let S = null, storageOK = true, saveT = null;
function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const o = JSON.parse(raw);
      if (o && o.v === 1 && Array.isArray(o.sessions) && Array.isArray(o.exercises) && o.plan && Array.isArray(o.plan.days)) return o;
    }
  } catch (e) { storageOK = false; }
  return null;
}
function save(now) {
  clearTimeout(saveT);
  const go = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); storageOK = true; } catch (e) { storageOK = false; renderBanner(); } if (S && APP.onSave) { try { APP.onSave(); } catch (e) { /* la sincronización no debe frenar el guardado */ } } };
  if (now) go(); else saveT = setTimeout(go, 250);
}
function ex(id) {
  return S.exercises.find(e => e.id === id) || { id: id, name: 'Ejercicio eliminado', cat: 'acc', rest: S.profile.rest, max: 0, maxDate: null };
}
function activeSession() { return S.sessions.find(s => !s.endedAt) || null; }
function endedSessions() { return S.sessions.filter(s => s.endedAt); }
/* Las repeticiones de la planificación (pr) se muestran sombreadas como guía; el campo queda vacío y el atleta anota las que hace */
function mkSet(e, reps, pct) {
  const kg = (e.max > 0 && pct > 0) ? roundTo(e.max * pct / 100, S.profile.rounding) : 0, pr = String(reps == null ? '' : reps);
  return Object.assign({ kg: kg, reps: '', pct: pct || 0, rpe: null, done: false, doneAt: null }, pr ? { pr: pr } : {});
}
function lastSetsFor(exId) {
  const list = endedSessions().sort((a, b) => b.endedAt - a.endedAt);
  for (const s of list) {
    const it = s.items.find(i => i.exId === exId);
    if (it && it.sets.length) return it.sets.map(x => ({ kg: x.kg, reps: x.reps, pct: x.pct, rpe: null, done: false, doneAt: null }));
  }
  return null;
}
/* Anota en cada ejercicio cuántas series estaban planificadas (base del cumplimiento). */
function stampPlanned(s) { s.items.forEach(it => { if (!(it.p > 0)) it.p = it.sets.length; }); return s; }
function newSession(dayIdx) {
  const day = dayIdx != null ? S.plan.days[dayIdx] : null;
  const s = { id: uid(), date: ymd(new Date()), dayIdx: dayIdx, name: day ? (day.name || 'Entrenamiento') : 'Sesión libre', startedAt: Date.now(), endedAt: null, notes: '', bw: S.profile.bw || null, items: [] };
  if (day) for (const p of day.items) {
    const e = ex(p.exId);
    let item = s.items.find(x => x.exId === p.exId);
    if (!item) { item = { exId: p.exId, rest: p.rest > 0 ? p.rest : (e.rest || S.profile.rest), sets: [] }; s.items.push(item); }
    for (let k = 0; k < p.sets; k++) item.sets.push(mkSet(e, p.reps, p.pct));
  }
  return day ? stampPlanned(s) : s;
}

/* ===== Temporizador / cronómetro ===== */
const T = { mode: 'down', running: false, start: 0, acc: 0, target: 120, label: '', fired: false };
function tElapsed() { return T.acc + (T.running ? Date.now() - T.start : 0); }
function tStart() { if (!T.running) { T.start = Date.now(); T.running = true; } }
function tPause() { if (T.running) { T.acc += Date.now() - T.start; T.running = false; } }
function tReset(target) { T.acc = 0; T.running = false; T.fired = false; if (target != null) T.target = target; }

let actx = null;
function primeAudio() {
  if (actx) return;
  try { const C = window.AudioContext || window.webkitAudioContext; if (C) { actx = new C(); if (actx.state === 'suspended') actx.resume(); } } catch (e) { actx = null; }
}
function beep() {
  if (!S.profile.sound || !actx) return;
  try {
    if (actx.state === 'suspended') actx.resume();
    const t0 = actx.currentTime;
    [0, 0.3, 0.6].forEach((d, i) => {
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = 'sine'; o.frequency.value = i === 2 ? 1175 : 880;
      g.gain.setValueAtTime(0.0001, t0 + d);
      g.gain.exponentialRampToValueAtTime(0.4, t0 + d + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.22);
      o.connect(g); g.connect(actx.destination); o.start(t0 + d); o.stop(t0 + d + 0.25);
    });
  } catch (e) { /* sin audio */ }
}
function alarm() {
  beep();
  if (S.profile.vibrate) { try { if (navigator.vibrate) navigator.vibrate([250, 120, 250, 120, 400]); } catch (e) { /* sin vibración */ } }
}

let wl = null;
async function syncWake() {
  const want = !!(S && S.profile.keepAwake && activeSession() && document.visibilityState === 'visible');
  try {
    if (want && !wl && navigator.wakeLock) {
      wl = await navigator.wakeLock.request('screen');
      wl.addEventListener('release', () => { wl = null; });
    } else if (!want && wl) { const w = wl; wl = null; await w.release(); }
  } catch (e) { wl = null; }
}

/* ===== Iconos, utilidades de interfaz y vistas ===== */
function plateDot(z) { return '<i class="pl pl-' + (z || 'none') + '" aria-hidden="true"></i>'; }
function setDot(el, z) { if (el) el.className = 'pl pl-' + (z || 'none'); }

const ui = { tab: 'hoy', range: 8, progEx: null, openSess: null, confirm: null, dockMin: false, sheet: null, histN: 10, charts: {}, calc: null, toastFn: null };
let prevConfirm = null;
const fmtDay = new Intl.DateTimeFormat('es-CL', { weekday: 'long', day: 'numeric', month: 'long' });
const fmtWk = new Intl.DateTimeFormat('es-CL', { weekday: 'short', day: 'numeric', month: 'short' });

function restSelect(val, attrs, auto) {
  const opts = REST_OPTS.slice();
  if (val > 0 && opts.indexOf(val) < 0) { opts.push(val); opts.sort((a, b) => a - b); }
  return '<select class="sel" ' + attrs + ' aria-label="Descanso entre series">' + (auto ? '<option value="0"' + (!val ? ' selected' : '') + '>Auto</option>' : '') +
    opts.map(s => '<option value="' + s + '"' + (s === val ? ' selected' : '') + '>' + fmtTime(s) + '</option>').join('') + '</select>';
}
function confirmLabel(key, normal) { return normal; }   // desde 4.18.0 se confirma en la ventana del centro (ask)

function legendHTML() {
  const t = ['< 70', '70–79', '80–89', '90–94', '≥ 95'];
  return '<div class="legend" aria-label="Color según % del máximo">' + ZONES.map((z, i) => '<span>' + plateDot(z.key) + t[i] + '</span>').join('') + '<span class="legend-t">% del máximo</span></div>';
}
function planPreview(p, e, rt) {
  const parts = [p.sets + '×' + (p.reps || '?')];
  if (rt) { if (p.pct > 0) parts.push(fmtNum(p.pct, 1) + ' %'); if (p.kg > 0) parts.push(fmtNum(p.kg, 1) + ' kg'); if (p.pause > 0) parts.push('pausa ' + p.pause + ' s'); if (p.rest > 0) parts.push('descanso ' + fmtTime(p.rest)); }   // los kilos los calcula cada atleta con su máximo
  else if (p.pct > 0 && e.max > 0) parts.push('≈ ' + fmtNum(roundTo(e.max * p.pct / 100, S.profile.rounding), 1) + ' kg');
  else if (p.pct > 0) parts.push('sin máximo');
  return parts.join(' · ');
}
function totalsText(s) {
  const st = sessionStats(s);
  return 'Series ' + st.sets + ' de ' + (st.sets + st.missed + st.pending) + '  ·  Tonelaje ' + fmtNum(st.ton, 0) + ' kg';
}
function updateTotals() { const s = activeSession(); if (s) setText($('#sessTotals'), totalsText(s)); }

/* ----- HOY ----- */
function weekStrip() {
  const now = new Date(), mon = mondayOf(now), done = new Set(endedSessions().map(s => s.date)), rd = APP.replaceDays ? APP.replaceDays() : null;
  let h = '<ol class="week" aria-label="Semana actual">';
  for (let i = 0; i < 7; i++) {
    const d = addDays(mon, i), key = ymd(d), isToday = key === ymd(now), planned = rd ? rd[i] : S.plan.days[i].on, did = done.has(key);
    const state = did ? 'Entrenado' : planned ? 'Planificado' : 'Descanso';
    h += '<li class="wd' + (isToday ? ' today' : '') + (did ? ' did' : '') + (planned ? ' planned' : '') + '"><span>' + DAYS_SHORT[i] + '</span><b>' + d.getDate() + '</b><i class="wm">' + (did ? svg('check') : planned ? '<em></em>' : '') + '</i><span class="vh">' + state + '</span></li>';
  }
  return h + '</ol>';
}
function planItemsList(day) {
  return '<ul class="plan-list">' + day.items.map(p => {
    const e = ex(p.exId);
    return '<li>' + plateDot(zoneOf(p.pct)) + '<span class="pl-n">' + esc(nm(e)) + '</span><span class="pl-d">' + esc(planPreview(p, e)) + (p.pct > 0 ? '<small>' + fmtNum(p.pct, 1) + '%</small>' : '') + '</span></li>';
  }).join('') + '</ul>';
}
/* Cifra grande de un indicador; las muy largas (p. ej. «258.808») se achican en pantallas angostas para no salirse del recuadro. */
const statB = t => { t = String(t); return '<b' + (t.length >= 7 ? ' class="n' + Math.min(t.length, 9) + '"' : '') + '>' + t + '</b>'; };
function viewHoy() {
  const a = activeSession();
  if (a) return viewLogger(a);
  const now = new Date(), di = weekdayIdx(now), day = S.plan.days[di];
  const ended = endedSessions().sort((x, y) => y.endedAt - x.endedAt);
  const todayDone = ended.some(s => s.date === ymd(now));
  const rd = APP.replaceDays ? APP.replaceDays() : null;   // rutina que reemplaza el plan semanal: solo se entrena los días que marcó el entrenador; el resto es descanso
  const dayOn = rd ? false : day.on;
  const asg = APP.hoyHTML ? APP.hoyHTML() : '';   // sesiones que el entrenador asignó para hoy (rutina y/o semana del plan)
  let title, sub;
  if (todayDone) { title = 'Sesión de hoy registrada'; sub = 'Puedes entrenar de nuevo o revisar tu progreso.'; }
  else if (asg) { title = 'Tu entrenamiento de hoy'; sub = 'Lo que tu entrenador te asignó para hoy.'; }
  else if (rd) { title = 'Día de descanso'; sub = 'Tu entrenador no te asignó una sesión para hoy.'; }
  else if (dayOn) { title = day.name || 'Entrenamiento'; sub = day.items.length ? day.items.length + (day.items.length === 1 ? ' ejercicio' : ' ejercicios') + ' en el plan' : 'Este día aún no tiene ejercicios.'; }
  else { title = 'Día de descanso'; sub = 'No tienes sesión planificada hoy.'; }
  let h = '<section class="sec"><p class="eyebrow">' + esc(cap(fmtDay.format(now))) + '</p><h1>' + esc(title) + '</h1><p class="muted">' + esc(sub) + '</p>' + weekStrip() + '</section>';
  h += (APP.hoyNotice ? APP.hoyNotice() : '') + asg;   // avisos de la semana asignada (semana nueva, cambio de semana)
  if (dayOn) {
    h += '<section class="card sec hoy-plan">' + (day.items.length ? planItemsList(day) : emptyHTML('plan', 'Este día no tiene ejercicios', 'Arma la sesión en tu plan semanal.')) +
      '<div class="actions go"><button class="btn block" data-act="start" data-d="' + di + '">' + svg('play') + '<span>Iniciar entrenamiento</span></button>' +
      (day.items.length ? '' : '<button class="btn ghost block" data-act="tab" data-tab="plan">Ir al plan</button>') + '</div></section>';
  }
  const lastBw = Array.isArray(S.profile.bwLog) && S.profile.bwLog.length ? S.profile.bwLog[S.profile.bwLog.length - 1] : null;
  const bwStale = !lastBw || daysBetween(parseYmd(lastBw.d), now) >= 7;
  if (bwStale) {
    h += '<section class="card sec bw-card"><div class="bw-head"><span class="empty-ic">' + svg('scale') + '</span><div><p class="eyebrow">Peso corporal semanal</p><p class="muted">' + (lastBw ? 'Último registro: ' + fmtNum(lastBw.kg, 1) + ' kg el ' + esc(shortDate(parseYmd(lastBw.d))) + '. ' : '') + 'Anótalo una vez por semana: define tu categoría de peso.</p></div></div>' +
      '<div class="row2"><input class="num" id="bwq" data-f="bwq" inputmode="decimal" autocomplete="off" placeholder="kg" aria-label="Peso corporal en kg"><button class="btn" data-act="bw-save">Guardar</button></div></section>';
  }
  const others = [];
  S.plan.days.forEach((d, i) => { if (!rd && d.on && i !== di && d.items.length) others.push('<button class="btn ghost sm" data-act="start" data-d="' + i + '">' + DAYS_SHORT[i] + ' · ' + esc(d.name || 'Entrenamiento') + '</button>'); });
  h += '<section class="sec"><p class="eyebrow">Otras opciones</p><div class="chips">' + '<button class="btn ghost sm" data-act="start">Sesión libre</button>' + others.join('') + '</div></section>';
  if (ended.length) {
    const s = ended[0], st = sessionStats(s);
    h += '<section class="card sec"><p class="eyebrow">Última sesión</p><div class="last"><div><b>' + esc(s.name) + '</b><span class="muted"> · ' + esc(cap(fmtWk.format(parseYmd(s.date)).replace('.', ''))) + '</span></div><div class="muted">' + st.sets + ' series · ' + fmtNum(st.ton, 0) + ' kg · ' + fmtDur((s.endedAt - s.startedAt) / 1000) + '</div></div><button class="lnk" data-act="tab" data-tab="prog">Ver historial</button></section>';
  }
  return h;
}

/* ----- Registro de sesión en curso ----- */
function rpeSelect(st, id) {
  const o = ['', 6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10];
  return '<select class="sel rpe" id="' + id + '" data-f="rpe" aria-label="Esfuerzo percibido RPE">' + o.map(v => '<option value="' + v + '"' + (String(st.rpe == null ? '' : st.rpe) === String(v) ? ' selected' : '') + '>' + (v === '' ? '–' : fmtNum(v, 1)) + '</option>').join('') + '</select>';
}
function setRowHTML(i, j, st, it) {
  const e = ex(it.exId), id = 's-' + i + '-' + j, rpe = S.profile.showRpe, m = measOf(e), n = j + 1;
  const kgIn = '<input class="num" id="' + id + '-kg" data-f="kg" inputmode="decimal" autocomplete="off" aria-label="Peso en kg, serie ' + n + '" placeholder="kg" value="' + (st.kg > 0 ? fmtNum(st.kg, 2) : '') + '">';
  const repsIn = '<input class="num" id="' + id + '-reps" data-f="reps" inputmode="text" autocomplete="off" aria-label="Repeticiones, serie ' + n + (st.pr ? ' (planificadas: ' + esc(st.pr) + ')' : '') + '" placeholder="' + esc(st.pr || 'reps') + '" value="' + esc(st.reps) + '">';
  const tmIn = '<input class="num" id="' + id + '-secs" data-f="secs" inputmode="text" autocomplete="off" aria-label="Tiempo en segundos, serie ' + n + (st.pr ? ' (planificado: ' + esc(st.pr) + ' s)' : '') + '" placeholder="' + esc(st.pr || 'seg') + '" value="' + (parseSecs(st.secs) > 0 ? secsIn(parseSecs(st.secs)) : '') + '">';
  const pctIn = '<div class="pctw"><input class="num" id="' + id + '-pct" data-f="pct" inputmode="decimal" autocomplete="off" aria-label="Porcentaje del máximo, serie ' + n + '" placeholder="%"' + (e.max > 0 ? '' : ' disabled') + ' value="' + (st.pct > 0 ? fmtNum(st.pct, 1) : '') + '">' + plateDot(zoneOf(st.pct)) + '</div>';
  return '<div class="set' + (rpe ? ' rpe' : '') + (m !== 'kg' ? ' m-' + m : '') + (st.done ? ' is-done' : '') + '" data-i="' + i + '" data-j="' + j + '">' +
    '<span class="set-n">' + n + '</span>' + (m === 'kg' ? kgIn + repsIn + pctIn : m === 'kgt' ? kgIn + tmIn : m === 'reps' ? repsIn : tmIn) +
    (rpe ? rpeSelect(st, id + '-rpe') : '') +
    '<button class="tick" data-act="tick" aria-pressed="' + st.done + '" aria-label="Marcar serie ' + n + ' como hecha">' + svg('check') + '</button></div>';
}
/* Complejo: ejercicio de la categoría «Complejos» o con «+» en el nombre (p. ej. «Arranque con pausa + tirón»). No tiene máximo propio. */
const isComplex = e => !!e && (e.cat === 'cmplx' || /\s\+\s/.test(e.en || e.name || ''));
const descHTML = e => e && e.desc ? '<span class="edesc">' + esc(e.desc) + '</span>' : '';
/* Video del ejercicio (4.24.0): el enlace propio o el precargado de Catalyst Athletics. Se abre fuera de la app. «Técnica aproximada» cuando
   el video precargado no es la variante exacta del entrenamiento. label: texto del enlace (p. ej. el nombre de cada parte de un complejo). */
function videoHTML(e, label) {
  const v = videoOf(e); if (!v) return '';
  return '<span class="evid"><a class="evid-a" href="' + esc(v.url) + '" target="_blank" rel="noopener noreferrer">' + svg('play') + '<span>' + esc(label || 'Ver video') + '</span></a>' +
    (v.approx ? '<small class="evid-n">Técnica aproximada</small>' : '') + '</span>';
}
function exerciseCard(it, i) {
  const e = ex(it.exId), rpe = S.profile.showRpe, m = measOf(e);
  return '<article class="card exc" data-i="' + i + '"><header class="exc-h"><div><h3>' + esc(nm(e)) + '</h3>' + nmSub(e) + descHTML(e) + videoHTML(e) +
    (isComplex(e) ? '<span class="chip-note">Complejo: sin máximo propio, los kilos salen del máximo de su primer movimiento</span>'
      : m !== 'kg' ? '<span class="chip-note">' + (m === 'time' ? 'Se mide en tiempo' : m === 'kgt' ? 'Peso (opcional) y tiempo' : 'Solo repeticiones') + '</span>'
      : '<button class="chip" data-act="edit-max" data-ex="' + esc(e.id) + '">' + (e.max > 0 ? '1RM ' + fmtNum(e.max, 1) + ' kg' : 'Definir máximo') + '</button>') +
    (it.pause > 0 ? '<span class="chip-pause">Pausa de ' + it.pause + ' s en el movimiento</span>' : '') + '</div>' +
    '<label class="rest"><span>Descanso</span>' + restSelect(it.rest, 'id="rest-' + i + '" data-f="rest"') + '</label></header>' +
    '<div class="set sethead' + (rpe ? ' rpe' : '') + (m !== 'kg' ? ' m-' + m : '') + '" aria-hidden="true"><span></span>' + (m === 'kg' ? '<span>kg</span><span>reps</span><span>%</span>' : m === 'kgt' ? '<span>kg</span><span>tiempo (seg)</span>' : m === 'reps' ? '<span>reps</span>' : '<span>tiempo (seg)</span>') + (rpe ? '<span>RPE</span>' : '') + '<span></span></div>' +
    it.sets.map((st, j) => setRowHTML(i, j, st, it)).join('') +
    '<label class="inote-l"><span class="sr-only">Observación de este ejercicio</span><input class="txt inote" data-f="inote" maxlength="200" autocomplete="off" placeholder="Observación (técnica, dolor…)" value="' + esc(it.note || '') + '"></label>' +
    '<div class="exc-f"><button class="btn ghost sm" data-act="add-set" data-i="' + i + '">+ Serie</button>' +
    '<button class="btn ghost sm" data-act="rm-set" data-i="' + i + '">' + confirmLabel('rs' + i, '− Serie', '¿Quitar hecha?') + '</button>' +
    '<button class="btn ghost sm" data-act="plates" data-i="' + i + '">Discos</button>' +
    '<button class="lnk danger" data-act="rm-ex" data-i="' + i + '">' + confirmLabel('rm' + i, 'Quitar ejercicio', 'Confirmar quitar') + '</button></div></article>';
}
function viewLogger(s) {
  let h = '<section class="sec"><div class="logger-head"><div><p class="eyebrow"><span class="live">En curso</span> · <span id="sessClock">' + fmtClock((Date.now() - s.startedAt) / 1000) + '</span></p><h1>' + esc(s.name) + '</h1></div>' +
    '<button class="btn sm gold" data-act="finish">' + svg('check') + '<span>Terminar</span></button></div>' + legendHTML() + '</section>';
  h += s.items.map((it, i) => exerciseCard(it, i)).join('');
  h += '<button class="btn ghost block" data-act="add-ex">+ Añadir ejercicio</button>';
  h += '<p class="muted hint">Complex: escribe <b>1+2</b> en reps (1 cargada + 2 jerk). ¿No está tu ejercicio o complex? <button class="lnk" data-act="ex-new-sess">Créalo aquí</button></p>';
  h += '<div class="card totals"><span id="sessTotals">' + esc(totalsText(s)) + '</span></div>';
  h += '<section class="sec"><p class="eyebrow">Carga de la sesión</p><div class="row2"><label class="fl"><span>RPE de la sesión (1–10)</span><select class="sel tall" id="srpe" data-f="srpe">' +
    ['', 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(v => '<option value="' + v + '"' + (String(s.srpe || '') === String(v) ? ' selected' : '') + '>' + (v === '' ? (sessionRpe(s) ? 'Auto · ' + fmtNum(sessionRpe(s), 1) : '–') : v) + '</option>').join('') + '</select></label>' +
    '<label class="fl"><span>Duración (min)</span><input class="num" id="durMin" data-f="durMin" inputmode="numeric" autocomplete="off" placeholder="Auto" value="' + (s.durMin > 0 ? s.durMin : '') + '"></label></div>' +
    '<p class="muted hint">Carga = duración × RPE de la sesión. Si lo dejas en «Auto», se calcula con la hora de tu última serie y el promedio de tus RPE.</p></section>';
  h += '<section class="sec"><label class="eyebrow" for="notes">Notas de la sesión</label><textarea class="txt area" id="notes" data-f="notes" rows="3" placeholder="Técnica, sensaciones, molestias…">' + esc(s.notes) + '</textarea>' +
    '<div class="row-end"><button class="lnk danger" data-act="cancel-sess">' + confirmLabel('cancel', 'Descartar sesión', 'Confirmar descartar sesión') + '</button></div></section>';
  return h;
}

/* ----- PLAN ----- */
function planRow(d, i, p, k, rt) {
  const e = rt ? rtEx(p) : ex(p.exId), id = i + '-' + k;
  return '<div class="prow" data-d="' + i + '" data-k="' + k + '"><div class="prow-h"><span class="pn">' + plateDot(zoneOf(p.pct)) + esc(nm(e)) + '</span><span class="pv" id="pv-' + id + '">' + esc(planPreview(p, e, rt)) + '</span>' +
    '<button class="icon-btn sm" data-act="plan-rm" data-d="' + i + '" data-k="' + k + '" aria-label="Quitar ' + esc(nm(e)) + ' del plan">' + svg('close') + '</button></div>' +
    '<div class="prow-f' + (rt ? ' rt' : '') + '"><label><span>Series</span><input class="num sm" id="ps-' + id + '" data-f="psets" inputmode="numeric" value="' + p.sets + '"></label>' +
    '<label><span>Reps</span><input class="num sm" id="pr-' + id + '" data-f="preps" inputmode="text" value="' + esc(p.reps) + '"></label>' +
    '<label><span>% máx.</span><input class="num sm" id="pp-' + id + '" data-f="ppct" inputmode="decimal" value="' + (p.pct > 0 ? fmtNum(p.pct, 1) : '') + '"></label>' +
    (rt ? '<label><span>Kilos</span><input class="num sm" id="pk-' + id + '" data-f="pkg" inputmode="decimal" placeholder="auto" aria-label="Kilos fijos (opcional; si lo dejas vacío salen del % del máximo)" value="' + (p.kg > 0 ? fmtNum(p.kg, 1) : '') + '"></label>' : '') +
    '<label><span>Descanso</span>' + restSelect(p.rest, 'id="pd-' + id + '" data-f="prest"', true) + '</label>' +
    (rt ? '<label><span>Pausa (s)</span><input class="num sm" id="pz-' + id + '" data-f="ppause" inputmode="numeric" placeholder="0–10" maxlength="2" aria-label="Pausa en el movimiento, de 0 a 10 segundos" value="' + (p.pause > 0 ? p.pause : '') + '"></label>' : '') + '</div></div>';
}
function dayCard(d, i) {
  const isToday = weekdayIdx(new Date()) === i;
  let h = '<article class="card day' + (d.on ? ' on' : '') + '" data-d="' + i + '"><header class="day-h"><div class="day-t"><p class="eyebrow">' + DAYS_LONG[i] + (isToday ? ' · hoy' : '') + '</p>' +
    (d.on ? '<input class="txt" id="dn-' + i + '" data-f="dname" maxlength="40" value="' + esc(d.name) + '" placeholder="Nombre de la sesión" aria-label="Nombre de la sesión del ' + DAYS_LONG[i] + '">' : '<p class="muted">Descanso</p>') +
    '</div><label class="sw"><input type="checkbox" id="don-' + i + '" data-f="don"' + (d.on ? ' checked' : '') + '><span class="sw-ui"></span><span class="vh">Día de entrenamiento: ' + DAYS_LONG[i] + '</span></label></header>';
  if (d.on) {
    h += d.items.map((p, k) => planRow(d, i, p, k)).join('');
    h += '<button class="btn ghost sm" data-act="plan-add" data-d="' + i + '">+ Ejercicio</button>';
  }
  return h + '</article>';
}
/* ----- Rutinas especiales (el entrenador las arma para un atleta con este mismo editor; la pantalla la dibuja assign.js) ----- */
const RT = { days: null, onChange: null };
const rtEx = p => S.exercises.find(e => e.id === p.exId) || { id: p.exId, name: p.name || 'Ejercicio', cat: p.cat || 'acc', rest: 0, max: 0 };
function rtBind(days, onChange) { RT.days = days; RT.onChange = onChange || null; }
/* Días de una sesión de rutina: `days` (varios) o el antiguo `day` (uno) */
function rtDaysOf(d) { return Array.isArray(d.days) && d.days.length ? d.days.filter(x => x >= 1 && x <= 7) : (d.day >= 1 && d.day <= 7 ? [d.day] : []); }
function rtCard(d, i) {
  let h = '<article class="card day on" data-rt="1" data-d="' + i + '"><header class="day-h"><div class="day-t"><p class="eyebrow">Sesión ' + (i + 1) + '</p>' +
    '<input class="txt" id="dn-' + i + '" data-f="dname" maxlength="40" value="' + esc(d.name) + '" placeholder="Nombre de la sesión" aria-label="Nombre de la sesión ' + (i + 1) + '">' +
    '<fieldset class="rt-day"><legend>Días de entrenamiento <small>(ninguno = cualquier día)</small></legend><div class="rt-dchips">' +
    DAYS_LONG.map((n, k) => '<label class="rt-dchip"><input type="checkbox" id="dd-' + i + '-' + (k + 1) + '" data-f="dday" value="' + (k + 1) + '"' + (rtDaysOf(d).indexOf(k + 1) >= 0 ? ' checked' : '') + ' aria-label="' + n + ', sesión ' + (i + 1) + '"><span>' + n.slice(0, 3) + '</span></label>').join('') + '</div></fieldset></div>' +
    '<button class="icon-btn sm" data-act="rt-ses-rm" data-d="' + i + '" aria-label="Quitar la sesión ' + (i + 1) + '">' + svg('close') + '</button></header>';
  h += d.items.map((p, k) => planRow(d, i, p, k, true)).join('');
  return h + '<button class="btn ghost sm" data-act="rt-add" data-d="' + i + '">+ Ejercicio</button></article>';
}
function viewPlan() {
  let h = '<section class="sec"><h1>Plan semanal</h1><p class="muted">Marca los días que entrenas y arma cada sesión. Los kilos salen de tu máximo y del porcentaje.</p>' + legendHTML() + '</section>';
  h += S.plan.days.map((d, i) => dayCard(d, i)).join('');
  return h;
}

/* ----- MÁXIMOS ----- */
function bestRecentSet() {
  const since = ymd(addDays(new Date(), -84));
  let best = null, bv = 0;
  for (const s of endedSessions()) {
    if (s.date < since) continue;
    for (const it of s.items) for (const st of it.sets) {
      if (!st.done) continue;
      const v = setE1rm(st);
      if (v > bv) { bv = v; best = { exId: it.exId, kg: st.kg, reps: parseReps(st.reps).total }; }
    }
  }
  return best;
}
function calcOut(kg, reps) {
  const r = Math.round(reps);
  if (!(kg > 0) || !(r >= 1)) return '<p class="muted">Escribe el peso y las repeticiones de una serie.</p>';
  const E = e1rm(kg, r), step = S.profile.rounding;
  let h = '<p class="big">≈ ' + fmtNum(E, 1) + ' <small>kg</small></p><p class="muted">1RM estimado (promedio Epley y Brzycki).' + (r > 10 ? ' Con más de 10 repeticiones la estimación pierde precisión.' : r > 6 ? ' Con más de 6 repeticiones es más imprecisa.' : '') + '</p>';
  h += '<p class="eyebrow">Con ese máximo</p><div class="grid3">' + [100, 95, 90, 85, 80, 75, 70, 65, 60, 55, 50].map(p => '<div class="gc">' + plateDot(zoneOf(p)) + '<span>' + p + '%</span><b>' + fmtNum(roundTo(E * p / 100, step), 1) + '</b></div>').join('') + '</div>';
  h += '<p class="eyebrow">Pesos por repeticiones</p><div class="grid3">' + [1, 2, 3, 4, 5, 6, 8, 10].map(n => '<div class="gc"><span>' + n + (n === 1 ? ' rep' : ' reps') + '</span><b>' + fmtNum(roundTo(weightForReps(E, n), step), 1) + '</b></div>').join('') + '</div>';
  return h;
}
function platesOut(kg, bar) {
  const r = platesFor(kg, bar);
  if (!r.ok) return r.reason === 'below' ? '<p class="muted">El peso es menor que la barra (' + bar + ' kg).</p>' : '<p class="muted">Escribe un peso para ver los discos.</p>';
  const W = k => k >= 10 ? 22 : k >= 5 ? 18 : k >= 2 ? 13 : 10, H = k => k >= 10 ? 78 : k >= 5 ? 64 : k >= 2 ? 50 : k >= 1 ? 42 : 36;
  const flat = [];
  r.perSide.forEach(x => { for (let n = 0; n < x.n; n++) flat.push(x.kg); });
  const viz = '<div class="bar-viz" role="img" aria-label="Discos por lado"><span class="shaft"></span>' + flat.map(k => '<span class="pt pt-' + PLATE_COLOR[k] + '" style="height:' + H(k) + 'px;width:' + W(k) + 'px"><b>' + fmtNum(k, 1) + '</b></span>').join('') + '<span class="tip-end"></span></div>';
  const side = r.perSide.map(x => (x.n > 1 ? x.n + ' × ' : '') + fmtNum(x.kg, 1)).join(' + ') || 'sin discos';
  let h = viz + '<p class="plsum"><b>Por lado:</b> ' + esc(side) + '</p><p class="muted">Barra ' + bar + ' kg + discos = ' + fmtNum(r.loaded, 1) + ' kg' + '</p>';
  if (r.short > 0) h += '<p class="warn-t">Con estos discos no se llega exacto: carga ' + fmtNum(r.loaded, 1) + ' kg (faltan ' + fmtNum(r.short, 1) + ' kg).</p>';
  return h;
}
function platesBlock(p, kg, bar) {
  return '<div class="platesblock" data-p="' + p + '"><div class="row2"><label class="fl"><span>Peso objetivo (kg)</span><input class="num" id="' + p + 'plKg" data-f="plKg" inputmode="decimal" autocomplete="off" value="' + (kg > 0 ? fmtNum(kg, 2) : '') + '" placeholder="0"></label>' +
    '<label class="fl"><span>Barra</span><select class="sel tall" id="' + p + 'plBar" data-f="plBar">' + [20, 15, 10, 5].map(b => '<option value="' + b + '"' + (b === bar ? ' selected' : '') + '>' + b + ' kg</option>').join('') + '</select></label></div>' +
    '<div class="plout" id="' + p + 'plOut" aria-live="polite">' + platesOut(kg, bar) + '</div></div>';
}
/* Ritmo de mejora (kg de 1RM estimado por semana) según las últimas 12 semanas con registros de ese ejercicio. */
function slopeOf(exId) {
  const wb = weeklyBest(S.sessions, exId).slice(-12);
  if (wb.length < 2) return 0;
  const b0 = parseYmd(wb[0].week), pr = project(wb.map(p => ({ x: daysBetween(b0, parseYmd(p.week)) / 7, y: p.y })));
  return pr ? pr.m : 0;
}
function goalHTML(e) {
  if (!(e.goal > 0)) return '';
  const t0 = new Date(); t0.setHours(0, 0, 0, 0);
  const gi = goalInfo(e.max, e.goal, e.goalDate, slopeOf(e.id), t0);
  if (!gi) return '<div class="goal"><span class="muted">Meta ' + fmtNum(e.goal, 1) + ' kg · define tu máximo para ver cuánto falta.</span></div>';
  const pct = Math.min(100, gi.cur / gi.goal * 100);
  let t;
  if (gi.done) t = '¡Meta lograda! ' + fmtNum(gi.goal, 1) + ' kg';
  else {
    t = 'Meta ' + fmtNum(gi.goal, 1) + ' kg · faltan ' + fmtNum(gi.left, 1) + ' kg';
    if (gi.weeks != null) t += ' · a tu ritmo, ≈ ' + Math.ceil(gi.weeks) + (Math.ceil(gi.weeks) === 1 ? ' semana' : ' semanas');
    else t += ' · aún no hay tendencia suficiente para estimar el plazo';
    if (e.goalDate) t += gi.daysLeft > 0 ? ' · para el ' + shortDate(parseYmd(e.goalDate)) + ' necesitas ≈ ' + fmtNum(gi.need, 1) + ' kg por semana' : ' · la fecha ya pasó';
  }
  return '<div class="goal"><span class="goalbar" role="img" aria-label="' + Math.round(pct) + ' % de la meta"><i style="width:' + pct.toFixed(1) + '%"></i></span><span class="muted">' + esc(t) + '</span></div>';
}
function viewMax() {
  const since = ymd(addDays(new Date(), -84));
  const sn = ex('snatch'), cj = ex('cj');
  let h = '<section class="sec"><h1>Máximos</h1><p class="muted">Toca un ejercicio para cambiar su máximo. Los % del plan y de la sesión se calculan con estos números. Los complejos no llevan máximo propio: usan el de su primer movimiento (arranque o cargada).</p></section>';
  if (sn.max > 0 && cj.max > 0) h += '<section class="card sec totalc"><p class="eyebrow">Total de competencia</p><p class="big">' + fmtNum(sn.max + cj.max, 1) + ' <small>kg</small></p><p class="muted">Arranque ' + fmtNum(sn.max, 1) + ' + Dos tiempos ' + fmtNum(cj.max, 1) + (categoryOf(S.profile.sex, S.profile.bw, S.profile.cat) ? ' · categoría ' + catText(categoryOf(S.profile.sex, S.profile.bw, S.profile.cat)) : '') + '</p></section>';
  const rts = ratiosOf(id => ex(id).max), bwv = parseNum(S.profile.bw);
  if (sn.max > 0 && cj.max > 0 && bwv > 0) rts.push({ label: 'Total por kg de peso corporal', txt: fmtNum((sn.max + cj.max) / bwv, 2) + ' kg/kg' });
  if (rts.length) h += '<section class="card sec"><p class="eyebrow">Razones entre máximos</p><div class="ratios">' + rts.map(r => '<div class="ratio"><span>' + esc(r.label) + '</span><b>' + (r.txt || fmtNum(r.pct, 0) + ' %') + '</b></div>').join('') + '</div><p class="muted">Sirven para ver qué parte de tu levantamiento va más atrasada. Tu entrenador define qué razones busca.</p></section>';
  for (const c of CATS) {
    if (c[0] === 'cmplx') continue;   // un complejo no tiene máximo propio: el plan usa el de su movimiento principal
    const list = S.exercises.filter(e => e.cat === c[0] && !isComplex(e));
    if (!list.length) continue;
    h += '<section class="sec"><p class="eyebrow">' + c[1] + '</p><div class="mlist">';
    for (const e of list) {
      const est = bestSetE1rm(S.sessions, e.id, since);
      const better = est > e.max + 0.9;
      const w12 = last12(e.id), sv = w12.map(p => p.y);   // mini-tendencia de 12 semanas (4.20.0)
      h += '<div class="mrow"><button class="mmain" data-act="edit-max" data-ex="' + esc(e.id) + '"><span class="mn">' + esc(nm(e)) + nmSub(e) + descHTML(e) + '</span><span class="mv">' + (e.max > 0 ? fmtNum(e.max, 1) + '<small> kg</small>' : '<small>definir</small>') + '</span></button>' +
        (sv.length >= 2 ? '<span class="msp">' + sparkSVG(sv) + '<small>1RM estimado ' + esc(trendText(sv, spanWeeks(w12))) + '</small></span>' : '') +
        (est > 0 ? '<span class="me">mejor serie ≈ ' + fmtNum(est, 1) + '</span>' : '') +
        (better ? '<button class="btn ghost sm" data-act="use-est" data-ex="' + esc(e.id) + '">Usar ' + fmtNum(roundTo(est, S.profile.rounding), 1) + '</button>' : '') + goalHTML(e) + '</div>';
    }
    h += '</div></section>';
  }
  h += '<div class="row-end"><button class="btn ghost sm" data-act="ex-new">+ Crear ejercicio</button></div>';
  if (!ui.calc) {
    const b = bestRecentSet();
    ui.calc = b ? { kg: b.kg, reps: b.reps, exId: b.exId } : { kg: 80, reps: 3, exId: 'snatch' };
  }
  if (isComplex(ex(ui.calc.exId))) ui.calc.exId = 'snatch';
  h += '<section class="card sec"><h2>Proyectar máximo</h2><p class="muted">Calcula tu 1RM desde una serie con menos repeticiones.</p><div class="row2"><label class="fl"><span>Peso (kg)</span><input class="num" id="cKg" data-f="cKg" inputmode="decimal" value="' + fmtNum(ui.calc.kg, 2) + '"></label>' +
    '<label class="fl"><span>Repeticiones</span><input class="num" id="cReps" data-f="cReps" inputmode="numeric" value="' + ui.calc.reps + '"></label></div>' +
    '<div id="calcOut" aria-live="polite">' + calcOut(ui.calc.kg, ui.calc.reps) + '</div>' +
    '<div class="row2 save-as"><label class="fl"><span>Guardar como máximo de</span><select class="sel tall" id="cEx" data-f="cEx">' + S.exercises.filter(e => !isComplex(e)).map(e => '<option value="' + esc(e.id) + '"' + (e.id === ui.calc.exId ? ' selected' : '') + '>' + esc(nm(e)) + '</option>').join('') + '</select></label>' +
    '<button class="btn ghost" data-act="calc-save">' + confirmLabel('csave', 'Guardar', 'Confirmar') + '</button></div></section>';
  h += '<section class="card sec fold"><button class="fold-h" data-act="plates-toggle" aria-expanded="' + !!ui.platesOpen + '"><span>Calculadora de discos</span><span class="fold-i" aria-hidden="true">' + (ui.platesOpen ? '−' : '+') + '</span></button>' +
    (ui.platesOpen ? '<p class="muted">Qué discos poner a cada lado de la barra.</p>' + platesBlock('t', ui.platesKg || 0, ui.platesBar || S.profile.bar) : '') + '</section>';
  return h;
}

/* ----- PROGRESO ----- */
function histRow(s) {
  const st = sessionStats(s), open = ui.openSess === s.id;
  let h = '<div class="hist' + (open ? ' open' : '') + '"><button class="hist-h" data-act="hist-toggle" data-id="' + s.id + '" aria-expanded="' + open + '"><span class="hd">' + esc(cap(fmtWk.format(parseYmd(s.date)).replace('.', ''))) + '</span><span class="hn">' + esc(s.name) + '</span><span class="hs">' + fmtNum(st.ton, 0) + ' kg</span></button>';
  if (open) {
    const ld = sessionLoad(s);
    h += '<div class="hist-b"><p class="muted">' + st.sets + ' series' + ' · ' + st.reps + ' repeticiones · ' + fmtDur((s.endedAt - s.startedAt) / 1000) + (ld ? ' · carga ' + fmtNum(ld, 0) + ' UA' : '') + '</p>';
    for (const it of s.items) {
      const groups = [];
      for (const x of it.sets) {
        const key = x.kg + '|' + x.reps + '|' + (x.secs || 0) + '|' + (x.miss ? 1 : 0), last = groups[groups.length - 1];
        if (last && last.key === key) last.n++; else groups.push({ key: key, kg: x.kg, reps: x.reps, secs: parseSecs(x.secs), n: 1, miss: !!x.miss });
      }
      const gaps = [];
      for (let k = 1; k < it.sets.length; k++) { const dgap = (it.sets[k].doneAt - it.sets[k - 1].doneAt) / 1000; if (dgap > 10 && dgap < 600) gaps.push(dgap); }
      const avg = gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : 0;
      h += '<div class="hex"><b>' + esc(nm(ex(it.exId))) + '</b><span>' + groups.map(g => (g.kg > 0 ? fmtNum(g.kg, 1) + ' kg · ' : '') + g.n + '×' + (g.secs > 0 ? fmtSecs(g.secs) : esc(g.reps)) + (g.miss ? ' ✕ fallada' : '')).join('  /  ') + (avg ? ' · descanso real ~' + fmtTime(avg) : '') + '</span>' + (it.note ? '<span class="inote-h">“' + esc(it.note) + '”</span>' : '') + '</div>';
    }
    if (s.notes) h += '<p class="notes">“' + esc(s.notes) + '”</p>';
    h += '<div class="row-end"><button class="lnk danger" data-act="del-sess" data-id="' + s.id + '">' + confirmLabel('ds' + s.id, 'Eliminar sesión', 'Confirmar eliminar') + '</button></div></div>';
  }
  return h + '</div>';
}
function tableTwin(head, rows) {
  return '<details class="tv"><summary>Ver tabla</summary><div class="tv-s"><table><thead><tr>' + head.map(x => '<th scope="col">' + esc(x) + '</th>').join('') + '</tr></thead><tbody>' + rows.map(r => '<tr>' + r.map(c => '<td>' + esc(c) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div></details>';
}
/* ===== 4.20.0: progreso más cómodo (todo con datos del dispositivo: sin lecturas de la nube) ===== */
const MAIN_LIFTS = ['snatch', 'cj', 'clean', 'jerk', 'bsq', 'fsq', 'ohsq'];   // levantamientos principales (muro de marcas)
const isKgEx = id => { const e = S.exercises.find(x => x.id === id); return !!e && measOf(e) === 'kg' && !isComplex(e); };
const kgTxt = v => fmtNum(v, 1) + ' kg';
function agoTxt(dateYmd) {
  const t0 = new Date(); t0.setHours(0, 0, 0, 0);
  const d = daysBetween(parseYmd(dateYmd), t0);
  if (d <= 0) return 'hoy'; if (d === 1) return 'ayer'; if (d < 7) return 'hace ' + d + ' días';
  if (d < 63) { const w = Math.round(d / 7); return 'hace ' + w + (w === 1 ? ' semana' : ' semanas'); }
  return 'el ' + shortDate(parseYmd(dateYmd)) + (parseYmd(dateYmd).getFullYear() !== t0.getFullYear() ? ' de ' + parseYmd(dateYmd).getFullYear() : '');
}
function sparkSVG(vals, cls) {
  const pts = sparkPoints(vals, 120, 32); if (!pts) return '';
  const last = pts.split(' ').pop().split(',');
  return '<svg class="spark' + (cls ? ' ' + cls : '') + '" viewBox="0 0 120 32" aria-hidden="true" focusable="false"><polyline points="' + pts + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><circle cx="' + last[0] + '" cy="' + last[1] + '" r="3" fill="currentColor"/></svg>';
}
/* Últimas 12 semanas del 1RM estimado semanal de un ejercicio (para las mini-tendencias) */
function last12(exId) { const since = ymd(mondayOf(addDays(new Date(), -77))); return weeklyBest(S.sessions, exId).filter(p => p.week >= since); }
const spanWeeks = w => w.length >= 2 ? Math.max(1, Math.round(daysBetween(parseYmd(w[0].week), parseYmd(w[w.length - 1].week)) / 7)) : 0;

/* 1. «Esta semana» en palabras */
function weekSummaryHTML(recs) {
  const HA = window.HalterAssign, wp = HA && HA.weekProgress ? HA.weekProgress() : null;
  const ws = weekSummary(S.sessions, new Date(), wp), c = ws.cur, mk = recs.filter(r => r.date >= ws.from).length;
  const what = ws.metric === 'ua' ? 'carga' : 'tonelaje';
  let txt;
  if (!c.n) txt = 'Aún no entrenas esta semana' + (ws.prev.n ? '; la semana pasada a esta altura llevabas ' + ws.prev.n + (ws.prev.n === 1 ? ' sesión' : ' sesiones') : '') + '.';
  else {
    const parts = [ws.plan ? ws.plan.done + ' de ' + ws.plan.total + ' sesiones del plan' : c.n + (c.n === 1 ? ' sesión' : ' sesiones')];
    if (ws.ch != null) parts.push(Math.abs(ws.ch) < 1 ? 'el mismo ' + what + ' que la semana pasada a esta altura' : fmtNum(Math.abs(ws.ch), 0) + ' % ' + (ws.ch > 0 ? 'más' : 'menos') + ' ' + what + ' que la semana pasada a esta altura');
    else if (ws.value > 0 && !ws.before) parts.push('la semana pasada a esta altura no habías entrenado');
    if (mk) parts.push(mk + (mk === 1 ? ' marca nueva' : ' marcas nuevas'));
    txt = 'Esta semana: ' + (parts.length > 1 ? parts.slice(0, -1).join(', ') + ' y ' + parts[parts.length - 1] : parts[0]) + '.';
  }
  const arrow = ws.ch == null ? '' : ws.ch >= 1 ? ' ↑' : ws.ch <= -1 ? ' ↓' : '';
  const big = ws.metric === 'ua' && ws.ch != null && ws.ch > 30;
  return '<section class="card sec wsum" aria-label="Esta semana"><p class="eyebrow gd">Esta semana</p><p class="wsum-t">' + esc(txt) + '</p>' +
    '<div class="stats mini"><div>' + statB(ws.plan ? ws.plan.done + '/' + ws.plan.total : String(c.n)) + '<span>' + (ws.plan ? 'sesiones del plan' : c.n === 1 ? 'sesión' : 'sesiones') + '</span></div>' +
    '<div>' + statB(c.cump != null ? fmtNum(c.cump, 0) + ' %' : '–') + '<span>cumplimiento</span></div>' +
    '<div>' + statB(ws.value > 0 ? fmtNum(ws.value, 0) + arrow : '–') + '<span>' + (ws.metric === 'ua' ? 'carga (UA)' : 'tonelaje (kg)') + '</span></div></div>' +
    (big ? '<p class="warn-t">Es un salto grande de carga: conviene que lo veas con tu entrenador.</p>' : '') +
    (ws.metric === 'kg' && c.n ? '<p class="muted small">Se compara el tonelaje porque falta el RPE en alguna de las dos semanas.</p>' : '') + '</section>';
}

/* 2a. Fichas de arranque y dos tiempos */
function liftCardsHTML(cutYmd) {
  let h = '';
  for (const id of ['snatch', 'cj']) {
    const e = S.exercises.find(x => x.id === id); if (!e) continue;
    const last = lastSessionsOf(S.sessions, id, 5); if (!last.length) continue;
    const best = bestSetOf(S.sessions, id, cutYmd), w12 = last12(id), vals = w12.map(p => p.y);
    const gi = e.goal > 0 && e.max > 0 ? goalInfo(e.max, e.goal, e.goalDate, slopeOf(id), new Date()) : null;
    h += '<article class="card sec lift"><div class="lift-h"><div><p class="eyebrow">' + esc(nm(e)) + '</p><p class="lift-max">' + (e.max > 0 ? fmtNum(e.max, 1) + ' <small>kg máximo</small>' : '<small>sin máximo</small>') + '</p></div>' +
      (vals.length >= 2 ? '<div class="lift-sp">' + sparkSVG(vals) + '<small>1RM estimado: ' + esc(trendText(vals, spanWeeks(w12))) + '</small></div>' : '') + '</div>' +
      (best ? '<p class="muted">Mejor serie de las últimas ' + ui.range + ' semanas: <b>' + fmtNum(best.kg, 1) + ' kg × ' + esc(best.reps) + '</b> (≈ ' + kgTxt(best.e1rm) + ' de 1RM)</p>' : '') +
      (gi ? '<p class="muted">' + (gi.done ? '¡Meta de ' + kgTxt(gi.goal) + ' lograda!' : 'Meta ' + kgTxt(gi.goal) + ' · faltan ' + kgTxt(gi.left)) + '</p>' : '') +
      '<ul class="plain lift-last" aria-label="Últimas sesiones">' + last.map(x => '<li><span>' + esc(shortDate(parseYmd(x.date))) + '</span><span>' + (x.best ? 'mejor ' + fmtNum(x.best.kg, 1) + ' kg × ' + esc(x.best.reps) : '—') + '</span><span>' + x.sets + (x.sets === 1 ? ' serie' : ' series') + '</span></li>').join('') + '</ul>' +
      '<div class="row-end"><button class="btn ghost sm" data-act="prog-ex" data-ex="' + esc(id) + '">Ver en el gráfico</button></div></article>';
  }
  return h ? '<section class="sec"><h2>Tus levantamientos</h2>' + h + '</section>' : '';
}

/* 3. Muro de marcas */
function recordsHTML(recs) {
  const list = ui.recAll ? recs : recs.filter(r => MAIN_LIFTS.indexOf(r.exId) >= 0), shown = list.slice(0, ui.recN || 10);
  let h = '<section class="sec"><div class="sec-h"><h2>Tus marcas</h2><button class="pill" data-act="rec-all" aria-pressed="' + !!ui.recAll + '">Todos los ejercicios</button></div>' +
    '<p class="muted">Cada vez que superaste tu mejor peso a 1 repetición o tu 1RM estimado. ' + (ui.recAll ? 'Todos los ejercicios con kilos.' : 'Levantamientos principales.') + '</p>';
  if (!shown.length) return h + '<p class="muted">' + (recs.length ? 'Aún no hay marcas en los levantamientos principales.' : 'Aún no hay marcas: aparecen cuando superas lo que ya habías registrado.') + '</p></section>';
  h += '<ul class="plain recwall">' + shown.map(r => {
    const t = r.kind === 'single' ? kgTxt(r.kg) + ' a 1 rep' : '1RM estimado ' + kgTxt(r.kg) + (r.set ? ' (' + fmtNum(r.set.kg, 1) + ' × ' + r.set.reps + ')' : '');
    return '<li><button class="rec-b" data-act="rec-open" data-id="' + esc(r.sessId) + '">' + svg('trophy') + '<span><b>' + esc(nm(ex(r.exId))) + ' · ' + esc(t) + '</b><small>' + esc(agoTxt(r.date)) + ' · antes ' + esc(kgTxt(r.before)) + '</small></span></button>' +
      '<button class="icon-btn rec-sh" data-act="rec-share" data-k="' + recs.indexOf(r) + '" aria-label="Compartir: ' + esc(nm(ex(r.exId)) + ' ' + t) + '">' + svg('share') + '</button></li>';
  }).join('') + '</ul>';
  if (list.length > shown.length) h += '<div class="row-end"><button class="btn ghost sm" data-act="rec-more">Ver más</button></div>';
  return h + '</section>';
}

function viewProg() {
  ui.charts = {};
  const now = new Date(), cutYmd = ymd(addDays(now, -ui.range * 7));
  const all = endedSessions(), ss = all.filter(s => s.date >= cutYmd);
  let h = '<section class="sec"><h1>Progreso</h1><div class="rangebar" role="group" aria-label="Período">' + [4, 8, 12].map(n => '<button class="pill" data-act="range" data-v="' + n + '" aria-pressed="' + (ui.range === n) + '">' + n + ' semanas</button>').join('') + '</div></section>';
  if (all.length) { const recs = recordsTimeline(S.sessions, isKgEx); h = '<section class="sec"><h1>Progreso</h1></section>' + weekSummaryHTML(recs) + h.replace('<section class="sec"><h1>Progreso</h1>', '<section class="sec">'); ui._recs = recs; }
  if (!all.length) return h + emptyHTML('prog', 'Aún no hay sesiones', 'Cuando termines tu primera sesión aquí verás tu tonelaje, tus intensidades y la proyección de tus máximos.', '<button class="btn" data-act="tab" data-tab="hoy">Ir a Hoy</button>');
  const tot = { ton: 0, sets: 0, reps: 0 };
  ss.forEach(s => { const t = sessionStats(s); tot.ton += t.ton; tot.sets += t.sets; tot.reps += t.reps; });
  h += '<section class="stats" aria-label="Resumen del período"><div>' + statB(ss.length) + '<span>sesiones</span></div><div>' + statB(fmtNum(tot.sets, 0)) + '<span>series</span></div><div>' + statB(fmtNum(tot.ton, 0)) + '<span>kg de tonelaje</span></div></section>';

  h += liftCardsHTML(cutYmd) + recordsHTML(ui._recs || []);

  /* 1RM estimado semanal + proyección */
  const withData = S.exercises.filter(e => weeklyBest(S.sessions, e.id).length);
  if (withData.length) {
    if (!ui.progEx || !withData.find(e => e.id === ui.progEx)) ui.progEx = (withData.find(e => e.id === 'snatch') || withData[0]).id;
    const wb = weeklyBest(S.sessions, ui.progEx), cutWk = ymd(mondayOf(parseYmd(cutYmd)));
    const shown = wb.filter(p => p.week >= cutWk), base = wb.slice(-12);
    const b0 = parseYmd(base[0].week);
    const pr = project(base.map(p => ({ x: daysBetween(b0, parseYmd(p.week)) / 7, y: p.y })));
    const e = ex(ui.progEx);
    h += '<section class="sec" id="c1sec"><div class="sec-h"><h2>1RM estimado</h2><select class="sel" id="progEx" data-f="progEx" aria-label="Ejercicio">' + withData.map(x => '<option value="' + esc(x.id) + '"' + (x.id === ui.progEx ? ' selected' : '') + '>' + esc(nm(x)) + '</option>').join('') + '</select></div>' +
      '<p class="muted">Mejor serie de cada semana. Con pocas repeticiones es un piso, no tu máximo real.</p>';
    const pts = shown.map(p => ({ t: parseYmd(p.week), y: p.y, label: 'Semana del ' + shortDate(parseYmd(p.week)) }));
    let proj = null;
    if (pr && pts.length) {
      const last = pts[pts.length - 1];
      proj = { from: { t: last.t, y: last.y }, to: { t: addDays(last.t, 56), y: pr.p8 } };
    }
    ui.charts.c1 = { kind: 'line', pts: pts, proj: proj, name: nm(e) };
    h += '<div class="chart" data-c="c1"></div>';
    h += pr ? '<p class="proj-t"><b>Tendencia (referencial):</b> ≈ ' + fmtNum(pr.p4, 1) + ' kg en 4 semanas · ≈ ' + fmtNum(pr.p8, 1) + ' kg en 8 semanas. Línea recta sobre tus últimas semanas, con avance limitado a +1,5 % semanal.</p>' : '<p class="muted">Para proyectar necesito al menos 4 semanas con registros de este ejercicio.</p>';
    h += tableTwin(['Semana', '1RM estimado (kg)'], shown.map(p => [shortDate(parseYmd(p.week)), fmtNum(p.y, 1)])) + '</section>';
  }

  /* Indicadores del período: intensidad media, repeticiones (NL) y cumplimiento */
  const pStats = periodStats(all, cutYmd, ymd(addDays(now, 1)));
  h += '<section class="stats" aria-label="Indicadores del período"><div>' + statB(pStats.intAvg ? fmtNum(pStats.intAvg, 0) + ' %' : '–') + '<span>intensidad media</span></div><div>' + statB(fmtNum(pStats.reps, 0)) + '<span>repeticiones (NL)</span></div><div>' + statB(pStats.cump != null ? fmtNum(pStats.cump, 0) + ' %' : '–') + '<span>cumplimiento</span></div></section>';

  /* Tonelaje y carga semanal */
  const mon = mondayOf(now), items = [], litems = [], wrows = [];
  for (let i = ui.range - 1; i >= 0; i--) {
    const w0 = addDays(mon, -7 * i), k0 = ymd(w0), k1 = ymd(addDays(w0, 7)), p = periodStats(all, k0, k1);
    items.push({ label: shortDate(w0), v: p.ton, n: p.n, cur: i === 0 });
    litems.push({ label: shortDate(w0), v: p.load, n: p.n, cur: i === 0 });
    wrows.push([shortDate(w0), String(p.n), fmtNum(p.reps, 0), fmtNum(p.ton, 0), p.intAvg ? fmtNum(p.intAvg, 0) + ' %' : '–', p.load ? fmtNum(p.load, 0) : '–', p.cump != null ? fmtNum(p.cump, 0) + ' %' : '–']);
  }
  ui.charts.c2 = { kind: 'bars', items: items, unit: 'kg', what: 'Tonelaje semanal', empty: 'Sin tonelaje registrado en el período.' };
  h += '<section class="sec"><h2>Tonelaje semanal</h2><p class="muted">Kilos totales levantados (peso × repeticiones) por semana.</p><div class="chart" data-c="c2"></div></section>';
  ui.charts.c3 = { kind: 'bars', items: litems, unit: 'UA', what: 'Carga semanal', empty: 'Aún no hay carga: anota el RPE de tus series o de la sesión.' };
  const lw = litems[litems.length - 2], lp = litems[litems.length - 3];
  let loadNote = '';
  if (lw && lp && lw.v > 0 && lp.v > 0) {
    const ch = (lw.v - lp.v) / lp.v * 100;
    loadNote = '<p class="' + (ch > 30 ? 'warn-t' : 'muted') + '">Última semana completa: ' + fmtNum(lw.v, 0) + ' UA (' + (ch >= 0 ? '+' : '') + fmtNum(ch, 0) + ' % frente a la anterior).' + (ch > 30 ? ' Es un salto grande: conviene que lo veas con tu entrenador.' : '') + '</p>';
  }
  h += '<section class="sec"><h2>Carga de entrenamiento</h2><p class="muted">Duración de la sesión × RPE de la sesión, en unidades arbitrarias (UA). Sirve para comparar tus semanas entre sí.</p><div class="chart" data-c="c3"></div>' + loadNote +
    tableTwin(['Semana desde', 'Sesiones', 'Reps', 'Tonelaje (kg)', 'Int. media', 'Carga (UA)', 'Cumpl.'], wrows) + '</section>';
  const mrows = [];
  for (let m = 5; m >= 0; m--) {
    const a = new Date(now.getFullYear(), now.getMonth() - m, 1), b = new Date(now.getFullYear(), now.getMonth() - m + 1, 1), p = periodStats(all, ymd(a), ymd(b));
    mrows.push([cap(new Intl.DateTimeFormat('es-CL', { month: 'short', year: '2-digit' }).format(a).replace('.', '')), String(p.n), fmtNum(p.reps, 0), fmtNum(p.ton, 0), p.intAvg ? fmtNum(p.intAvg, 0) + ' %' : '–', p.load ? fmtNum(p.load, 0) : '–', p.cump != null ? fmtNum(p.cump, 0) + ' %' : '–']);
  }
  h += '<section class="sec"><h2>Resumen mensual</h2>' + tableTwin(['Mes', 'Sesiones', 'Reps', 'Tonelaje (kg)', 'Int. media', 'Carga (UA)', 'Cumpl.'], mrows) + '</section>';

  /* Cumplimiento por ejercicio */
  const cmp = complianceByExercise(all, cutYmd, id => ex(id)).slice(0, 8);
  if (cmp.length) {
    h += '<section class="sec"><h2>Cumplimiento</h2><p class="muted">Series hechas sobre series planificadas, en las sesiones armadas desde tu plan o tus rutinas. Una serie que no haces se quita con «− Serie».</p><div class="etab" role="table" aria-label="Cumplimiento por ejercicio">' +
      '<div class="er eh" role="row"><span>Ejercicio</span><span>Series</span><span>Cumpl.</span></div>' +
      cmp.map(a => '<div class="er" role="row"><span>' + esc(nm(ex(a.exId))) + '</span><span>' + a.done + '/' + a.plan + '</span><b>' + fmtNum(a.done / a.plan * 100, 0) + ' %</b></div>').join('') + '</div></section>';
  }

  /* Peso corporal */
  const bwl = Array.isArray(S.profile.bwLog) ? S.profile.bwLog.slice(-12) : [];
  const catNow = categoryOf(S.profile.sex, S.profile.bw, S.profile.cat);
  if (bwl.length || catNow) {
    h += '<section class="sec"><h2>Peso corporal</h2><p class="muted">' + (bwl.length ? 'Último registro: ' + fmtNum(bwl[bwl.length - 1].kg, 1) + ' kg (' + esc(shortDate(parseYmd(bwl[bwl.length - 1].d))) + ')' : 'Sin registros') + (catNow ? ' · categoría ' + catText(catNow) : S.profile.sex ? '' : ' · indica tu sexo en Ajustes para ver tu categoría') + '.</p>' +
      (bwl.length ? tableTwin(['Fecha', 'Peso (kg)'], bwl.slice().reverse().map(x => [shortDate(parseYmd(x.d)), fmtNum(x.kg, 1)])) : '') + '</section>';
  }

  /* Repeticiones por intensidad */
  const zr = {}; ZONES.forEach(z => { zr[z.key] = 0; });
  ss.forEach(s => s.items.forEach(it => it.sets.forEach(st => { if (st.done && st.pct > 0) { const z = zoneOf(st.pct); zr[z] += parseReps(st.reps).total; } })));
  const zmax = Math.max(1, ...ZONES.map(z => zr[z.key]));
  h += '<section class="sec"><h2>Repeticiones por intensidad</h2><p class="muted">Cuántas repeticiones hiciste en cada zona de % del máximo.</p><div class="zones">' +
    ZONES.slice().reverse().map(z => '<div class="zr"><span class="zl">' + plateDot(z.key) + esc(z.label) + '</span><span class="zb"><i class="zbar pl-' + z.key + '" style="width:' + (zr[z.key] / zmax * 100).toFixed(1) + '%"></i></span><span class="zv">' + fmtNum(zr[z.key], 0) + '</span></div>').join('') + '</div></section>';

  /* Historial */
  const list = ss.slice().sort((a, b) => b.endedAt - a.endedAt);
  h += '<section class="sec"><h2>Historial</h2>' + (list.length ? '<div class="hlist">' + list.slice(0, ui.histN).map(histRow).join('') + '</div>' : emptyHTML('hist', 'Sin sesiones en este período', 'Prueba con un rango más amplio o registra una sesión nueva.')) +
    (list.length > ui.histN ? '<div class="row-end"><button class="btn ghost sm" data-act="hist-more">Ver más</button></div>' : '') + '</section>';
  return h;
}

/* ===== «Más» e Historial (diseño WL) ===== */
const initials = n => { const p = String(n || '').trim().split(/\s+/).filter(Boolean); return p.length ? (p[0][0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase() : 'WL'; };
function mrow(ico, title, sub, attrs, chip) {
  return '<button class="mrow" ' + attrs + '>' + svg(ico) + '<span class="mt"><b>' + esc(title) + '</b>' + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</span>' + (chip ? '<span class="chip gd">' + esc(chip) + '</span>' : svg('chev', 'go')) + '</button>';
}
function viewMas() {
  const m = APP.more ? APP.more() : {}, coach = !!m.coach, p = S.profile;
  const cat = categoryOf(p.sex, p.bw, p.cat);
  const sub = m.sub != null ? m.sub : [SEX_LABEL[p.sex] || '', p.bw > 0 ? fmtNum(p.bw, 1) + ' kg' : '', cat ? 'categoría ' + catText(cat) : ''].filter(Boolean).join(' · ');
  const nSess = endedSessions().length;
  let h = '<h1>Más</h1><div class="card more-head"><span class="av" aria-hidden="true">' + esc(initials(m.name || p.name)) + '</span><div class="who"><b>' + esc(m.name || p.name || 'Mi cuenta') + '</b>' + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</div>' + (m.chip ? '<span class="chip gd">' + esc(m.chip) + '</span>' : '') + '</div>';
  if (m.sync) h += '<div class="card sync-card">' + svg('cloud') + '<div><b>Datos en la nube</b><small data-sync>' + esc(m.sync()) + '</small></div></div>';
  h += '<p class="eyebrow">' + (coach ? 'Mi entrenamiento' : 'Entrenamiento') + '</p><div class="mlist">';
  if (coach) {
    h += mrow('prog', 'Progreso', 'Mis cargas y marcas', 'data-act="tab" data-tab="prog"') + mrow('max', 'Máximos', 'Mis máximos y calculadora', 'data-act="tab" data-tab="max"') + mrow('plan', 'Plan semanal libre', 'Mis días y ejercicios', 'data-act="tab" data-tab="plan"');
  } else {
    h += mrow('plan', 'Plan semanal libre', 'Tus días y ejercicios propios', 'data-act="tab" data-tab="plan"') +
      mrow('prog', 'Historial de sesiones', nSess + (nSess === 1 ? ' sesión' : ' sesiones') + ' · ver, abrir o borrar', 'data-act="tab" data-tab="hist"') +
      mrow('max', 'Mis ejercicios', S.exercises.length + ' ejercicios · crear o editar', 'data-act="tab" data-tab="max"') +
      mrow('timer', 'Calculadora de discos', 'Cómo cargar la barra', 'data-act="open-plates"');
  }
  h += '</div>';
  if (m.team && m.team.length) h += '<p class="eyebrow">Equipo</p><div class="mlist">' + m.team.map(r => mrow(r.ico, r.t, r.s, r.tab ? 'data-act="tab" data-tab="' + esc(r.tab) + '"' : 'data-act="' + esc(r.act) + '"', r.chip)).join('') + '</div>';
  h += '<p class="eyebrow">Cuenta</p><div class="mlist">' + mrow('gear', 'Ajustes', 'Apariencia, nombres, temporizador', 'data-act="settings"') +
    mrow('file', 'Aviso de privacidad', window.HalterPrivacy ? 'Versión ' + window.HalterPrivacy.VERSION : '', 'data-act="privacy"') +
    (m.logout ? mrow('out', 'Cerrar sesión', '', 'data-act="cl-logout"') : '') + '</div>';
  if (window.HalterUpdate) h += window.HalterUpdate.footer();
  return h;
}
function viewHist() {
  const list = endedSessions().sort((a, b) => b.endedAt - a.endedAt);
  return '<section class="sec"><h1>Historial</h1><p class="muted">' + list.length + (list.length === 1 ? ' sesión' : ' sesiones') + ' registradas.</p>' +
    (list.length ? '<div class="hlist">' + list.slice(0, ui.histN).map(histRow).join('') + '</div>' : '<p class="muted">Cuando termines una sesión aparecerá aquí.</p>') +
    (list.length > ui.histN ? '<div class="row-end"><button class="btn ghost sm" data-act="hist-more">Ver más</button></div>' : '') +
    '<div class="row-end"><button class="lnk" data-act="tab" data-tab="mas">Volver a «Más»</button></div></section>';
}

/* ===== Render, gráficos, temporizador, hojas, eventos ===== */
function renderBanner() {
  const el = $('#banner');
  let h = '';
  if (S.demo) h += '<div class="note"><b>Estás viendo datos de ejemplo.</b> Cuando quieras, <button class="lnk" data-act="demo-clear">empieza con tus datos</button>.</div>';
  if (!storageOK) h += '<div class="note warn">Este navegador no permite guardar datos. Usa Ajustes → Exportar respaldo para no perder tus registros.</div>';
  el.innerHTML = h;
}
const BUILTIN_TABS = ['hoy', 'plan', 'prog', 'hist', 'max', 'mas'];
const NAV_LABEL = { hoy: 'Hoy', prog: 'Progreso', max: 'Máximos', mas: 'Más' };
function navItems() {
  const list = APP.nav || [['hoy'], ['prog'], ['max'], ['mas']];
  return list.map(a => { const id = a[0], ct = APP.tabs.find(t => t.id === id); return [id, a[1] || (ct ? ct.label : NAV_LABEL[id] || id), ct ? ct.icon : id === 'mas' ? 'more' : id]; });
}
function buildChrome() {
  $('#nav').innerHTML = navItems().map(a => '<button data-act="tab" data-tab="' + a[0] + '">' + svg(a[2] || a[0]) + '<span>' + esc(a[1]) + '</span></button>').join('');
  $('#gear').innerHTML = svg('gear');
}
function render() {
  const v = $('#view'), a = document.activeElement, keep = (a && a.id && v.contains(a)) ? a.id : null;
  const ct = APP.tabs.find(t => t.id === ui.tab);
  v.dataset.tab = ui.tab;
  v.innerHTML = ct ? ct.render() : ui.tab === 'hoy' ? viewHoy() : ui.tab === 'plan' ? viewPlan() : ui.tab === 'prog' ? viewProg() : ui.tab === 'hist' ? viewHist() : ui.tab === 'mas' ? viewMas() : viewMax();
  const inNav = navItems().some(a => a[0] === ui.tab), cur = inNav ? ui.tab : 'mas';   // las pantallas que viven dentro de «Más» marcan «Más»
  $$('#nav button').forEach(b => {
    if (b.dataset.tab === cur) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    const tb = APP.tabs.find(t => t.id === b.dataset.tab), n = tb && tb.badge ? tb.badge() : 0;   // globo con un número (p. ej. solicitudes pendientes)
    let bd = b.querySelector('.nbadge');
    if (n > 0) { if (!bd) { bd = document.createElement('i'); bd.className = 'nbadge'; b.appendChild(bd); } bd.textContent = n > 9 ? '9+' : String(n); b.setAttribute('aria-label', (tb.label || '') + ', ' + n + (n === 1 ? ' pendiente' : ' pendientes')); }
    else { if (bd) bd.remove(); b.removeAttribute('aria-label'); }
  });
  renderBanner(); renderDock(); drawCharts(); syncWake();
  if (ui.sheet && ui.sheet.kind === 'sex' && S && S.profile.sex) closeSheet();
  else if (APP.requireSex && S && !S.demo && !S.profile.sex && !(ui.sheet && ui.sheet.kind === 'sex')) openSheet('sex');
  if (keep) { const n = document.getElementById(keep); if (n) { n.focus(); try { n.setSelectionRange(n.value.length, n.value.length); } catch (e) { /* select no admite rango */ } } }
}
function refresh() { render(); if (ui.sheet) renderSheet(); }
/* Ventana de confirmación al centro de la pantalla (4.18.0), para lo que borra o no se puede deshacer.
   o = { title, text, ok (nombre de la acción), word (opcional: hay que escribirla) } → Promise<boolean>.
   «Cancelar» queda seleccionado; tocar fuera, «Esc» o atrás cierra sin hacer nada. */
function ask(o) {
  return new Promise(resolve => {
    let d = document.getElementById('cfm');
    if (d && d.open) d.close('');
    if (!d) {
      d = document.createElement('dialog'); d.id = 'cfm'; d.className = 'cfm'; d.setAttribute('aria-labelledby', 'cfmT'); d.setAttribute('aria-describedby', 'cfmX');
      d.addEventListener('click', e => { if (e.target === d) d.close(''); });
      document.body.appendChild(d);
    }
    d.innerHTML = '<form method="dialog" class="cfm-in"><h2 id="cfmT">' + esc(o.title) + '</h2><p id="cfmX">' + esc(o.text || '') + '</p>' +
      (o.word ? '<label class="fl"><span>Escribe ' + esc(o.word) + ' para confirmar</span><input class="txt" id="cfmW" autocomplete="off" autocapitalize="characters" spellcheck="false"></label>' : '') +
      '<div class="cfm-b"><button class="btn ghost" value="" id="cfmNo" autofocus>Cancelar</button><button class="btn danger" value="ok" id="cfmOk"' + (o.word ? ' disabled' : '') + '>' + esc(o.ok || 'Confirmar') + '</button></div></form>';
    const w = d.querySelector('#cfmW'), okB = d.querySelector('#cfmOk');
    if (w) w.addEventListener('input', () => { okB.disabled = w.value.trim().toUpperCase() !== String(o.word).toUpperCase(); });
    d.returnValue = '';
    d.addEventListener('close', () => resolve(d.returnValue === 'ok'), { once: true });
    try { d.showModal(); } catch (e) { d.setAttribute('open', ''); }
    (w || d.querySelector('#cfmNo')).focus();
  });
}
const plural = (n, a, b) => n + ' ' + (n === 1 ? a : b);
const setsTxt = it => { const n = it.sets.length, h = it.sets.filter(x => x.done).length; return plural(n, 'serie', 'series') + (h ? ' (' + plural(h, 'hecha', 'hechas') + ')' : ''); };
let toastT = null;
function hideToast() {
  const el = $('#toast');
  try { if (el.matches(':popover-open')) el.hidePopover(); } catch (e) { /* sin popover */ }
  el.hidden = true; ui.toastFn = null;
}
function toast(msg, action, fn) {
  const el = $('#toast');
  el.innerHTML = '<span>' + esc(msg) + '</span>' + (action ? '<button class="lnk inv" data-act="toast-act">' + esc(action) + '</button>' : '');
  el.hidden = false; ui.toastFn = fn || null;
  try { if (el.showPopover && !el.matches(':popover-open')) el.showPopover(); } catch (e) { /* sin popover */ }
  clearTimeout(toastT); toastT = setTimeout(hideToast, action ? 7000 : 3400);
}

/* ----- Gráficos ----- */
function drawCharts() {
  $$('.chart[data-c]').forEach(el => {
    const d = ui.charts[el.dataset.c];
    if (!d) return;
    if (d.kind === 'line') drawLine(el, d); else drawBars(el, d);
  });
}
/* ----- Temporizador: panel inferior ----- */
function dockVisible() { return S.profile.timerEnabled && (!!activeSession() || T.running || T.acc > 0); }
function renderDock() {
  const el = $('#dock');
  if (!dockVisible()) { el.innerHTML = ''; return; }
  const p = S.profile, down = T.mode === 'down', ico = svg(T.running ? 'pause' : 'play');
  if (ui.dockMin) {
    el.innerHTML = '<div class="dock min" id="dockBox" data-state="idle" data-act="dock-min"><button class="dock-expand" data-act="dock-min" aria-label="Mostrar temporizador completo"><span class="dock-time" id="dockTime">0:00</span><span class="dock-lbl" id="dockLbl"></span></button>' +
      '<button class="rbtn play" data-act="t-toggle" aria-label="Iniciar o pausar">' + ico + '</button></div>';
  } else {
    el.innerHTML = '<div class="dock" id="dockBox" data-state="idle"><div class="dock-r1"><div class="dock-read"><span class="dock-time" id="dockTime">0:00</span><span class="dock-lbl" id="dockLbl"></span></div><div class="dock-ctl">' +
      (down ? '<button class="rbtn" data-act="t-adj" data-v="-15" aria-label="Restar 15 segundos">−15</button>' : '') +
      '<button class="rbtn play" data-act="t-toggle" aria-label="Iniciar o pausar">' + ico + '</button>' +
      (down ? '<button class="rbtn" data-act="t-adj" data-v="15" aria-label="Sumar 15 segundos">+15</button>' : '') +
      '<button class="rbtn" data-act="t-reset" aria-label="Reiniciar">' + svg('reset') + '</button></div></div>' +
      '<div class="dock-r2"><div class="seg" role="group" aria-label="Modo"><button data-act="t-mode" data-v="down" aria-pressed="' + down + '">Temporizador</button><button data-act="t-mode" data-v="up" aria-pressed="' + !down + '">Cronómetro</button></div>' +
      '<label class="chk dock-auto"><input type="checkbox" id="autoTimer" data-f="autoTimer"' + (p.autoTimer ? ' checked' : '') + '><span>Auto</span></label><button class="lnk inv" data-act="dock-min">Ocultar</button></div></div>';
  }
  tick();
}
function tick() {
  if (!S) return;
  const s = activeSession();
  setText($('#sessClock'), s ? fmtClock((Date.now() - s.startedAt) / 1000) : '');
  const box = $('#dockBox');
  if (!box) return;
  const el = tElapsed() / 1000;
  let txt, state, lbl;
  if (T.mode === 'up') {
    txt = fmtTime(el); state = T.running ? 'run' : (T.acc > 0 ? 'pause' : 'idle');
    lbl = T.running ? 'Cronómetro · descansando' : (T.acc > 0 ? 'Cronómetro en pausa' : 'Cronómetro');
  } else {
    const rem = T.target - el;
    if (rem > 0) {
      txt = fmtTime(Math.ceil(rem)); state = T.running ? 'run' : (T.acc > 0 ? 'pause' : 'idle');
      lbl = T.running ? 'Descanso' + (T.label ? ' · ' + T.label : '') : (T.acc > 0 ? 'En pausa' : 'Descanso listo');
    } else {
      txt = (rem < -0.5 ? '+' : '') + fmtTime(rem < -0.5 ? Math.ceil(-rem) : 0); state = 'done'; lbl = '¡A la barra!';
      if (T.running && !T.fired) { T.fired = true; alarm(); }
    }
  }
  setText($('#dockTime'), txt); setText($('#dockLbl'), lbl);
  if (box.dataset.state !== state) box.dataset.state = state;
}
function setMode(m) {
  S.profile.timerMode = m; T.mode = m; tReset(T.target); save(); renderDock();
}
function startRest(it) {
  if (!S.profile.timerEnabled || !S.profile.autoTimer) return;
  primeAudio();
  T.label = nm(ex(it.exId));
  if (T.mode === 'up') { tReset(); tStart(); } else { tReset(it.rest > 0 ? it.rest : S.profile.rest); tStart(); }
  renderDock();
}

/* ----- Sesión: acciones ----- */
function recalcPct(exId) {
  const s = activeSession(), e = ex(exId);
  if (!s) return;
  s.items.forEach(it => { if (it.exId === exId) it.sets.forEach(x => { if (e.max > 0 && x.kg > 0) x.pct = Math.round(x.kg / e.max * 1000) / 10; }); });
}
/* 4.23.0: encuesta de bienestar obligatoria; 4.23.1: una vez al día, antes de la primera sesión (si ya la respondió hoy, la sesión
   empieza directo). `go` inicia la sesión y devuelve la sesión creada (o null). */
function wellnessToday() { const d = ymd(new Date()); return (S.wellness || []).some(x => x && x.date === d); }
function askWellness(go) {
  if (!window.HalterWellness) { go(); return; }   // sin el módulo (no debería pasar): no se bloquea el entrenamiento
  if (wellnessToday()) {   // ya respondió hoy: la sesión empieza directo; si la de hoy había quedado «descartada», ya entrenó
    const s = go(), d = ymd(new Date()), w = s && (S.wellness || []).find(x => x && x.date === d && x.disc);
    if (w) { delete w.disc; save(true); }
    return;
  }
  openSheet('wb', { ans: {}, obs: '', consent: false, needConsent: !S.profile.wbConsent, go: go });
}
function wellnessGo() {
  const sh = ui.sheet, W = window.HalterWellness;
  if (!sh || sh.kind !== 'wb' || !W || !W.ready(sh)) return;
  const go = sh.go, ans = Object.assign({}, sh.ans), obs = sh.obs, consent = sh.needConsent;
  closeSheet();
  const s = go();
  if (!s) return;
  if (consent) S.profile.wbConsent = ymd(new Date());
  if (!Array.isArray(S.wellness)) S.wellness = [];
  if (wellnessToday()) { save(true); return; }   // llegó la de hoy desde otro dispositivo mientras respondía
  S.wellness.push(W.pure.make(ans, obs, uid(), Date.now(), s.date || ymd(new Date()), s.id));
  save(true);
}
function markWellnessDiscarded(sid) {
  const w = (S.wellness || []).find(x => x.sid === sid);
  if (w) w.disc = true;
}
function startSession(dayIdx) {
  if (S.demo) { openSheet('demo'); return; }
  if (activeSession()) return;
  askWellness(() => startSessionNow(dayIdx));
}
function startSessionNow(dayIdx) {
  if (!S || activeSession()) return null;
  const s = newSession(dayIdx);
  S.sessions.push(s);
  T.mode = S.profile.timerMode; T.label = '';
  tReset(s.items[0] && s.items[0].rest ? s.items[0].rest : S.profile.rest);
  save(true); ui.tab = 'hoy'; render(); window.scrollTo(0, 0);
  return s;
}
/* Sesión armada desde fuera (la semana asignada). build(S) devuelve la sesión, y puede agregar ejercicios a S.
   4.23.0: primero la encuesta de bienestar; devuelve true si la encuesta quedó abierta (la sesión empieza al responderla). */
function startPlanned(build) {
  if (!S) return false;
  if (S.demo) { openSheet('demo'); return false; }
  if (activeSession()) { toast('Ya tienes una sesión en curso. Termínala o descártala antes de iniciar otra.'); ui.tab = 'hoy'; render(); return false; }
  askWellness(() => startPlannedNow(build));
  return true;
}
function startPlannedNow(build) {
  if (!S || activeSession()) return null;
  const s = build(S); if (!s) return null;
  stampPlanned(s);
  S.sessions.push(s);
  T.mode = S.profile.timerMode; T.label = '';
  tReset(s.items[0] && s.items[0].rest ? s.items[0].rest : S.profile.rest);
  save(true); ui.tab = 'hoy'; render(); window.scrollTo(0, 0);
  return s;
}
function toggleDone(i, j) {
  const s = activeSession(), it = s.items[i], st = it.sets[j], e = ex(it.exId);
  if (!st.done) {
    const m = measOf(e);
    if (!setReady(st, m)) { toast(m === 'time' || m === 'kgt' ? 'Anota el tiempo antes de marcar la serie.' : m === 'reps' ? 'Anota las repeticiones antes de marcar la serie.' : 'Anota el peso y las repeticiones antes de marcar la serie.'); return; }
  }
  st.done = !st.done; st.doneAt = st.done ? Date.now() : null;
  const row = $('.set[data-i="' + i + '"][data-j="' + j + '"]');
  if (row) {
    row.classList.toggle('is-done', st.done);
    row.querySelector('.tick').setAttribute('aria-pressed', String(st.done));
  }
  updateTotals(); save();
  if (!st.done) return;
  startRest(it);
  const r = parseReps(st.reps);
  if (e.max > 0 && r.total === 1 && !r.complex && st.kg > e.max) {
    const prev = { max: e.max, date: e.maxDate };
    e.max = st.kg; e.maxDate = ymd(new Date()); recalcPct(e.id); save(); render();
    toast('Nuevo máximo de ' + nm(e) + ': ' + fmtNum(st.kg, 1) + ' kg', 'Deshacer', () => { e.max = prev.max; e.maxDate = prev.date; recalcPct(e.id); save(); render(); });
  }
}
function logBw(kg) {
  if (!(kg > 0)) return;
  const today = ymd(new Date());
  S.profile.bwLog = (Array.isArray(S.profile.bwLog) ? S.profile.bwLog : []).filter(x => x.d !== today);
  S.profile.bwLog.push({ d: today, kg: kg });
  S.profile.bwLog.sort((a, b) => a.d < b.d ? -1 : 1);
  if (S.profile.bwLog.length > 120) S.profile.bwLog = S.profile.bwLog.slice(-120);
}
function addExerciseToSession(exId) {
  const s = activeSession();
  if (!s) return;
  const e = ex(exId), prev = lastSetsFor(exId);
  const item = { exId: exId, rest: e.rest || S.profile.rest, sets: prev || [mkSet(e, '', 0)] };
  if (prev) item.sets.forEach(x => { if (e.max > 0 && x.kg > 0) x.pct = Math.round(x.kg / e.max * 1000) / 10; });
  s.items.push(item); save(); render();
}
function finishRequest() {
  const s = activeSession(), st = sessionStats(s);
  if (st.sets === 0) { openSheet('finish', { empty: true }); return; }
  if (st.pending > 0) { openSheet('finish', { pending: st.pending }); return; }
  finalize('drop');
}
function finalize(mode) {
  const s = activeSession();
  if (!s) return;
  if (mode === 'mark') s.items.forEach(it => it.sets.forEach(x => { if (!x.done && setReady(x, measOf(ex(it.exId)))) { x.done = true; x.doneAt = Date.now(); } }));
  s.items.forEach(it => { it.sets = it.sets.filter(x => x.done); });
  const skip = s.items.filter(it => !it.sets.length && it.p > 0).map(it => ({ exId: it.exId, p: it.p }));
  if (skip.length) s.skip = skip;
  s.items = s.items.filter(it => it.sets.length);
  const prior = endedSessions(), records = [], recData = [];
  s.items.forEach(it => {
    const e = ex(it.exId), best = Math.max(0, ...it.sets.map(setE1rm)), pb = bestSetE1rm(prior, it.exId);
    const single = Math.max(0, ...it.sets.filter(x => { const r = parseReps(x.reps); return r.total === 1 && !r.complex && !x.miss; }).map(x => x.kg)), ps = topSingle(prior, it.exId);
    if (single > 0 && ps > 0 && single > ps) { records.push(nm(e) + ': ' + fmtNum(single, 1) + ' kg a 1 repetición (antes ' + fmtNum(ps, 1) + ')'); recData.push({ exId: it.exId, kind: 'single', kg: single, before: ps, date: s.date, set: null }); }
    else if (best > 0 && pb > 0 && best > pb + 0.4) {
      const bs = it.sets.reduce((a, x) => setE1rm(x) > setE1rm(a || {}) ? x : a, null);
      records.push(nm(e) + ': 1RM estimado ' + fmtNum(best, 1) + ' kg (antes ' + fmtNum(pb, 1) + ')'); recData.push({ exId: it.exId, kind: 'e1rm', kg: best, before: pb, date: s.date, set: bs ? { kg: parseNum(bs.kg), reps: String(bs.reps) } : null });
    }
  });
  s.endedAt = Date.now();
  const stt = sessionStats(s), ps = periodStats([s], s.date, ymd(addDays(parseYmd(s.date), 1)));
  tPause(); tReset(); save(true); syncWake();
  if (APP.onFinish) { try { APP.onFinish(s); } catch (e) { /* no debe frenar el cierre de la sesión */ } }
  openSheet('summary', { sum: { name: s.name, dur: (s.endedAt - s.startedAt) / 1000, sets: stt.sets, ton: stt.ton, records: records, recData: recData, plan: ps.planSets, done: ps.planDone, intAvg: ps.intAvg, min: sessionDurMin(s), rpe: sessionRpe(s), load: sessionLoad(s) } });
  render();
}
function discardActive() {
  const s = activeSession();
  if (!s) return;
  markWellnessDiscarded(s.id);   // la encuesta se conserva (la ve el entrenador)
  S.sessions = S.sessions.filter(x => x.id !== s.id);
  tPause(); tReset(); save(true); closeSheet(); render(); syncWake();
}
function clearDemo() {
  S = freshState(); tReset(S.profile.rest); T.mode = S.profile.timerMode; ui.calc = null; ui.progEx = null; ui.tab = 'max'; ui.platesKg = 0;
  save(true); closeSheet(); render(); window.scrollTo(0, 0);
  toast('Listo. Empieza cargando tus máximos.');
}

/* ----- Respaldo y exportación ----- */
function csvCell(v) { const s = String(v == null ? '' : v); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
function csvHistory() {
  const num = v => (v == null || v === '') ? '' : String(v).replace('.', ',');
  const rows = [['fecha', 'sesion', 'ejercicio', 'serie', 'kg', 'repeticiones', 'pct_1rm', 'rpe', 'hecha', 'fallada', 'duracion_min', 'rpe_sesion', 'carga_sesion', 'segundos']];
  endedSessions().sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.startedAt - b.startedAt).forEach(s => s.items.forEach(it => it.sets.forEach((st, j) => rows.push([s.date, s.name, ex(it.exId).name, j + 1, num(st.kg), st.reps, num(st.pct), num(st.rpe), st.done ? 'sí' : 'no', st.miss ? 'sí' : 'no', sessionDurMin(s) || '', num(sessionRpe(s) ? Math.round(sessionRpe(s) * 10) / 10 : ''), sessionLoad(s) || '', st.secs || '']))));
  return '﻿' + rows.map(r => r.map(csvCell).join(';')).join('\r\n');
}
async function saveFile(name, data) {
  try {
    const blob = new Blob([data], { type: /\.csv$/.test(name) ? 'text/csv;charset=utf-8' : 'application/json' });
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = name; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast('Archivo descargado.'); return;
  } catch (e) { /* si el navegador no permite descargar, se muestra el texto para copiar */ }
  openSheet('backup', { name: name, text: data });
}
function tryImport(text) {
  let o = null;
  try { o = JSON.parse(text); } catch (e) { o = null; }
  if (!o || o.v !== 1 || !Array.isArray(o.sessions) || !Array.isArray(o.exercises) || !o.plan || !Array.isArray(o.plan.days)) { toast('Ese archivo no es un respaldo válido de la app.'); return; }
  ui.pendingImport = o; ui.sheet.imp = o.sessions.length; renderSheet();
}

/* ----- Hojas (diálogo inferior) ----- */
function openSheet(kind, data) {
  ui.sheet = Object.assign({ kind: kind }, data || {});
  renderSheet();
  const d = $('#dlg');
  if (!d.open) { try { d.showModal(); } catch (e) { d.setAttribute('open', ''); } }
}
function closeSheet() { const d = $('#dlg'); ui.sheet = null; if (d.open) d.close(); }

/* ===== 4.21.0: compartir una marca como imagen (historia o publicación), hecha en el teléfono ===== */
function shareRec(r) { return { exName: nm(ex(r.exId)), kind: r.kind, kg: r.kg, before: r.before, date: r.date, set: r.set || null }; }
function openShare(r) { openSheet('share', { rec: shareRec(r), fmt: (ui.shareFmt || 'story'), showName: false }); refreshShare(); }
function shareSheetHTML(sh) {
  const name = String((S.profile && S.profile.name) || '').trim(), r = sh.rec;
  return '<div class="rangebar" role="group" aria-label="Formato">' + Object.keys(FORMATS).map(k => '<button class="pill" data-act="share-fmt" data-v="' + k + '" aria-pressed="' + (sh.fmt === k) + '">' + FORMATS[k].label + '</button>').join('') + '</div>' +
    (name ? '<div class="rangebar"><button class="pill" data-act="share-name" aria-pressed="' + !!sh.showName + '">Mostrar mi nombre (' + esc(name) + ')</button></div>' : '') +
    '<div class="share-pv ' + esc(sh.fmt) + '"><img id="shareImg" alt="Vista previa: nueva marca personal, ' + esc(r.exName) + ' ' + esc(fmtNum(r.kg, 1)) + ' kg"></div>' +
    '<p class="muted small">La imagen se arma en tu teléfono. Solo muestra el ejercicio, los kilos, la mejora y la fecha' + (name ? '; tu nombre, solo si lo eliges' : '') + '. Nunca tu peso corporal.</p>' +
    '<div class="stack"><button class="btn" data-act="share-go">' + svg('share') + ' Compartir</button><button class="btn ghost" data-act="share-dl">Descargar imagen</button></div>';
}
let shareUrl = null, shareSeq = 0;
async function refreshShare() {
  const sh = ui.sheet; if (!sh || sh.kind !== 'share') return;
  const seq = ++shareSeq, cv = document.createElement('canvas');
  try {
    await drawRecord(cv, sh.rec, { fmt: sh.fmt, name: sh.showName ? (S.profile && S.profile.name) : '' });
    const b = await toBlob(cv); if (seq !== shareSeq || !ui.sheet || ui.sheet.kind !== 'share') return;
    if (shareUrl) URL.revokeObjectURL(shareUrl);
    shareUrl = URL.createObjectURL(b); ui.shareBlob = b;
    const im = document.getElementById('shareImg'); if (im) im.src = shareUrl;
  } catch (e) { toast('No se pudo armar la imagen en este navegador.'); }
}
const shareFile = () => new File([ui.shareBlob], 'marca-wl-' + (ui.sheet.rec.date || '') + '.png', { type: 'image/png' });
function shareDownload() {
  if (!ui.shareBlob || !shareUrl) return;
  const a = document.createElement('a'); a.href = shareUrl; a.download = shareFile().name; document.body.appendChild(a); a.click(); a.remove();
  toast('Imagen descargada.');
}
async function shareGo() {
  if (!ui.shareBlob) { toast('La imagen aún se está armando.'); return; }
  const f = shareFile(), data = { files: [f], text: shareText(ui.sheet.rec) };
  if (navigator.canShare && navigator.canShare({ files: [f] }) && navigator.share) {
    try { await navigator.share(data); } catch (e) { if (e && e.name !== 'AbortError') shareDownload(); }
  } else shareDownload();   // en el computador (o sin «compartir archivos»): se descarga
}
function pickList(q) {
  q = q.trim().toLowerCase();
  let h = '';
  for (const c of CATS) {
    const list = S.exercises.filter(e => e.cat === c[0] && (!q || (e.name + ' ' + (e.en || EN_NAMES[e.id] || '')).toLowerCase().indexOf(q) >= 0));
    if (!list.length) continue;
    h += '<p class="eyebrow">' + c[1] + '</p><div class="plist">' + list.map(e => '<button class="pick" data-act="pick" data-ex="' + esc(e.id) + '"><span>' + esc(nm(e)) + nmSub(e) + descHTML(e) + '</span><small' + (e.max > 0 ? '' : ' class="nomax"') + '>' + (e.max > 0 ? fmtNum(e.max, 1) + ' kg' : 'sin máximo') + '</small></button>').join('') + '</div>';
  }
  return h || emptyHTML('close', 'Sin coincidencias', 'Revisa la búsqueda o crea el ejercicio desde «Más».');
}
function settingsHTML() {
  const p = S.profile, ui2 = ui.sheet;
  const chk = (k, l) => '<label class="chk"><input type="checkbox" data-f="set" data-k="' + k + '"' + (p[k] ? ' checked' : '') + '><span>' + l + '</span></label>';
  const sel = (k, vals, fmt, id) => '<select class="sel tall" id="' + id + '" data-f="set" data-k="' + k + '" data-num="1">' + vals.map(v => '<option value="' + v + '"' + (p[k] === v ? ' selected' : '') + '>' + fmt(v) + '</option>').join('') + '</select>';
  let h = '<div class="form">' + (APP.accountHTML ? APP.accountHTML() : '') + '<p class="eyebrow">Perfil</p><label class="lab" for="sName">Nombre</label><input class="txt" id="sName" data-f="set" data-k="name" maxlength="40" value="' + esc(p.name) + '" placeholder="Tu nombre">' +
    '<div class="row2"><label class="fl"><span>Peso corporal (kg)</span><input class="num" id="sBw" data-f="set" data-k="bw" data-num="1" inputmode="decimal" value="' + (p.bw > 0 ? fmtNum(p.bw, 1) : '') + '" placeholder="—"></label><label class="fl"><span>Barra</span>' + sel('bar', [20, 15, 10, 5], v => v + ' kg', 'sBar') + '</label></div>' +
    '<div class="row2"><label class="fl"><span>Sexo</span><select class="sel tall" id="sSex" data-f="set" data-k="sex">' + [['', '—'], ['F', 'Femenino'], ['M', 'Masculino']].filter(o => o[0] || !p.sex).map(o => '<option value="' + o[0] + '"' + (p.sex === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select></label>' +
    '<label class="fl"><span>Categoría de peso</span><select class="sel tall" id="sCat" data-f="set" data-k="cat"' + (p.sex ? '' : ' disabled') + '><option value="">Automática' + (categoryOf(p.sex, p.bw) ? ' · ' + catText(categoryOf(p.sex, p.bw)) : '') + '</option>' + catOptions(p.sex).map(c => '<option value="' + c + '"' + (p.cat === c ? ' selected' : '') + '>' + catText(c) + '</option>').join('') + '</select></label></div>' +
    '<p class="muted">' + (APP.more && APP.more().coach ? 'Solo para tus indicadores personales (por ejemplo, si compites en torneos externos). No entra en las comparaciones del equipo.' : 'Tu entrenador usa tu sexo, tu peso y tu categoría para comparar marcas entre atletas de la misma categoría. Solo lo ven tú y tu entrenador.') + '</p>' +
    '<p class="eyebrow">Cargas</p><div class="row2"><label class="fl"><span>Redondeo de pesos</span>' + sel('rounding', [0.5, 1, 2.5, 5], v => fmtNum(v, 1) + ' kg', 'sRound') + '</label>' +
    '<label class="fl"><span>Descanso predeterminado</span>' + restSelect(p.rest, 'id="sRest" data-f="set" data-k="rest" data-num="1"').replace('class="sel"', 'class="sel tall"') + '</label></div>' +
    '<p class="eyebrow">Temporizador</p><div class="checks">' + chk('timerEnabled', 'Mostrar temporizador y cronómetro') + chk('autoTimer', 'Iniciar solo al marcar una serie como hecha') + chk('sound', 'Sonido al terminar el descanso') + chk('vibrate', 'Vibración al terminar') + '</div>' +
    '<p class="eyebrow">Nombres de los ejercicios</p><label class="fl"><span>Idioma principal</span>' + sel('exLang', ['en', 'es'], v => v === 'en' ? 'English (principal) · Español debajo' : 'Español (principal) · English debajo', 'sLang').replace(' data-num="1"', '') + '</label>' +
    '<p class="eyebrow">Sesión</p><div class="checks">' + chk('keepAwake', 'Mantener la pantalla encendida durante la sesión') + chk('showRpe', 'Anotar esfuerzo percibido (RPE) por serie') + '</div>' +
    '<p class="eyebrow">Pantalla</p><div class="checks"><label class="chk"><input type="checkbox" id="sZoom" data-f="zoom"' + (zoomOn() ? ' checked' : '') + '><span>Permitir zoom (pellizcar para ampliar)</span></label></div>' +
    '<p class="muted">Apagado, la pantalla queda fija. Vale solo para este dispositivo. Si lo enciendes y no cambia, cierra y vuelve a abrir la app.</p>' +
    '<p class="eyebrow">Tus datos</p><p class="muted">' + (APP.cloud ? 'Se guardan en este dispositivo y se copian solos en tu cuenta, así los ves en cualquier dispositivo donde entres. ' : 'Se guardan en este dispositivo. ') + 'Descarga un respaldo de vez en cuando.</p><div class="stack">' +
    '<button class="btn ghost" data-act="export-json">Exportar respaldo (JSON)</button><button class="btn ghost" data-act="export-csv">Exportar historial (CSV para Excel)</button></div>' +
    '<label class="lab" for="impFile">Importar respaldo</label><input type="file" id="impFile" data-f="impFile" accept=".json,application/json" class="file">' +
    '<textarea class="txt area" id="impText" rows="2" aria-label="Contenido del respaldo para importar" placeholder="…o pega aquí el contenido del respaldo"></textarea><div class="row-end"><button class="btn ghost sm" data-act="import-run">Importar texto</button></div>';
  if (ui2.imp != null) h += '<div class="note warn"><b>Se reemplazarán tus datos actuales' + (APP.cloud ? ' (también en la nube)' : '') + '</b> por un respaldo con ' + ui2.imp + ' sesiones.<div class="actions"><button class="btn sm" data-act="import-confirm">Reemplazar</button><button class="btn ghost sm" data-act="import-cancel">Cancelar</button></div></div>';
  if (APP.cloud && window.HalterReads) {
    const rd = window.HalterReads.report();
    h += '<p class="eyebrow">Uso de la nube</p><p class="muted" role="status">Lecturas de hoy en este dispositivo: <b>' + fmtNum(rd.total, 0) + '</b> de 50.000 (' + fmtNum(rd.pctOfQuota, 1) + ' %). El conteo empieza de cero a medianoche, hora del Pacífico, igual que la cuota de Firebase; la cuota es de toda la app, no de este dispositivo.</p>';
  }
  if (window.HalterUpdate) h += window.HalterUpdate.card();
  h += '<div class="row-end"><button class="btn ghost sm" data-act="report-open">Reportar un problema</button></div>';
  h += '<div class="row-end"><button class="lnk danger" data-act="wipe">' + confirmLabel('wipe', APP.cloud ? 'Borrar todos mis datos (también en la nube)' : 'Borrar todos mis datos', 'Confirmar: borrar todo') + '</button></div>' + (window.HalterUpdate ? window.HalterUpdate.footer() : '') + '</div>';
  return h;
}
function maxSheetHTML(exId) {
  const e = ex(exId);
  return '<p class="muted">Tu mejor levantamiento a una repetición. Los % se calculan sobre este número.</p><label class="lab" for="mxKg">Máximo (kg)</label><input class="num wide" id="mxKg" inputmode="decimal" autocomplete="off" value="' + (e.max > 0 ? fmtNum(e.max, 2) : '') + '" placeholder="0">' +
    '<div class="row2"><label class="fl"><span>Meta (kg)</span><input class="num" id="mxGoal" inputmode="decimal" autocomplete="off" placeholder="opcional" value="' + (e.goal > 0 ? fmtNum(e.goal, 2) : '') + '"></label>' +
    '<label class="fl"><span>Fecha de la meta</span><input class="txt" id="mxGoalDate" type="date" value="' + esc(e.goalDate || '') + '"></label></div>' +
    '<div class="calc-mini"><p class="eyebrow">O calcúlalo desde una serie</p><div class="row2"><input class="num" id="mxW" data-f="mxW" inputmode="decimal" placeholder="kg" aria-label="Peso de la serie"><input class="num" id="mxR" data-f="mxR" inputmode="numeric" placeholder="reps" aria-label="Repeticiones de la serie"></div>' +
    '<p id="mxEst" class="muted" aria-live="polite">Escribe peso y repeticiones.</p><button class="btn ghost sm" id="mxUse" data-act="mx-use" disabled>Usar este valor</button></div>' +
    '<div class="actions"><button class="btn" data-act="mx-save" data-ex="' + esc(e.id) + '">Guardar</button><button class="lnk" data-act="ex-edit" data-ex="' + esc(e.id) + '">Editar ejercicio</button></div>';
}
/* Campo «Enlace de video» del formulario de ejercicio: muestra el propio o el precargado; vacío = sin video. */
function videoFieldHTML(e, id) {
  const own = typeof e.video === 'string', def = id ? defaultVideo(id) : null, val = own ? e.video : (def ? def.url : ''), v = id ? videoOf(e) : null;
  return '<label class="lab" for="exVideo">Enlace de video (opcional)</label><input class="txt" id="exVideo" type="url" inputmode="url" maxlength="300" value="' + esc(val) + '" placeholder="https://…" autocomplete="off" spellcheck="false">' +
    '<p class="muted">' + (def && !own ? 'Precargado desde la biblioteca de Catalyst Athletics' + (def.approx ? ' (técnica aproximada: no es la variante exacta del entrenamiento)' : '') + '. ' : '') +
    'Pega cualquier enlace https (Catalyst, YouTube, un video propio); bórralo para quitar el video. Se abre fuera de la app.</p>' + (v ? '<p>' + videoHTML(e) + '</p>' : '');
}
function exSheetHTML(id) {
  const e = id ? ex(id) : { name: '', cat: 'acc', rest: S.profile.rest, builtin: false };
  const used = id && (S.sessions.some(s => s.items.some(i => i.exId === id)) || S.plan.days.some(d => d.items.some(i => i.exId === id)));
  return '<div class="form"><label class="lab" for="exName">Nombre</label><input class="txt" id="exName" maxlength="40" value="' + esc(e.name) + '" placeholder="Ej. Arranque colgado">' + (id ? '' : '<p class="muted">Para un complex, ponle nombre (ej. «Cargada + jerk») y elige la categoría Complejos. En cada serie escribes las reps así: 1+2.</p>') +
    '<div class="row2"><label class="fl"><span>Categoría</span><select class="sel tall" id="exCat">' + CATS.map(c => '<option value="' + c[0] + '"' + (e.cat === c[0] ? ' selected' : '') + '>' + c[1] + '</option>').join('') + '</select></label>' +
    '<label class="fl"><span>Descanso habitual</span>' + restSelect(e.rest, 'id="exRest"').replace('class="sel"', 'class="sel tall"') + '</label></div>' +
    '<label class="fl"><span>Se mide en</span><select class="sel tall" id="exMeas">' + MEAS.map(c => '<option value="' + c[0] + '"' + (measOf(e) === c[0] ? ' selected' : '') + '>' + c[1] + '</option>').join('') + '</select></label>' +
    '<p class="muted">Movilidad y peso corporal no llevan kilos: anotas solo repeticiones o tiempo. Si es de tiempo, el valor planificado se entiende en segundos.</p>' +
    '<label class="lab" for="exDesc">Descripción breve (opcional)</label><input class="txt" id="exDesc" maxlength="140" value="' + esc(e.desc || '') + '" placeholder="Ej. Desde sobre la rodilla, sin rebote" autocomplete="off">' +
    '<p class="muted">Se ve en la sesión y al elegir el ejercicio. Si lo usas en una rutina, tu atleta también la ve.</p>' +
    videoFieldHTML(e, id) +
    '<div class="actions"><button class="btn" data-act="ex-save" data-ex="' + (id || '') + '">Guardar</button>' + (id && !e.builtin && !used ? '<button class="btn ghost" data-act="ex-del" data-ex="' + id + '">Eliminar</button>' : '') + '</div>' +
    (id && used && !e.builtin ? '<p class="muted">No se puede eliminar porque ya tiene registros o está en tu plan.</p>' : '') + '</div>';
}
function summaryHTML(d) {
  let h = '<div class="done-hero"><span class="done-ic">' + svg('check') + '</span><p>¡Buen trabajo! Tu sesión quedó guardada.</p></div><div class="stats"><div><b>' + fmtDur(d.dur) + '</b><span>duración</span></div><div><b>' + d.sets + '</b><span>series</span></div><div><b>' + fmtNum(d.ton, 0) + '</b><span>kg de tonelaje</span></div></div>';
  const extra = [];
  if (d.load > 0) extra.push('Carga de sesión: <b>' + fmtNum(d.load, 0) + ' UA</b> (' + d.min + ' min × RPE ' + fmtNum(d.rpe, 1) + ')');
  else if (d.min > 0) extra.push('Para calcular la carga de la sesión falta el RPE: anótalo por serie o en «Carga de la sesión».');
  if (d.intAvg > 0) extra.push('Intensidad media: <b>' + fmtNum(d.intAvg, 0) + ' %</b> del máximo');
  if (d.plan > 0) extra.push('Cumplimiento: <b>' + fmtNum(d.done / d.plan * 100, 0) + ' %</b> (' + d.done + ' de ' + d.plan + ' series planificadas)');
  if (extra.length) h += '<ul class="recs">' + extra.map(x => '<li>' + x + '</li>').join('') + '</ul>';
  h += d.records.length ? '<p class="eyebrow">Marcas de hoy</p><ul class="recs prs">' + d.records.map((r, i) => '<li>' + svg('trophy') + '<span>' + esc(r) + '</span>' + (d.recData && d.recData[i] ? '<button class="icon-btn rec-sh" data-act="rec-share-today" data-i="' + i + '" aria-label="Compartir esta marca">' + svg('share') + '</button>' : '') + '</li>').join('') + '</ul>' : '<p class="muted">Sin marcas nuevas hoy. La constancia también suma.</p>';
  return h + '<div class="actions"><button class="btn" data-act="sheet-close">Listo</button><button class="lnk" data-act="to-prog">Ver progreso</button></div>';
}
function renderSheet() {
  const d = $('#dlg'), sh = ui.sheet;
  if (!sh) return;
  let title = '', body = '';
  switch (sh.kind) {
    case 'settings': title = 'Ajustes'; body = settingsHTML(); break;
    case 'report': title = 'Reportar un problema'; body = '<p class="muted">Cuéntanos qué pasó. Se arma un texto con la versión, el tipo de teléfono y los últimos errores (sin tus datos de entrenamiento). Cópialo o compártelo con quien administra la app.</p><label class="lab" for="rpNote">Qué pasó</label><textarea class="txt area" id="rpNote" data-f="rpnote" rows="3" maxlength="500" placeholder="Ej.: al marcar una serie la pantalla quedó en blanco">' + esc(sh.note || '') + '</textarea><label class="lab" for="rpText">Texto del reporte</label><textarea class="txt area" id="rpText" rows="8" readonly>' + esc(problemReport(sh.note)) + '</textarea><div class="stack"><button class="btn" data-act="report-copy">Copiar reporte</button>' + (navigator.share ? '<button class="btn ghost" data-act="report-share">Compartir</button>' : '') + '</div>'; break;
    case 'wb': title = 'Antes de entrenar'; body = window.HalterWellness ? window.HalterWellness.sheetHTML(sh) : ''; break;
    case 'privacy': title = 'Aviso de privacidad'; body = window.HalterPrivacy ? window.HalterPrivacy.html(true) : ''; break;
    case 'pick': title = 'Elegir ejercicio'; body = '<input class="txt" id="pickQ" data-f="pickQ" type="search" placeholder="Buscar ejercicio" autocomplete="off" aria-label="Buscar ejercicio"><div id="pickList">' + pickList(sh.q || '') + '</div><div class="row-end"><button class="btn ghost sm" data-act="ex-new">+ Crear ejercicio</button></div>'; break;
    case 'ex': title = sh.id ? 'Editar ejercicio' : 'Nuevo ejercicio'; body = exSheetHTML(sh.id); break;
    case 'max': title = 'Máximo · ' + nm(ex(sh.exId)); body = maxSheetHTML(sh.exId); break;
    case 'plates': title = 'Discos'; body = platesBlock('s', sh.kg, sh.bar); break;
    case 'finish': title = 'Terminar sesión'; body = sh.empty ? '<p>No marcaste ninguna serie como hecha.</p><div class="actions"><button class="btn" data-act="discard">Descartar sesión</button><button class="btn ghost" data-act="sheet-close">Volver</button></div>' : '<p>Tienes <b>' + sh.pending + '</b> ' + (sh.pending === 1 ? 'serie sin marcar' : 'series sin marcar') + '.</p><div class="stack"><button class="btn" data-act="fin-mark">Marcarlas como hechas y terminar</button><button class="btn ghost" data-act="fin-drop">Descartarlas y terminar</button><button class="btn ghost" data-act="sheet-close">Volver a la sesión</button></div>'; break;
    case 'summary': title = 'Sesión terminada'; body = summaryHTML(sh.sum); break;
    case 'share': title = 'Compartir marca'; body = shareSheetHTML(sh); break;
    case 'sex': title = 'Indica tu sexo'; body = '<p>Se usa para ubicarte en tu categoría de peso y comparar tus marcas con las de atletas de tu misma categoría. Solo lo ven tú y tu entrenador. Puedes cambiarlo después en Ajustes.</p><div class="stack"><button class="btn" data-act="set-sex" data-v="F">Femenino</button><button class="btn" data-act="set-sex" data-v="M">Masculino</button></div>'; break;
    case 'demo': title = 'Datos de ejemplo'; body = '<p>Estás viendo una cuenta de ejemplo. Para no mezclar tus marcas con las del ejemplo, empieza primero con tus datos.</p><div class="stack"><button class="btn" data-act="demo-clear">Empezar con mis datos</button><button class="btn ghost" data-act="sheet-close">Seguir mirando el ejemplo</button></div>'; break;
    case 'backup': title = 'Copia tu archivo'; body = '<p class="muted">Tu navegador no permite descargar desde aquí. Copia este texto y guárdalo en un archivo llamado <b>' + esc(sh.name) + '</b>.</p><textarea class="txt area" id="bkText" rows="8" readonly>' + esc(sh.text) + '</textarea><div class="actions"><button class="btn" data-act="copy-text">Copiar</button></div>'; break;
  }
  d.innerHTML = '<div class="sheet-h"><h2>' + esc(title) + '</h2>' + (sh.kind === 'sex' ? '' : '<button class="icon-btn" data-act="sheet-close" aria-label="Cerrar">' + svg('close') + '</button>') + '</div><div class="sheet-b">' + body + '</div>';
}

/* ----- Campos ----- */
function setField(t) {
  const row = t.closest('.set'), i = +row.dataset.i, j = +row.dataset.j, s = activeSession();
  if (!s) return;
  const it = s.items[i], st = it.sets[j], e = ex(it.exId), f = t.dataset.f;
  const kgEl = row.querySelector('[data-f="kg"]'), pctEl = row.querySelector('[data-f="pct"]');
  if (f === 'kg') {
    const v = parseNum(t.value); st.kg = isNaN(v) || v < 0 ? 0 : v;
    if (e.max > 0 && st.kg > 0) { st.pct = Math.round(st.kg / e.max * 1000) / 10; pctEl.value = fmtNum(st.pct, 1); }
    else if (!(st.kg > 0)) { st.pct = 0; pctEl.value = ''; }
  } else if (f === 'pct') {
    const v = parseNum(t.value); st.pct = isNaN(v) || v < 0 ? 0 : v;
    if (e.max > 0 && st.pct > 0) { st.kg = roundTo(e.max * st.pct / 100, S.profile.rounding); kgEl.value = fmtNum(st.kg, 2); }
  } else if (f === 'reps') {
    const c = t.value.replace(/[^\d+]/g, ''); if (c !== t.value) t.value = c; st.reps = c;
  } else if (f === 'secs') {
    const c = t.value.replace(/[^\d:]/g, ''); if (c !== t.value) t.value = c; st.secs = parseSecs(c) || 0;
  } else if (f === 'rpe') { const v = parseNum(t.value); st.rpe = isNaN(v) ? null : v; }
  if (row.querySelector('.pl')) setDot(row.querySelector('.pl'), zoneOf(st.pct));
  updateTotals(); save();
}
function onSetting(t) {
  const k = t.dataset.k;
  let v;
  if (t.type === 'checkbox') v = t.checked;
  else if (t.dataset.num) { v = parseNum(t.value); if (isNaN(v)) v = 0; }
  else v = t.value;
  S.profile[k] = v;
  if (k === 'sex') S.profile.cat = '';
  if (k === 'bw') logBw(v);
  save();
  if (k === 'timerEnabled') { if (!v) tPause(); renderDock(); }
  if (k === 'showRpe' || k === 'rounding' || k === 'bar' || k === 'exLang' || k === 'sex' || k === 'cat') refresh();
}
function onField(t) {
  const f = t.dataset.f, s = activeSession();
  switch (f) {
    case 'kg': case 'reps': case 'secs': case 'pct': case 'rpe': setField(t); break;
    case 'rest': if (s) { s.items[+t.closest('.exc').dataset.i].rest = parseNum(t.value); save(); } break;
    case 'notes': if (s) { s.notes = t.value; save(); } break;
    case 'srpe': if (s) { const v = parseInt(t.value, 10); if (v >= 1 && v <= 10) s.srpe = v; else delete s.srpe; save(); } break;
    case 'durMin': if (s) { const v = parseInt(t.value, 10); if (v >= 1 && v <= 600) s.durMin = v; else delete s.durMin; save(); } break;
    case 'bwq': break;
    case 'wb': if (ui.sheet && ui.sheet.kind === 'wb' && t.checked) { const v = parseInt(t.value, 10); if (v >= 1 && v <= 5) ui.sheet.ans[t.dataset.k] = v; if (window.HalterWellness) window.HalterWellness.refreshSheet(ui.sheet); } break;
    case 'wbobs': if (ui.sheet && ui.sheet.kind === 'wb') ui.sheet.obs = t.value; break;
    case 'wbok': if (ui.sheet && ui.sheet.kind === 'wb') { ui.sheet.consent = t.checked; if (window.HalterWellness) window.HalterWellness.refreshSheet(ui.sheet); } break;
    case 'rpnote': { if (ui.sheet && ui.sheet.kind === 'report') { ui.sheet.note = t.value; const r = $('#rpText'); if (r) r.value = problemReport(t.value); } break; }
    case 'zoom': lsSet(ZOOM_KEY, t.checked ? '1' : '0'); applyZoom(); toast(t.checked ? 'Zoom permitido en este dispositivo.' : 'Pantalla fija otra vez.'); break;
    case 'inote': if (s) { const it = s.items[+t.closest('.exc').dataset.i]; if (it) { it.note = t.value.slice(0, 200); save(); } } break;
    case 'dname': { const c = t.closest('.day'); if (c.dataset.rt) { RT.days[+c.dataset.d].name = t.value; if (RT.onChange) RT.onChange(); } else { S.plan.days[+c.dataset.d].name = t.value; save(); } break; }
    case 'dday': { const c = t.closest('.day'); if (c && c.dataset.rt) { const v = parseInt(t.value, 10), d = RT.days[+c.dataset.d], cur = rtDaysOf(d).filter(x => x !== v); if (t.checked && v >= 1 && v <= 7) cur.push(v); cur.sort((x, y) => x - y); d.days = cur; d.day = cur[0] || 0; if (RT.onChange) RT.onChange(); } break; }
    case 'don': { const d = S.plan.days[+t.closest('.day').dataset.d]; d.on = t.checked; save(); render(); break; }
    case 'psets': case 'preps': case 'ppct': case 'prest': case 'ppause': case 'pkg': {
      const row = t.closest('.prow'), isRt = !!t.closest('[data-rt]'), p = (isRt ? RT.days : S.plan.days)[+row.dataset.d].items[+row.dataset.k], e = ex(p.exId);
      if (f === 'psets') { const n = parseInt(t.value, 10); if (n >= 1 && n <= 30) p.sets = n; }
      else if (f === 'preps') { const c = t.value.replace(/[^\d+]/g, ''); if (c !== t.value) t.value = c; p.reps = c; }
      else if (f === 'ppct') { const v = parseNum(t.value); p.pct = isNaN(v) || v < 0 ? 0 : v; setDot(row.querySelector('.pn .pl'), zoneOf(p.pct)); }
      else if (f === 'pkg') { const v = parseNum(t.value); p.kg = isNaN(v) || v <= 0 ? 0 : Math.min(Math.round(v * 10) / 10, 600); }
      else if (f === 'ppause') { const r = Math.min(Math.max(Math.round(parseNum(t.value) || 0), 0), 10); p.pause = r; if (t.value !== '' && String(r) !== t.value.trim()) t.value = String(r); }
      else p.rest = parseNum(t.value) || 0;
      setText(document.getElementById('pv-' + row.dataset.d + '-' + row.dataset.k), planPreview(p, e, isRt)); if (isRt) { if (RT.onChange) RT.onChange(); } else save(); break;
    }
    case 'autoTimer': S.profile.autoTimer = t.checked; save(); break;
    case 'set': onSetting(t); break;
    case 'progEx': ui.progEx = t.value; render(); break;
    case 'pickQ': if (ui.sheet) { ui.sheet.q = t.value; $('#pickList').innerHTML = pickList(t.value); } break;
    case 'cKg': case 'cReps': case 'cEx': {
      if (f === 'cKg') { const v = parseNum(t.value); ui.calc.kg = isNaN(v) ? 0 : v; }
      else if (f === 'cReps') { const v = parseInt(t.value, 10); ui.calc.reps = isNaN(v) ? 0 : v; }
      else ui.calc.exId = t.value;
      $('#calcOut').innerHTML = calcOut(ui.calc.kg, ui.calc.reps); break;
    }
    case 'plKg': case 'plBar': {
      const p = t.closest('.platesblock').dataset.p, kg = parseNum($('#' + p + 'plKg').value), bar = parseNum($('#' + p + 'plBar').value);
      if (p === 't') { ui.platesKg = isNaN(kg) ? 0 : kg; ui.platesBar = bar; }
      $('#' + p + 'plOut').innerHTML = platesOut(isNaN(kg) ? 0 : kg, bar); break;
    }
    case 'mxW': case 'mxR': {
      const w = parseNum($('#mxW').value), r = parseInt($('#mxR').value, 10), out = $('#mxEst'), btn = $('#mxUse');
      if (w > 0 && r >= 1) {
        const E = e1rm(w, r); out.textContent = '≈ ' + fmtNum(E, 1) + ' kg' + (r > 10 ? ' (poco confiable con más de 10 repeticiones)' : ''); btn.disabled = false; btn.dataset.v = String(roundTo(E, S.profile.rounding));
      } else { out.textContent = 'Escribe peso y repeticiones.'; btn.disabled = true; }
      break;
    }
    case 'impFile': {
      const file = t.files && t.files[0];
      if (!file) break;
      const rd = new FileReader();
      rd.onload = () => tryImport(String(rd.result || ''));
      rd.readAsText(file); break;
    }
  }
}

/* ----- Zoom, registro de errores y «Reportar un problema» ----- */
/* Por defecto la pantalla es fija; en Ajustes cada dispositivo puede permitir el zoom (se guarda aparte del perfil, no se sincroniza). */
const ZOOM_KEY = 'halterofilia.zoom', ERR_KEY = 'halterofilia.errlog';
const VP_FIXED = 'width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover', VP_ZOOM = 'width=device-width, initial-scale=1, viewport-fit=cover';
function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* sin almacenamiento */ } }
const zoomOn = () => lsGet(ZOOM_KEY) === '1';
function applyZoom() { const m = document.querySelector('meta[name="viewport"]'); if (m) m.setAttribute('content', zoomOn() ? VP_ZOOM : VP_FIXED); }
/* Los últimos errores de la app quedan en este dispositivo (sin datos personales) para poder reportarlos. */
function logError(msg, where) {
  try {
    const list = JSON.parse(lsGet(ERR_KEY) || '[]');
    list.push({ t: new Date().toISOString(), m: String(msg || '').slice(0, 300), w: String(where || '').slice(0, 120) });
    lsSet(ERR_KEY, JSON.stringify(list.slice(-15)));
  } catch (e) { /* no debe provocar otro error */ }
}
if (typeof window.addEventListener === 'function') {
  window.addEventListener('error', e => logError(e.message, (e.filename || '').split('/').pop() + ':' + (e.lineno || 0)));
  window.addEventListener('unhandledrejection', e => logError(e.reason && e.reason.message || e.reason, 'promesa'));
}
function problemReport(note) {
  let errs = []; try { errs = JSON.parse(lsGet(ERR_KEY) || '[]'); } catch (e) { errs = []; }
  const v = window.HALTER_VERSION || {};
  const lines = ['Reporte de WL · Selección', 'Versión: ' + (v.n || '?') + ' (' + (v.date || '') + ')', 'Fecha: ' + new Date().toISOString(),
    'Pantalla: ' + window.innerWidth + '×' + window.innerHeight + ' · zoom ' + (zoomOn() ? 'permitido' : 'fijo'),
    'Conexión: ' + (navigator.onLine === false ? 'sin conexión' : 'con conexión'), 'Navegador: ' + (navigator.userAgent || '?'),
    'Sesiones guardadas: ' + (S ? S.sessions.length : '?') + ' · pestaña: ' + (ui.tab || '?'), ''];
  lines.push(note && note.trim() ? 'Qué pasó: ' + note.trim() : 'Qué pasó: (escríbelo aquí)', '');
  lines.push(errs.length ? 'Últimos errores de la app:' : 'Sin errores registrados en este dispositivo.');
  errs.slice(-10).forEach(x => lines.push('- ' + x.t + ' · ' + x.w + ' · ' + x.m));
  return lines.join('\n');
}

/* ----- Clics ----- */
/* Pantalla fija: ni pellizco ni doble toque acercan la app (iOS ignora user-scalable, por eso también se frena aquí) */
['gesturestart', 'gesturechange', 'gestureend'].forEach(n => document.addEventListener(n, e => { if (!zoomOn()) e.preventDefault(); }));
document.addEventListener('touchmove', e => { if (!zoomOn() && e.touches && e.touches.length > 1) e.preventDefault(); }, { passive: false });
document.addEventListener('click', e => {
  primeAudio();
  const t = e.target.closest('[data-act]');
  if (!t) { if (e.target === $('#dlg') && !(ui.sheet && ui.sheet.kind === 'sex')) closeSheet(); return; }
  prevConfirm = ui.confirm; ui.confirm = null;
  const a = t.dataset.act, s = activeSession();
  switch (a) {
    case 'tab': ui.tab = t.dataset.tab; render(); window.scrollTo(0, 0); break;
    case 'settings': openSheet('settings'); break;
    case 'sheet-close': closeSheet(); break;
    case 'to-prog': closeSheet(); ui.tab = 'prog'; render(); window.scrollTo(0, 0); break;
    case 'start': startSession(t.dataset.d === undefined ? null : +t.dataset.d); break;
    case 'wb-go': wellnessGo(); break;
    case 'tick': { const row = t.closest('.set'); toggleDone(+row.dataset.i, +row.dataset.j); break; }
    case 'add-set': {
      const it = s.items[+t.dataset.i], last = it.sets[it.sets.length - 1];
      it.sets.push(last ? Object.assign({ kg: last.kg, reps: last.pr ? '' : last.reps, pct: last.pct, rpe: null, done: false, doneAt: null }, last.pr ? { pr: last.pr } : {}, last.secs ? { secs: last.pr ? '' : last.secs } : {}) : mkSet(ex(it.exId), '', 0));
      save(); render(); break;
    }
    case 'rm-set': {
      const it = s.items[+t.dataset.i], last = it.sets[it.sets.length - 1];
      if (!last) break;
      const drop = () => { it.sets.pop(); save(); render(); };
      if (untouched(last)) { drop(); break; }   // una serie vacía se quita sin preguntar
      ask({ title: '¿Quitar la serie ' + it.sets.length + '?', text: 'Ya tiene datos anotados en ' + nm(ex(it.exId)) + (last.done ? ' y está marcada como hecha' : '') + '. Se borrará.', ok: 'Quitar serie' }).then(ok => { if (ok && activeSession() === s) drop(); });
      break;
    }
    case 'rm-ex': { const i = +t.dataset.i, it = s.items[i]; if (!it) break;
      ask({ title: '¿Quitar ' + nm(ex(it.exId)) + ' de la sesión?', text: (it.sets.length === 1 ? 'Se borra su ' : 'Se borran sus ') + setsTxt(it) + '.', ok: 'Quitar ejercicio' }).then(ok => { if (ok && s.items[i] === it) { s.items.splice(i, 1); save(); render(); } });
      break; }
    case 'add-ex': openSheet('pick', { cb: addExerciseToSession }); break;
    case 'plates': {
      const it = s.items[+t.dataset.i], nxt = it.sets.find(x => !x.done && x.kg > 0) || it.sets[it.sets.length - 1];
      openSheet('plates', { kg: nxt ? nxt.kg : 0, bar: S.profile.bar }); break;
    }
    case 'edit-max': openSheet('max', { exId: t.dataset.ex }); break;
    case 'set-sex': {
      const v = t.dataset.v;
      if (v !== 'F' && v !== 'M') break;
      S.profile.sex = v; S.profile.cat = ''; save(true); closeSheet(); render(); break;
    }
    case 'bw-save': {
      const v = parseNum(($('#bwq') || {}).value);
      if (!(v >= 30 && v <= 250)) { toast('Escribe tu peso en kilos (por ejemplo 81,5).'); break; }
      S.profile.bw = v; logBw(v); save(); render(); toast('Peso guardado: ' + fmtNum(v, 1) + ' kg'); break;
    }
    case 'finish': finishRequest(); break;
    case 'fin-drop': finalize('drop'); break;
    case 'fin-mark': finalize('mark'); break;
    case 'discard': discardActive(); break;
    case 'cancel-sess': {
      const n = s.items.reduce((a, it) => a + it.sets.filter(x => !untouched(x)).length, 0);
      ask({ title: '¿Descartar la sesión?', text: (n ? (n === 1 ? 'Se borra ' : 'Se borran ') + plural(n, 'serie registrada', 'series registradas') + ' en ' + plural(s.items.length, 'ejercicio', 'ejercicios') + '.' : 'Todavía no hay series registradas.') + ' No se puede deshacer.', ok: 'Descartar sesión' })
        .then(ok => { if (ok && activeSession() === s) discardActive(); });
      break; }
    case 'demo-clear': clearDemo(); break;
    case 't-toggle':
      primeAudio();
      if (T.running) tPause();
      else { if (T.mode === 'down' && T.target - tElapsed() / 1000 <= 0) tReset(T.target); tStart(); }
      renderDock(); break;
    case 't-adj': T.target = Math.max(15, T.target + (+t.dataset.v)); if (T.target - tElapsed() / 1000 > 0) T.fired = false; tick(); break;
    case 't-reset': tReset(); renderDock(); break;
    case 't-mode': setMode(t.dataset.v); break;
    case 'dock-min': ui.dockMin = !ui.dockMin; renderDock(); break;
    case 'range': ui.range = +t.dataset.v; render(); break;
    case 'rec-share': { const r = (ui._recs || [])[+t.dataset.k]; if (r) openShare(r); break; }
    case 'rec-share-today': { const r = ui.sheet && ui.sheet.sum && ui.sheet.sum.recData && ui.sheet.sum.recData[+t.dataset.i]; if (r) openShare(r); break; }
    case 'share-fmt': if (ui.sheet && ui.sheet.kind === 'share') { ui.sheet.fmt = ui.shareFmt = t.dataset.v; renderSheet(); refreshShare(); } break;
    case 'share-name': if (ui.sheet && ui.sheet.kind === 'share') { ui.sheet.showName = !ui.sheet.showName; renderSheet(); refreshShare(); } break;
    case 'share-go': shareGo(); break;
    case 'share-dl': shareDownload(); break;
    case 'prog-ex': { ui.progEx = t.dataset.ex; render(); const c = document.getElementById('c1sec'); if (c) c.scrollIntoView({ block: 'start' }); break; }
    case 'rec-all': ui.recAll = !ui.recAll; ui.recN = 10; render(); break;
    case 'rec-more': ui.recN = (ui.recN || 10) + 10; render(); break;
    case 'rec-open': {
      const id = t.dataset.id, list = endedSessions().sort((a, b) => b.endedAt - a.endedAt), i = list.findIndex(x => x.id === id);
      if (i < 0) break;
      ui.tab = 'hist'; ui.openSess = id; ui.histN = Math.max(ui.histN, Math.ceil((i + 1) / 10) * 10); render();
      const b = document.querySelector('[data-act="hist-toggle"][data-id="' + id + '"]'); if (b) b.scrollIntoView({ block: 'center' }); else window.scrollTo(0, 0);
      break; }
    case 'hist-toggle': ui.openSess = ui.openSess === t.dataset.id ? null : t.dataset.id; render(); break;
    case 'hist-more': ui.histN += 10; render(); break;
    case 'del-sess': {
      const id = t.dataset.id, gone = S.sessions.find(x => x.id === id); if (!gone) break;
      const n = gone.items.reduce((a, it) => a + it.sets.filter(x => x.done).length, 0);
      ask({ title: '¿Eliminar la sesión del ' + shortDate(parseYmd(gone.date)) + '?', text: 'Se borra «' + (gone.name || 'Entrenamiento') + '» del Historial (' + plural(n, 'serie hecha', 'series hechas') + ').' + (gone.plan ? ' Si era una sesión del plan, vuelve a quedar pendiente.' : '') + ' No se puede deshacer.', ok: 'Eliminar sesión' })
        .then(ok => {
          if (!ok || !S.sessions.some(x => x.id === id)) return;
          S.sessions = S.sessions.filter(x => x.id !== id); ui.openSess = null; save(); render();
          if (APP.onDelete) { try { APP.onDelete(gone); } catch (e) { /* no debe frenar el borrado */ } }
        });
      break; }
    case 'plan-add': {
      const di = +t.dataset.d;
      openSheet('pick', { cb: id => { S.plan.days[di].items.push({ exId: id, sets: 3, reps: '3', pct: 70, kg: 0, rest: 0, pause: 0 }); save(); render(); } }); break;
    }
    case 'plan-rm': { const rt = !!t.closest('[data-rt]'); (rt ? RT.days : S.plan.days)[+t.dataset.d].items.splice(+t.dataset.k, 1); if (rt) { if (RT.onChange) RT.onChange(true); } else { save(); render(); } break; }
    case 'rt-add': {
      const di = +t.dataset.d;
      openSheet('pick', { cb: id => { const e = ex(id); RT.days[di].items.push(Object.assign({ exId: id, name: e.name, cat: e.cat, meas: measOf(e), sets: 3, reps: '3', pct: 70, kg: 0, rest: 0, pause: 0 }, e.desc ? { desc: e.desc } : {}, typeof e.video === 'string' ? { video: e.video } : {})); if (RT.onChange) RT.onChange(true); } }); break;
    }
    case 'pick': { const cb = ui.sheet && ui.sheet.cb; closeSheet(); if (cb) cb(t.dataset.ex); break; }
    case 'plates-toggle': ui.platesOpen = !ui.platesOpen; render(); break;
    case 'open-plates': ui.platesOpen = true; ui.tab = 'max'; render(); window.scrollTo(0, 0); break;
    case 'privacy': openSheet('privacy'); break;
    case 'report-open': openSheet('report', { note: '' }); break;
    case 'report-copy': {
      const ta = $('#rpText'); ta.select();
      try { navigator.clipboard.writeText(ta.value).then(() => toast('Reporte copiado.'), () => toast('Selecciona el texto y cópialo manualmente.')); } catch (err) { toast('Selecciona el texto y cópialo manualmente.'); }
      break;
    }
    case 'report-share': try { navigator.share({ title: 'Reporte de WL · Selección', text: $('#rpText').value }).catch(() => { /* cancelado */ }); } catch (err) { /* sin compartir */ } break;
    case 'ex-new-sess': openSheet('ex', { id: null, cb: addExerciseToSession }); break;
    case 'ex-new': openSheet('ex', { id: null, cb: ui.sheet && ui.sheet.kind === 'pick' ? ui.sheet.cb : null }); break;
    case 'ex-edit': openSheet('ex', { id: t.dataset.ex }); break;
    case 'ex-save': {
      const name = $('#exName').value.trim();
      if (!name) { toast('Ponle un nombre al ejercicio.'); break; }
      const cat = $('#exCat').value, meas = $('#exMeas').value, rest = parseNum($('#exRest').value) || S.profile.rest, id = t.dataset.ex, cb = ui.sheet.cb;
      const desc = ($('#exDesc') ? $('#exDesc').value : '').replace(/\s+/g, ' ').trim().slice(0, 140);
      const vRaw = $('#exVideo') ? $('#exVideo').value.trim() : '', video = cleanVideoUrl(vRaw);
      if (vRaw && !video) { toast('El enlace de video debe empezar con https://'); break; }
      if (id) {
        const e = ex(id), def = defaultVideo(id); e.name = name; e.cat = cat; e.meas = meas; e.rest = rest; if (desc) e.desc = desc; else delete e.desc;
        if (def && video === def.url) delete e.video;          // el precargado: no se guarda (si cambia la tabla, se actualiza solo)
        else if (video) e.video = video;
        else if (def) e.video = ''; else delete e.video;       // vacío con precargado = sin video
        save(); closeSheet(); render();
      }
      else {
        const nid = 'x' + uid();
        S.exercises.push(Object.assign({ id: nid, name: name, cat: cat, meas: meas, rest: rest, max: 0, maxDate: null, builtin: false }, desc ? { desc: desc } : {}, video ? { video: video } : {}));
        save(); closeSheet(); render(); if (cb) cb(nid);
      }
      break;
    }
    case 'ex-del': { const id = t.dataset.ex, e = ex(id);
      ask({ title: '¿Eliminar ' + nm(e) + '?', text: 'Se quita de «Mis ejercicios» junto con su máximo' + (e && e.max > 0 ? ' (' + fmtNum(e.max, 1) + ' kg)' : '') + '.', ok: 'Eliminar ejercicio' })
        .then(ok => { if (ok) { S.exercises = S.exercises.filter(x => x.id !== id); save(); closeSheet(); render(); toast('Ejercicio eliminado.'); } });
      break; }
    case 'mx-use': $('#mxKg').value = fmtNum(parseNum(t.dataset.v), 2); break;
    case 'mx-save': {
      const e = ex(t.dataset.ex), v = parseNum($('#mxKg').value), g = parseNum($('#mxGoal') ? $('#mxGoal').value : ''), gd = $('#mxGoalDate') ? $('#mxGoalDate').value : '';
      e.max = v > 0 ? v : 0; e.maxDate = v > 0 ? ymd(new Date()) : null;
      if (g > 0) { e.goal = g; e.goalDate = /^\d{4}-\d{2}-\d{2}$/.test(gd) ? gd : ''; } else { delete e.goal; delete e.goalDate; }
      recalcPct(e.id); save(); closeSheet(); render(); break;
    }
    case 'use-est': {
      const e = ex(t.dataset.ex), est = bestSetE1rm(S.sessions, e.id, ymd(addDays(new Date(), -84)));
      e.max = roundTo(est, S.profile.rounding); e.maxDate = ymd(new Date()); save(); render(); toast('Máximo de ' + nm(e) + ' actualizado a ' + fmtNum(e.max, 1) + ' kg.'); break;
    }
    case 'calc-save': {
      const e = ex(ui.calc.exId), v = ui.calc.kg > 0 && ui.calc.reps >= 1 ? roundTo(e1rm(ui.calc.kg, Math.round(ui.calc.reps)), S.profile.rounding) : 0;
      if (!(v > 0)) { toast('Escribe un peso y repeticiones válidos.'); break; }
      const put = () => { e.max = v; e.maxDate = ymd(new Date()); save(); render(); toast('Máximo de ' + nm(e) + ' guardado: ' + fmtNum(v, 1) + ' kg.'); };
      if (e.max > 0 && v < e.max) ask({ title: '¿Bajar tu máximo?', text: nm(e) + ': pasa de ' + fmtNum(e.max, 1) + ' a ' + fmtNum(v, 1) + ' kg. Los kilos de tus sesiones se calcularán con el nuevo.', ok: 'Guardar máximo' }).then(ok => { if (ok) put(); });
      else put();
      break;
    }
    case 'export-json': saveFile('halterofilia-respaldo-' + ymd(new Date()) + '.json', JSON.stringify(S, null, 1)); break;
    case 'export-csv': saveFile('halterofilia-historial-' + ymd(new Date()) + '.csv', csvHistory()); break;
    case 'import-run': tryImport($('#impText').value); break;
    case 'import-confirm':
      if (ui.pendingImport) { S = normalize(ui.pendingImport); ui.pendingImport = null; tReset(S.profile.rest); T.mode = S.profile.timerMode; ui.calc = null; ui.progEx = null; save(true); closeSheet(); render(); toast('Respaldo importado.'); }
      break;
    case 'import-cancel': ui.pendingImport = null; ui.sheet.imp = null; renderSheet(); break;
    case 'wipe': ask({ title: '¿Borrar todos tus datos?', text: 'Se borran tus sesiones, máximos, ejercicios y ajustes' + (APP.cloud ? ', también en la nube y en tus otros dispositivos' : '') + '. No se puede deshacer.', ok: 'Borrar todo', word: 'BORRAR' }).then(ok => { if (ok && S) { S = freshState(); tReset(S.profile.rest); T.mode = S.profile.timerMode; ui.calc = null; ui.progEx = null; save(true); closeSheet(); render(); toast('Datos borrados.'); } }); break;
    case 'copy-text': {
      const ta = $('#bkText');
      ta.select();
      try { navigator.clipboard.writeText(ta.value).then(() => toast('Copiado.'), () => toast('Selecciona el texto y cópialo manualmente.')); } catch (err) { toast('Selecciona el texto y cópialo manualmente.'); }
      break;
    }
    case 'toast-act': { const fn = ui.toastFn; hideToast(); if (fn) fn(); break; }
    default: if (window.HalterUpdate && window.HalterUpdate.onAct(a)) break; if (APP.onAct) APP.onAct(a, t);
  }
  if (prevConfirm && !ui.confirm) { prevConfirm = null; refresh(); }
});
document.addEventListener('input', e => { if (e.target.dataset && e.target.dataset.f && e.target.dataset.f !== 'impFile') onField(e.target); });
document.addEventListener('change', e => {
  if (e.target.id === 'exCat' && $('#exMeas')) $('#exMeas').value = measOf({ cat: e.target.value });   // al cambiar la categoría propone cómo se mide
  if (e.target.dataset && e.target.dataset.f === 'impFile') onField(e.target);});

/* ----- Inicio ----- */
let started = false, tickId = null;
/* opts: { storageKey, name, demo, tabs:[{id,label,icon,render}], accountHTML(), onAct(act, el), onSave() }
   onFinish(sesión): se llama al terminar una sesión (la fase 4 registra las sesiones del plan).
   onDelete(sesión): se llama al borrar una sesión del Historial (quita la marca «Cumplida» de la sesión del plan).
   Lo llama cloud.js cuando la persona ya inició sesión y tiene acceso. */
function start(opts) {
  opts = opts || {};
  applyZoom();
  KEY = opts.storageKey || 'halterofilia.v1.local';
  APP = { requireSex: !!opts.requireSex, tabs: opts.tabs || [], nav: opts.nav || null, more: opts.more || null, accountHTML: opts.accountHTML || null, onAct: opts.onAct || null, onSave: opts.onSave || null, onFinish: opts.onFinish || null, onDelete: opts.onDelete || null, hoyHTML: opts.hoyHTML || null, hoyNotice: opts.hoyNotice || null, replaceDays: opts.replaceDays || null, cloud: !!opts.cloud };
  storageOK = true;
  const saved = load(), fresh = !saved;
  if (saved) { S = normalize(saved); const a = trimPlanSets(S), b = renameExercises(S); if (a || b) save(true); }
  else if (opts.demo) { S = demoState(); save(true); }
  else { S = freshState(); if (opts.name) S.profile.name = opts.name; save(true); }
  if (opts.sex && (opts.sex === 'F' || opts.sex === 'M') && !S.profile.sex) { S.profile.sex = opts.sex; S.profile.cat = ''; save(true); }
  if (!ui.tab || (!BUILTIN_TABS.includes(ui.tab) && !APP.tabs.some(t => t.id === ui.tab))) ui.tab = 'hoy';
  T.mode = S.profile.timerMode; T.target = S.profile.rest;
  buildChrome(); render();
  if (window.HalterUpdate) window.HalterUpdate.checkSoon();
  if (!started) {
    started = true;
    tickId = setInterval(tick, 500);
    $('#dlg').addEventListener('close', () => { ui.sheet = null; ui.pendingImport = null; if (S && APP.requireSex && !S.demo && !S.profile.sex) setTimeout(() => { if (S && !S.profile.sex && !ui.sheet) openSheet('sex'); }, 0); });
    $('#dlg').addEventListener('cancel', e => { if (ui.sheet && ui.sheet.kind === 'sex') e.preventDefault(); });
    document.addEventListener('visibilitychange', () => { if (!S) return; if (document.visibilityState === 'visible') { syncWake(); tick(); } else save(true); });
    window.addEventListener('pagehide', () => { if (S) save(true); });
    let rt = null;
    window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(drawCharts, 150); });
    try { new ResizeObserver(() => document.documentElement.style.setProperty('--barh', $('#bar').offsetHeight + 'px')).observe($('#bar')); } catch (e) { /* sin ResizeObserver */ }
  }
  return fresh; // true si no había datos guardados en este dispositivo
}
function stop() {
  if (S) save(true);
  S = null; ui.sheet = null; ui.tab = 'hoy';
  try { const d = $('#dlg'); if (d.open) d.close(); } catch (e) { /* sin diálogo */ }
}
/* Sesiones armadas con un plan mal leído (4.17.1): antes de 4.16.1 una celda del Excel podía generar 100 o más series
   («X2100»). Se quitan las series sin tocar (sin marcar y sin repeticiones anotadas) que pasan de 10 por ejercicio, y lo
   planificado (p, skip) queda en 10 como máximo, así el cumplimiento no se hunde. Lo que el atleta hizo no se toca. */
const MAX_PLAN_SETS = 10;
function trimPlanSets(st) {
  let changed = false;
  (st.sessions || []).forEach(s => {
    (s.items || []).forEach(it => {
      if (it.p > MAX_PLAN_SETS) { it.p = MAX_PLAN_SETS; changed = true; }
      const sets = it.sets || [];
      if (sets.length <= MAX_PLAN_SETS) return;
      let room = MAX_PLAN_SETS - sets.filter(x => !untouched(x)).length;
      const keep = sets.filter(x => { if (!untouched(x)) return true; if (room > 0) { room--; return true; } return false; });
      if (keep.length !== sets.length) { it.sets = keep; changed = true; }
    });
    (s.skip || []).forEach(k => { if (k.p > MAX_PLAN_SETS) { k.p = MAX_PLAN_SETS; changed = true; } });
  });
  return changed;
}
/* Ejercicios renombrados en el plan (4.22.0): la copia del ejercicio en el dispositivo del atleta toma el nombre nuevo
   (solo si sigue con el nombre anterior; un nombre que el atleta cambió no se toca). */
const RENAMES = [{ id: 'hip-power-snatch', from: { en: 'Hip Power Snatch', es: 'Arranque de fuerza desde cadera' }, to: { en: 'Muscle Snatch hip', es: 'Arranque muscle desde cadera' } }];
function renameExercises(st) {
  let changed = false;
  (st.exercises || []).forEach(e => {
    const r = RENAMES.find(x => x.id === e.id); if (!r) return;
    if (e.en === r.from.en) { e.en = r.to.en; changed = true; }
    if (e.es === r.from.es) { e.es = r.to.es; changed = true; }
    if (e.name === r.from.es || e.name === r.from.en) { e.name = e.name === r.from.en ? r.to.en : r.to.es; changed = true; }
  });
  return changed;
}
function untouched(x) { return !x.done && !x.fail && !(String(x.reps || '').trim()) && !(x.secs > 0) && !(x.rpe > 0); }
/* Lo usa sync.js: leer el estado, el estado inicial y aplicar cambios que llegan de la nube */
function commit(fn) {
  if (!S) return;
  fn(S); S = normalize(S); trimPlanSets(S); renameExercises(S);
  S.sessions.sort((a, b) => (a.startedAt || 0) - (b.startedAt || 0));
  save(true); softRefresh();
}
/* Si la persona está escribiendo en un campo, la pantalla se actualiza al terminar (así no se pierde lo escrito) */
let refreshLater = false;
function typing() { const a = document.activeElement; return !!(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.dataset && a.dataset.f); }
function softRefresh() { if (!S) return; if (typing()) refreshLater = true; else { refreshLater = false; refresh(); } }
document.addEventListener('focusout', () => { setTimeout(() => { if (refreshLater && S && !typing()) { refreshLater = false; refresh(); } }, 0); });
window.HalterApp = { ask: ask, csvHistory: csvHistory, icon: svg, empty: emptyHTML, rt: { bind: rtBind, card: rtCard, ex: rtEx }, errorBox: errorHTML, video: videoHTML, cleanVideo: cleanVideoUrl, start: start, stop: stop, render: () => { softRefresh(); }, toast: toast, esc: esc, state: () => S, fresh: freshState, commit: commit, startPlanned: startPlanned,
  /* cálculos compartidos con la vista del entrenador (compare.js) */
  pure: { categoryOf: categoryOf, catText: catText, catOptions: catOptions, catSortKey: catSortKey, fmtNum: fmtNum, SEX_LABEL: SEX_LABEL, shortDate: shortDate, parseYmd: parseYmd, ymd: ymd } };
})();
