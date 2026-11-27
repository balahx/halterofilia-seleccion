/* Pruebas de la encuesta de bienestar (wellness.js): semáforo, resumen, sincronización e informe. Uso: node tests/wellness-unit.js */
const W = require('../wellness.js'), Y = require('../sync.js'), R = require('../report.js');
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? '  ✓ ' : '  ✗ ') + m); };
const DAY = 86400000, T0 = Date.UTC(2026, 10, 2, 12);   // lunes 2-nov-2026
const ymd = ms => new Date(ms).toISOString().slice(0, 10);
const E = (n, vals, extra) => Object.assign({ id: 'w' + n, sid: 's' + n, date: ymd(T0 + n * DAY), at: T0 + n * DAY, f: vals[0], s: vals[1], d: vals[2], e: vals[3], a: vals[4] }, extra || {});

console.log('1. Datos de una encuesta');
ok(W.ITEMS.length === 5 && W.ITEMS.every(i => i.opts.length === 5), 'cinco ítems, cada uno con cinco opciones (5 a 1)');
ok(W.label('f', 5) === 'Muy descansado' && W.label('f', 1) === 'Siempre cansado' && W.label('a', 3) === 'Menos interés que lo habitual en otros o en actividades', 'textos del cuestionario de McLean en español');
ok(W.complete({ f: 4, s: 3, d: 4, e: 4, a: 4 }) && !W.complete({ f: 4, s: 3, d: 4, e: 4 }) && !W.complete({ f: 4, s: 3, d: 4, e: 4, a: 6 }) && !W.complete({ f: 4, s: 3, d: 4, e: 4, a: 2.5 }), 'completa solo con las 5 respuestas de 1 a 5 (enteras)');
ok(W.total({ f: 4, s: 3, d: 4, e: 4, a: 4 }) === 19, 'total = suma de los ítems (5 a 25)');
const m = W.make({ f: 4, s: 3, d: 4, e: 4, a: 4 }, '  me duele\n el hombro  ' + 'x'.repeat(400), 'abc', 1000, '2026-11-02', 'ses1');
ok(m.id === 'abc' && m.sid === 'ses1' && m.date === '2026-11-02' && m.at === 1000 && m.f === 4 && m.obs.startsWith('me duele el hombro') && m.obs.length === W.OBS_MAX, 'make: observaciones limpias y recortadas a ' + W.OBS_MAX + ' caracteres');
ok(!('obs' in W.make({ f: 4, s: 3, d: 4, e: 4, a: 4 }, '   ', 'x', 1, '2026-11-02', null)), 'sin observaciones no se guarda el campo');
ok(W.valid(m) && !W.valid(Object.assign({}, m, { f: 0 })) && !W.valid(Object.assign({}, m, { date: '2-11-2026' })) && !W.valid(Object.assign({}, m, { id: '' })) && !W.valid(null), 'valid rechaza datos malos (los de la nube no son de confianza)');

console.log('2. Semáforo · modo general (menos de 10 encuestas en 4 semanas)');
const one = v => W.light([E(0, v)]);
ok(W.light([]) === null, 'sin encuestas: no hay semáforo');
ok(one([4, 4, 4, 4, 4]).color === 'green' && one([4, 4, 4, 4, 4]).mode === 'general', '20/25 → verde');
ok(one([5, 5, 5, 5, 1]).color === 'yellow', '21/25 con un ítem en 1 → amarillo');
ok(one([4, 4, 4, 4, 3]).color === 'yellow' && one([3, 3, 3, 3, 3]).color === 'yellow', '19 y 15 → amarillo');
ok(one([3, 3, 3, 3, 2]).color === 'red' && one([1, 1, 1, 1, 1]).color === 'red', '14 o menos → rojo');

console.log('3. Semáforo · modo personal (10 o más encuestas en los 28 días anteriores)');
const hist = Array.from({ length: 10 }, (_, i) => E(i, [5, 5, 4, 4, 4]));   // promedio 22
const last = v => W.light(hist.concat([E(12, v)]));
const g = last([5, 5, 4, 4, 3]);   // 21 → 1 bajo
ok(g.mode === 'personal' && g.n === 10 && g.avg === 22 && g.diff === 1 && g.color === 'green', 'promedio 22, hoy 21 (1 bajo) → verde, modo personal');
ok(last([5, 4, 4, 4, 3]).color === 'yellow' && last([4, 4, 4, 4, 3]).color === 'yellow', '2 y 3 bajo su promedio → amarillo');
ok(last([4, 4, 4, 3, 3]).color === 'red', '4 bajo su promedio → rojo');
ok(last([5, 5, 5, 5, 1]).color === 'yellow', 'sobre su promedio pero con un ítem en 1 → amarillo');
const low = Array.from({ length: 10 }, (_, i) => E(i, [3, 3, 3, 2, 3]));   // promedio 14
ok(W.light(low.concat([E(12, [3, 3, 3, 2, 3])])).color === 'red', 'piso de seguridad: 14 o menos es rojo aunque sea su promedio');
const old = Array.from({ length: 10 }, (_, i) => E(i - 40, [5, 5, 5, 5, 5]));
ok(W.light(old.concat([E(0, [4, 4, 4, 4, 3])])).mode === 'general', 'las encuestas de hace más de 28 días no cuentan: vuelve al modo general');
ok(/promedio/.test(W.why(g)) && /Referencia general/.test(W.why(one([4, 4, 4, 4, 4]))), 'explica qué regla usó');

console.log('4. Resumen para «Equipo» (registro wb)');
const many = Array.from({ length: 70 }, (_, i) => E(i, [4, 4, 4, 4, 4], i === 69 ? { obs: 'última' } : i === 5 ? { obs: 'vieja', disc: true } : {}));
const c = W.compact(many);
ok(c.list.length === W.SUM_MAX && c.list[c.list.length - 1].obs === 'última' && c.list.filter(x => x.obs).length === 1, 'guarda las últimas 60 y solo la observación de la última');
ok(c.list.every(x => !('sid' in x) && !('id' in x)), 'sin ids de sesión ni de encuesta');
ok(W.fromCompact(c).length === 60 && W.light(W.fromCompact(c)).total === 20, 'se vuelve a leer y da el mismo semáforo');
ok(W.fromCompact({ list: [{ at: 1, date: 'x', f: 9 }] }).length === 0 && W.fromCompact(null).length === 0, 'un resumen malo no rompe nada');

console.log('5. Sincronización (sync.js)');
const S = { profile: {}, plan: { days: [] }, exercises: [], sessions: [], wellness: [m] };
const recs = Y.toRecords(S);
ok(recs['w_abc'] === JSON.stringify(m) && typeof recs.wb === 'string' && JSON.parse(recs.wb).list.length === 1, 'cada encuesta es un registro w_<id>, más el resumen wb');
ok(Y.typeOf('w_abc') === 'session' && Y.typeOf('wb') === 'session', 'van con t = session (las reglas publicadas lo admiten)');
ok(Y.validRecord('w_abc', m) && !Y.validRecord('w_otro', m) && !Y.validRecord('w_abc', Object.assign({}, m, { a: 7 })), 'validRecord comprueba la clave y los valores');
const S2 = { profile: {}, plan: { days: [] }, exercises: [], sessions: [] };
Y.applyRecord(S2, 'w_abc', m); ok(S2.wellness.length === 1 && S2.wellness[0].id === 'abc', 'applyRecord agrega la encuesta que llega de otro dispositivo');
Y.applyRecord(S2, 'w_abc', Object.assign({}, m, { disc: true })); ok(S2.wellness.length === 1 && S2.wellness[0].disc, 'y la actualiza (sesión descartada)');
Y.removeRecord(S2, 'w_abc'); ok(S2.wellness.length === 0, 'removeRecord la quita');
ok(JSON.parse(Y.toRecords({ profile: {}, plan: { days: [] }, exercises: [], sessions: [], wellness: [] }).wb).list.length === 0, 'sin encuestas el resumen queda vacío (igual al estado inicial: no se sube)');
ok(Y.toRecords({ profile: {}, plan: { days: [] }, exercises: [], sessions: [] }).wb !== undefined, 'un estado antiguo sin «wellness» no falla');

console.log('6. Informe del entrenador (report.js)');
const st = (kg, reps) => ({ kg, reps, pct: 0, rpe: null, done: true, doneAt: 1 });
const it = (src, ex, sets) => ({ block: '', tag: '', raw: src, presc: '', inline: null, sets, alts: [{ p: [{ src, ex, mult: 1, max: false }] }] });
const week = { id: 'e1_1', week: 1, stageId: 'e1', kind: '', sessions: [{ day: 1, name: 'Lunes', items: [it('AA', 'snatch', [{ pct: 70, reps: '3', sets: 2 }])] }, { day: 3, name: 'Miércoles', items: [it('AA', 'snatch', [{ pct: 70, reps: '3', sets: 2 }])] }] };
const sessions = [
  { id: 'r0', date: '2026-11-02', name: 'Lunes', startedAt: T0, endedAt: T0 + 3600000, items: [{ exId: 'snatch', sets: [st(70, '3'), st(70, '3')] }], plan: { planId: 'p1', weekId: 'e1_1', idx: 0 } },
  { id: 'r9', date: '2026-10-20', name: 'Libre', startedAt: T0 - 13 * DAY, endedAt: T0 - 13 * DAY + 1000, items: [{ exId: 'snatch', sets: [st(50, '2')] }] }
];
const wellness = [
  E(0, [4, 3, 4, 4, 4], { sid: 'r0', obs: 'Dormí poco' }),
  E(2, [3, 3, 2, 3, 3], { sid: 'perdida', disc: true, obs: 'Me dolía la rodilla, descarté' }),
  E(-13, [5, 5, 5, 5, 5], { sid: 'r9' })
];
const wr = R.weekReport({ athlete: 'Ana', week, planId: 'p1', stage: '', names: {}, exNames: {}, sessions, wellness, adj: {}, lang: 'es', done: {} });
ok(wr.sessions[0].wb && wr.sessions[0].wb.f === 4 && !wr.sessions[1].wb, 'la sesión registrada trae la encuesta de su día');
const twice = sessions.concat([{ id: 'r1', date: '2026-11-02', name: 'Tarde', startedAt: T0 + 5 * 3600000, endedAt: T0 + 6 * 3600000, items: [], plan: { planId: 'p1', weekId: 'e1_1', idx: 1 } }]);
const by = R.wbBySid({ sessions: twice, wellness });
ok(by.r0 && !by.r1, 'una encuesta por día: va con la primera sesión del día, la segunda no la repite');
ok(R.wbOrphans({ sessions: twice, wellness }, '2026-11-01', '2026-11-08').length === 1, 'sin sesión registrada solo quedan los días sin ninguna sesión');
ok(wr.wb.orphans.length === 1 && wr.wb.orphans[0].disc, 'la encuesta de la sesión descartada aparece aparte');
ok(wr.wb.stats.n === 2 && wr.wb.stats.avg === 16.5, 'promedio de la semana (incluye la descartada): 16,5');
ok(wr.wb.trend.length === 8 && wr.wb.trend[7].from === '2026-11-02' && wr.wb.trend[7].ton === 420 && wr.wb.trend[5].n === 1 && wr.wb.trend[5].ton === 100, 'tendencia de 8 semanas con bienestar, tonelaje y sesiones');
ok(wr.notes.some(n => /encuesta de bienestar/.test(n.label) && n.text === 'Dormí poco') && wr.notes.some(n => /sin sesión/.test(n.label)), 'las observaciones de la encuesta van a «Observaciones del atleta»');
const txt = R.toText(wr);
ok(/Bienestar antes de entrenar: 19\/25 \(Fatiga 4 · Sueño 3 · Dolor 4 · Estrés 4 · Ánimo 4\)/.test(txt) && /Obs\. de la encuesta: Dormí poco/.test(txt), 'texto: ítems, total y observación de la sesión');
ok(/ENCUESTAS SIN SESIÓN REGISTRADA/.test(txt) && /BIENESTAR ANTES DE ENTRENAR/.test(txt) && /Tendencia \(8 semanas\)/.test(txt), 'texto: descartadas, resumen semanal y tendencia');
const dr = R.dayReport({ athlete: 'Ana', date: '2026-11-04', weeks: [week], names: {}, exNames: {}, sessions, wellness, lang: 'es' });
ok(dr.wb.orphans.length === 1 && /Me dolía la rodilla/.test(R.toText(dr)), 'informe del día: muestra la encuesta descartada de ese día');
const nowb = R.weekReport({ athlete: 'Ana', week, planId: 'p1', stage: '', names: {}, exNames: {}, sessions, adj: {}, lang: 'es', done: {} });
ok(nowb.wb.stats.n === 0 && !nowb.sessions[0].wb, 'sin encuestas (versiones anteriores) el informe sigue igual');

console.log(fails ? '\n' + fails + ' fallas' : '\nTodo bien');
process.exit(fails ? 1 : 0);
