/* 4.23.0: encuesta de bienestar obligatoria antes de cada sesión, guardada aunque se descarte la sesión, y lo que ve el entrenador
   (semáforo en «Equipo», tarjeta en la ficha e informe por atleta). Uso: node tests/wellness-e2e.js */
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..'), SHOTS = process.env.SHOTS || path.join(__dirname, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html'; const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); r.end(fs.readFileSync(f)); });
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
  const ctx = await br.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, serviceWorkers: 'block' });
  await ctx.addInitScript({ path: path.join(__dirname, 'fake-remote.js') });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/fonts\.g|net::ERR/.test(m.text())) errors.push(m.text()); });
  const shot = n => page.screenshot({ path: path.join(SHOTS, 'bienestar-' + n + '.png'), fullPage: false });
  const txt = sel => page.locator(sel).first().innerText();
  const docs = () => page.evaluate(() => __fake.srv().docs);
  const st = () => page.evaluate(() => HalterApp.state());
  const logout = async () => { await page.click('#gear'); await page.click('[data-act="cl-logout"]'); await page.waitForSelector('#gForm'); await page.waitForTimeout(500); };
  const signup = async (name, email) => { await page.click('[data-g="mode"][data-v="signup"]'); await page.selectOption('#gSex', 'F'); await page.fill('#gName', name); await page.fill('#gEmail', email); await page.fill('#gPass', 'clave123'); await page.fill('#gPass2', 'clave123'); await page.check('#gPriv'); await page.click('#gForm button[type=submit]'); await page.waitForFunction(() => /Solicitud enviada/.test(document.querySelector('#gate h1')?.textContent || '')); };
  const login = async email => { await page.fill('#gEmail', email); await page.fill('#gPass', 'clave123'); await page.click('#gForm button[type=submit]'); await page.waitForSelector('#appRoot:not([hidden])'); };
  const tab = async t => { await page.click('#nav button[data-tab="' + t + '"]'); await page.waitForTimeout(250); };
  const pick = async (k, v) => { await page.click(`#dlg .wbopt:has(input[data-k="${k}"][value="${v}"])`); };
  const goDisabled = () => page.locator('#dlg [data-act="wb-go"]').isDisabled();
  const tickAll = async () => { const r = page.locator('[data-f="reps"]'); for (let i = 0; i < await r.count(); i++) { if (!(await r.nth(i).inputValue())) await r.nth(i).fill(await r.nth(i).getAttribute('placeholder')); } for (const t of await page.locator('.tick').all()) await t.click(); };
  const synced = () => page.waitForFunction(() => { const k = Object.keys(localStorage).find(x => /sync/i.test(x) && /meta/i.test(x)); if (!k) return true; try { return !Object.keys(JSON.parse(localStorage.getItem(k)).dirty || {}).length; } catch (e) { return true; } }, null, { timeout: 15000 }).catch(() => {});

  console.log('0. Preparación: entrenador, atleta, plan y semana asignada');
  await page.goto(URL); await page.waitForSelector('#gForm');
  await signup('Cristian Mateluna', 'cristian@correo.cl');
  const cuid = await page.evaluate(() => __fake.uid('cristian@correo.cl'));
  await page.evaluate(u => __fake.admin('config/team', { coachUid: u }), cuid);
  await page.waitForSelector('#appRoot:not([hidden])'); await logout();
  await signup('Ana Rojas', 'ana@correo.cl');
  const auid = await page.evaluate(() => __fake.uid('ana@correo.cl'));
  await page.evaluate(u => __fake.admin('members/' + u, { name: 'Ana Rojas', email: 'ana@correo.cl', approvedAt: Date.now() }), auid);
  await page.waitForSelector('#appRoot:not([hidden])');
  await page.evaluate(({ W }) => {
    __fake.admin('exercises/snatch', { en: 'Snatch', es: 'Arranque', aliases: [] });
    __fake.admin('plans/p1', { name: 'Plan 2026', year: 2026, format: 'x', stages: 1, weeks: 1, createdAt: Date.now() });
    __fake.admin('plans/p1/stages/e1', { name: 'Preparatorio General', order: 1 });
    Object.keys(W).forEach(k => __fake.admin('plans/p1/weeks/' + k, W[k]));
    __fake.admin('config/plan', { activePlanId: 'p1', at: Date.now() });
  }, { W: WEEKS });
  await logout();
  await login('cristian@correo.cl'); await tab('equipo');
  await page.click('[data-act="as-open"]'); await page.waitForSelector('#asWeek'); await page.click('[data-act="as-assign"]'); await page.waitForTimeout(500);
  await page.click('[data-act="as-back"]'); await logout();

  const ftab = async t => { const b = page.locator('[data-act="as-tab"][data-t="' + t + '"]'); await b.first().waitFor({ timeout: 8000 }); await b.first().click(); await page.waitForTimeout(300); };   // 4.26.0: ficha en pestañas
  console.log('1. Sin responder la encuesta no empieza la sesión');
  await login('ana@correo.cl'); await tab('semana'); await page.waitForSelector('[data-act="as-start"]');
  await page.evaluate(() => HalterApp.commit(S => { S.exercises.find(e => e.id === 'snatch').max = 100; }));
  await page.click('[data-act="as-start"][data-i="0"]'); await page.waitForSelector('#dlg[open] .wbq');
  ok(!(await page.locator('.tick').count()), 'al tocar «Iniciar» se abre la encuesta y la sesión todavía no empieza');
  ok(/Antes de entrenar/.test(await txt('#dlg')) && (await page.locator('#dlg .wbq').count()) === 5 && (await page.locator('#dlg .wbopt').count()) === 25, 'cinco preguntas con cinco opciones cada una');
  ok(/Fatiga/.test(await txt('#dlg')) && /Calidad del sueño/.test(await txt('#dlg')) && /Dolor muscular general/.test(await txt('#dlg')) && /Estrés/.test(await txt('#dlg')) && /Ánimo/.test(await txt('#dlg')), 'los cinco ítems del cuestionario');
  ok(!(await page.locator('#dlg [data-act="wb-skip"], #dlg :text("Saltar")').count()), 'no hay forma de saltarla');
  ok(await page.locator('#dlg [data-f="wbok"]').count() === 1 && /datos de salud/.test(await txt('#dlg')), 'la primera vez explica que son datos de salud y pide aceptar');
  ok(await page.locator('#dlg input[data-f="wb"]:checked').count() === 0, 'nada viene marcado de antemano');
  ok(await goDisabled(), '«Comenzar sesión» desactivado sin respuestas');
  await pick('f', 4); await pick('s', 3); await pick('d', 4); await pick('e', 4);
  ok(await goDisabled() && /Falta 1 de 5|Faltan 1 de 5/.test(await txt('#wbTot')), 'con 4 de 5 respuestas sigue desactivado');
  await pick('a', 4);
  ok(/Me costó quedarme dormido/.test(await txt('#wbsel-s')), 'muestra el texto completo de la opción elegida');
  ok(/Total: 19\/25/.test(await txt('#wbTot')), 'muestra el total, sin colores: 19/25');
  ok(!(await page.locator('#dlg .wbdot').count()), 'el atleta no ve semáforo');
  ok(await goDisabled(), 'sin aceptar el aviso, todavía no deja empezar');
  await page.click('#dlg [data-f="wbok"]');
  ok(!(await goDisabled()), 'con las 5 respuestas y el aviso aceptado, se activa');
  await shot('01-encuesta');
  await page.click('#dlg [data-act="sheet-close"]'); await page.waitForTimeout(300);
  ok(!(await page.locator('.tick').count()) && (await st()).sessions.length === 0 && (await st()).wellness.length === 0, 'al cancelar no se inicia nada ni se guarda la encuesta');

  console.log('2. Responder y empezar; descartar la sesión conserva la encuesta');
  await page.click('[data-act="as-start"][data-i="0"]'); await page.waitForSelector('#dlg[open] .wbq');
  ok(await page.locator('#dlg input[data-f="wb"]:checked').count() === 0, 'una encuesta nueva cada vez (no recuerda la cancelada)');
  for (const k of ['f', 's', 'd', 'e', 'a']) await pick(k, k === 's' ? 3 : 4);
  await page.click('#dlg [data-f="wbok"]');
  await page.fill('#wbObs', 'Dormí poco por una prueba');
  await page.click('#dlg [data-act="wb-go"]'); await page.waitForSelector('.tick');
  let S = await st(), act = S.sessions.find(x => !x.endedAt);
  ok(S.wellness.length === 1 && S.wellness[0].sid === act.id && S.wellness[0].s === 3 && S.wellness[0].obs === 'Dormí poco por una prueba', 'la encuesta queda guardada con la sesión que inició y las observaciones');
  ok(!!S.profile.wbConsent, 'queda anotado que aceptó el aviso');
  await page.click('[data-act="cancel-sess"]'); await page.waitForSelector('#cfm[open]'); await page.click('#cfmOk'); await page.waitForTimeout(300);
  S = await st();
  ok(!S.sessions.length && S.wellness.length === 1 && S.wellness[0].disc === true, 'al descartar la sesión, la encuesta se conserva (marcada como descartada)');

  console.log('3. Una vez al día: las siguientes sesiones del día empiezan directo');
  await tab('semana'); await page.click('[data-act="as-start"][data-i="0"]'); await page.waitForTimeout(500);
  ok(!(await page.locator('#dlg[open] .wbq').count()) && await page.locator('.tick').count() > 0, 'ya respondió hoy: la sesión empieza sin encuesta');
  S = await st();
  ok(S.wellness.length === 1 && !S.wellness[0].disc, 'la encuesta del día deja de figurar como descartada (sí entrenó)');
  await tickAll(); await page.click('[data-act="finish"]'); await page.waitForSelector('#dlg[open]'); await page.waitForTimeout(600); await page.keyboard.press('Escape');
  await tab('semana'); await page.click('[data-act="as-start"][data-i="1"]'); await page.waitForTimeout(500);
  ok(!(await page.locator('#dlg[open] .wbq').count()) && await page.locator('.tick').count() > 0, 'la segunda sesión del día tampoco la pide');
  await page.click('[data-act="cancel-sess"]'); await page.waitForSelector('#cfm[open]'); await page.click('#cfmOk'); await page.waitForTimeout(300);
  ok((await st()).wellness.length === 1, 'sigue habiendo una sola encuesta ese día');
  // Al día siguiente: se simula moviendo la encuesta y la sesión de hoy a ayer
  await page.evaluate(() => HalterApp.commit(S => { const y = new Date(Date.now() - 86400000), d = y.getFullYear() + '-' + String(y.getMonth() + 1).padStart(2, '0') + '-' + String(y.getDate()).padStart(2, '0'); S.wellness.forEach(w => { w.date = d; w.at -= 86400000; }); S.sessions.forEach(s => { s.date = d; s.startedAt -= 86400000; s.endedAt -= 86400000; }); }));
  await tab('semana'); await page.click('[data-act="as-start"][data-i="1"]'); await page.waitForSelector('#dlg[open] .wbq', { timeout: 4000 }).catch(() => {});
  ok(await page.locator('#dlg[open] .wbq').count() === 5, 'al día siguiente la primera sesión vuelve a pedirla');
  ok(!(await page.locator('#dlg [data-f="wbok"]').count()), 'ya no vuelve a pedir el aviso');
  for (const k of ['f', 's', 'd', 'e', 'a']) await pick(k, 5);
  await page.click('#dlg [data-act="wb-go"]'); await page.waitForSelector('.tick');
  await tickAll(); await page.click('[data-act="finish"]'); await page.waitForSelector('#dlg[open]'); await page.waitForTimeout(600); await page.keyboard.press('Escape');
  S = await st();
  ok(S.wellness.length === 2 && S.wellness[1].sid === S.sessions.filter(x => x.endedAt).pop().id, 'dos encuestas: una por día');
  await page.evaluate(() => HalterApp.commit(() => {})); await synced(); await page.waitForTimeout(3500); await synced();
  const d = await docs(), wk = Object.keys(d).filter(k => k.startsWith('users/' + auid + '/records/w_'));
  ok(wk.length === 2 && wk.every(k => d[k].t === 'session' && typeof d[k].d === 'string'), 'en la nube: un registro w_<id> por encuesta (t = session, las reglas actuales)');
  const wb = d['users/' + auid + '/records/wb'];
  ok(wb && JSON.parse(wb.d).list.length === 2 && JSON.parse(wb.d).list.filter(x => x.obs).length === 0, 'y el resumen «wb» para el semáforo (sin observaciones viejas)');
  await logout();

  console.log('4. Mi semana del entrenador también la pide');
  await login('cristian@correo.cl'); await tab('semana'); await page.waitForSelector('#myWeek');
  await page.click('[data-act="as-self"]'); await page.waitForSelector('[data-act="as-start"]');
  await page.click('[data-act="as-start"][data-i="0"]');
  await page.waitForSelector('#dlg[open] .wbq', { timeout: 4000 }).catch(() => {});
  ok(await page.locator('#dlg[open] .wbq').count() === 5, 'el entrenador también responde la encuesta antes de su sesión');
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);

  console.log('5. El entrenador: semáforo, ficha e informe');
  await tab('equipo'); await page.waitForFunction(() => /Bienestar 25\/25/.test(document.querySelector('#view').innerText), null, { timeout: 8000 }).catch(() => {});
  let v = await txt('#view');
  ok(/Bienestar 25\/25 · hoy/.test(v), 'en «Equipo» se ve el bienestar de la última encuesta: ' + (v.match(/Bienestar[^\n]*/) || [''])[0]);
  ok(await page.locator('.wbl .wbdot.green').count() === 1 && /Semáforo verde/.test(await page.locator('.wbl').first().innerText()), 'con el semáforo (verde) también en texto para lectores de pantalla');
  await shot('02-equipo');
  await page.click('[data-act="as-open"]'); await ftab('bien'); await page.waitForSelector('.wbbig');
  v = await txt('#view');
  ok(/25\/25 · verde/.test(v) && /5\s*Fatiga/.test(v) && /5\s*Ánimo/.test(v) && /Referencia general/.test(v), 'la ficha muestra cada ítem, el total y la regla usada');
  ok(/Últimas encuestas/.test(v) && /ayer/.test(v) && /19\/25/.test(v), 'y las últimas encuestas (la de ayer, 19/25)');
  await shot('03-ficha');
  await ftab('inf'); await page.waitForSelector('.rp-body', { timeout: 8000 });
  await page.waitForTimeout(400); v = await txt('#rpCard');
  ok(/Bienestar antes de entrenar: 25\/25/.test(v) && /Fatiga 5 · Sueño 5/.test(v), 'el informe muestra la encuesta de la sesión registrada');
  ok(/19\/25/.test(v) && /Dormí poco por una prueba/.test(v), 'y la del día anterior, con su observación');
  ok(/Tendencia de 8 semanas/.test(v) && /22/.test(v), 'promedio y tendencia semanal junto al tonelaje');
  const copied = await page.evaluate(() => { const r = HalterReport.state.recs; return r && r.wellness ? r.wellness.length : -1; });
  ok(copied === 2, 'el informe leyó las dos encuestas del atleta');
  await page.locator('#rpCard').screenshot({ path: path.join(SHOTS, 'bienestar-04-informe.png') });

  ok(!errors.length, 'sin errores de JavaScript' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  await br.close(); srv.close();
  console.log(fails ? '\n' + fails + ' fallas' : '\nTodo bien');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
