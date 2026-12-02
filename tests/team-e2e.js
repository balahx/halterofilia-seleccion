/* 4.26.0: panel del equipo y ficha del atleta en pestañas (entrenador). Uso: node tests/team-e2e.js */
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..'), SHOTS = process.env.SHOTS || '';
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? '  ✓ ' : '  ✗ ') + m); };
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.woff': 'font/woff' };
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html'; const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); r.end(fs.readFileSync(f)); });
const it = (block, src, ex, sets) => ({ block, tag: '', raw: src, presc: '', inline: null, sets, alts: [{ p: [{ src, ex, mult: 1, max: false }] }] });
const WEEKS = { e1_1: { stageId: 'e1', week: 1, label: '', kind: '', notes: [], next: 'e1_2', sessions: [{ day: 1, name: 'Lunes', items: [it('Técnica', 'AA', 'snatch', [{ pct: 70, reps: '3', sets: 2 }])] }] },
  e1_2: { stageId: 'e1', week: 2, label: '', kind: '', notes: [], next: '', sessions: [{ day: 1, name: 'Lunes', items: [it('Técnica', 'AA', 'snatch', [{ pct: 75, reps: '2', sets: 2 }])] }] } };
(async () => {
  await new Promise(r => srv.listen(0, r)); const URL = 'http://localhost:' + srv.address().port + '/';
  const br = await chromium.launch(), errors = [];
  const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, serviceWorkers: 'block' });
  await ctx.addInitScript({ path: path.join(__dirname, 'fake-remote.js') });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/fonts\.g|net::ERR/.test(m.text())) errors.push(m.text()); });
  const txt = sel => page.locator(sel).first().innerText();
  const shot = n => SHOTS ? page.screenshot({ path: path.join(SHOTS, 'equipo-' + n + '.png'), fullPage: true }) : null;
  const ftab = async t => { await page.click('[data-act="as-tab"][data-t="' + t + '"]'); await page.waitForTimeout(400); };
  await page.goto(URL); await page.waitForSelector('#gForm');
  const signup = async (name, email) => { await page.click('[data-g="mode"][data-v="signup"]'); await page.selectOption('#gSex', 'M'); await page.fill('#gName', name); await page.fill('#gEmail', email); await page.fill('#gPass', 'clave123'); await page.fill('#gPass2', 'clave123'); await page.check('#gPriv'); await page.click('#gForm button[type=submit]'); await page.waitForFunction(() => /Solicitud enviada/.test(document.querySelector('#gate h1')?.textContent || '')); };

  console.log('0. Preparación: entrenador, 5 atletas, plan, encuestas, sesiones y máximos');
  await signup('Cristian Mateluna', 'cristian@correo.cl');
  const cuid = await page.evaluate(() => __fake.uid('cristian@correo.cl'));
  await page.evaluate(u => __fake.admin('config/team', { coachUid: u }), cuid);
  await page.waitForSelector('#appRoot:not([hidden])');
    await page.evaluate(({ W }) => {
      const now = Date.now(), D = 864e5;
      __fake.admin('exercises/snatch', { en: 'Snatch', es: 'Arranque', aliases: [] });
      __fake.admin('plans/p1', { name: 'Plan 2026', year: 2026, format: 'x', stages: 1, weeks: 2, createdAt: now });
      __fake.admin('plans/p1/stages/e1', { name: 'Preparatorio General', order: 1 });
      Object.keys(W).forEach(k => __fake.admin('plans/p1/weeks/' + k, W[k]));
      __fake.admin('config/plan', { activePlanId: 'p1', at: now });
      const M = [['u1', 'Ana Rojas', 'ana.rojas@correo.cl'], ['u2', 'Benjamín Ignacio Fuenzalida Pérez', 'benjamin.fuenzalida.perez@alumnos.pucv.cl'], ['u3', 'Camila Soto', 'camila@correo.cl'], ['u4', 'Diego Lagos', 'diego@correo.cl'], ['u5', 'Valentina Muñoz', 'vale@correo.cl']];
      M.forEach(([id, n, e], i) => __fake.admin('members/' + id, { name: n, email: e, approvedAt: now - i * D }));
      const wb = (vals, ago) => ({ at: now - ago * D, date: new Date(now - ago * D).toISOString().slice(0, 10), f: vals[0], s: vals[1], d: vals[2], e: vals[3], a: vals[4] });
      const putWb = (u, l) => __fake.admin('users/' + u + '/records/wb', { t: 'wb', d: JSON.stringify({ v: 1, list: l }) });
      const days = (u, base) => { const l = []; for (let i = 13; i >= 0; i -= 1) { if (u !== 'u3' && (i + u.length) % 3 === 0 && i > 1) continue; l.push(wb(base.map(v => Math.max(1, Math.min(5, v - (i < 3 && u === 'u3' ? 2 : 0)))), i)); } return l; };
      putWb('u1', days('u1', [4, 4, 5, 5, 5])); putWb('u2', days('u2x', [4, 3, 4, 4, 4])); putWb('u3', days('u3', [4, 4, 4, 4, 4])); putWb('u5', [wb([3, 3, 3, 3, 4], 0)]);
      const ses = (u, id, ago, items, plan) => { const dt = new Date(now - ago * D).toISOString().slice(0, 10); __fake.admin('users/' + u + '/records/s_' + id, { t: 'session', d: JSON.stringify(Object.assign({ id, name: plan ? 'Lunes' : 'Técnica', date: dt, startedAt: now - ago * D, endedAt: now - ago * D + 3600e3, items }, plan ? { plan } : {})) }); };
      const it2 = (ex, kg, n, p) => ({ exId: ex, p, sets: Array.from({ length: n }, () => ({ kg, reps: '3', done: true })) });
      for (let k = 0; k < 20; k++) { ses('u1', 'a' + k, k * 2 + 1, [it2('snatch', 60 + k % 5, 4, 4), it2('cj', 75, 3, 4)]); ses('u2', 'b' + k, k * 3 + 1, [it2('snatch', 70, 5, 5)]); }
      ses('u1', 'p0', 0, [it2('snatch', 66, 2, 2)], { planId: 'p1', weekId: 'e1_1', idx: 0 });
      ses('u3', 'c1', 9, [it2('snatch', 50, 3, 3)]);
      const exr = (u, id, max) => __fake.admin('users/' + u + '/records/e_' + id, { t: 'exercise', d: JSON.stringify({ id, name: id, max, maxDate: new Date(now - 20 * D).toISOString().slice(0, 10) }) });
      exr('u1', 'snatch', 68); exr('u1', 'cj', 85); exr('u2', 'snatch', 92); exr('u2', 'cj', 115);
      __fake.admin('assignments/u1', { planId: 'p1', stageId: 'e1', week: 1, weekId: 'e1_1', at: now, weekEndsAt: now + 3 * D });
      __fake.admin('assignments/u2', { planId: 'p1', stageId: 'e1', week: 2, weekId: 'e1_2', at: now, weekEndsAt: now + 3 * D });
      __fake.admin('assignments/u4', { planId: 'p1', stageId: 'e9', week: 7, weekId: 'e9_7', at: now, weekEndsAt: now + 3 * D });
      __fake.admin('requests/r1', { name: 'Matías Contreras', email: 'matias.c@correo.cl', status: 'pending', createdAt: now - D });
      __fake.admin('requests/r2', { name: 'Sofía Vera', email: 'sofia.vera@correo.cl', status: 'pending', createdAt: now });
      __fake.admin('requests/r3', { name: 'Pedro Ruiz', email: 'pedro@correo.cl', status: 'rejected', createdAt: now - 5 * D });
    }, { W: WEEKS });
  await page.waitForTimeout(300);
  await page.click('#nav button[data-tab="equipo"]');
  await page.waitForFunction(() => /Entrenamientos leídos/.test(document.querySelector('#view').innerText), null, { timeout: 10000 });
  await page.waitForTimeout(400);
  await shot('01-panel');

  console.log('1. Resumen de arriba');
  const tiles = await page.locator('.ttile').allInnerTexts();
  ok(tiles.length === 4, 'cuatro cifras: sesiones, bienestar, atención y solicitudes');
  ok(/50 %/.test(tiles[0]) && /1 de 2 cumplidas/.test(tiles[0]), 'sesiones de la semana: 1 de 2 (Ana 1/1, Benjamín 0/1; sin contar a quien no tiene semana válida)');
  ok(/1[\s\S]*2[\s\S]*1/.test(tiles[1]) && /1 en rojo/.test(tiles[1]), 'bienestar: 1 verde, 2 amarillos y 1 rojo');
  ok(/Requieren atención\s*3/i.test(tiles[2]), '3 requieren atención');
  ok(/Solicitudes de acceso\s*2/i.test(tiles[3]), '2 solicitudes');

  console.log('2. Filas de atletas');
  const row = n => page.locator('.ath', { hasText: n });
  const ana = await row('Ana Rojas').innerText();
  ok(/1 de 1 sesión de la semana/.test(ana) && /Bienestar 2\d\/25 · hoy/.test(ana) && /Último entrenamiento: hoy/.test(ana) && /Arr 68 · Env 85/.test(ana), 'Ana: sesiones, bienestar, último entrenamiento y máximos');
  ok(!(await row('Ana Rojas').locator('.tflag').count()), 'Ana no requiere atención');
  const cam = await row('Camila Soto').innerText();
  ok(/Bienestar en rojo/.test(cam) && /Sin semana asignada/.test(cam) && /9 días sin entrenar/.test(cam), 'Camila: bienestar en rojo, sin semana y 9 días sin entrenar');
  ok(/bajo su promedio/.test(cam), 'Camila: la tendencia dice que está bajo su promedio');
  ok(/Semana que ya no existe/.test(await row('Diego Lagos').innerText()), 'Diego: semana que ya no existe');
  ok(!(await page.locator('.ath [data-act="eq-remove"]').count()), 'la lista ya no tiene «Quitar acceso» en cada fila');
  ok(await page.locator('.ath button.ath-b[data-act="as-open"]').count() === 5, 'cada fila completa se toca para abrir la ficha');

  console.log('3. Filtros');
  await page.click('[data-act="tm-filter"][data-v="att"].pill'); await page.waitForTimeout(250);
  let names = await page.locator('.ath b').allInnerTexts();
  ok(names.length === 3 && !names.includes('Ana Rojas') && names[0] !== 'Valentina Muñoz', '«Requieren atención»: 3, primero los casos en rojo');
  await page.click('[data-act="tm-filter"][data-v="wk"]'); await page.waitForTimeout(250);
  ok((await page.locator('.ath').count()) === 3, '«Sin semana»: Camila, Diego (semana inexistente) y Valentina');
  await page.click('.ttile[data-v="wb"]'); await page.waitForTimeout(250);
  ok((await page.locator('.ath').count()) === 3 && (await page.locator('[data-act="tm-filter"][data-v="wb"][aria-pressed="true"]').count()) === 1, 'tocar la cifra de bienestar filtra amarillo o rojo');
  await page.click('[data-act="tm-filter"][data-v="all"].pill'); await page.waitForTimeout(250);
  ok((await page.locator('.ath').count()) === 5, '«Todos» vuelve a mostrar a los 5');

  console.log('4. Bienestar del equipo y lo demás');
  const twb = await txt('.twb');
  ok(/14 días/i.test(twb) && (await page.locator('.twb-d').count()) === 14 && /Promedio de los últimos 7 días/.test(twb), 'bienestar del equipo: 14 días y el promedio de la semana');
  ok(/En rojo ahora: Camila Soto/.test(twb), 'nombra a quien está en rojo, con enlace a su ficha');
  ok(await page.locator('#eqReq [data-act="eq-approve"]').count() === 2, 'las solicitudes pendientes siguen arriba con «Aprobar»');
  ok(await page.locator('details.tfold:not([open])').count() === 1 && /Rechazadas \(1\)/i.test(await txt('details.tfold')), 'las rechazadas van plegadas');
  ok(await page.locator('#xlCard').count() === 1 && /Respaldo del equipo/i.test(await txt('#view')), 'el Excel y el respaldo siguen en la pestaña');

  console.log('5. Ficha del atleta en pestañas');
  await row('Ana Rojas').locator('[data-act="as-open"]').click(); await page.waitForSelector('.ftabs');
  ok((await page.locator('.ftabs [role="tab"]').allInnerTexts()).join('|') === 'Resumen|Informe|Bienestar|Rendimiento|Plan', 'pestañas: Resumen, Informe, Bienestar, Rendimiento y Plan');
  ok(await page.locator('[data-t="res"][aria-selected="true"]').count() === 1, 'con semana asignada abre en «Resumen»');
  let v = await txt('#view');
  ok(/Sesiones de esta semana/i.test(v) && /1 de 1/.test(v) && /Cumplida/.test(v), 'resumen: la sesión registrada cuenta como cumplida');
  ok(/23\/25|2\d\/25 · verde/.test(v) && /Último entrenamiento/.test(v) && /Tonelaje esta semana/.test(v) && /68 kg/.test(v), 'resumen: bienestar y rendimiento');
  await shot('02-ficha-resumen');
  await ftab('rend'); v = await txt('#view');
  ok(/Arranque[\s\S]*68 kg/.test(v) && /Envión[\s\S]*85 kg/.test(v) && /153 kg/.test(v), 'rendimiento: máximos y total');
  ok((await page.locator('.tton-w').count()) === 8 && /Últimas sesiones/i.test(v), 'rendimiento: carga de 8 semanas y últimas sesiones');
  await ftab('bien'); ok(await page.locator('.wbbig').count() === 1, 'bienestar: la tarjeta de siempre');
  await ftab('inf'); await page.waitForSelector('.rp-body', { timeout: 8000 });
  ok(/Semana 1/.test(await txt('#rpCard')), 'informe: se arma solo al abrir la pestaña');
  await ftab('plan'); v = await txt('#view');
  ok(await page.locator('#asWeek').count() === 1 && /Rutinas especiales/i.test(v) && await page.locator('[data-act="eq-remove"]').count() === 1, 'plan: semana, rutinas y «Quitar acceso»');
  await shot('03-ficha-plan');
  await page.click('[data-act="as-back"]'); await page.waitForSelector('.ttiles');

  console.log('6. Sin semana asignada abre en «Plan»; «Quitar acceso» desde la ficha');
  await row('Valentina Muñoz').locator('[data-act="as-open"]').click(); await page.waitForSelector('.ftabs');
  ok(await page.locator('[data-t="plan"][aria-selected="true"]').count() === 1 && await page.locator('#asWeek, #asPlan').count() > 0, 'Valentina (sin semana) abre en «Plan» para asignarla');
  await page.click('[data-act="eq-remove"]'); await page.waitForSelector('#cfm[open]');
  ok(/Quitar el acceso de Valentina/.test(await txt('#cfm')), 'pide confirmar');
  await page.click('#cfmOk'); await page.waitForSelector('.ttiles', { timeout: 8000 }); await page.waitForTimeout(500);
  ok(!(await page.evaluate(() => !!__fake.srv().docs['members/u5'])) && !(await page.locator('.ath', { hasText: 'Valentina' }).count()), 'quedó sin acceso y la ficha vuelve a «Equipo»');

  console.log('7. Escritorio y buscador');
  await page.evaluate(() => { for (let i = 0; i < 6; i++) __fake.admin('members/x' + i, { name: 'Atleta Extra ' + i, email: 'x' + i + '@correo.cl', approvedAt: 1 }); HalterReads.invalidate('members'); });
  await page.waitForFunction(() => document.querySelectorAll('.ath').length === 10, null, { timeout: 8000 });
  ok(await page.locator('#tmQ').count() === 1, 'con más de 8 atletas aparece el buscador');
  await page.fill('#tmQ', 'cami'); await page.waitForTimeout(150);
  ok(await page.locator('.ath:not([hidden])').count() === 1 && await page.locator('#tmQ').evaluate(e => e === document.activeElement), 'busca sin perder el foco del campo');
  await page.fill('#tmQ', '');
  await page.setViewportSize({ width: 1280, height: 900 }); await page.waitForTimeout(300);
  const cols = await page.evaluate(() => { const m = document.querySelector('.team-main').getBoundingClientRect(), s = document.querySelector('.team-side').getBoundingClientRect(); return { side: s.left > m.right - 1, top: Math.abs(s.top - m.top) < 2 }; });
  ok(cols.side && cols.top, 'en escritorio: la lista a la izquierda y lo de consulta a la derecha');
  await shot('04-escritorio');

  ok(!errors.length, 'sin errores en consola' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await br.close(); srv.close();
  console.log(fails ? 'FALLAS: ' + fails : 'Todo bien');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
