/* 4.25.0: informes en Excel para el entrenador, de punta a punta con el servidor simulado:
   el Excel del informe de un atleta (botón en el informe) y el del equipo por rango de fechas (tarjeta en «Equipo»).
   Uso: node tests/export-e2e.js */
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const { unzip, sheetByName, col, colVals } = require('./xlsx-read.js');
const ROOT = path.resolve(__dirname, '..'), SHOTS = process.env.SHOTS || path.join(__dirname, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html'; const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? '  ✓ ' : '  ✗ ') + m); };

const it = (block, src, ex, sets) => ({ block, tag: '', raw: src, presc: '', inline: null, sets, alts: [{ p: [{ src, ex, mult: 1, max: false }] }] });
const WEEKS = {
  e1_1: { stageId: 'e1', week: 1, label: '', kind: '', notes: [], next: '', sessions: [
    { day: 1, name: 'Lunes', items: [it('Técnica arranque', 'AA', 'snatch', [{ pct: 70, reps: '3', sets: 2 }])] },
    { day: 3, name: 'Miércoles', items: [it('Técnica arranque', 'AA', 'snatch', [{ pct: 75, reps: '2', sets: 2 }])] }] }
};

(async () => {
  await new Promise(r => srv.listen(0, r)); const URL = 'http://localhost:' + srv.address().port + '/';
  const br = await chromium.launch(), errors = [];
  const ctx = await br.newContext({ acceptDownloads: true, viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, serviceWorkers: 'block' });
  await ctx.addInitScript({ path: path.join(__dirname, 'fake-remote.js') });
  const page = await ctx.newPage();
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  const libAsked = []; await page.route(/cdnjs\.cloudflare\.com/, r => { libAsked.push(r.request().url()); r.abort(); });
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/fonts\.g|net::ERR/.test(m.text())) errors.push(m.text()); });
  const txt = sel => page.locator(sel).first().innerText();
  const logout = async () => { await page.click('#gear'); await page.click('[data-act="cl-logout"]'); await page.waitForSelector('#gForm'); await page.waitForTimeout(500); };
  const signup = async (name, email) => { await page.click('[data-g="mode"][data-v="signup"]'); await page.selectOption('#gSex', 'F'); await page.fill('#gName', name); await page.fill('#gEmail', email); await page.fill('#gPass', 'clave123'); await page.fill('#gPass2', 'clave123'); await page.check('#gPriv'); await page.click('#gForm button[type=submit]'); await page.waitForFunction(() => /Solicitud|appRoot/.test(document.body.innerText) || !document.querySelector('#appRoot').hidden, null, { timeout: 8000 }).catch(() => {}); };
  const login = async email => { await page.fill('#gEmail', email); await page.fill('#gPass', 'clave123'); await page.click('#gForm button[type=submit]'); await page.waitForSelector('#appRoot:not([hidden])'); };
  const tab = async t => { await page.click('#nav button[data-tab="' + t + '"]'); await page.waitForTimeout(250); };
  const pick = async (k, v) => { await page.click(`#dlg .wbopt:has(input[data-k="${k}"][value="${v}"])`); };
  const tickAll = async () => { const r = page.locator('[data-f="reps"]'); for (let i = 0; i < await r.count(); i++) { if (!(await r.nth(i).inputValue())) await r.nth(i).fill(await r.nth(i).getAttribute('placeholder')); } for (const t of await page.locator('.tick').all()) await t.click(); };
  const synced = () => page.waitForFunction(() => { const k = Object.keys(localStorage).find(x => /sync/i.test(x) && /meta/i.test(x)); if (!k) return true; try { return !Object.keys(JSON.parse(localStorage.getItem(k)).dirty || {}).length; } catch (e) { return true; } }, null, { timeout: 15000 }).catch(() => {});
  /* Un atleta entrena la sesión i de su semana respondiendo la encuesta con `vals` y la observación `obs` */
  const train = async (i, vals, obs) => {
    await tab('semana'); await page.waitForSelector('[data-act="as-start"]');
    await page.evaluate(() => HalterApp.commit(S => { const x = S.exercises.find(e => e.id === 'snatch'); if (x) x.max = 100; }));
    await page.click('[data-act="as-start"][data-i="' + i + '"]'); await page.waitForSelector('#dlg[open] .wbq');
    const K = ['f', 's', 'd', 'e', 'a']; for (let k = 0; k < 5; k++) await pick(K[k], vals[k]);
    if (await page.locator('#dlg [data-f="wbok"]').count()) await page.click('#dlg [data-f="wbok"]');
    if (obs) await page.fill('#wbObs', obs);
    await page.click('#dlg [data-act="wb-go"]'); await page.waitForSelector('.tick');
    await tickAll(); await page.click('[data-act="finish"]'); await page.waitForSelector('#dlg[open]'); await page.waitForTimeout(600); await page.keyboard.press('Escape');
    await page.evaluate(() => HalterApp.commit(() => {})); await synced(); await page.waitForTimeout(3500); await synced();
  };
  const download = async act => { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.click('[data-act="' + act + '"]')]); return { name: dl.suggestedFilename(), files: unzip(new Uint8Array(fs.readFileSync(await dl.path()))) }; };

  console.log('0. Preparación: entrenador, dos atletas, plan y semanas asignadas');
  await page.goto(URL); await page.waitForSelector('#gForm');
  await signup('Cristian Mateluna', 'cristian@correo.cl');
  const cuid = await page.evaluate(() => __fake.uid('cristian@correo.cl'));
  await page.evaluate(u => __fake.admin('config/team', { coachUid: u }), cuid);
  await page.waitForSelector('#appRoot:not([hidden])'); await logout();
  const uids = {};
  for (const [name, email] of [['Ana Rojas', 'ana@correo.cl'], ['Beto Soto', 'beto@correo.cl']]) {
    await signup(name, email);
    uids[email] = await page.evaluate(e => __fake.uid(e), email);
    await page.evaluate(([u, n, e]) => __fake.admin('members/' + u, { name: n, email: e, approvedAt: Date.now() }), [uids[email], name, email]);
    await page.waitForSelector('#appRoot:not([hidden])'); await logout();
  }
  await page.evaluate(({ W }) => {
    __fake.admin('exercises/snatch', { en: 'Snatch', es: 'Arranque', aliases: [] });
    __fake.admin('plans/p1', { name: 'Plan 2026', year: 2026, format: 'x', stages: 1, weeks: 1, createdAt: Date.now() });
    __fake.admin('plans/p1/stages/e1', { name: 'Preparatorio General', order: 1 });
    Object.keys(W).forEach(k => __fake.admin('plans/p1/weeks/' + k, W[k]));
    __fake.admin('config/plan', { activePlanId: 'p1', at: Date.now() });
  }, { W: WEEKS });
  await login('cristian@correo.cl'); await tab('equipo');
  for (let i = 0; i < 2; i++) { await page.locator('[data-act="as-open"]').nth(i).click(); await page.waitForSelector('#asWeek'); await page.click('[data-act="as-assign"]'); await page.waitForTimeout(500); await page.click('[data-act="as-back"]'); await page.waitForTimeout(300); }
  await logout();

  console.log('1. Los atletas entrenan y responden la encuesta');
  await login('ana@correo.cl'); await train(0, [4, 3, 4, 4, 4], 'Dormí poco por una prueba'); await logout();
  await login('beto@correo.cl'); await train(0, [2, 2, 3, 2, 2], ''); await logout();
  ok(true, 'Ana (19/25, con observación) y Beto (11/25) registraron su sesión del lunes');

  console.log('2. Excel del equipo en «Equipo»');
  await login('cristian@correo.cl');
  await tab('mas');
  ok(await page.locator('.mrow[data-tab="equipo"]:has-text("Informe del equipo en Excel")').count() === 1, '«Más» lleva al informe del equipo en Excel');
  await tab('equipo'); await page.waitForSelector('#xlCard');
  let v = await txt('#xlCard');
  ok(/Informe del equipo en Excel/i.test(v) && /Contiene datos de salud/i.test(v) && await page.locator('#xlFrom').count() === 1 && await page.locator('#xlTo').count() === 1, 'tarjeta con el rango de fechas y el aviso de datos de salud');
  ok(await page.locator('#xlCard [data-act="xl-range"][data-v="this"][aria-pressed="true"]').count() === 1, 'por defecto: esta semana (lunes a domingo)');
  await page.fill('#xlFrom', '2026-12-10'); await page.fill('#xlTo', '2026-12-01'); await page.locator('#xlTo').dispatchEvent('change'); await page.locator('#xlFrom').dispatchEvent('change');
  await page.click('[data-act="xl-team"]'); await page.waitForTimeout(300);
  ok(/posterior/.test(await txt('#xlCard')), 'rango al revés: avisa y no descarga');
  await page.click('#xlCard [data-act="xl-range"][data-v="4w"]'); await page.waitForTimeout(200);
  ok(await page.locator('#xlCard [data-act="xl-range"][data-v="4w"][aria-pressed="true"]').count() === 1 && !/posterior/.test(await txt('#xlCard')), 'atajo «Últimas 4 semanas» corrige el rango');
  await page.click('#xlCard [data-act="xl-range"][data-v="this"]'); await page.waitForTimeout(200);
  const team = await download('xl-team');
  ok(/^informe-equipo-\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.xlsx$/.test(team.name), 'se descarga ' + team.name);
  const rt = sheetByName(team.files, 'Resumen');
  ok(colVals(rt, 'Atleta').join(',') === 'Ana Rojas,Beto Soto' && colVals(rt, 'Sesiones registradas (total)').join(',') === '1,1', 'Resumen: una fila por atleta con su sesión');
  ok(/Semana 1/.test(colVals(rt, 'Semana asignada hoy')[0] || '') && colVals(rt, 'Semáforo de la última encuesta').join(',') === 'amarillo,rojo', 'Resumen: semana asignada y semáforo de cada uno');
  const wbt = sheetByName(team.files, 'Bienestar');
  ok(colVals(wbt, 'Total (/25)').join(',') === '19,11' && colVals(wbt, 'Observación')[0] === 'Dormí poco por una prueba' && colVals(wbt, 'Sesión de ese día').every(x => x === 'Lunes'), 'Bienestar: totales, observación y sesión del día');
  const st = sheetByName(team.files, 'Sesiones');
  ok(colVals(st, 'Estado').every(x => x === 'Completo') && colVals(st, 'Ejercicio').every(x => x === 'Snatch') && colVals(st, 'Ejercicio (otro idioma)').every(x => x === 'Arranque') && colVals(st, 'Series planificadas').join(',') === '2,2', 'Sesiones: lo planificado del plan de cada atleta frente a lo hecho');
  ok(colVals(sheetByName(team.files, 'Series'), 'Kg').join(',') === '70,70,70,70', 'Series: los kilos de cada serie (70 % de 100 kg)');
  ok(colVals(sheetByName(team.files, 'Observaciones'), 'Texto').includes('Dormí poco por una prueba'), 'Observaciones: la de la encuesta');
  v = await txt('#xlCard');
  ok(/2 atletas · 2 sesiones/.test(v), 'la tarjeta resume lo descargado: ' + (v.match(/Esta descarga[^\n]*/) || [''])[0]);
  await page.locator('#xlCard').screenshot({ path: path.join(SHOTS, 'excel-01-equipo.png') });

  const ftab = async t => { const b = page.locator('[data-act="as-tab"][data-t="' + t + '"]'); await b.first().waitFor({ timeout: 8000 }); await b.first().click(); await page.waitForTimeout(300); };   // 4.26.0: ficha en pestañas
  console.log('3. Excel del informe de un atleta');
  await page.locator('[data-act="as-open"]').first().click(); await ftab('inf'); await page.waitForSelector('.rp-body', { timeout: 8000 }); await page.waitForTimeout(400);
  ok(await page.locator('#rpCard .rp-actions [data-act="rp-xlsx"]').count() === 1, 'el informe tiene «Descargar Excel» junto a copiar, compartir e imprimir');
  const one = await download('rp-xlsx');
  ok(one.name === 'informe-ana-rojas-semana-1.xlsx', 'se descarga ' + one.name);
  const r1 = sheetByName(one.files, 'Resumen');
  ok(r1[col(r1, 'Atleta') + '2'] === 'Ana Rojas' && /Semana 1 · Preparatorio General/.test(r1[col(r1, 'Informe') + '2']) && r1[col(r1, 'Sesiones del plan (planificadas)') + '2'] === 2 && r1[col(r1, 'Sesiones del plan (registradas)') + '2'] === 1, 'Resumen: semana del plan con 1 de 2 sesiones');
  const s1 = sheetByName(one.files, 'Sesiones');
  ok(colVals(s1, 'Estado').join(',') === 'Completo,Sin registrar' && colVals(s1, 'Cumplida (hora del servidor)')[0], 'Sesiones: la registrada (con hora de cumplida) y la que falta');
  ok(colVals(sheetByName(one.files, 'Bienestar'), 'Total (/25)').join(',') === '19' && colVals(sheetByName(one.files, 'Tendencia'), 'Semana del').length === 8, 'Bienestar de la semana y tendencia de 8 semanas');
  ok(!libAsked.length, 'no descarga ninguna librería externa (funciona sin conexión)');
  await page.locator('#rpCard').screenshot({ path: path.join(SHOTS, 'excel-02-informe.png') });

  console.log('4. El atleta no ve nada de esto');
  await page.click('[data-act="as-back"]'); await logout(); await login('ana@correo.cl'); await tab('mas');
  ok(!(await page.locator('.mrow:has-text("Excel")').count()) && !(await page.locator('#xlCard').count()), 'sin tarjeta ni acceso para atletas');

  ok(!errors.length, 'sin errores de JavaScript' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  await br.close(); srv.close();
  console.log(fails ? '\n' + fails + ' fallas' : '\nTodo bien');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
