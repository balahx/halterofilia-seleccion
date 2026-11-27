/* Pruebas de las funciones puras de la fase 4 (assign.js): hora de corte en Chile, armado de la sesión, avance.
   Uso: node tests/assign-unit.js */
const A = require('../assign.js'), P = require('../plan-import.js');
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? '  ✓ ' : '  ✗ ') + m); };
const iso = ms => new Date(ms).toISOString();

console.log('1. Corte semanal: domingo 23:59 hora de Chile');
// Chile en verano (UTC-3) hasta el 4-abr-2026 y en invierno (UTC-4) hasta el 5-sep-2026
let c = A.cutoffFor(Date.parse('2026-03-30T15:00:00Z'));          // lunes
ok(iso(c) === '2026-04-06T03:59:00.000Z', 'lunes 30-mar → domingo 5-abr 23:59 (UTC-4, ya en horario de invierno) = ' + iso(c));
c = A.cutoffFor(Date.parse('2026-04-10T02:00:00Z'));              // jueves 9-abr 22:00 hora de Chile
ok(iso(c) === '2026-04-13T03:59:00.000Z', 'jueves 9-abr → domingo 12-abr 23:59 (UTC-4) = ' + iso(c));
c = A.cutoffFor(Date.parse('2026-04-13T03:00:00Z'));              // domingo 12-abr 23:00 Chile: aún es hoy
ok(iso(c) === '2026-04-13T03:59:00.000Z', 'domingo 23:00 → ese mismo domingo 23:59');
c = A.cutoffFor(Date.parse('2026-04-13T04:30:00Z'));              // lunes 00:30 Chile (pasó el corte)
ok(iso(c) === '2026-04-20T03:59:00.000Z', 'lunes 00:30 → domingo siguiente');
c = A.cutoffFor(Date.parse('2026-04-11T15:00:00Z'));              // sábado: el fin de semana sigue contando para la semana actual
ok(iso(c) === '2026-04-13T03:59:00.000Z', 'sábado → el domingo de ese fin de semana');
c = A.cutoffFor(Date.parse('2026-11-05T19:00:00Z'));              // jueves 5-nov-2026, hoy
ok(iso(c) === '2026-11-09T02:59:00.000Z', 'jueves 5-nov → domingo 8-nov 23:59 (UTC-3) = ' + iso(c));
// la semana siguiente del corte (mismo día de la semana, 7 días después)
let prev = Date.parse('2026-04-06T03:59:00Z'), nx = A.nextCutoff(prev), d = nx - prev;
ok(iso(nx) === '2026-04-13T03:59:00.000Z', 'siguiente corte tras el 5-abr: ' + iso(nx));
ok(d >= 604800000 - 7200000 && d <= 604800000 + 7200000, 'diferencia dentro de ±2 h de 7 días (cambio de horario): ' + d / 3600000 + ' h');
prev = Date.parse('2026-08-31T03:59:00Z'); nx = A.nextCutoff(prev); d = nx - prev;      // domingo 30-ago (UTC-4) → domingo 6-sep (UTC-3)
ok(Math.abs(d - 604800000) <= 7200000, 'cambio de horario de septiembre también dentro de la tolerancia: ' + d / 3600000 + ' h');
ok(iso(nx) === '2026-09-07T02:59:00.000Z' && A.chile(nx).wd === A.chile(prev).wd, 'el cambio de horario no mueve el día ni la hora: ' + d / 3600000 + ' h');
const ch = A.chile(A.cutoffFor(Date.parse('2026-06-17T12:00:00Z')));
ok(ch.wd === 6 && ch.h === 23 && ch.mi === 59, 'el corte siempre cae domingo 23:59 hora de Chile');
for (let t = Date.parse('2026-01-01T00:00:00Z'); t < Date.parse('2027-01-01T00:00:00Z'); t += 37 * 3600000) {
  const x = A.chile(A.cutoffFor(t)); if (!(x.wd === 6 && x.h === 23 && x.mi === 59) || A.cutoffFor(t) < t) { ok(false, 'corte inválido para ' + iso(t)); break; }
  const y = A.chile(A.nextCutoff(A.cutoffFor(t))); if (!(y.wd === 6 && y.h === 23 && y.mi === 59)) { ok(false, 'siguiente corte inválido para ' + iso(t)); break; }
}
ok(true, 'revisado un año entero cada 37 h: siempre domingo 23:59 y nunca en el pasado');
// Asignaciones que quedaron con el corte del viernes (hasta la 4.11) → domingo 23:59 de esa misma semana
const fri = Date.parse('2026-11-07T02:59:00Z');                  // viernes 6-nov 23:59 (UTC-3)
ok(A.isFridayCut(fri) && !A.isFridayCut(fri + 2 * 86400000), 'se reconoce el corte del viernes y no el del domingo');
ok(iso(A.fridayToSunday(fri)) === '2026-11-09T02:59:00.000Z', 'viernes 6-nov 23:59 → domingo 8-nov 23:59 = ' + iso(A.fridayToSunday(fri)));

console.log('2. Ejercicios del catálogo con id propio en la app');
const slugs = new Set(P.GLOSSARY.map(g => g[3] || P.slug(g[1].replace(/\s*\(.*\)\s*$/, ''))));   // g[3]: id fijo de un ejercicio renombrado (4.22.0)
Object.keys(A.LOCAL).forEach(k => ok(slugs.has(k), 'existe en el glosario: ' + k + ' → ' + A.LOCAL[k]));

console.log('3. Series y ajuste desde 90 %');
const item = { alts: [{ p: [{ src: 'AA', ex: 'snatch' }] }], sets: [{ pct: 70, reps: '3', sets: 3 }, { pct: 92, reps: '1', sets: 2, adjustable: true }, { pct: 100, reps: '', sets: null, max: true, adjustable: true }] };
let sets = A.expandSets(item, {}, 0, 2);
ok(sets.length === 6 && sets[0].pct === 70 && sets[3].pct === 92 && sets[5].max, 'se expande a 3 + 2 + 1 series');
sets = A.expandSets(item, { [A.adjKey(0, 2, 1)]: 95.5 }, 0, 2);
ok(sets[3].pct === 95.5 && sets[3].adjusted && sets[3].basePct === 92, 'el ajuste reemplaza el % de esa prescripción');
sets = A.expandSets(item, { [A.adjKey(0, 2, 0)]: 80 }, 0, 2);
ok(sets[0].pct === 70, 'bajo 90 % no se ajusta aunque venga un valor');
// 4.17.0: tope de 10 series por ejercicio (p. ej. % mal escritos en el Excel que se leían como 100 o más series)
const big = { alts: [{ p: [{ src: 'AA', ex: 'snatch' }] }], sets: [{ pct: 70, reps: '3', sets: 80 }, { pct: 75, reps: '2', sets: 40 }] };
ok(A.MAX_PLAN_SETS === 10 && A.expandSets(big, {}, 0, 0).length === 10, 'una prescripción de 120 series se limita a 10');
ok(A.expandSets(big, {}, 0, 0).every(x => x.pct === 70), 'se conservan las primeras series en su orden');
const many = { alts: [{ p: [{ src: 'AA', ex: 'snatch' }] }], sets: Array.from({ length: 14 }, (_, k) => ({ pct: 50 + k, reps: '1', sets: null })) };
ok(A.expandSets(many, {}, 0, 0).length === 10, '14 porcentajes sueltos (1 serie cada uno) también quedan en 10');
ok(A.expandSets(item, {}, 0, 2).length === 6, 'un ejercicio normal no cambia');

console.log('4. Sesión armada');
const S = { profile: { rounding: 1, rest: 120, bw: 80 }, exercises: [{ id: 'snatch', name: 'Arranque', max: 100, rest: 120 }, { id: 'snpull', name: 'Tirón', max: 0, rest: 90 }] };
const week = { sessions: [{ day: 1, name: 'Lunes', items: [
  { block: 'Técnica arranque', alts: [{ p: [{ src: 'AA', ex: 'snatch' }] }], sets: [{ pct: 70, reps: '3', sets: 2 }, { pct: 92, reps: '1', sets: 1, adjustable: true }] },
  { block: 'Fuerza', alts: [{ p: [{ src: 'jalon AA', ex: 'snatch-pull' }] }], sets: [{ pct: 100, reps: '3', sets: 2 }] },
  { block: 'Fuerza', alts: [{ p: [{ src: 'tall snatch', ex: 'tall-snatch' }, { src: 'Drop AA', ex: 'drop-snatch' }] }], sets: [{ pct: 50, reps: '2', sets: 2 }] },
  { block: 'Otro', alts: [{ p: [{ src: 'Core', ex: 'core-training' }] }], sets: [] }] }] };
const ses = A.buildSession(S, week, 0, { planId: 'p1', weekId: 'e1_3', names: { 'tall-snatch': { en: 'Tall Snatch', es: 'Arranque erguido' } }, adj: { [A.adjKey(0, 0, 1)]: 94 } });
ok(ses.plan.planId === 'p1' && ses.plan.weekId === 'e1_3' && ses.plan.idx === 0 && ses.name === 'Lunes', 'la sesión recuerda el plan, la semana y la posición');
const sn = ses.items.find(i => i.exId === 'snatch');
ok(sn.sets.length === 3 && sn.sets[0].kg === 70 && sn.sets[2].kg === 94 && sn.sets[2].pct === 94, 'kg = máximo × % (con el % ajustado de la tercera serie)');
const pull = ses.items.find(i => i.exId === 'snpull');
ok(pull.sets.length === 2 && pull.sets[0].kg === 0, 'sin máximo propio los kg quedan en 0 para que los anote');
const cx = ses.items.find(i => i.exId.startsWith('cx-'));
ok(cx && cx.sets.length === 2, 'un complejo se arma como un ejercicio con sus series');
ok(S.exercises.some(e => e.id === 'cx-tall-snatch+drop-snatch' && e.name === 'Arranque erguido + drop-snatch' || (e.id.startsWith('cx-') && e.cat === 'cmplx')), 'el complejo se crea como ejercicio de la app');
ok(S.exercises.some(e => e.id === 'core-training') && ses.items.find(i => i.exId === 'core-training').sets.length === 1, 'un ejercicio sin prescripción queda con una serie vacía');
ok(S.exercises.filter(e => e.id === 'snatch').length === 1, 'no duplica ejercicios que ya existen');

console.log('4b. Derivados: máximo propio o, si no lo hay, el del ejercicio principal');
Object.keys(A.DERIVED).forEach(k => ok(slugs.has(k) && slugs.has(A.DERIVED[k][0]), 'derivado válido en el glosario: ' + k + ' ← ' + A.DERIVED[k][0] + ' ×' + A.DERIVED[k][1]));
const S2 = () => ({ profile: { rounding: 1, rest: 120 }, exercises: [{ id: 'snatch', name: 'Arranque', max: 100 }, { id: 'ohsq', name: 'Sentadilla sobre la cabeza', max: 0 }] });
let r2 = A.refMax(S2(), 'overhead-squat');
ok(r2.kg === 120 && r2.how === 'derived', 'sin máximo de sentadilla de arranque: 120 % del arranque = ' + r2.kg);
const S3 = S2(); S3.exercises[1].max = 124; r2 = A.refMax(S3, 'overhead-squat');
ok(r2.kg === 124 && r2.how === 'own', 'con 124 kg propios se usa el propio');
r2 = A.refMax(S2(), 'power-snatch'); ok(r2.kg === 100 && r2.how === 'derived', 'el arranque de potencia se calcula del arranque (100 %)');
r2 = A.refMax(S2(), 'snatch-pull'); ok(r2.kg === 0 && r2.how === 'none', 'un tirón sin máximo ni derivado no inventa kilos');
const wk2 = { sessions: [{ day: 1, name: 'Lunes', items: [{ alts: [{ p: [{ src: 'OHS', ex: 'overhead-squat' }] }], sets: [{ pct: 70, reps: '3', sets: 1 }] },
  { alts: [{ p: [{ src: 'AA', ex: 'snatch' }, { src: 'AASQ', ex: 'overhead-squat' }, { src: 'balance', ex: 'snatch-balance' }] }], sets: [{ pct: 60, reps: '1', sets: 1 }] }] }] };
{ const S3 = { profile: { rest: 120, rounding: 1 }, exercises: [{ id: 'sn', name: 'Arranque', max: 100 }] };
  const wk3 = { sessions: [{ day: 1, name: 'Lunes', items: [{ alts: [{ p: [{ src: 'AA', ex: 'snatch' }] }], sets: [{ pct: 70, reps: '3', sets: 8 }] }, { alts: [{ p: [{ src: 'AA', ex: 'snatch' }] }], sets: [{ pct: 80, reps: '2', sets: 8 }] }] }] };
  const b3 = A.buildSession(S3, wk3, 0, { planId: 'p', weekId: 'w' });
  ok(b3.items.length === 1 && b3.items[0].sets.length === 10, 'el mismo ejercicio repetido en la sesión (8 + 8) también queda en 10 series'); }
let b2 = A.buildSession(S2(), wk2, 0, { planId: 'p', weekId: 'w' });
ok(b2.items[0].sets[0].kg === 84, 'sentadilla de arranque 70 % sin máximo propio = 84 kg');
b2 = A.buildSession(S3, wk2, 0, { planId: 'p', weekId: 'w' });
ok(b2.items[0].sets[0].kg === 87, 'con 124 kg propios, 70 % = 87 kg');
ok(b2.items[1].sets[0].kg === 60 && b2.items[1].exId.startsWith('cx-'), 'complejo arranque + sentadilla + balance: 60 % del arranque = 60 kg');
console.log('4c. Complejos: los de arranque van sobre el Snatch y los de envión sobre el Clean & Jerk (4.23.2)');
const cxItem = pct => ({ alts: [{ p: [{ src: 'AA', ex: 'snatch' }, { src: 'AASQ', ex: 'overhead-squat' }] }], sets: [{ pct: pct, reps: '1', sets: 1 }] });
const cxId = A.exerciseFor(cxItem(100)).id;
const wk3 = pct => ({ sessions: [{ day: 1, name: 'Lunes', items: [cxItem(pct)] }] });
const S4 = () => ({ profile: { rounding: 1, rest: 120 }, exercises: [{ id: 'snatch', name: 'Arranque', max: 100 }] });
let rc = A.refFor(S4(), cxItem(80));
ok(rc.kg === 100 && rc.via === 'snatch', 'arranque + sentadilla sobre la cabeza: se toma el máximo de arranque (100)');
let b4 = A.buildSession(S4(), wk3(120), 0, { planId: 'p', weekId: 'w' });
ok(b4.items[0].sets[0].kg === 120, 'un complejo al 120 % con arranque de 100 kg pide 120 kg');
const S5 = S4(); S5.exercises.push({ id: cxId, name: 'cx', max: 90 });
ok(A.refFor(S5, cxItem(80)).kg === 100, 'aunque exista un «máximo del complejo» guardado, no se usa: sigue el del arranque');
const cleanCx = { alts: [{ p: [{ src: 'CL', ex: 'clean' }, { src: 'FSQ', ex: 'front-squat' }] }], sets: [{ pct: 70, reps: '2', sets: 1 }] };
const SC = { profile: { rounding: 1, rest: 120 }, exercises: [{ id: 'snatch', max: 100 }, { id: 'clean', max: 120 }] };
ok(A.refFor(SC, cleanCx).kg === 0 && A.refFor(SC, cleanCx).need === 'cj', 'cargada + sentadilla frontal sin C&J: sin kilos (pide anotar el C&J), aunque tenga cargada');
SC.exercises.push({ id: 'cj', max: 110 });
ok(A.refFor(SC, cleanCx).kg === 110 && A.refFor(SC, cleanCx).via === 'cj', 'cargada + sentadilla frontal: máximo de C&J (110), no el de cargada (120)');
const pauseItem = { alts: [{ p: [{ src: 'AA P2° jalon', ex: 'snatch-with-above-knee-pause-snatch-pull' }] }], sets: [{ pct: 50, reps: '6-8', sets: 2 }] };
const pnames = { 'snatch-with-above-knee-pause-snatch-pull': { en: 'Snatch with Above-Knee Pause + Snatch Pull', es: 'Arranque con pausa sobre rodilla + tirón' } };
ok(A.exerciseFor(pauseItem, pnames).cat === 'cmplx', 'un ejercicio del glosario con «A + B» en el nombre se trata como complejo');
ok(A.buildSession(S4(), { sessions: [{ day: 1, name: 'L', items: [pauseItem] }] }, 0, { planId: 'p', weekId: 'w', names: pnames }).items[0].sets[0].kg === 50, 'arranque con pausa + tirón al 50 %: sobre el máximo de arranque (100) = 50 kg');
const S7 = { profile: { rounding: 1, rest: 120 }, exercises: [{ id: 'snatch', name: 'Arranque', max: 0 }, { id: 'ohsq', name: 'OHS', max: 110 }] };
ok(A.refFor(S7, cxItem(80)).kg === 0 && A.refFor(S7, cxItem(80)).need === 'snatch', 'complejo de arranque sin Snatch: sin kilos, no usa la sentadilla sobre la cabeza (110)');

console.log('4d. Complejos que estaban mal (27-nov): nunca toman tirón, frontal, jerk ni arranque de fuerza');
const Pt = (src, ex) => ({ src: src, ex: ex });
const cxOf = (...ps) => ({ alts: [{ p: ps }], sets: [{ pct: 80, reps: '1', sets: 1 }] });
const SM = { profile: { rounding: 1, rest: 120 }, exercises: [{ id: 'snatch', max: 100 }, { id: 'cj', max: 125 }, { id: 'clean', max: 130 }, { id: 'jerk', max: 128 },
  { id: 'psnatch', max: 85 }, { id: 'snpull', max: 115 }, { id: 'fsq', max: 150 }, { id: 'ohsq', max: 110 }] };
const casos = [
  [cxOf(Pt('C&J', 'clean-and-jerk'), Pt('jerk', 'split-jerk')), 125, 'C&J + jerk → C&J (no el jerk)'],
  [cxOf(Pt('C&J', 'clean-and-jerk'), Pt('frontSQ', 'front-squat'), Pt('jerk', 'split-jerk')), 125, 'C&J + frontal + jerk → C&J (no la frontal)'],
  [cxOf(Pt('clean', 'clean'), Pt('frontSQ', 'front-squat'), Pt('jerk', 'split-jerk')), 125, 'cargada + frontal + jerk → C&J'],
  [cxOf(Pt('pause push press', 'paused-push-press'), Pt('pushjerk', 'push-jerk')), 125, 'push press pausado + push jerk → C&J'],
  [cxOf(Pt('Jerk drive', 'jerk-drive-and-immediate-rack-re-catch'), Pt('power jerk', 'power-jerk')), 125, 'jerk drive + power jerk → C&J'],
  [cxOf(Pt('jerk balance', 'jerk-balance'), Pt('jerk', 'split-jerk')), 125, 'jerk balance + jerk → C&J'],
  [cxOf(Pt('droptosplit', 'drop-to-split'), Pt('jerk btn', 'behind-the-neck-jerk')), 125, 'drop to split + jerk detrás del cuello → C&J'],
  [cxOf(Pt('Clean long pull', 'clean-long-pull'), Pt('floatingclean', 'floating-clean')), 125, 'tirón largo + cargada flotante → C&J (no la cargada)'],
  [cxOf(Pt('FSQ', 'front-squat'), Pt('jerk', 'split-jerk')), 125, 'frontal + jerk → C&J'],
  [cxOf(Pt('Aafuerza', 'power-snatch'), Pt('heaving AA balance', 'heaving-snatch-balance')), 100, 'AA fuerza + balance → Snatch (no el arranque de fuerza)'],
  [cxOf(Pt('jalon AA', 'snatch-pull'), Pt('AA', 'snatch')), 100, 'tirón + arranque → Snatch (no el tirón)'],
  [cxOf(Pt('tall snatch', 'tall-snatch'), Pt('Drop AA', 'drop-snatch')), 100, 'tall snatch + drop → Snatch'],
  [cxOf(Pt('Final AA', 'parallel-thigh-snatch-balance'), Pt('AA', 'snatch')), 100, 'final AA + AA → Snatch'],
  [cxOf(Pt('AA', 'snatch'), Pt('AASQ', 'overhead-squat'), Pt('balance', 'snatch-balance')), 100, 'AA + sentadilla + balance (a + b + c) → Snatch'],
  [cxOf(Pt('2hangsnatchbajo rod', 'below-knee-hang-snatch'), Pt('hanghighpull', 'hang-high-pull')), 100, '2 arranques bajo rodilla + tirón alto → Snatch'],
  [cxOf(Pt('clean', 'clean'), Pt('hanghighpullbajorod', 'below-knee-hang-high-pull')), 125, 'cargada + tirón alto bajo rodilla → C&J'],
  [cxOf(Pt('AA P2° jalon', 'snatch-with-above-knee-pause-snatch-pull')), 100, 'arranque con pausa + tirón (un solo término con «+») → Snatch'],
];
casos.forEach(c => { const r = A.refFor(SM, c[0]); ok(r.kg === c[1] && r.how === 'complex', c[2] + ' (' + r.kg + ' kg)'); });
ok(A.refFor(SM, cxOf(Pt('C&J', 'clean-and-jerk'))).kg === 125, 'C&J solo = máximo de «Dos tiempos» (125)');
ok(A.refFor(SM, cxOf(Pt('clean', 'clean'))).kg === 130, 'un ejercicio solo sigue con su máximo propio (cargada 130)');
ok(A.refFor(SM, cxOf(Pt('AA fuerza', 'power-snatch'), Pt('drop', 'drop-set'))).kg === 85 && !A.isComplex([Pt('AA fuerza', 'power-snatch'), Pt('drop', 'drop-set')]), '«AA fuerza + drop» no es complejo: sigue el arranque de fuerza (85)');
ok(A.refFor(SM, cxOf(Pt('AA fuerza', 'power-snatch'))).kg === 85, 'el arranque de fuerza solo sigue con su máximo propio (85)');
ok(A.exerciseFor(cxOf(Pt('C&J', 'clean-and-jerk'))).id === 'cj', 'el C&J del plan se registra en «Dos tiempos»');
ok(A.exerciseFor(cxOf(Pt('C&J', 'clean-and-jerk'), Pt('jerk', 'split-jerk'))).id === 'cx-clean-and-jerk+jerk', 'los complejos con C&J conservan su id (no se parte el historial)');
const bs = A.buildSession(JSON.parse(JSON.stringify(SM)), { sessions: [{ day: 1, name: 'L', items: [cxOf(Pt('C&J', 'clean-and-jerk'), Pt('frontSQ', 'front-squat'), Pt('jerk', 'split-jerk'))] }] }, 0, { planId: 'p', weekId: 'w' });
ok(bs.items[0].sets[0].kg === 100, 'C&J + frontal + jerk al 80 % con C&J de 125 = 100 kg');

ok(A.exerciseFor({ alts: [{ p: [{ src: 'AA', ex: 'snatch' }, { src: 'OHS', ex: 'overhead-squat' }] }] }).id === 'cx-snoh', 'el complejo arranque + sentadilla sobre la cabeza comparte id con el de la app (mismo máximo)');
const SF = { profile: { rounding: 1, rest: 120 }, exercises: [{ id: 'snatch', name: 'Arranque', max: 100 }] };
ok(A.refMax(SF, 'overhead-squat').kg === 120 && !A.refMax(SF, 'overhead-squat').set, 'derivado por defecto: 120 % del arranque');
ok(A.refMax(SF, 'overhead-squat', { 'f_overhead-squat': 130 }).kg === 130 && A.refMax(SF, 'overhead-squat', { 'f_overhead-squat': 130 }).set === true, 'el entrenador indica 130 %: 130 kg');
ok(A.refMax({ profile: SF.profile, exercises: [{ id: 'snatch', max: 100 }, { id: 'ohsq', max: 124 }] }, 'overhead-squat', { 'f_overhead-squat': 130 }).kg === 124, 'con máximo propio el factor no se usa');
const nm = { snatch: { en: 'Snatch', es: 'Arranque' } };
ok(A.both({ ex: 'snatch', src: 'AA' }, nm, 'en').p === 'Snatch' && A.both({ ex: 'snatch', src: 'AA' }, nm, 'en').s === 'Arranque', 'inglés principal y español debajo');
ok(A.both({ ex: 'snatch', src: 'AA' }, nm, 'es').p === 'Arranque' && A.both({ ex: 'snatch', src: 'AA' }, nm, 'es').s === 'Snatch', 'al cambiar el ajuste se invierte');
ok(A.both({ ex: 'zzz', src: 'ejercicio raro' }, nm, 'en').p === 'ejercicio raro', 'sin catálogo usa el texto de la planilla');

console.log('5. Pasar a la semana siguiente');
const asg = { weekEndsAt: Date.parse('2026-11-07T02:59:00Z') }, wk = { next: 'e1_4', kind: '', sessions: [{ name: 'Lunes' }, { name: 'Viernes' }] };
let st = A.advanceState(asg, wk, { 0: true }, asg.weekEndsAt + 1000);
ok(!st.ok && /Falta cumplir una sesión/.test(st.why) && /Viernes/.test(st.why), 'con solo la primera sesión cumplida no se habilita, y dice cuál falta');
st = A.advanceState(asg, wk, { 1: true }, asg.weekEndsAt + 1000);
ok(!st.ok && /Lunes/.test(st.why), 'con solo la última cumplida tampoco (S5: se exigen todas)');
st = A.advanceState(asg, wk, {}, asg.weekEndsAt + 1000);
ok(!st.ok && /Faltan 2 sesiones/.test(st.why), 'sin ninguna: dice cuántas faltan');
st = A.advanceState(asg, wk, { 0: true, 1: true }, asg.weekEndsAt - 60000);
ok(!st.ok && /Se habilita/.test(st.why), 'antes del corte no se habilita');
st = A.advanceState(asg, wk, { 0: true, 1: true }, asg.weekEndsAt);
ok(st.ok, 'con todas las sesiones cumplidas y pasado el corte, sí');
const wk9 = { next: 'x', kind: '', sessions: Array.from({ length: 9 }, (_, i) => ({ name: 'S' + (i + 1) })) };
st = A.advanceState(asg, wk9, { 0: true, 1: true, 2: true, 3: true, 4: true, 8: true }, asg.weekEndsAt);
ok(st.ok, 'con más de 7 sesiones se exigen las 5 primeras y la última (como las reglas)');
st = A.advanceState(asg, wk9, { 0: true, 1: true, 2: true, 3: true, 4: true }, asg.weekEndsAt);
ok(!st.ok, 'con más de 7 sesiones, sin la última no avanza');
st = A.advanceState(asg, { next: '', sessions: [] }, {}, asg.weekEndsAt + 1);
ok(!st.ok && /última semana/.test(st.why), 'la última semana del plan no avanza');
st = A.advanceState(asg, { next: 'x', kind: 'transition', sessions: [{}, {}] }, {}, asg.weekEndsAt + 1);
ok(st.ok, 'una semana de transición no exige sesiones cumplidas');

console.log(fails ? '\nFALLAS: ' + fails : '\nTodo bien');
process.exit(fails ? 1 : 0);
