/* Halterofilia · Selección — encuesta de bienestar antes de entrenar (4.23.0).
   Cuestionario de McLean et al. (2010, IJSPP): fatiga, calidad del sueño, dolor muscular general, estrés y ánimo, de 5 (mejor)
   a 1 (peor); total de 5 a 25. Es obligatoria UNA VEZ AL DÍA, antes de la primera sesión (decisión de Felipe, 27-nov-2026,
   ajustada en 4.23.1): sin responderla no se inicia la primera sesión del día; las siguientes de ese día empiezan directo. El atleta ve su total sin colores ni comparación; el entrenador ve cada ítem, el total, las observaciones
   y un semáforo.

   Datos (sync.js): cada encuesta es un registro users/{uid}/records/w_<id> con
     { id, sid (sesión que inició, o null), date (AAAA-MM-DD), at (ms), f, s, d, e, a (1 a 5), obs (opcional), disc (sesión descartada) }
   y además un resumen users/{uid}/records/wb con las últimas 60 encuestas (sin observaciones, salvo la última). El resumen es lo
   único que lee la pantalla «Equipo» para el semáforo: 1 lectura por atleta cada 10 min. El informe lee las encuestas completas.
   Los registros usan t = 'session' porque las reglas publicadas solo admiten profile, plan, exercise y session: así esta versión
   no necesita reglas nuevas. Las versiones anteriores de la app ignoran estas claves (solo aceptan profile, plan, e_ y s_).

   Semáforo (combinado, solo lo ve el entrenador). Se mira la última encuesta:
   - Modo general (menos de 10 encuestas en los 28 días anteriores): verde 20 a 25 sin ítems en 1; amarillo 15 a 19 o algún
     ítem en 1; rojo 14 o menos.
   - Modo personal (10 o más): se compara con el promedio de esas encuestas anteriores. Verde: menos de 2 puntos bajo su
     promedio y ningún ítem en 1; amarillo: de 2 a menos de 4 puntos bajo, o algún ítem en 1; rojo: 4 o más bajo.
   - Piso de seguridad en ambos modos: un total de 14 o menos es rojo.
   Parte pura (sin DOM) para probarla con Node: node tests/wellness-unit.js */
(function (root) {
  'use strict';

  const KEYS = ['f', 's', 'd', 'e', 'a'];
  /* [corto (botón), completo] de 5 a 1 */
  const ITEMS = [
    { k: 'f', name: 'Fatiga', opts: [['Muy descansado', 'Muy descansado'], ['Descansado', 'Descansado'], ['Normal', 'Normal'], ['Más cansado', 'Más cansado de lo normal'], ['Siempre cansado', 'Siempre cansado']] },
    { k: 's', name: 'Calidad del sueño', opts: [['Muy reparador', 'Muy reparador'], ['Bueno', 'Bueno'], ['Me costó dormir', 'Me costó quedarme dormido'], ['Inquieto', 'Sueño inquieto'], ['Insomnio', 'Insomnio']] },
    { k: 'd', name: 'Dolor muscular general', opts: [['Muy bien', 'Me siento muy bien'], ['Bien', 'Me siento bien'], ['Normal', 'Normal'], ['Más dolor', 'Más dolor o tensión que lo normal'], ['Muy adolorido', 'Muy adolorido']] },
    { k: 'e', name: 'Estrés', opts: [['Muy relajado', 'Muy relajado'], ['Relajado', 'Relajado'], ['Normal', 'Normal'], ['Estresado', 'Estresado'], ['Muy estresado', 'Muy estresado']] },
    { k: 'a', name: 'Ánimo', opts: [['Muy positivo', 'Muy positivo'], ['Bueno', 'En general bueno'], ['Menos interés', 'Menos interés que lo habitual en otros o en actividades'], ['Irritable', 'Irritable con compañeros, familia o trabajo'], ['Muy irritable o decaído', 'Muy molesto, irritable o decaído']] }
  ];
  const SHORT = { f: 'Fatiga', s: 'Sueño', d: 'Dolor', e: 'Estrés', a: 'Ánimo' };
  const OBS_MAX = 300, SUM_MAX = 60, DAY = 86400000, WINDOW = 28 * DAY, PERSONAL_MIN = 10;
  const label = (k, v) => { const it = ITEMS.find(x => x.k === k); return it && v >= 1 && v <= 5 ? it.opts[5 - v][1] : ''; };

  /* ---------- Parte pura ---------- */
  const okVal = v => Number.isInteger(v) && v >= 1 && v <= 5;
  const complete = ans => !!ans && KEYS.every(k => okVal(ans[k]));
  const total = e => complete(e) ? KEYS.reduce((t, k) => t + e[k], 0) : 0;
  const minItem = e => Math.min.apply(null, KEYS.map(k => e[k]));
  /* ¿Se puede usar esta encuesta? (los datos de la nube no son de confianza) */
  function valid(o) {
    return !!o && typeof o === 'object' && typeof o.id === 'string' && o.id.length > 0 && o.id.length <= 40 &&
      typeof o.at === 'number' && isFinite(o.at) && typeof o.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.date) && complete(o) &&
      (o.obs == null || typeof o.obs === 'string') && (o.sid == null || typeof o.sid === 'string');
  }
  /* Encuesta nueva a partir de las respuestas */
  function make(ans, obs, id, now, date, sid) {
    const o = { id: id, sid: sid || null, date: date, at: now };
    KEYS.forEach(k => { o[k] = ans[k]; });
    const t = String(obs == null ? '' : obs).replace(/\s+/g, ' ').trim().slice(0, OBS_MAX);
    if (t) o.obs = t;
    return o;
  }
  const byAt = (x, y) => x.at - y.at;
  /* Resumen para el registro «wb» (lo que lee «Equipo»): las últimas 60, sin observaciones salvo la última */
  function compact(list) {
    const v = (list || []).filter(valid).slice().sort(byAt).slice(-SUM_MAX);
    return { v: 1, list: v.map((e, i) => { const o = { at: e.at, date: e.date, f: e.f, s: e.s, d: e.d, e: e.e, a: e.a }; if (e.disc) o.disc = true; if (i === v.length - 1 && e.obs) o.obs = e.obs; return o; }) };
  }
  /* El resumen que llega de la nube → lista de encuestas válidas (sin id: se les pone uno para validar) */
  function fromCompact(o) {
    if (!o || !Array.isArray(o.list)) return [];
    return o.list.map((e, i) => Object.assign({}, e, { id: 'c' + i })).filter(valid).sort(byAt);
  }

  /* Semáforo de la última encuesta de la lista. Devuelve null si no hay encuestas. */
  function light(list) {
    const v = (list || []).filter(valid).slice().sort(byAt);
    if (!v.length) return null;
    const L = v[v.length - 1], T = total(L), low = minItem(L) <= 1;
    const prior = v.filter(e => e.at < L.at && e.at >= L.at - WINDOW);
    const out = { total: T, at: L.at, date: L.date, n: prior.length, entry: L, avg: null, diff: null };
    if (prior.length >= PERSONAL_MIN) {
      const avg = prior.reduce((t, e) => t + total(e), 0) / prior.length, diff = avg - T;
      out.mode = 'personal'; out.avg = Math.round(avg * 10) / 10; out.diff = Math.round(diff * 10) / 10;
      out.color = T <= 14 || diff >= 4 ? 'red' : diff >= 2 || low ? 'yellow' : 'green';
    } else {
      out.mode = 'general';
      out.color = T <= 14 ? 'red' : T <= 19 || low ? 'yellow' : 'green';
    }
    return out;
  }
  const COLOR_NAME = { green: 'verde', yellow: 'amarillo', red: 'rojo' };
  const fmt1 = x => String(Math.round(x * 10) / 10).replace('.', ',');
  /* Explicación corta de por qué tiene ese color */
  function why(L) {
    if (!L) return '';
    if (L.mode === 'personal') return 'Según su promedio de las últimas 4 semanas (' + fmt1(L.avg) + '/25 en ' + L.n + ' encuestas)' + (L.diff > 0 ? ': ' + fmt1(L.diff) + ' bajo su promedio' : L.diff < 0 ? ': ' + fmt1(-L.diff) + ' sobre su promedio' : ': igual a su promedio') + (minItem(L.entry) <= 1 ? ' · algún ítem en 1' : '') + '.';
    return 'Referencia general: verde de 20 a 25, amarillo de 15 a 19, rojo 14 o menos' + (minItem(L.entry) <= 1 ? ' · tiene algún ítem en 1' : '') + '. Usará su propio promedio desde ' + PERSONAL_MIN + ' encuestas en 4 semanas (lleva ' + L.n + ').';
  }
  /* «Fatiga 4 · Sueño 3 · …» */
  const itemsText = e => KEYS.map(k => SHORT[k] + ' ' + e[k]).join(' · ');

  /* Promedios de un grupo de encuestas (total y por ítem) */
  function stats(list) {
    const v = (list || []).filter(valid);
    if (!v.length) return { n: 0, avg: null, items: null };
    const items = {}; KEYS.forEach(k => { items[k] = Math.round(v.reduce((t, e) => t + e[k], 0) / v.length * 10) / 10; });
    return { n: v.length, avg: Math.round(v.reduce((t, e) => t + total(e), 0) / v.length * 10) / 10, items: items };
  }

  const pure = { KEYS, ITEMS, SHORT, OBS_MAX, SUM_MAX, PERSONAL_MIN, valid, complete, total, minItem, make, compact, fromCompact, light, why, itemsText, stats, label, COLOR_NAME, fmt1 };
  if (typeof module !== 'undefined' && module.exports) module.exports = pure;
  if (!root.document) { root.HalterWellnessPure = pure; return; }

  /* ================== Interfaz (solo en el navegador) ================== */
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* La encuesta (hoja de app.js). st = { ans: {f,s,…}, obs, consent, needConsent } */
  function sheetHTML(st) {
    const ans = st.ans || {};
    let h = '<p class="muted">Responde según cómo llegas hoy. Es obligatoria una vez al día, antes de tu primera sesión, y la ve tu entrenador.</p>';
    if (st.needConsent) {
      h += '<div class="note wb-consent"><p><b>Antes de la primera encuesta</b></p><p class="muted small">Fatiga, sueño, dolor, estrés y ánimo son datos de salud. Se guardan en tu dispositivo y en la nube del equipo, y solo los ven tú y tu entrenador, para ajustar tu entrenamiento. Los detalles están en el aviso de privacidad (Ajustes).</p>' +
        `<label class="opt"><input type="checkbox" data-f="wbok"${st.consent ? ' checked' : ''}><span><b>Entiendo y acepto</b></span></label></div>`;
    }
    ITEMS.forEach(it => {
      h += `<fieldset class="wbq"><legend>${esc(it.name)}</legend><div class="wbrow">`;
      it.opts.forEach((o, i) => {
        const v = 5 - i, on = ans[it.k] === v;
        h += `<label class="wbopt"><input type="radio" name="wb-${it.k}" value="${v}" data-f="wb" data-k="${it.k}"${on ? ' checked' : ''}><span><b>${v}</b><small>${esc(o[0])}</small></span></label>`;
      });
      h += `</div><small class="wbsel" id="wbsel-${it.k}">${esc(label(it.k, ans[it.k]))}</small></fieldset>`;
    });
    h += `<label class="lab" for="wbObs">Observaciones (opcional)</label><textarea class="txt area" id="wbObs" data-f="wbobs" rows="2" maxlength="${OBS_MAX}" placeholder="Ej.: me duele un poco el hombro derecho">${esc(st.obs || '')}</textarea>`;
    h += `<p class="wbtot" id="wbTot" role="status">${totalText(ans)}</p>`;
    h += `<div class="stack"><button class="btn" data-act="wb-go"${ready(st) ? '' : ' disabled'}>Comenzar sesión</button><button class="btn ghost" data-act="sheet-close">Cancelar</button></div>`;
    return h;
  }
  const answered = ans => KEYS.filter(k => okVal((ans || {})[k])).length;
  function totalText(ans) { const n = answered(ans); return n === 5 ? 'Total: <b>' + total(ans) + '/25</b>' : 'Faltan ' + (5 - n) + ' de 5 respuestas'; }
  const ready = st => complete(st.ans) && (!st.needConsent || !!st.consent);
  /* Actualiza la hoja sin redibujarla (así no salta ni pierde el foco) */
  function refreshSheet(st) {
    const d = root.document;
    KEYS.forEach(k => { const el = d.getElementById('wbsel-' + k); if (el) el.textContent = label(k, (st.ans || {})[k]); });
    const t = d.getElementById('wbTot'); if (t) t.innerHTML = totalText(st.ans);
    const b = d.querySelector('[data-act="wb-go"]'); if (b) b.disabled = !ready(st);
  }

  /* ---------- Entrenador: semáforo (resumen «wb» de cada atleta) ---------- */
  const TEAM = { map: {}, asked: {} }, ASK_MS = 60000, TTL = 10 * 60000;
  function parseWb(doc) {
    if (!doc || doc.del || typeof doc.d !== 'string') return [];
    try { return fromCompact(JSON.parse(doc.d)); } catch (e) { return []; }
  }
  /* Pide el resumen de los atletas que faltan (o que se pidieron hace más de 1 min; con reads.js, se reutiliza 10 min) */
  function ensure(remote, uids, rerender, force) {
    if (!remote) return;
    const now = Date.now();
    uids.forEach(uid => {
      if (!force && TEAM.asked[uid] && now - TEAM.asked[uid] < ASK_MS) return;
      TEAM.asked[uid] = now;
      const fetch = () => remote.getDoc('users/' + uid + '/records/wb');
      const put = doc => { const list = parseWb(doc), prev = TEAM.map[uid]; TEAM.map[uid] = { list: list, ok: true }; if (!prev || JSON.stringify(prev.list) !== JSON.stringify(list)) rerender(); };
      if (root.HalterReads && root.HalterReads.swr) root.HalterReads.swr('wb:' + uid, TTL, fetch, put, force).catch(() => { TEAM.map[uid] = TEAM.map[uid] || { list: [], ok: false }; });
      else fetch().then(put, () => { TEAM.map[uid] = TEAM.map[uid] || { list: [], ok: false }; });
    });
  }
  function reset() { TEAM.map = {}; TEAM.asked = {}; }
  const DOT = c => `<i class="wbdot ${c || 'none'}" aria-hidden="true"></i>`;
  function whenText(at) {
    const d = new Date(at), t = new Date(), y = new Date(t.getTime() - DAY), same = (a, b) => a.toDateString() === b.toDateString();
    return same(d, t) ? 'hoy' : same(d, y) ? 'ayer' : d.toLocaleDateString('es-CL', { day: 'numeric', month: 'short' });
  }
  /* Línea corta para la lista de «Equipo» */
  function chip(uid) {
    const x = TEAM.map[uid];
    if (!x) return '<small class="wbl">' + DOT('none') + 'Bienestar: cargando…</small>';
    const L = light(x.list);
    if (!L) return '<small class="wbl">' + DOT('none') + (x.ok ? 'Bienestar: sin encuestas' : 'Bienestar: no se pudo leer') + '</small>';
    return `<small class="wbl">${DOT(L.color)}<span class="sr-only">Semáforo ${COLOR_NAME[L.color]}. </span>Bienestar ${L.total}/25 · ${esc(whenText(L.at))}</small>`;
  }
  /* Tarjeta de la ficha del atleta */
  function card(uid) {
    const x = TEAM.map[uid];
    let h = '<div class="card sec"><span class="eyebrow">Bienestar antes de entrenar</span>';
    if (!x) return h + '<p class="muted">Cargando…</p></div>';
    const L = light(x.list);
    if (!L) return h + `<p class="muted">${x.ok ? 'Aún no responde ninguna encuesta. Se pide antes de cada sesión.' : 'No se pudo leer. Revisa la conexión.'}</p></div>`;
    const e = L.entry;
    h += `<div class="wbbig ${L.color}">${DOT(L.color)}<div><b>${L.total}/25 · ${COLOR_NAME[L.color]}</b><small>Última encuesta: ${esc(whenText(L.at))}${e.disc ? ' (sesión descartada)' : ''}</small></div></div>`;
    h += '<div class="rp-stats wbitems">' + ITEMS.map(it => `<div class="rp-stat" title="${esc(label(it.k, e[it.k]))}"><b>${e[it.k]}</b><small>${esc(SHORT[it.k])}</small></div>`).join('') + '</div>';
    const lows = ITEMS.filter(it => e[it.k] <= 2);
    if (lows.length) h += '<ul class="plain wblow">' + lows.map(it => `<li><b>${esc(it.name)}: ${e[it.k]}</b><small>${esc(label(it.k, e[it.k]))}</small></li>`).join('') + '</ul>';
    if (e.obs) h += `<p class="notes">“${esc(e.obs)}”</p>`;
    h += `<p class="muted small">${esc(why(L))}</p>`;
    const last = x.list.slice(-7).reverse();
    if (last.length > 1) h += '<h3>Últimas encuestas</h3><ul class="plain wbhist">' + last.map((y, i) => { const l = light(x.list.slice(0, x.list.length - i)); return `<li>${DOT(l.color)}<span>${esc(whenText(y.at))}${y.disc ? ' · descartada' : ''}</span><b>${total(y)}/25</b></li>`; }).join('') + '</ul>';
    return h + '<p class="muted small">El detalle de cada sesión, con las observaciones, está en el informe del atleta.</p></div>';
  }

  root.HalterWellness = { pure: pure, sheetHTML: sheetHTML, refreshSheet: refreshSheet, ready: ready, ensure: ensure, reset: reset, chip: chip, card: card, team: TEAM };
  root.HalterWellnessPure = pure;
})(typeof window !== 'undefined' ? window : globalThis);
