/* Pruebas del Excel del entrenador (export.js, 4.25.0): escritor .xlsx, hojas por atleta y del equipo. Uso: node tests/export-unit.js
   Si se pasa una carpeta (node tests/export-unit.js /tmp/x) deja ahí los .xlsx de ejemplo para abrirlos con Excel o LibreOffice. */
const X = require('../export.js'), R = require('../report.js'), fs = require('fs'), path = require('path');
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? '  ✓ ' : '  ✗ ') + m); };
const OUT = process.argv[2] || '';
const DAY = 86400000, T0 = Date.UTC(2026, 10, 2, 12);   // lunes 2-nov-2026
const ymd = ms => new Date(ms).toISOString().slice(0, 10);

const { unzip, cells, sheetByName, col, colVals } = require('./xlsx-read.js');

(async () => {
  console.log('1. Escritor de .xlsx');
  ok(X.crc32(new TextEncoder().encode('123456789')) === 0xCBF43926, 'CRC-32 correcto');
  ok(X.colName(0) === 'A' && X.colName(25) === 'Z' && X.colName(26) === 'AA' && X.colName(701) === 'ZZ' && X.colName(702) === 'AAA', 'nombres de columna A, Z, AA, ZZ, AAA');
  ok(X.serial('2024-01-01') === 45292 && X.serial('1900-03-01') === 61, 'fechas como número de serie de Excel');
  const nm = X.sheetNames(['Bienestar', 'bienestar', 'a/b:c*?[d]', 'x'.repeat(40)]);
  ok(nm[0] === 'Bienestar' && nm[1] === 'bienestar 2' && !/[:\\/?*[\]]/.test(nm[2]) && nm[3].length === 31, 'nombres de hoja válidos y sin repetir');
  const tiny = [{ name: 'Prueba', cols: [{ h: 'Texto' }, { h: 'Número', t: 'n' }, { h: 'Fecha', t: 'd' }], rows: [['a & <b> "c"', 3.5, '2026-11-02'], [' con espacios ', null, ''], ['\u0001control', NaN, 'no-fecha']] }];
  for (const compress of [false, undefined]) {
    const f = unzip(await X.xlsx(tiny, { when: T0, compress: compress }));
    const sh = cells(f['xl/worksheets/sheet1.xml'].text);
    ok(['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'docProps/core.xml', 'xl/worksheets/sheet1.xml'].every(n => f[n]), (compress === false ? 'sin comprimir' : 'comprimido') + ': ZIP legible con todas las partes y CRC correcto');
    ok(sh.A2 === 'a & <b> "c"' && sh.B2 === 3.5 && sh.C2 === X.serial('2026-11-02') && sh.A3 === ' con espacios ' && sh.B3 === undefined && sh.A4 === 'control' && sh.B4 === undefined && sh.C4 === 'no-fecha', 'texto escapado, números, fechas, vacíos y caracteres de control');
    if (compress === undefined) ok(Object.values(f).some(x => x.method === 8) || typeof CompressionStream !== 'function', 'comprime cuando el entorno lo permite');
  }

  console.log('2. Excel de un atleta (informe semanal)');
  const W = require('../wellness.js');
  const E = (dDays, v, extra) => Object.assign({ id: 'w' + dDays, date: ymd(T0 + dDays * DAY), at: T0 + dDays * DAY - 3600000, f: v[0], s: v[1], d: v[2], e: v[3], a: v[4] }, extra || {});
  const st = (kg, reps, extra) => Object.assign({ kg, reps, pct: 70, rpe: 7, done: true }, extra || {});
  const it = (src, ex, sets) => ({ block: '', tag: '', raw: src, presc: '', inline: null, sets, alts: [{ p: [{ src, ex, mult: 1, max: false }] }] });
  const week = { id: 'e1_1', week: 1, stageId: 'e1', kind: '', sessions: [{ day: 1, name: 'Lunes', items: [it('AA', 'snatch', [{ pct: 70, reps: '3', sets: 2 }])] }, { day: 3, name: 'Miércoles', items: [it('AA', 'snatch', [{ pct: 75, reps: '2', sets: 2 }])] }] };
  const names = { snatch: { en: 'Snatch', es: 'Arranque' } };
  const sessions = [
    { id: 'r0', date: '2026-11-02', name: 'Lunes', startedAt: T0, endedAt: T0 + 3600000, notes: 'Buena sesión', items: [{ exId: 'snatch', note: 'Rodilla bien', sets: [st(70, '3'), st(72.5, '3', { miss: true })] }], plan: { planId: 'p1', weekId: 'e1_1', idx: 0 } },
    { id: 'r1', date: '2026-11-05', name: 'Técnica', startedAt: T0 + 3 * DAY, endedAt: T0 + 3 * DAY + 1800000, items: [{ exId: 'press', sets: [st(40, '5', { pct: 0, rpe: '' })] }] },
    { id: 'r9', date: '2026-10-20', name: 'Libre', startedAt: T0 - 13 * DAY, endedAt: T0 - 13 * DAY + 1000, items: [{ exId: 'snatch', sets: [st(50, '2')] }] }
  ];
  const wellness = [E(0, [4, 3, 4, 4, 4], { sid: 'r0', obs: 'Dormí poco' }), E(2, [3, 3, 2, 3, 1], { sid: 'perdida', disc: true, obs: 'Me dolía la rodilla' }), E(-13, [5, 5, 5, 5, 5], { sid: 'r9' }), E(3, [4, 4, 4, 4, 4], { sid: 'r1' })];
  const exNames = { press: { en: 'Strict Press', es: 'Press estricto' } };
  const rep = R.weekReport({ athlete: 'Ana Pérez', week, planId: 'p1', stage: 'Etapa 1', names, exNames, sessions, wellness, adj: {}, lang: 'es', done: { p1_e1_1_0: T0 + 3600000 } });
  const e = X.fromReport(rep, { sessions, wellness, exNames, lang: 'es', today: '2026-11-04' });
  ok(e.from === '2026-11-02' && e.to === '2026-11-08' && e.ses.length === 3 && e.plan.planned === 2 && e.plan.done === 1, 'rango lunes a domingo, 2 sesiones del plan (1 hecha) y 1 libre');
  const sh1 = X.sheets([e], { kind: 'athlete', title: 'Ana Pérez · ' + rep.title, from: e.from, to: e.to, by: 'cristian@correo.cl', when: T0 });
  ok(sh1.map(s => s.name).join(',') === 'Resumen,Sesiones,Series,Bienestar,Tendencia,Observaciones,Notas', 'siete hojas');
  const f1 = unzip(await X.xlsx(sh1, { when: T0 }));
  const res = sheetByName(f1, 'Resumen');
  ok(res[col(res, 'Atleta') + '2'] === 'Ana Pérez' && /Semana 1/.test(res[col(res, 'Informe') + '2']) && res[col(res, 'Sesiones del plan (planificadas)') + '2'] === 2 && res[col(res, 'Sesiones del plan (registradas)') + '2'] === 1 && res[col(res, 'Sesiones registradas (total)') + '2'] === 2, 'Resumen: atleta, informe y sesiones');
  ok(res[col(res, 'Tonelaje (kg)') + '2'] === 410 && res[col(res, 'Series hechas') + '2'] === 2 && res[col(res, 'Series planificadas') + '2'] === 4, 'Resumen: tonelaje sin la serie fallada (70×3 + 40×5 = 410) y series');
  ok(res[col(res, 'Encuestas de bienestar') + '2'] === 3 && res[col(res, 'Bienestar medio (/25)') + '2'] === 17 && res[col(res, 'Semáforo de la última encuesta') + '2'] === 'verde', 'Resumen: 3 encuestas de la semana, promedio 17 y semáforo de la última');
  const ses = sheetByName(f1, 'Sesiones');
  const est = colVals(ses, 'Estado');
  ok(est.includes('Parcial') && est.includes('Sin registrar') && colVals(ses, 'Ejercicio').includes('Arranque') && colVals(ses, 'Ejercicio (otro idioma)').includes('Snatch'), 'Sesiones: estados y nombres en los dos idiomas');
  ok(colVals(ses, 'Series falladas').includes(1) && colVals(ses, '% planificado').includes('70 %') && colVals(ses, 'Observación del ejercicio').includes('Rodilla bien') && colVals(ses, 'Cumplida (hora del servidor)').some(v => /2026/.test(v || '')), 'Sesiones: fallada, % planificado, observación y hora de cumplida');
  const ser = sheetByName(f1, 'Series');
  ok(colVals(ser, 'Kg').join(',') === '70,72.5,40' && colVals(ser, 'Fallada').join(',') === 'no,sí,no' && colVals(ser, 'Ejercicio').includes('Press estricto (Strict Press)'), 'Series: kilos, fallada y nombre de ejercicio propio del atleta');
  const wb = sheetByName(f1, 'Bienestar');
  ok(colVals(wb, 'Total (/25)').join(',') === '19,12,20' && colVals(wb, 'Sesión de ese día').join('|') === 'Lunes|Sin sesión registrada|Técnica' && colVals(wb, 'Sesión descartada').join(',') === 'no,sí,no', 'Bienestar: totales, sesión del día y descartada');
  ok(colVals(wb, 'Semáforo').join(',') === 'amarillo,rojo,verde' && colVals(wb, 'Observación').includes('Me dolía la rodilla'), 'Bienestar: semáforo por encuesta (amarillo, rojo, verde) y observaciones');
  const tr = sheetByName(f1, 'Tendencia');
  ok(colVals(tr, 'Semana del').length === 8 && colVals(tr, 'Semana del')[7] === X.serial('2026-11-02') && colVals(tr, 'Tonelaje (kg)')[7] === 410, 'Tendencia: 8 semanas, la última con su tonelaje');
  const ob = sheetByName(f1, 'Observaciones'), tipos = colVals(ob, 'Tipo');
  ok(['Ejercicio', 'Encuesta de bienestar', 'Sesión', 'Encuesta sin sesión registrada'].every(t => tipos.includes(t)) && colVals(ob, 'Texto').includes('Buena sesión'), 'Observaciones: de ejercicio, sesión, encuesta y encuesta sin sesión');
  const notas = sheetByName(f1, 'Notas');
  ok(/datos personales y de salud/.test(Object.values(notas).join(' ')) && /cristian@correo\.cl/.test(Object.values(notas).join(' ')), 'Notas: aviso de privacidad y quién lo generó');

  console.log('3. Excel de un atleta (informe del día)');
  const dr = R.dayReport({ athlete: 'Ana Pérez', date: '2026-11-04', weeks: [week], names, exNames, sessions, wellness, lang: 'es' });
  const ed = X.fromReport(dr, { sessions, wellness, exNames, lang: 'es', date: '2026-11-04' });
  const shd = X.sheets([ed], { kind: 'athlete', title: 'día', from: ed.from, to: ed.to });
  ok(ed.from === '2026-11-04' && ed.to === '2026-11-04' && shd[3].rows.length === 1 && shd[3].rows[0][11] === 'sí' && shd[1].rows.length === 0, 'día sin sesiones: trae la encuesta descartada de ese día');

  console.log('4. Excel del equipo (rango de fechas)');
  const plans = { p1: { name: 'Nivel 1', weeks: [week] } };
  const ana = X.teamEntry({ athlete: 'Ana Pérez', uid: 'u1', current: 'Nivel 1 · Semana 1', sessions, wellness, exNames, names, lang: 'es', from: '2026-11-02', to: '2026-11-08', plans, adjFor: (p, w) => (p === 'p1' && w === 'e1_1' ? {} : null) });
  const beto = X.teamEntry({ athlete: 'Beto', uid: 'u2', current: '', sessions: [{ id: 'b1', date: '2026-11-03', name: 'Rutina A', routine: { name: 'Fuerza' }, startedAt: T0 + DAY, endedAt: T0 + DAY + 1000, items: [{ exId: 'snatch', sets: [st(60, '2')] }] }, { id: 'b0', date: '2026-10-01', name: 'Vieja', startedAt: 1, endedAt: 2, items: [] }],
    wellness: [E(1, [2, 2, 2, 2, 2], { sid: 'b1' })], exNames: { snatch: { en: 'Snatch' } }, names, lang: 'es', from: '2026-11-02', to: '2026-11-08', plans });
  ok(ana.ses.length === 2 && /Plan «Nivel 1» · Semana 1 · Lunes/.test(ana.ses[0].origin) && ana.ses[0].items[0].planned.n === 2 && ana.ses[1].origin === 'Sesión libre', 'atleta del plan: lo planificado sale de su plan y semana; libre aparte');
  ok(beto.ses.length === 1 && beto.ses[0].origin === 'Rutina «Fuerza»', 'solo sesiones del rango; rutina con su nombre');
  const sht = X.sheets([beto, ana], { kind: 'team', title: 'Equipo', from: '2026-11-02', to: '2026-11-08', when: T0 });
  const ft = unzip(await X.xlsx(sht, { when: T0 }));
  const rt = sheetByName(ft, 'Resumen');
  ok(rt.A2 === 'Ana Pérez' && rt.A3 === 'Beto' && rt[col(rt, 'Semana asignada hoy') + '2'] === 'Nivel 1 · Semana 1' && !col(rt, 'Sesiones del plan (planificadas)'), 'Resumen del equipo: un atleta por fila, ordenados, con su semana asignada');
  ok(rt[col(rt, 'Semáforo de la última encuesta') + '3'] === 'rojo' && rt[col(rt, 'Bienestar medio (/25)') + '3'] === 10, 'Resumen del equipo: bienestar y semáforo por atleta');
  const wbt = sheetByName(ft, 'Bienestar');
  ok(colVals(wbt, 'Atleta').join(',') === 'Ana Pérez,Ana Pérez,Ana Pérez,Beto', 'Bienestar del equipo: columna Atleta para filtrar');
  ok(colVals(sheetByName(ft, 'Tendencia'), 'Atleta').length === 16, 'Tendencia del equipo: 8 semanas por atleta');
  ok(/Las sesiones del plan que no se registraron no aparecen/.test(Object.values(sheetByName(ft, 'Notas')).join(' ')), 'Notas del equipo: explica el alcance');

  console.log('5. Rango, nombres de archivo y vacío');
  ok(JSON.stringify(X.range('this', '2026-12-02')) === JSON.stringify({ from: '2026-11-30', to: '2026-12-06' }) && X.range('last', '2026-12-02').from === '2026-11-23' && X.range('4w', '2026-12-02').from === '2026-11-09', 'atajos: esta semana, semana pasada y últimas 4 semanas');
  ok(X.checkRange('2026-12-02', '2026-12-01') !== '' && X.checkRange('2025-01-01', '2026-12-01') !== '' && X.checkRange('', '2026-12-01') !== '' && X.checkRange('2026-12-01', '2026-12-01') === '', 'valida el rango (orden, máximo un año, fechas vacías)');
  ok(X.fileName({ kind: 'athlete', athlete: 'Ana Pérez Ñuñez', week: '3' }) === 'informe-ana-perez-nunez-semana-3.xlsx' && X.fileName({ kind: 'athlete', athlete: 'Ana', from: '2026-11-04' }) === 'informe-ana-2026-11-04.xlsx' && X.fileName({ kind: 'team', from: '2026-11-30', to: '2026-12-06' }) === 'informe-equipo-2026-11-30_2026-12-06.xlsx', 'nombres de archivo sin tildes');
  const empty = X.sheets([], { kind: 'team', from: '2026-11-02', to: '2026-11-08' });
  ok(unzip(await X.xlsx(empty)) && empty.every(s => s.name === 'Notas' || s.rows.length === 0), 'sin atletas: archivo válido solo con encabezados');

  if (OUT) { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, 'atleta.xlsx'), await X.xlsx(sh1, { when: T0 })); fs.writeFileSync(path.join(OUT, 'equipo.xlsx'), await X.xlsx(sht, { when: T0 })); console.log('Archivos de ejemplo en ' + OUT); }
  console.log(fails ? '\n' + fails + ' fallas' : '\nTodo bien');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
