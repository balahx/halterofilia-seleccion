/* Halterofilia · Selección — 4.26.0: panel del equipo para el entrenador.
   Reúne por atleta lo que hace falta para revisar de un vistazo: sesiones de la semana asignada, bienestar con tendencia,
   último entrenamiento, tonelaje y máximos (arranque y envión). Todo sale de los registros del atleta (users/{uid}/records),
   que se leen con HalterReads.records: la primera vez en este dispositivo baja el historial y después solo lo nuevo
   (los mismos datos que usan el informe y el Excel del equipo, así que no se leen dos veces). Se renueva cada 10 min.
   El bienestar sale del resumen «wb» que ya lee wellness.js (1 lectura por atleta).
   Parte pura (sin DOM) para probarla con Node: node tests/team-unit.js */
(function (root) {
  'use strict';
  const DAY = 86400000;
  const WP = () => (typeof module !== 'undefined' && module.exports ? require('./wellness.js') : root.HalterWellnessPure);

  /* ---------- Fechas «AAAA-MM-DD» (se opera a mediodía UTC para no tropezar con cambios de horario) ---------- */
  const toMs = ymd => { const [y, m, d] = String(ymd).split('-').map(Number); return Date.UTC(y, m - 1, d, 12); };
  const fromMs = ms => new Date(ms).toISOString().slice(0, 10);
  const addYmd = (ymd, n) => fromMs(toMs(ymd) + n * DAY);
  const mondayOf = ymd => { const wd = (new Date(toMs(ymd)).getUTCDay() + 6) % 7; return addYmd(ymd, -wd); };
  const daysBetween = (a, b) => Math.round((toMs(b) - toMs(a)) / DAY);
  const ymdChile = ms => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));

  /* ---------- Series ---------- */
  const num = v => { const n = typeof v === 'number' ? v : parseFloat(String(v == null ? '' : v).replace(',', '.')); return isFinite(n) ? n : 0; };
  const repsOf = v => String(v == null ? '' : v).split('+').reduce((t, p) => { const m = p.match(/\d+/); return t + (m ? +m[0] : 0); }, 0);
  const okSet = s => !!s && s.done && !s.miss;
  const setTon = s => okSet(s) ? Math.max(0, num(s.kg)) * repsOf(s.reps) : 0;

  /* Registros crudos (como los devuelve HalterReads.records) → sesiones terminadas, máximos y perfil */
  function parse(list) {
    const sessions = [], ex = {};
    let profile = null;
    (list || []).forEach(x => {
      if (!x || x.del || typeof x.d !== 'string') return;
      if (typeof x.id === 'string' && x.id.slice(0, 2) === 'w_') return;   // encuestas: las lleva wellness.js
      let o; try { o = JSON.parse(x.d); } catch (e) { return; }
      if (!o || typeof o !== 'object') return;
      if (x.t === 'session') { if (Array.isArray(o.items) && o.endedAt && typeof o.date === 'string') sessions.push(o); }
      else if (x.t === 'exercise') { if (o.id) ex[o.id] = { max: num(o.max) > 0 ? num(o.max) : 0, maxDate: o.maxDate ? String(o.maxDate) : '', name: o.name || '' }; }
      else if (x.id === 'profile') profile = o;
    });
    sessions.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : (a.endedAt || 0) - (b.endedAt || 0));
    return { sessions: sessions, ex: ex, profile: profile };
  }

  /* Resumen de una sesión: series hechas, tonelaje y cumplimiento (series hechas / planificadas, como en Progreso) */
  function sessionSum(s) {
    let sets = 0, ton = 0, plan = 0, done = 0;
    (s.items || []).forEach(it => {
      const d = (it.sets || []).filter(okSet).length; sets += d;
      (it.sets || []).forEach(x => { ton += setTon(x); });
      if (it.p > 0) { plan += it.p; done += Math.min(it.p, d); }
    });
    (s.skip || []).forEach(k => { if (k.p > 0) plan += k.p; });
    return { sets: sets, ton: ton, plan: plan, done: done };
  }
  const origin = s => s.plan ? 'plan' : s.routine ? 'rutina' : 'libre';

  /* Indicadores de un atleta. o = { today: 'AAAA-MM-DD', planId, weekId, weekSessions (n.º de sesiones de su semana asignada) } */
  function stats(P, o) {
    const today = o.today, mon = mondayOf(today), next = addYmd(mon, 7), since4 = addYmd(mon, -21), ss = P.sessions;
    const out = { n: ss.length, last: null, daysOff: null, weekN: 0, weekTon: 0, weekDone: 0, weekPlan: 0, cump4: null, n4: 0,
      tonWeeks: [], recent: [], sn: 0, snDate: '', cj: 0, cjDate: '', total: 0, bw: 0 };
    const past = ss.filter(s => s.date <= today);
    if (past.length) { out.last = past[past.length - 1].date; out.daysOff = daysBetween(out.last, today); }
    let p4 = 0, d4 = 0;
    const wk = {};
    for (let i = 7; i >= 0; i--) { const f = addYmd(mon, -7 * i); wk[f] = { from: f, ton: 0, n: 0 }; out.tonWeeks.push(wk[f]); }
    const doneIdx = {};
    ss.forEach(s => {
      const sm = sessionSum(s), wf = mondayOf(s.date);
      if (wk[wf]) { wk[wf].ton += sm.ton; wk[wf].n++; }
      if (s.date >= mon && s.date < next) { out.weekN++; out.weekTon += sm.ton; }
      if (s.date >= since4 && s.date < next) { out.n4++; p4 += sm.plan; d4 += sm.done; }
      if (o.planId && s.plan && s.plan.planId === o.planId && s.plan.weekId === o.weekId && s.plan.idx >= 0) doneIdx[s.plan.idx] = 1;
    });
    out.weekPlan = o.weekSessions > 0 ? o.weekSessions : 0;
    out.weekIdx = Object.keys(doneIdx).map(Number).filter(k => !out.weekPlan || k < out.weekPlan);
    out.weekDone = out.weekIdx.length;
    out.cump4 = p4 ? Math.round(d4 / p4 * 100) : null;
    out.recent = ss.slice(-6).reverse().map(s => { const sm = sessionSum(s); return { date: s.date, name: s.name || '', ton: sm.ton, sets: sm.sets, cump: sm.plan ? Math.round(sm.done / sm.plan * 100) : null, origin: origin(s) }; });
    const sn = P.ex.snatch, cj = P.ex.cj;
    if (sn && sn.max) { out.sn = sn.max; out.snDate = sn.maxDate; }
    if (cj && cj.max) { out.cj = cj.max; out.cjDate = cj.maxDate; }
    out.total = out.sn && out.cj ? out.sn + out.cj : 0;
    const pr = P.profile || {};
    out.bw = num(pr.bw) > 0 ? num(pr.bw) : 0;
    return out;
  }

  /* Motivos para «Requieren atención». st: stats o null (cargando); wb: resultado de light() o null; asg: { has, stale } */
  const OFF_DAYS = 5;
  function reasons(st, wb, asg) {
    const r = [];
    if (wb && wb.color === 'red') r.push({ k: 'wb', t: 'Bienestar en rojo', bad: true });
    if (asg && asg.stale) r.push({ k: 'wk', t: 'Semana que ya no existe', bad: true });
    else if (asg && !asg.has) r.push({ k: 'wk', t: 'Sin semana asignada' });
    if (st && st.daysOff !== null && st.daysOff >= OFF_DAYS) r.push({ k: 'off', t: st.daysOff + ' días sin entrenar' });
    else if (st && !st.n) r.push({ k: 'off', t: 'Sin entrenamientos registrados' });
    return r;
  }

  /* Bienestar del equipo por día: lists = { uid: [encuestas válidas] }. Para cada día, la última encuesta de cada atleta,
     con el color que tenía ese día (según su propio historial hasta ahí). */
  function wbDays(lists, today, days) {
    const W = WP(), out = [];
    for (let i = days - 1; i >= 0; i--) out.push({ date: addYmd(today, -i), n: 0, sum: 0, green: 0, yellow: 0, red: 0, reds: [] });
    const by = {}; out.forEach(d => { by[d.date] = d; });
    Object.keys(lists || {}).forEach(uid => {
      const v = (lists[uid] || []).slice().sort((a, b) => a.at - b.at), lastOfDay = {};
      v.forEach((e, i) => { if (by[e.date]) lastOfDay[e.date] = i; });
      Object.keys(lastOfDay).forEach(d => {
        const i = lastOfDay[d], L = W.light(v.slice(0, i + 1)); if (!L) return;
        const x = by[d]; x.n++; x.sum += L.total; x[L.color]++; if (L.color === 'red') x.reds.push(uid);
      });
    });
    out.forEach(d => { d.avg = d.n ? Math.round(d.sum / d.n * 10) / 10 : null; });
    return out;
  }

  const pure = { parse, stats, sessionSum, reasons, wbDays, mondayOf, addYmd, daysBetween, repsOf, setTon, OFF_DAYS };
  if (typeof module !== 'undefined' && module.exports) module.exports = pure;
  if (!root.document) { root.HalterTeamPure = pure; return; }

  /* ================== Interfaz (solo en el navegador) ================== */
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n, d) => Number(n || 0).toLocaleString('es-CL', { maximumFractionDigits: d || 0, minimumFractionDigits: 0 });
  const TTL = 10 * 60000, PAR = 3;
  const T = { map: {}, busy: {}, err: {}, queue: [], running: 0, filter: 'all', q: '', at: 0 };
  let H = null, redrawT = null;
  function init(h) { H = h; }
  function reset() { T.map = {}; T.busy = {}; T.err = {}; T.queue = []; T.filter = 'all'; T.q = ''; T.at = 0; }
  const redraw = () => { if (redrawT) return; redrawT = setTimeout(() => { redrawT = null; if (H) H.render(); }, 60); };

  /* Pide los registros de los atletas que faltan o que se leyeron hace más de 10 min (de a 3 a la vez) */
  function ensure(uids, force) {
    if (!H || !root.HalterReads || !root.HalterReads.records) return;
    const now = Date.now();
    uids.forEach(uid => {
      const x = T.map[uid];
      if (T.busy[uid] || T.queue.indexOf(uid) >= 0) return;
      if (!force && x && now - x.at < TTL) return;
      if (!force && T.err[uid] && now - T.err[uid].at < 60000) return;
      T.queue.push(uid);
    });
    pump();
  }
  function pump() {
    while (T.running < PAR && T.queue.length) {
      const uid = T.queue.shift(); T.running++; T.busy[uid] = 1;
      root.HalterReads.records(H.remote(), uid).then(res => {
        T.map[uid] = { P: parse(res.list), at: Date.now(), stale: !!res.stale }; delete T.err[uid]; T.at = Date.now();
      }, e => { T.err[uid] = { at: Date.now(), msg: H.err ? H.err(e) : String(e) }; }).then(() => { delete T.busy[uid]; T.running--; redraw(); pump(); });
    }
  }
  const loading = () => T.running > 0 || T.queue.length > 0;

  /* Datos combinados de un atleta para pintar (stats + bienestar + semana asignada) */
  function row(m) {
    const HA = root.HalterAssign, WL = root.HalterWellness, W = WP();
    const wk = HA && HA.weekOf ? HA.weekOf(m.id) : null, today = ymdChile(Date.now());
    const x = T.map[m.id], st = x ? stats(x.P, { today: today, planId: wk && wk.a ? wk.a.planId : '', weekId: wk && wk.a ? wk.a.weekId : '', weekSessions: wk ? wk.n : 0 }) : null;
    const wbx = WL && WL.team && WL.team.map[m.id], wb = wbx && W ? W.light(wbx.list) : null;
    const asg = { has: !!(wk && wk.a), stale: !!(HA && HA.isStale && HA.isStale(m.id)), n: wk ? wk.n : 0 };
    return { m: m, st: st, wb: wb, wbOk: !!wbx, asg: asg, why: reasons(st, wb, asg), err: T.err[m.id] };
  }
  function athleteData(uid) { const m = ((H && H.members && H.members()) || []).find(x => x.id === uid) || { id: uid, name: '' }; return row(m); }

  const ini = n => { const p = String(n || '').trim().split(/\s+/).filter(Boolean); return p.length ? (p[0][0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase() : '?'; };
  const agoDays = d => d === 0 ? 'hoy' : d === 1 ? 'ayer' : 'hace ' + d + ' días';
  const kg = n => fmt(n, 1) + ' kg';
  const DOT = c => `<i class="wbdot ${c || 'none'}" aria-hidden="true"></i>`;
  const COLOR = { green: 'verde', yellow: 'amarillo', red: 'rojo' };

  /* Línea de bienestar con tendencia (usa la línea de wellness.js y le suma la comparación con su promedio) */
  function wbLine(r) {
    const WL = root.HalterWellness; if (!WL) return '';
    let h = WL.chip(r.m.id);
    if (r.wb && r.wb.mode === 'personal' && r.wb.diff !== null) {
      const d = r.wb.diff;
      if (d >= 2) h += `<small class="wbtr down">↓ ${fmt(d, 1)} bajo su promedio</small>`;
      else if (d <= -2) h += `<small class="wbtr up">↑ ${fmt(-d, 1)} sobre su promedio</small>`;
    }
    return '<span class="twbl">' + h + '</span>';
  }
  function progHTML(r) {
    if (!r.asg.has || r.asg.stale || !r.asg.n) return '';
    if (!r.st) return '<span class="tprog"><span class="tbar" aria-hidden="true"><i style="width:0"></i></span><small>Sesiones: cargando…</small></span>';
    const pct = Math.round(r.st.weekDone / r.asg.n * 100);
    return `<span class="tprog"><span class="tbar${pct >= 100 ? ' full' : ''}" aria-hidden="true"><i style="width:${pct}%"></i></span><small>${r.st.weekDone} de ${r.asg.n} ${r.asg.n === 1 ? 'sesión' : 'sesiones'} de la semana</small></span>`;
  }
  function factsHTML(r) {
    if (r.err && !r.st) return '<small class="tfacts">No se pudieron leer sus registros. Toca «Actualizar».</small>';
    if (!r.st) return '<small class="tfacts">Cargando sus entrenamientos…</small>';
    const s = r.st, f = [];
    f.push(s.last ? 'Último entrenamiento: ' + agoDays(s.daysOff) : 'Sin entrenamientos registrados');
    if (s.weekTon > 0) f.push('Semana: ' + fmt(s.weekTon) + ' kg');
    if (s.sn || s.cj) f.push('Arr ' + (s.sn ? fmt(s.sn, 1) : '—') + ' · Env ' + (s.cj ? fmt(s.cj, 1) : '—'));
    return '<small class="tfacts">' + f.map(esc).join(' · ') + '</small>';
  }
  function rowHTML(r, asgLine, q) {
    const m = r.m, why = r.why;
    const flag = why.length ? '<span class="tflags in">' + why.map(x => `<span class="tflag${x.bad ? ' bad' : ''}">${esc(x.t)}</span>`).join('') + '</span>' : '';
    const key = String(m.name || '').toLowerCase() + ' ' + String(m.email || '').toLowerCase();
    return `<div class="person ath"${q && key.indexOf(q) < 0 ? ' hidden' : ''} data-name="${esc(key)}" data-att="${why.length ? 1 : 0}" data-nowk="${r.asg.has && !r.asg.stale ? 0 : 1}">` +
      `<button class="ath-b" data-act="as-open" data-uid="${esc(m.id)}"><span class="av sm" aria-hidden="true">${esc(ini(m.name))}</span>` +
      `<span class="ath-t"><b>${esc(m.name || '(sin nombre)')}</b><small class="asg${r.asg.stale ? ' warn' : ''}">${esc(asgLine)}</small>${progHTML(r)}${wbLine(r)}${factsHTML(r)}${flag}</span>` +
      `<span class="ath-go" aria-hidden="true">›</span></button></div>`;
  }

  /* ---------- Resumen de arriba ---------- */
  function tilesHTML(rows, pend) {
    let pl = 0, dn = 0, ready = 0;
    rows.forEach(r => { if (r.asg.has && !r.asg.stale && r.asg.n && r.st) { pl += r.asg.n; dn += Math.min(r.st.weekDone, r.asg.n); ready++; } });
    const c = { green: 0, yellow: 0, red: 0 }; rows.forEach(r => { if (r.wb) c[r.wb.color]++; });
    const att = rows.filter(r => r.why.length).length;
    const ses = pl ? Math.round(dn / pl * 100) + ' %' : '—';
    return '<div class="ttiles">' +
      `<button class="ttile" data-act="tm-filter" data-v="all"><small>Sesiones de la semana</small><b>${ses}</b><small>${pl ? dn + ' de ' + pl + ' cumplidas' : loading() ? 'Cargando…' : 'Sin semanas asignadas'}</small></button>` +
      `<button class="ttile" data-act="tm-filter" data-v="wb"><small>Bienestar</small><b class="tdots">${DOT('green')}${c.green}<span class="sr-only"> en verde,</span> ${DOT('yellow')}${c.yellow}<span class="sr-only"> en amarillo,</span> ${DOT('red')}${c.red}<span class="sr-only"> en rojo</span></b><small>${c.red ? c.red + ' en rojo: revisar' : 'Nadie en rojo'}</small></button>` +
      `<button class="ttile${att ? ' warn' : ''}" data-act="tm-filter" data-v="att"><small>Requieren atención</small><b>${att}</b><small>Ver quiénes</small></button>` +
      `<button class="ttile${pend ? ' gd' : ''}" data-act="tm-req"><small>Solicitudes de acceso</small><b>${pend}</b><small>${pend ? 'Por revisar' : 'Sin solicitudes'}</small></button>` +
      '</div>';
  }

  /* ---------- Bienestar del equipo por día (últimos 14 días) ---------- */
  const DOW = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  function wbTeamHTML(mem) {
    const WL = root.HalterWellness; if (!WL || !WL.team) return '';
    const lists = {}; mem.forEach(m => { const x = WL.team.map[m.id]; if (x) lists[m.id] = x.list || []; });
    const today = ymdChile(Date.now()), days = wbDays(lists, today, 14), any = days.some(d => d.n);
    let h = '<div class="card sec twb"><span class="eyebrow">Bienestar del equipo · 14 días</span>';
    if (!any) return h + '<p class="muted">Aún no hay encuestas en estos días. Cada atleta la responde antes de entrenar.</p></div>';
    const name = id => { const m = mem.find(x => x.id === id); return (m && m.name) || '(sin nombre)'; };
    h += '<div class="twb-bars" role="list">' + days.map(d => {
      const dt = new Date(toMs(d.date)), lab = DOW[dt.getUTCDay()] + ' ' + dt.getUTCDate();
      const col = d.avg === null ? 'none' : d.avg >= 20 ? 'green' : d.avg >= 15 ? 'yellow' : 'red';
      const tip = d.n ? `${lab}: promedio ${fmt(d.avg, 1)} de 25 · ${d.n} ${d.n === 1 ? 'encuesta' : 'encuestas'}${d.red ? ' · ' + d.red + ' en rojo' : ''}` : `${lab}: sin encuestas`;
      return `<div class="twb-d${d.date === today ? ' today' : ''}" role="listitem" title="${esc(tip)}"><span class="sr-only">${esc(tip)}</span><span class="twb-col" aria-hidden="true"><i class="${col}" style="height:${d.avg === null ? 0 : Math.max(8, Math.round(d.avg / 25 * 100))}%"></i>${d.red ? `<em>${d.red}</em>` : ''}</span><small aria-hidden="true">${esc(DOW[dt.getUTCDay()].slice(0, 1).toUpperCase())}<br>${dt.getUTCDate()}</small></div>`;
    }).join('') + '</div>';
    const wk = days.slice(-7).filter(d => d.n), avg7 = wk.length ? wk.reduce((t, d) => t + d.sum, 0) / wk.reduce((t, d) => t + d.n, 0) : null;
    const prev = days.slice(0, 7).filter(d => d.n), avgP = prev.length ? prev.reduce((t, d) => t + d.sum, 0) / prev.reduce((t, d) => t + d.n, 0) : null;
    if (avg7 !== null) h += `<p class="twb-sum">Promedio de los últimos 7 días: <b>${fmt(avg7, 1)}/25</b>${avgP !== null ? ` <span class="${avg7 < avgP - 0.5 ? 'down' : avg7 > avgP + 0.5 ? 'up' : ''}">(${avg7 < avgP - 0.5 ? '↓' : avg7 > avgP + 0.5 ? '↑' : '='} semana anterior: ${fmt(avgP, 1)})</span>` : ''}</p>`;
    const reds = mem.filter(m => { const x = WL.team.map[m.id], L = x && WP().light(x.list); return L && L.color === 'red'; });
    if (reds.length) h += '<p class="twb-red">' + DOT('red') + '<span>En rojo ahora: ' + reds.map(m => `<button class="lnk" data-act="as-open" data-uid="${esc(m.id)}">${esc(m.name || '(sin nombre)')}</button>`).join(', ') + '</span></p>';
    return h + '<p class="muted small">Barras: promedio del día (de 25); el número rojo, cuántos estaban en rojo. Toca un nombre para abrir su ficha.</p></div>';
  }

  /* ---------- Vista «Equipo». ctx = { mem, pend (n), reqHTML, rejHTML, staleHTML, errHTML, tools } ---------- */
  function view(ctx) {
    const mem = ctx.mem, HA = root.HalterAssign;
    ensure(mem.map(x => x.id));
    const rows = mem.map(row);
    const nAtt = rows.filter(r => r.why.length).length, nWk = rows.filter(r => !r.asg.has || r.asg.stale).length, nWb = rows.filter(r => r.wb && r.wb.color !== 'green').length;
    let f = T.filter; if (f === 'att' && !nAtt || f === 'wk' && !nWk || f === 'wb' && !nWb) f = 'all';
    let h = '<div class="team"><h1>Equipo</h1>' + (ctx.errHTML || '');
    if (mem.length) h += tilesHTML(rows, ctx.pend);
    if (ctx.staleHTML) h += ctx.staleHTML;
    if (ctx.reqHTML) h += ctx.reqHTML;
    h += '<div class="team-grid"><div class="team-main">';
    h += `<div class="card sec tlist"><div class="tlist-h"><span class="eyebrow">Atletas aprobados (${mem.length})</span>`;
    if (mem.length) h += `<button class="btn ghost sm" data-act="tm-refresh"${loading() ? ' disabled' : ''}>${loading() ? 'Actualizando…' : 'Actualizar'}</button>`;
    h += '</div>';
    if (mem.length) {
      const sel = (v, t, n) => `<button class="pill" data-act="tm-filter" data-v="${v}" aria-pressed="${f === v}">${t}${n !== undefined ? ' ' + n : ''}</button>`;
      h += '<div class="rangebar tfilt" role="group" aria-label="Filtrar atletas">' + sel('all', 'Todos', mem.length) + sel('att', 'Requieren atención', nAtt) + sel('wb', 'Bienestar amarillo o rojo', nWb) + sel('wk', 'Sin semana', nWk) + '</div>';
      if (mem.length > 8) h += `<label class="sr-only" for="tmQ">Buscar atleta</label><input class="txt tq" id="tmQ" type="search" placeholder="Buscar por nombre" data-as="tmq" data-f="tmq" autocomplete="off" value="${esc(T.q)}">`;
      const show = rows.filter(r => f === 'all' || (f === 'att' && r.why.length) || (f === 'wk' && (!r.asg.has || r.asg.stale)) || (f === 'wb' && r.wb && r.wb.color !== 'green'));
      if (f === 'att') show.sort((a, b) => (b.why.some(x => x.bad) ? 1 : 0) - (a.why.some(x => x.bad) ? 1 : 0));
      h += show.map(r => rowHTML(r, HA ? HA.summary(r.m.id) : '', mem.length > 8 ? T.q : '')).join('');
      const ups = rows.filter(r => r.st).length;
      h += `<p class="muted small tnote" role="status">${loading() ? 'Leyendo entrenamientos (' + ups + ' de ' + mem.length + ')…' : T.at ? 'Entrenamientos leídos a las ' + new Date(T.at).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false }) + ' · ' : ''}Toca un atleta para ver su resumen, informe, bienestar, rendimiento y plan.</p>`;
    } else h += root.HalterApp.empty('team', 'Aún no has aprobado atletas', 'Cuando alguien solicite acceso, aprueba su solicitud aquí arriba.');
    h += '</div></div><aside class="team-side">';
    if (mem.length) h += wbTeamHTML(mem);
    h += (ctx.rejHTML || '') + (ctx.tools || '');
    return h + '</aside></div></div>';
  }

  /* ---------- Ficha del atleta: pestañas «Resumen» y «Rendimiento» ---------- */
  function cumpTxt(v) { return v === null ? '—' : v + ' %'; }
  function summaryHTML(uid, o) {
    ensure([uid]);
    const r = athleteData(uid), s = r.st, WL = root.HalterWellness, W = WP();
    let h = '';
    if (r.why.length) h += '<div class="tflags">' + r.why.map(x => `<span class="tflag${x.bad ? ' bad' : ''}">${esc(x.t)}</span>`).join('') + '</div>';
    h += o.weekHTML || '';
    h += '<div class="card sec"><div class="tlist-h"><span class="eyebrow">Bienestar</span><button class="lnk" data-act="as-tab" data-t="bien">Ver detalle</button></div>';
    if (!WL || !r.wbOk) h += '<p class="muted">Cargando…</p>';
    else if (!r.wb) h += '<p class="muted">Aún no responde ninguna encuesta.</p>';
    else {
      const e = r.wb.entry, lows = W.ITEMS.filter(it => e[it.k] <= 2);
      h += `<div class="wbbig ${r.wb.color}">${DOT(r.wb.color)}<div><b>${r.wb.total}/25 · ${COLOR[r.wb.color]}</b><small>${r.wb.mode === 'personal' && r.wb.diff !== null && Math.abs(r.wb.diff) >= 2 ? (r.wb.diff > 0 ? fmt(r.wb.diff, 1) + ' bajo su promedio (' + fmt(r.wb.avg, 1) + ')' : fmt(-r.wb.diff, 1) + ' sobre su promedio (' + fmt(r.wb.avg, 1) + ')') + ' · ' : ''}Última encuesta: ${esc(ymdChile(r.wb.at) === ymdChile(Date.now()) ? 'hoy' : new Date(r.wb.at).toLocaleDateString('es-CL', { day: 'numeric', month: 'short' }))}</small></div></div>`;
      if (lows.length) h += '<p class="muted small">Bajo: ' + lows.map(it => esc(W.SHORT[it.k]) + ' ' + e[it.k]).join(' · ') + '</p>';
      const last = (WL.team.map[uid].list || []).slice(-7);
      if (last.length > 1) h += '<div class="tspark" aria-hidden="true">' + last.map((y, i) => { const l = W.light(WL.team.map[uid].list.slice(0, WL.team.map[uid].list.length - last.length + i + 1)); return `<i class="${l ? l.color : 'none'}" style="height:${Math.max(10, Math.round(W.total(y) / 25 * 100))}%"></i>`; }).join('') + '</div><p class="muted small">Últimas ' + last.length + ' encuestas</p>';
    }
    h += '</div>';
    h += '<div class="card sec"><div class="tlist-h"><span class="eyebrow">Rendimiento</span><button class="lnk" data-act="as-tab" data-t="rend">Ver detalle</button></div>';
    if (!s) h += `<p class="muted">${r.err ? 'No se pudieron leer sus registros.' : 'Cargando sus entrenamientos…'}</p>`;
    else {
      h += '<div class="rp-stats tstats">' +
        `<div class="rp-stat"><b>${s.last ? esc(agoDays(s.daysOff)) : '—'}</b><small>Último entrenamiento</small></div>` +
        `<div class="rp-stat"><b>${s.weekN}</b><small>Sesiones esta semana</small></div>` +
        `<div class="rp-stat"><b>${fmt(s.weekTon)} kg</b><small>Tonelaje esta semana</small></div>` +
        `<div class="rp-stat"><b>${cumpTxt(s.cump4)}</b><small>Cumplimiento 4 semanas</small></div>` +
        `<div class="rp-stat"><b>${s.sn ? kg(s.sn) : '—'}</b><small>Arranque (máx.)</small></div>` +
        `<div class="rp-stat"><b>${s.cj ? kg(s.cj) : '—'}</b><small>Envión (máx.)</small></div></div>`;
    }
    h += '</div>';
    h += '<div class="card sec"><span class="eyebrow">Informe</span><p class="muted">Lo planificado frente a lo registrado, sesión por sesión, con sus observaciones. Se puede copiar, compartir, imprimir o bajar en Excel.</p><div class="stack"><button class="btn ghost" data-act="as-tab" data-t="inf">Ver informe</button></div></div>';
    return h;
  }
  const dShort = ymd => { const d = new Date(toMs(ymd)); return DOW[d.getUTCDay()] + ' ' + d.getUTCDate() + '/' + (d.getUTCMonth() + 1); };
  function perfHTML(uid) {
    ensure([uid]);
    const r = athleteData(uid), s = r.st;
    let h = '<div class="card sec"><div class="tlist-h"><span class="eyebrow">Máximos</span>' + `<button class="btn ghost sm" data-act="tm-refresh" data-uid="${esc(uid)}"${T.busy[uid] ? ' disabled' : ''}>${T.busy[uid] ? 'Actualizando…' : 'Actualizar'}</button></div>`;
    if (!s) return h + `<p class="muted">${r.err ? esc(r.err.msg) : 'Cargando sus entrenamientos…'}</p></div>`;
    const since = d => d ? ' · ' + esc(new Date(toMs(d)).toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric' })) : '';
    h += '<ul class="plain tmax">' +
      `<li><span>Arranque</span><b>${s.sn ? kg(s.sn) : '—'}</b><small>${s.sn ? 'Máximo actual' + since(s.snDate) : 'Sin máximo anotado'}</small></li>` +
      `<li><span>Envión</span><b>${s.cj ? kg(s.cj) : '—'}</b><small>${s.cj ? 'Máximo actual' + since(s.cjDate) : 'Sin máximo anotado'}</small></li>` +
      `<li><span>Total</span><b>${s.total ? kg(s.total) : '—'}</b><small>${s.bw ? 'Peso corporal ' + kg(s.bw) : 'Arranque + envión'}</small></li></ul>`;
    h += '<p class="muted small">Los anota el atleta en «Máximos». Para comparar con el resto, usa «Marcas del equipo» en «Más».</p></div>';
    h += '<div class="card sec"><span class="eyebrow">Carga de las últimas 8 semanas</span>';
    const mx = Math.max.apply(null, s.tonWeeks.map(w => w.ton).concat([1]));
    h += '<div class="tton" role="list">' + s.tonWeeks.map((w, i) => {
      const lab = i === s.tonWeeks.length - 1 ? 'Esta' : dShort(w.from).split(' ')[1];
      const tip = (i === s.tonWeeks.length - 1 ? 'Esta semana' : 'Semana del ' + dShort(w.from)) + ': ' + fmt(w.ton) + ' kg en ' + w.n + (w.n === 1 ? ' sesión' : ' sesiones');
      return `<div class="tton-w${i === s.tonWeeks.length - 1 ? ' cur' : ''}" role="listitem" title="${esc(tip)}"><span class="sr-only">${esc(tip)}</span><span class="tton-c" aria-hidden="true"><i style="height:${w.ton ? Math.max(4, Math.round(w.ton / mx * 100)) : 0}%"></i></span><small aria-hidden="true">${esc(lab)}</small><small class="tton-n" aria-hidden="true">${w.n}</small></div>`;
    }).join('') + '</div><p class="muted small">Barras: tonelaje (kilos × repeticiones) de cada semana, de lunes a domingo; debajo, la fecha del lunes y cuántas sesiones hizo.</p>';
    h += `<div class="rp-stats tstats"><div class="rp-stat"><b>${s.n4}</b><small>Sesiones en 4 semanas</small></div><div class="rp-stat"><b>${cumpTxt(s.cump4)}</b><small>Cumplimiento 4 semanas</small></div><div class="rp-stat"><b>${s.last ? esc(agoDays(s.daysOff)) : '—'}</b><small>Último entrenamiento</small></div></div></div>`;
    h += '<div class="card sec"><span class="eyebrow">Últimas sesiones</span>';
    h += s.recent.length ? '<ul class="plain trec">' + s.recent.map(x => `<li><div><b>${esc(x.name || 'Sesión')}</b><small>${esc(dShort(x.date))} · ${x.origin === 'plan' ? 'plan' : x.origin === 'rutina' ? 'rutina' : 'sesión libre'}</small></div><div class="trec-n"><b>${fmt(x.ton)} kg</b><small>${x.sets} series${x.cump !== null ? ' · ' + x.cump + ' %' : ''}</small></div></li>`).join('') + '</ul>' : '<p class="muted">Aún no registra sesiones.</p>';
    h += '<div class="stack"><button class="btn ghost" data-act="as-tab" data-t="inf">Ver el informe con el detalle</button></div></div>';
    return h;
  }

  function onAct(act, el) {
    switch (act) {
      case 'tm-filter': T.filter = el.dataset.v || 'all'; return true;
      case 'tm-refresh': { const u = el && el.dataset && el.dataset.uid; const ids = u ? [u] : ((H.members && H.members()) || []).map(x => x.id); ensure(ids, true); if (root.HalterWellness && H.remote) root.HalterWellness.ensure(H.remote(), ids, () => H.render(), true); return true; }
      case 'tm-req': { const c = document.getElementById('eqReq'); if (c) { c.scrollIntoView({ behavior: 'smooth', block: 'start' }); const b = c.querySelector('button'); if (b) b.focus({ preventScroll: true }); } else if (H.toast) H.toast('No hay solicitudes de acceso pendientes.'); return false; }
    }
    return false;
  }
  /* Buscar sin volver a pintar (así no se pierde el foco del campo) */
  root.document.addEventListener('input', e => {
    const t = e.target; if (!t || !t.dataset || t.dataset.as !== 'tmq') return;
    const q = t.value.trim().toLowerCase(); T.q = q;   // se recuerda: si la lista se vuelve a pintar, el filtro sigue
    root.document.querySelectorAll('.tlist .ath').forEach(el => { el.hidden = !!q && el.dataset.name.indexOf(q) < 0; });
  });

  root.HalterTeam = { init: init, reset: reset, view: view, summaryHTML: summaryHTML, perfHTML: perfHTML, ensure: ensure, onAct: onAct, data: athleteData, state: T, pure: pure };
})(typeof window !== 'undefined' ? window : globalThis);
