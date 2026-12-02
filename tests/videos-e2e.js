/* 4.24.0: enlace de video por ejercicio (precargado desde Catalyst Athletics, propio o ninguno) y «Técnica aproximada».
   Uso: node tests/videos-e2e.js */
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), url = require('url');
const ROOT = path.resolve(__dirname, '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html'; const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); r.end(fs.readFileSync(f)); });
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? '  ✓ ' : '  ✗ ') + m); };
(async () => {
  console.log('1. Tabla de videos');
  const V = await import(url.pathToFileURL(path.join(ROOT, 'js/videos.js')).href);
  const keys = Object.keys(V.VIDEOS), approx = keys.filter(k => V.VIDEOS[k][2]);
  ok(keys.length === 86, '86 ejercicios con video precargado (' + keys.length + ')');
  ok(approx.length === 11, '11 marcados como técnica aproximada (' + approx.length + ')');
  ok(keys.every(k => /^https:\/\/www\.catalystathletics\.com\/exercise\/\d+\/[A-Za-z0-9-]+\/$/.test(V.defaultVideo(k).url)), 'todas las direcciones son de catalystathletics.com/exercise/{n}/{nombre}/');
  // los ids existen: de fábrica o del glosario del lector del Excel (mismo slug que plan-import.js)
  const PI = require(path.join(ROOT, 'plan-import.js'));
  const ids = new Set(['snatch', 'cj', 'psnatch', 'clean', 'pclean', 'jerk', 'ohsq', 'snpull', 'clpull', 'bsq', 'fsq', 'pp', 'press', 'rdl', 'row']);
  PI.GLOSSARY.forEach(g => ids.add(g[3] || PI.slug(g[1].replace(/\s*\((to confirm|descriptive|if [^)]*)\)\s*/i, ' ').trim())));
  const unknown = keys.filter(k => !ids.has(k));
  ok(unknown.length === 0, 'cada id corresponde a un ejercicio de fábrica o del glosario' + (unknown.length ? ': ' + unknown.join(', ') : ''));
  ok(/\/466\/Muscle-Snatch-From-Power-Position\//.test(V.defaultVideo('hip-power-snatch').url), '«AA fuerza Cadera» (muscle desde cadera, 4.22.0) lleva Muscle Snatch From Power Position');
  ok(V.defaultVideo('dumbbell-fly').url.indexOf('/825/Dumbbell-Lateral-Raise/') > 0, '«apertura mancuerna» lleva Dumbbell Lateral Raise (cambio de Felipe)');
  ok(V.defaultVideo('parallel-thigh-snatch-balance').approx && V.defaultVideo('jerk-split-slide-drill').approx, '«Final AA» y «desliz jerk» conservan su video como técnica aproximada');
  ok(!V.defaultVideo('drop-set') && !V.defaultVideo('core-training') && !V.defaultVideo('cx-clfj'), 'drop, Core y complejos de fábrica sin video');
  ok(V.cleanVideoUrl('javascript:alert(1)') === '' && V.cleanVideoUrl('http://x.com/a') === '' && V.cleanVideoUrl(' https://youtu.be/abc ') === 'https://youtu.be/abc', 'solo se aceptan enlaces https');
  ok(V.videoOf({ id: 'snatch', video: '' }) === null && V.videoOf({ id: 'snatch', video: 'https://youtu.be/x' }).url === 'https://youtu.be/x', 'el enlace propio reemplaza al precargado; vacío = sin video');

  await new Promise(r => srv.listen(0, r)); const URL = 'http://localhost:' + srv.address().port + '/';
  const br = await chromium.launch(), errors = [];
  const ctx = await br.newContext({ viewport: { width: 390, height: 780 }, serviceWorkers: 'block' });
  await require('./wb-auto.js')(ctx);
  await ctx.clock.install({ time: new Date('2026-12-02T10:00:00-03:00') });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/fonts\.g|net::ERR/.test(m.text())) errors.push(m.text()); });
  await page.route(/fonts\.(googleapis|gstatic)\.com|cloud\.js|catalystathletics|youtu/, r => r.abort());
  await page.goto(URL);
  await page.evaluate(() => { document.getElementById('gate').hidden = true; document.getElementById('appRoot').hidden = false; HalterApp.start({ demo: true, storageKey: 'halterofilia.v1.local' }); });
  await page.waitForSelector('#view h1'); await page.evaluate(() => { const S = HalterApp.state(); S.demo = false; S.sessions = []; S.exercises.push({ id: 'below-knee-hang-snatch', name: 'Arranque suspendido bajo rodilla', cat: 'tec', rest: 120, max: 0, maxDate: null, builtin: false }); HalterApp.render(); });
  const ex = id => page.evaluate(i => JSON.parse(JSON.stringify(HalterApp.state().exercises.find(e => e.id === i) || null)), id);
  const editSnatch = async () => { await page.click('#nav [data-tab="max"]'); await page.click('[data-act="edit-max"][data-ex="snatch"]'); await page.waitForSelector('#dlg[open]'); await page.click('[data-act="ex-edit"]'); await page.waitForSelector('#exVideo'); };

  console.log('2. Formulario del ejercicio');
  await editSnatch();
  ok((await page.inputValue('#exVideo')) === 'https://www.catalystathletics.com/exercise/58/Snatch/', 'el arranque trae precargado el video de Catalyst');
  ok(/Catalyst Athletics/.test(await page.locator('#dlg').innerText()) && await page.locator('#dlg a.evid-a').count() === 1, 'dice de dónde viene y muestra «Ver video»');
  ok(parseFloat(await page.locator('#exVideo').evaluate(e => getComputedStyle(e).fontSize)) >= 16, 'el campo mide 16 px o más (iOS no acerca la pantalla)');
  await page.click('[data-act="ex-save"]'); await page.waitForTimeout(300);
  ok(!('video' in (await ex('snatch'))), 'guardar sin cambiarlo no guarda el enlace (se usa el precargado)');

  await editSnatch(); await page.fill('#exVideo', 'javascript:alert(1)'); await page.click('[data-act="ex-save"]'); await page.waitForTimeout(300);
  ok(await page.locator('#dlg[open]').count() === 1 && !('video' in (await ex('snatch'))), 'un enlace que no es https no se guarda y avisa');
  await page.fill('#exVideo', '  https://youtu.be/propio  '); await page.click('[data-act="ex-save"]'); await page.waitForTimeout(300);
  ok((await ex('snatch')).video === 'https://youtu.be/propio', 'un enlace propio se guarda limpio');
  await editSnatch(); await page.fill('#exVideo', ''); await page.click('[data-act="ex-save"]'); await page.waitForTimeout(300);
  ok((await ex('snatch')).video === '', 'borrar el enlace deja el ejercicio sin video');
  await editSnatch(); ok((await page.inputValue('#exVideo')) === '' && await page.locator('#dlg a.evid-a').count() === 0, 'al volver a editar sigue sin video');
  await page.fill('#exVideo', 'https://www.catalystathletics.com/exercise/58/Snatch/'); await page.click('[data-act="ex-save"]'); await page.waitForTimeout(300);
  ok(!('video' in (await ex('snatch'))), 'pegar de nuevo el de Catalyst vuelve al precargado');

  console.log('3. Ejercicio nuevo con video');
  await page.click('[data-act="ex-new"]'); await page.waitForSelector('#dlg[open] #exVideo');
  ok((await page.inputValue('#exVideo')) === '', 'un ejercicio nuevo parte sin video');
  await page.fill('#exName', 'Remo propio'); await page.fill('#exVideo', 'https://youtu.be/remo'); await page.click('[data-act="ex-save"]'); await page.waitForTimeout(300);
  const nuevo = await page.evaluate(() => HalterApp.state().exercises.find(e => e.name === 'Remo propio'));
  ok(nuevo && nuevo.video === 'https://youtu.be/remo', 'se guarda con su enlace');

  console.log('4. En la sesión');
  await page.click('#nav [data-tab="hoy"]'); await page.waitForTimeout(200);
  await page.evaluate(() => document.querySelector('[data-act="start"]:not([data-d])').click()); await page.waitForSelector('[data-act="add-ex"]');
  const add = async q => { await page.click('[data-act="add-ex"]'); await page.waitForSelector('#dlg[open] .pick'); await page.fill('#pickQ', q); await page.waitForTimeout(200); await page.click('#dlg .pick'); await page.waitForTimeout(250); };
  await add('Arranque'); await add('bajo rodilla'); await add('Remo propio');
  const cards = await page.evaluate(() => [...document.querySelectorAll('.exc')].map(c => { const a = c.querySelector('a.evid-a'); return { name: c.querySelector('h3').textContent, href: a && a.getAttribute('href'), target: a && a.target, rel: a && a.rel, inAct: a ? !!a.parentElement.closest('[data-act]') : null, note: !!c.querySelector('.evid-n') }; }));
  const c0 = cards.find(c => /\/58\/Snatch\//.test(c.href || '')), c1 = cards.find(c => /bajo rodilla/.test(c.name)), c2 = cards.find(c => c.name === 'Remo propio');
  ok(c0 && c0.href === 'https://www.catalystathletics.com/exercise/58/Snatch/' && !c0.note, 'el arranque muestra «Ver video» sin nota');
  ok(c0 && c0.target === '_blank' && /noopener/.test(c0.rel) && /noreferrer/.test(c0.rel) && c0.inAct === false, 'se abre fuera de la app, sin pasar datos y sin activar otros botones');
  ok(c1 && /\/63\/Hang-Snatch\//.test(c1.href) && c1.note, 'el suspendido bajo rodilla lleva Hang Snatch con «Técnica aproximada»');
  ok(c2 && c2.href === 'https://youtu.be/remo', 'el ejercicio propio muestra su enlace');
  const over = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
  ok(!over, 'sin desborde horizontal a 390 px');

  console.log('5. Rutinas: el video viaja al atleta');
  const html = await page.evaluate(() => [HalterApp.video({ id: 'snatch' }), HalterApp.video({ video: '' }), HalterApp.video({ video: 'https://youtu.be/r' }, 'Video: Arranque')]);
  ok(/Ver video/.test(html[0]) && html[1] === '' && /Video: Arranque/.test(html[2]), 'el enlace se arma igual en la vista de rutinas y de la semana');

  ok(errors.length === 0, 'sin errores en la consola' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  await br.close(); srv.close();
  console.log(fails ? '\nFALLAS: ' + fails : '\nTodo bien'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
