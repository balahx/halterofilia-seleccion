/* 4.26.0: cálculos del panel del equipo (team.js, parte pura). Uso: node tests/team-unit.js */
const T = require('../team.js');
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? '  ✓ ' : '  ✗ ') + m); };
const rec = (id, t, o, at) => ({ id, t, d: JSON.stringify(o), at: at || 1 });
const set = (kg, reps, done, miss) => ({ kg, reps, done: done !== false, miss: !!miss });
const ses = (id, date, items, extra) => rec('s_' + id, 'session', Object.assign({ id, date, name: 'S ' + id, startedAt: 1, endedAt: 2, items }, extra || {}));

console.log('1. Fechas');
ok(T.mondayOf('2026-12-02') === '2026-11-30' && T.mondayOf('2026-12-06') === '2026-11-30' && T.mondayOf('2026-11-30') === '2026-11-30', 'lunes de la semana (miércoles, domingo y el mismo lunes)');
ok(T.addYmd('2026-12-31', 1) === '2027-01-01' && T.daysBetween('2026-11-28', '2026-12-02') === 4, 'sumar días y contar días entre fechas');
ok(T.repsOf('3') === 3 && T.repsOf('1+2') === 3 && T.repsOf('') === 0, 'repeticiones simples y de complejos');

console.log('2. Registros → sesiones, máximos y perfil');
const list = [
  ses('a', '2026-12-01', [{ exId: 'snatch', p: 3, sets: [set(70, '3'), set(70, '3'), set(75, '2', true, true)] }], { plan: { planId: 'p1', weekId: 'w1', idx: 0 } }),
  ses('b', '2026-11-30', [{ exId: 'cj', p: 2, sets: [set(90, '1+1'), set(90, '1+1')] }], { plan: { planId: 'p1', weekId: 'w1', idx: 1 }, skip: [{ exId: 'fsq', p: 4 }] }),
  ses('c', '2026-11-20', [{ exId: 'bsq', sets: [set(100, '5')] }]),
  ses('old', '2026-09-01', [{ exId: 'bsq', sets: [set(80, '5')] }]),
  rec('s_open', 'session', { id: 'open', date: '2026-12-02', items: [{ exId: 'snatch', sets: [set(50, '3')] }] }),   // sin terminar: no cuenta
  rec('s_bad', 'session', '{roto'),
  { id: 's_raw', t: 'session', d: '{"id":"x"' },
  rec('e_snatch', 'exercise', { id: 'snatch', name: 'Arranque', max: 80, maxDate: '2026-11-15' }),
  rec('e_cj', 'exercise', { id: 'cj', name: 'Envión', max: '101,5' }),
  rec('profile', 'profile', { bw: 73.4, sex: 'M' }),
  rec('w_1', 'wb', { id: '1' }),
  Object.assign(rec('s_del', 'session', { id: 'del', date: '2026-12-01', endedAt: 2, items: [] }), { del: true })
];
const P = T.parse(list);
ok(P.sessions.length === 4 && P.sessions[0].id === 'old' && P.sessions[3].id === 'a', 'solo sesiones terminadas, válidas y no borradas, ordenadas por fecha');
ok(P.ex.snatch.max === 80 && P.ex.cj.max === 101.5 && P.profile.bw === 73.4, 'máximos (con coma decimal) y perfil');

console.log('3. Indicadores');
const st = T.stats(P, { today: '2026-12-02', planId: 'p1', weekId: 'w1', weekSessions: 3 });
ok(st.last === '2026-12-01' && st.daysOff === 1, 'último entrenamiento: ayer');
ok(st.weekN === 2 && st.weekTon === 70 * 3 * 2 + 90 * 2 * 2, 'semana actual: 2 sesiones y su tonelaje (sin la serie fallada; complejo 1+1 = 2 reps)');
ok(st.weekDone === 2 && st.weekPlan === 3 && st.weekIdx.join() === '0,1', 'sesiones de la semana asignada: 2 de 3');
ok(st.cump4 === Math.round((2 + 2) / (3 + 2 + 4) * 100), 'cumplimiento 4 semanas: series hechas / planificadas, con los ejercicios omitidos');
ok(st.sn === 80 && st.cj === 101.5 && st.total === 181.5 && st.snDate === '2026-11-15' && st.bw === 73.4, 'máximos, total y peso corporal');
ok(st.tonWeeks.length === 8 && st.tonWeeks[7].from === '2026-11-30' && st.tonWeeks[7].ton === st.weekTon && st.tonWeeks[5].from === '2026-11-16' && st.tonWeeks[5].ton === 500 && st.tonWeeks[5].n === 1, 'tonelaje de 8 semanas (lunes a domingo)');
ok(st.recent[0].date === '2026-12-01' && st.recent[0].cump === 67 && st.recent[0].origin === 'plan' && st.recent.find(x => x.date === '2026-11-20').origin === 'libre', 'últimas sesiones con cumplimiento y origen');
const other = T.stats(P, { today: '2026-12-02', planId: 'p1', weekId: 'w9', weekSessions: 2 });
ok(other.weekDone === 0, 'otra semana asignada: 0 hechas');
const none = T.stats(T.parse([]), { today: '2026-12-02' });
ok(none.last === null && none.daysOff === null && none.cump4 === null && none.total === 0 && none.n === 0, 'sin registros: todo vacío');

console.log('4. Motivos de atención');
const r1 = T.reasons(st, { color: 'red' }, { has: true, stale: false });
ok(r1.length === 1 && r1[0].k === 'wb' && r1[0].bad, 'bienestar en rojo');
ok(T.reasons(Object.assign({}, st, { daysOff: 6 }), { color: 'green' }, { has: false }).map(x => x.k).join() === 'wk,off', 'sin semana y 6 días sin entrenar');
ok(T.reasons(st, null, { has: true, stale: true })[0].t === 'Semana que ya no existe', 'semana que ya no existe');
ok(T.reasons(none, null, { has: true })[0].t === 'Sin entrenamientos registrados', 'nunca registró un entrenamiento');
ok(T.reasons(null, null, { has: true }).length === 0, 'mientras carga, sin motivos');

console.log('5. Bienestar del equipo por día');
const D = 86400000, base = Date.UTC(2026, 11, 2, 15);
const e = (ago, v, id) => ({ id: id || 'e' + ago + v, at: base - ago * D, date: new Date(base - ago * D).toISOString().slice(0, 10), f: v, s: v, d: v, e: v, a: v });
const days = T.wbDays({ u1: [e(0, 5), e(1, 2)], u2: [e(0, 2), e(0, 3, 'tarde')], u3: [e(20, 4)] }, '2026-12-02', 14);
const today = days[13], yest = days[12];
ok(days.length === 14 && today.date === '2026-12-02' && days[0].date === '2026-11-19', '14 días hasta hoy');
ok(today.n === 2 && today.avg === (25 + 15) / 2 && today.green === 1 && today.yellow === 1, 'hoy: la última encuesta de cada atleta (u2 respondió dos veces) y su color');
ok(yest.n === 1 && yest.red === 1 && yest.reds[0] === 'u1', 'ayer: u1 en rojo');
ok(days[5].n === 0 && days[5].avg === null, 'día sin encuestas');

console.log(fails ? 'FALLAS: ' + fails : 'Todo bien');
process.exit(fails ? 1 : 0);
