/* Halterofilia · Selección — 4.25.0: informes en Excel (.xlsx) para el entrenador.
   - Por atleta: botón «Descargar Excel» en el informe (la semana o el día que se está viendo). Usa los datos ya cargados: sin lecturas extra.
   - Del equipo: tarjeta en «Equipo» con un rango de fechas. Lee los registros de cada atleta con HalterReads.records (la primera vez,
     el historial completo de los que no se hayan abierto en este dispositivo; después solo lo nuevo) y los ajustes de % de las semanas del rango.
   El archivo se arma en el teléfono o computador, sin librerías externas (funciona sin conexión): un .xlsx es un ZIP con XML.
   Hojas: Resumen, Sesiones (planificado vs hecho por ejercicio), Series, Bienestar, Tendencia (8 semanas), Observaciones y Notas.
   Contiene datos de salud (encuesta de bienestar): solo lo ve y descarga el entrenador.
   Parte pura (sin DOM) para probarla con Node: node tests/export-unit.js */
(function (root) {
  'use strict';
  const isNode = typeof module !== 'undefined' && module.exports;
  const RP = () => (isNode ? require('./report.js') : root.HalterReportPure || (root.HalterReport && root.HalterReport.pure));
  const WP = () => (isNode ? require('./wellness.js') : root.HalterWellnessPure);
  const MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const MAX_DAYS = 366;

  /* ================== Escritor de .xlsx (ZIP + XML) ================== */
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(u8) { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  /* Comprime con el navegador si puede (CompressionStream «deflate-raw»); si no, el ZIP va sin comprimir (igual de válido) */
  async function deflateRaw(u8) {
    if (typeof CompressionStream !== 'function' || typeof Response !== 'function' || typeof Blob !== 'function') return null;
    try { return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()); } catch (e) { return null; }
  }
  /* files: [{ name, data: Uint8Array }] → Uint8Array del ZIP. compress=false fuerza «sin comprimir» (pruebas) */
  async function zip(files, when, compress) {
    const d = when ? new Date(when) : new Date();
    const dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), dosDate = ((Math.max(d.getFullYear(), 1980) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    const enc = new TextEncoder(), parts = [], central = [];
    let off = 0;
    for (const f of files) {
      const name = enc.encode(f.name), raw = f.data, crc = crc32(raw);
      const z = compress === false ? null : await deflateRaw(raw), useZ = !!z && z.length < raw.length, body = useZ ? z : raw;
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, useZ ? 8 : 0, true);
      h.setUint16(10, dosTime, true); h.setUint16(12, dosDate, true); h.setUint32(14, crc, true); h.setUint32(18, body.length, true); h.setUint32(22, raw.length, true);
      h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, useZ ? 8 : 0, true);
      c.setUint16(12, dosTime, true); c.setUint16(14, dosDate, true); c.setUint32(16, crc, true); c.setUint32(20, body.length, true); c.setUint32(24, raw.length, true);
      c.setUint16(28, name.length, true); c.setUint32(42, off, true);
      parts.push(new Uint8Array(h.buffer), name, body); central.push(new Uint8Array(c.buffer), name);
      off += 30 + name.length + body.length;
    }
    const cdSize = central.reduce((t, x) => t + x.length, 0), e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, cdSize, true); e.setUint32(16, off, true);
    const all = parts.concat(central, [new Uint8Array(e.buffer)]), out = new Uint8Array(all.reduce((t, x) => t + x.length, 0));
    let p = 0; all.forEach(x => { out.set(x, p); p += x.length; });
    return out;
  }

  const xe = s => String(s == null ? '' : s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function colName(i) { let s = '', n = i + 1; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }
  const isYmd = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
  /* AAAA-MM-DD → número de serie de Excel (días desde el 30-dic-1899) */
  const serial = ymd => { const [y, m, d] = ymd.split('-').map(Number); return Date.UTC(y, m - 1, d) / 86400000 + 25569; };
  /* Hojas válidas para Excel: máx. 31 caracteres, sin : \ / ? * [ ] y sin repetir */
  function sheetNames(list) {
    const used = {};
    return list.map(n => { let b = String(n || 'Hoja').replace(/[:\\/?*[\]]/g, ' ').trim().slice(0, 31) || 'Hoja', x = b, k = 2; while (used[x.toLowerCase()]) { const suf = ' ' + k++; x = b.slice(0, 31 - suf.length) + suf; } used[x.toLowerCase()] = 1; return x; });
  }
  /* Estilos: 0 normal · 1 encabezado · 2 fecha · 3 entero con miles · 4 un decimal · 5 texto largo (ajustado) */
  const STYLE = { d: 2, int: 3, dec: 4, wrap: 5 };
  const STYLES = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<numFmts count="2"><numFmt numFmtId="164" formatCode="dd-mm-yyyy"/><numFmt numFmtId="165" formatCode="0.0"/></numFmts>' +
    '<fonts count="2"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font></fonts>' +
    '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE6EBF0"/><bgColor indexed="64"/></patternFill></fill></fills>' +
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="6"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>' +
    '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
    '<xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
    '<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs>' +
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

  /* Una celda. Columna: { t: 's' texto | 'n' número | 'd' fecha AAAA-MM-DD, f: 'int' | 'dec' | 'wrap' } */
  function cellXml(ref, v, col) {
    if (v == null || v === '' || (typeof v === 'number' && !isFinite(v))) return '';
    if (col.t === 'd' && isYmd(v)) return `<c r="${ref}" s="${STYLE.d}"><v>${serial(v)}</v></c>`;
    if (col.t === 'n' && typeof v === 'number') return `<c r="${ref}"${col.f && STYLE[col.f] ? ` s="${STYLE[col.f]}"` : ''}><v>${v}</v></c>`;
    const s = xe(v);
    return `<c r="${ref}" t="inlineStr"${col.f === 'wrap' ? ` s="${STYLE.wrap}"` : ''}><is><t${/^\s|\s$/.test(s) ? ' xml:space="preserve"' : ''}>${s}</t></is></c>`;
  }
  function sheetXml(sh) {
    const cols = sh.cols, last = colName(cols.length - 1), n = sh.rows.length + 1;
    let x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">';
    x += `<dimension ref="A1:${last}${n}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/>`;
    x += '<cols>' + cols.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.w || 12}" customWidth="1"/>`).join('') + '</cols><sheetData>';
    x += '<row r="1">' + cols.map((c, i) => `<c r="${colName(i)}1" t="inlineStr" s="1"><is><t>${xe(c.h)}</t></is></c>`).join('') + '</row>';
    sh.rows.forEach((r, ri) => { x += `<row r="${ri + 2}">` + cols.map((c, ci) => cellXml(colName(ci) + (ri + 2), r[ci], c)).join('') + '</row>'; });
    return x + `</sheetData><autoFilter ref="A1:${last}${n}"/></worksheet>`;
  }
  /* sheets: [{ name, cols, rows }] → Uint8Array del .xlsx */
  async function xlsx(sheets, opts) {
    const o = opts || {}, names = sheetNames(sheets.map(s => s.name)), enc = new TextEncoder(), N = sheets.length;
    const ct = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
      sheets.map((s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') + '</Types>';
    const rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>';
    const iso = new Date(o.when || Date.now()).toISOString().replace(/\.\d{3}Z$/, 'Z');
    const core = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
      `<dc:title>${xe(o.title || 'Informe')}</dc:title><dc:creator>${xe(o.creator || 'WL · Selección de Halterofilia')}</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${iso}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${iso}</dcterms:modified></cp:coreProperties>`;
    const q = n => "'" + n.replace(/'/g, "''") + "'";
    const wb = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets>' +
      names.map((n, i) => `<sheet name="${xe(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + '</sheets><definedNames>' +
      sheets.map((s, i) => `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">${xe(q(names[i]))}!$A$1:$${colName(s.cols.length - 1)}$${s.rows.length + 1}</definedName>`).join('') + '</definedNames></workbook>';
    const wbRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      sheets.map((s, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') +
      `<Relationship Id="rId${N + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
    const files = [{ name: '[Content_Types].xml', data: ct }, { name: '_rels/.rels', data: rels }, { name: 'docProps/core.xml', data: core }, { name: 'xl/workbook.xml', data: wb },
      { name: 'xl/_rels/workbook.xml.rels', data: wbRels }, { name: 'xl/styles.xml', data: STYLES }].concat(sheets.map((s, i) => ({ name: 'xl/worksheets/sheet' + (i + 1) + '.xml', data: sheetXml(s) })));
    return zip(files.map(f => ({ name: f.name, data: enc.encode(f.data) })), o.when, o.compress);
  }

  /* ================== Datos del informe → filas ================== */
  const DAYS = ['', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
  const STATUS = { ok: 'Completo', partial: 'Parcial', omitted: 'Omitido', pending: 'Sin registrar', extra: 'Extra', free: '' };
  const SI = b => (b ? 'sí' : 'no');
  const r1 = x => Math.round(x * 10) / 10;
  const numOr = v => { const n = parseFloat(String(v == null ? '' : v).replace(',', '.')); return isNaN(n) ? null : n; };
  const nameTxt = n => (n ? n.p + (n.s ? ' (' + n.s + ')' : '') : '');
  const shiftYmd = (ymd, n) => { const [y, m, d] = ymd.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d, 12) + n * 86400000).toISOString().slice(0, 10); };
  const daysBetween = (a, b) => Math.round((Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10)) - Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10))) / 86400000);
  const completedTxt = ms => ms ? new Date(ms).toLocaleString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'America/Santiago' }) : '';
  const principal = (x, lang) => { const en = x.en || x.name || '', es = x.es || x.name || ''; if (!es || es === en) return { p: en, s: '' }; return lang === 'es' ? { p: es, s: en } : { p: en, s: es }; };

  /* Una sesión del informe (sessionReport + datos de contexto) → fila base { atleta, fecha, sesión, origen, … } */
  const sesBase = (rep, origin, label) => ({ id: rep.id || '', date: rep.date || '', label: label || rep.label || rep.name || 'Sesión', origin: origin || '', registered: !!rep.registered,
    durationMin: rep.durationMin || null, completedAt: rep.completedAt || null, items: rep.items || [], notes: rep.notes || '', wb: rep.wb || null, totals: rep.totals });

  /* Entrada de un atleta a partir del informe que se ve en pantalla (semana o día de report.js) */
  function fromReport(rep, a) {
    const R = RP(), ses = [];
    if (rep.kind === 'week') {
      rep.sessions.forEach(s => ses.push(sesBase(s, 'Plan · ' + rep.title, s.label)));
      (rep.others || []).forEach(s => ses.push(sesBase(s, s.plan, s.label)));
    } else rep.sessions.forEach(s => ses.push(sesBase(s, s.plan, s.label)));
    let from, to;
    if (rep.kind === 'week' && rep.wb) { from = rep.wb.from; to = rep.wb.to; }
    else if (rep.kind === 'week') { const sp = R.weekSpan(a.today || new Date().toISOString().slice(0, 10)); from = sp.from; to = sp.to; }
    else { from = to = a.date; }
    const attached = ses.filter(s => s.wb).map(s => s.wb);
    const t = rep.totals || {};
    return { athlete: rep.athlete || a.athlete || 'Atleta', title: rep.title, kind: rep.kind, from: from, to: to, ses: ses, raw: a.sessions || [], exNames: a.exNames || {}, lang: a.lang,
      wellness: a.wellness || [], extraWb: attached, trend: rep.kind === 'week' && rep.wb ? rep.wb.trend : R.wbTrend({ sessions: a.sessions || [], wellness: a.wellness || [] }, to, 8),
      plan: rep.kind === 'week' && !rep.transition ? { planned: t.plannedSessions, done: t.doneSessions } : null };
  }

  /* Entrada de un atleta para el Excel del equipo: sus sesiones registradas entre `from` y `to`, con lo planificado de su plan
     a: { athlete, uid, current, sessions, wellness, exNames, names, lang, from, to, plans: { planId: { name, weeks } }, adjFor(planId, weekId) } */
  function teamEntry(a) {
    const R = RP(), all = a.sessions || [], wbs = R.wbBySid({ sessions: all, wellness: a.wellness || [] }), ses = [];
    all.filter(x => x.endedAt && x.date && x.date >= a.from && x.date <= a.to).sort((x, y) => x.date < y.date ? -1 : x.date > y.date ? 1 : (x.startedAt || 0) - (y.startedAt || 0)).forEach(rec => {
      let planned = null, origin;
      if (rec.plan) {
        const P = (a.plans || {})[rec.plan.planId], wk = P && (P.weeks || []).find(w => w.id === rec.plan.weekId);
        if (wk) planned = R.plannedByEx(wk, rec.plan.idx, a.names || {}, (a.adjFor && a.adjFor(rec.plan.planId, rec.plan.weekId)) || {});
        origin = 'Plan' + (P && P.name ? ' «' + P.name + '»' : '') + (wk ? ' · Semana ' + wk.week + ' · ' + (DAYS[((wk.sessions || [])[rec.plan.idx] || {}).day] || 'sesión ' + (rec.plan.idx + 1)) : '');
      } else origin = rec.routine ? 'Rutina «' + (rec.routine.name || rec.name || '') + '»' : 'Sesión libre';
      const rep = R.sessionReport(rec, planned, { lang: a.lang, exNames: a.exNames || {} });
      rep.wb = wbs[rec.id] || null;
      ses.push(sesBase(rep, origin, rec.name || 'Sesión'));
    });
    return { athlete: a.athlete || 'Atleta', uid: a.uid, current: a.current || '', kind: 'team', from: a.from, to: a.to, ses: ses, raw: all, exNames: a.exNames || {}, lang: a.lang,
      wellness: a.wellness || [], extraWb: [], trend: R.wbTrend({ sessions: all, wellness: a.wellness || [] }, a.to, 8), plan: null };
  }

  /* Encuestas del atleta que entran en el archivo: las del rango y las que van con una sesión listada */
  function wbOf(e) {
    const W = WP(); if (!W) return [];
    const seen = {}, out = [];
    (e.wellness || []).filter(W.valid).filter(x => x.date >= e.from && x.date <= e.to).concat(e.extraWb || []).forEach(x => { if (x && !seen[x.id]) { seen[x.id] = 1; out.push(x); } });
    return out.sort((x, y) => x.date < y.date ? -1 : x.date > y.date ? 1 : x.at - y.at);
  }

  const COLS = {
    resumen: kind => [{ h: 'Atleta', w: 22 }].concat(kind === 'team' ? [{ h: 'Semana asignada hoy', w: 28 }] : [{ h: 'Informe', w: 26 }]).concat([
      { h: 'Desde', t: 'd', w: 11 }, { h: 'Hasta', t: 'd', w: 11 }]).concat(kind === 'team' ? [] : [{ h: 'Sesiones del plan (planificadas)', t: 'n', w: 13 }, { h: 'Sesiones del plan (registradas)', t: 'n', w: 13 }]).concat([
      { h: 'Sesiones registradas (total)', t: 'n', w: 13 }, { h: 'Series planificadas', t: 'n', w: 12 }, { h: 'Series hechas', t: 'n', w: 10 }, { h: 'Repeticiones', t: 'n', w: 12 },
      { h: 'Tonelaje (kg)', t: 'n', f: 'int', w: 12 }, { h: 'RPE medio', t: 'n', f: 'dec', w: 9 }, { h: 'Encuestas de bienestar', t: 'n', w: 12 }, { h: 'Bienestar medio (/25)', t: 'n', f: 'dec', w: 12 },
      { h: 'Fatiga medio', t: 'n', f: 'dec', w: 9 }, { h: 'Sueño medio', t: 'n', f: 'dec', w: 9 }, { h: 'Dolor medio', t: 'n', f: 'dec', w: 9 }, { h: 'Estrés medio', t: 'n', f: 'dec', w: 9 }, { h: 'Ánimo medio', t: 'n', f: 'dec', w: 9 },
      { h: 'Semáforo de la última encuesta', w: 14 }, { h: 'Fecha de la última encuesta', t: 'd', w: 12 }]),
    sesiones: [{ h: 'Atleta', w: 20 }, { h: 'Fecha', t: 'd', w: 11 }, { h: 'Sesión', w: 18 }, { h: 'Origen', w: 30 }, { h: 'Registrada', w: 10 }, { h: 'Duración (min)', t: 'n', w: 9 },
      { h: 'Cumplida (hora del servidor)', w: 17 }, { h: 'Ejercicio', w: 26 }, { h: 'Ejercicio (otro idioma)', w: 24 }, { h: 'Estado', w: 12 }, { h: 'Series planificadas', t: 'n', w: 11 },
      { h: '% planificado', w: 14 }, { h: 'Reps planificadas', t: 'n', w: 11 }, { h: 'Series hechas', t: 'n', w: 9 }, { h: 'Reps hechas', t: 'n', w: 9 }, { h: 'Tonelaje (kg)', t: 'n', f: 'int', w: 11 },
      { h: 'RPE medio', t: 'n', f: 'dec', w: 9 }, { h: 'Series falladas', t: 'n', w: 9 }, { h: 'Lo hecho', w: 34, f: 'wrap' }, { h: 'Observación del ejercicio', w: 34, f: 'wrap' }],
    series: [{ h: 'Atleta', w: 20 }, { h: 'Fecha', t: 'd', w: 11 }, { h: 'Sesión', w: 18 }, { h: 'Ejercicio', w: 26 }, { h: 'Serie', t: 'n', w: 7 }, { h: 'Kg', t: 'n', w: 8 },
      { h: 'Repeticiones (como se anotó)', w: 13 }, { h: 'Repeticiones (total)', t: 'n', w: 11 }, { h: '% 1RM', t: 'n', w: 8 }, { h: 'RPE', t: 'n', w: 7 }, { h: 'Segundos', t: 'n', w: 9 },
      { h: 'Hecha', w: 7 }, { h: 'Fallada', w: 8 }],
    bienestar: [{ h: 'Atleta', w: 20 }, { h: 'Fecha', t: 'd', w: 11 }, { h: 'Fatiga (1-5)', t: 'n', w: 8 }, { h: 'Sueño (1-5)', t: 'n', w: 8 }, { h: 'Dolor muscular (1-5)', t: 'n', w: 9 },
      { h: 'Estrés (1-5)', t: 'n', w: 8 }, { h: 'Ánimo (1-5)', t: 'n', w: 8 }, { h: 'Total (/25)', t: 'n', w: 8 }, { h: 'Semáforo', w: 10 }, { h: 'Regla del semáforo', w: 26, f: 'wrap' },
      { h: 'Sesión de ese día', w: 22 }, { h: 'Sesión descartada', w: 10 }, { h: 'Observación', w: 40, f: 'wrap' }],
    tendencia: [{ h: 'Atleta', w: 20 }, { h: 'Semana del', t: 'd', w: 11 }, { h: 'Hasta', t: 'd', w: 11 }, { h: 'Encuestas', t: 'n', w: 10 }, { h: 'Bienestar medio (/25)', t: 'n', f: 'dec', w: 12 },
      { h: 'Tonelaje (kg)', t: 'n', f: 'int', w: 12 }, { h: 'Sesiones', t: 'n', w: 9 }],
    observaciones: [{ h: 'Atleta', w: 20 }, { h: 'Fecha', t: 'd', w: 11 }, { h: 'Sesión', w: 20 }, { h: 'Tipo', w: 22 }, { h: 'Ejercicio', w: 24 }, { h: 'Texto', w: 60, f: 'wrap' }],
    notas: [{ h: 'Tema', w: 24 }, { h: 'Detalle', w: 100, f: 'wrap' }]
  };

  /* entries: lista de atletas (fromReport o teamEntry). meta: { kind: 'athlete'|'team', title, from, to, by, when } → [{ name, cols, rows }] */
  function sheets(entries, meta) {
    const W = WP(), m = meta || {}, kind = m.kind === 'team' ? 'team' : 'athlete';
    const res = [], sesR = [], serR = [], wbR = [], trR = [], obR = [];
    entries.forEach(e => {
      const A = e.athlete, list = wbOf(e), firstOfDay = {};
      e.ses.filter(s => s.registered && s.date).forEach(s => { if (!firstOfDay[s.date]) firstOfDay[s.date] = s.label; });
      /* Sesiones (una fila por ejercicio) */
      let regN = 0, pSets = 0, dSets = 0, reps = 0, ton = 0, rpeS = 0, rpeN = 0;
      e.ses.forEach(s => {
        if (s.registered) regN++;
        const base = [A, s.date, s.label, s.origin, SI(s.registered), s.durationMin, completedTxt(s.completedAt)];
        if (!s.items.length) sesR.push(base.concat(['', '', s.registered ? 'Sin ejercicios' : 'Sin registrar']));
        const names = {};
        s.items.forEach(it => {
          names[it.exId] = nameTxt(it.name);
          const pl = it.planned, dn = it.done;
          if (pl) pSets += pl.n; dSets += dn.n; reps += dn.reps; ton += dn.ton; if (dn.rpe != null) { rpeS += dn.rpe; rpeN++; }
          sesR.push(base.concat([it.name.p, it.name.s, STATUS[it.status] || '', pl ? pl.n : null, pl ? pl.text : '', pl ? pl.reps : null, dn.n, dn.reps, Math.round(dn.ton), dn.rpe, dn.missed || null, dn.text, it.note || '']));
          if (it.note) obR.push([A, s.date, s.label, 'Ejercicio', nameTxt(it.name), it.note]);
        });
        /* Series de la sesión registrada (datos tal como los anotó el atleta) */
        const rec = s.registered && s.id ? e.raw.find(x => x.id === s.id) : null;
        if (rec) {
          const cnt = {};
          (rec.items || []).forEach(i => (i.sets || []).forEach(st => {
            const nm = names[i.exId] || nameTxt(principal(e.exNames[i.exId] || { en: i.exId }, e.lang));
            cnt[i.exId] = (cnt[i.exId] || 0) + 1;
            serR.push([A, s.date, s.label, nm, cnt[i.exId], numOr(st.kg), st.reps == null ? '' : String(st.reps), RP().parseReps(st.reps) || null, numOr(st.pct), numOr(st.rpe), numOr(st.secs), SI(st.done), SI(st.miss)]);
          }));
        }
        if (s.wb && s.wb.obs) obR.push([A, s.wb.date, s.label, 'Encuesta de bienestar', '', s.wb.obs]);
        if (s.notes) obR.push([A, s.date, s.label, 'Sesión', '', s.notes]);
      });
      /* Bienestar (una fila por día con encuesta) */
      const allValid = W ? (e.wellness || []).filter(W.valid) : [];
      list.forEach(x => {
        const L = W ? W.light(allValid.concat(allValid.some(y => y.id === x.id) ? [] : [x]).filter(y => y.at <= x.at)) : null;
        wbR.push([A, x.date, x.f, x.s, x.d, x.e, x.a, W ? W.total(x) : null, L ? (W.COLOR_NAME[L.color] || '') : '', L ? (L.mode === 'personal' ? 'Personal: su promedio de 4 semanas ' + String(L.avg).replace('.', ',') + '/25' : 'General (menos de ' + W.PERSONAL_MIN + ' encuestas en 4 semanas)') : '',
          firstOfDay[x.date] || 'Sin sesión registrada', SI(x.disc), x.obs || '']);
        if (x.obs && !e.ses.some(s => s.wb && s.wb.id === x.id)) obR.push([A, x.date, '', 'Encuesta sin sesión registrada', '', x.obs]);
      });
      /* Tendencia de 8 semanas */
      (e.trend || []).forEach(t => trR.push([A, t.from, t.to, t.n, t.avg, t.ton, t.sessions]));
      /* Resumen */
      const st = W ? W.stats(list) : { n: 0, avg: null, items: null }, LL = W && allValid.length ? W.light(allValid.filter(y => y.date <= e.to)) : null, it = st.items || {};
      res.push([A].concat(kind === 'team' ? [e.current || ''] : [e.title || '']).concat([e.from, e.to]).concat(kind === 'team' ? [] : [e.plan ? e.plan.planned : null, e.plan ? e.plan.done : null]).concat([
        regN, pSets || null, dSets, reps, Math.round(ton), rpeN ? r1(rpeS / rpeN) : null, st.n, st.avg, it.f, it.s, it.d, it.e, it.a, LL ? W.COLOR_NAME[LL.color] || '' : '', LL ? LL.date : '']));
    });
    const by = (a, b) => String(a[0]).localeCompare(String(b[0]), 'es');
    if (kind === 'team') { res.sort(by); [sesR, serR, wbR, trR, obR].forEach(rows => rows.sort((a, b) => by(a, b) || String(a[1] || '').localeCompare(String(b[1] || '')))); }
    const notes = [
      ['Informe', m.title || ''], ['Período', (m.from ? m.from.split('-').reverse().join('-') : '') + (m.to && m.to !== m.from ? ' a ' + m.to.split('-').reverse().join('-') : '')],
      ['Generado', new Date(m.when || Date.now()).toLocaleString('es-CL', { timeZone: 'America/Santiago' }) + (m.by ? ' por ' + m.by : '')],
      ['Encuesta de bienestar', 'Cuestionario de McLean et al. (2010): fatiga, sueño, dolor muscular, estrés y ánimo, de 1 (peor) a 5 (mejor); total de 5 a 25. Sirve para ver tendencias, no para diagnosticar. Va con la primera sesión registrada de su día.'],
      ['Semáforo', 'General (menos de 10 encuestas en 4 semanas): verde 20 a 25 sin ítems en 1, amarillo 15 a 19 o algún ítem en 1, rojo 14 o menos. Personal (10 o más): compara con su promedio: verde a menos de 2 puntos bajo, amarillo de 2 a menos de 4 bajo o algún ítem en 1, rojo 4 o más bajo. Un total de 14 o menos siempre es rojo.'],
      ['Estados', 'Completo: hizo todas las series planificadas · Parcial: menos series · Omitido: ninguna · Sin registrar: la sesión no se registró · Extra: ejercicio que no estaba en el plan.'],
      ['Tonelaje', 'Kilos × repeticiones de las series hechas (sin las falladas).'],
      ['Privacidad', 'Este archivo contiene datos personales y de salud de los atletas. Guárdalo en un lugar privado y no lo compartas fuera del cuerpo técnico.']];
    if (kind === 'team') notes.splice(2, 0, ['Alcance', 'Sesiones registradas entre las dos fechas (de cualquier plan, rutina o libres) y encuestas de esos días. Las sesiones del plan que no se registraron no aparecen: para eso usa el informe semanal de cada atleta.']);
    return [{ name: 'Resumen', cols: COLS.resumen(kind), rows: res }, { name: 'Sesiones', cols: COLS.sesiones, rows: sesR }, { name: 'Series', cols: COLS.series, rows: serR },
      { name: 'Bienestar', cols: COLS.bienestar, rows: wbR }, { name: 'Tendencia', cols: COLS.tendencia, rows: trR }, { name: 'Observaciones', cols: COLS.observaciones, rows: obR },
      { name: 'Notas', cols: COLS.notas, rows: notes }];
  }

  const slug = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'atleta';
  function fileName(meta) {
    if (meta.kind === 'team') return 'informe-equipo-' + meta.from + (meta.to !== meta.from ? '_' + meta.to : '') + '.xlsx';
    return 'informe-' + slug(meta.athlete) + '-' + (meta.week ? 'semana-' + meta.week : meta.from) + '.xlsx';
  }
  /* Lunes a domingo de la semana de `ymd` y atajos de rango */
  function range(key, today) {
    const sp = RP().weekSpan(today);
    if (key === 'last') return { from: shiftYmd(sp.from, -7), to: shiftYmd(sp.to, -7) };
    if (key === '4w') return { from: shiftYmd(sp.from, -21), to: sp.to };
    return sp;
  }
  function checkRange(from, to) {
    if (!isYmd(from) || !isYmd(to)) return 'Elige las dos fechas.';
    if (from > to) return 'La fecha «Desde» es posterior a «Hasta».';
    if (daysBetween(from, to) >= MAX_DAYS) return 'El rango puede tener hasta un año.';
    return '';
  }

  const pure = { crc32, zip, xlsx, colName, serial, sheetNames, fromReport, teamEntry, sheets, fileName, slug, range, checkRange, MIME };
  if (isNode) module.exports = pure;
  if (!root.document) { root.HalterExportPure = pure; return; }

  /* ================== Interfaz (solo en el navegador) ================== */
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ymdChile = ms => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));
  let H = null; // { remote(), toast, render, err, members(), who() }
  const X = { from: '', to: '', busy: false, msg: '', err: '', last: '' };

  function init(helpers) {
    H = helpers;
    document.addEventListener('change', e => {
      const t = e.target; if (!t || !t.dataset) return;
      if (t.dataset.as === 'xlfrom') { X.from = t.value; X.err = ''; H.render(); }
      else if (t.dataset.as === 'xlto') { X.to = t.value; X.err = ''; H.render(); }
    });
  }
  function reset() { X.from = ''; X.to = ''; X.busy = false; X.msg = ''; X.err = ''; X.last = ''; }
  function save(name, bytes) {
    const blob = new Blob([bytes], { type: MIME }), url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = name; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  /* Excel del informe que se ve en pantalla. recs = registros ya cargados por report.js ({ sessions, exercises, wellness }) */
  async function athlete(rep, recs, ctx) {
    if (!rep || !recs) return;
    try {
      const now = Date.now(), e = fromReport(rep, { sessions: recs.sessions, wellness: recs.wellness || [], exNames: recs.exercises || {}, lang: ctx.lang, date: ctx.date, today: ymdChile(now) });
      const meta = { kind: 'athlete', title: rep.athlete + ' · ' + rep.title, from: e.from, to: e.to, by: H && H.who ? H.who() : '', when: now };
      const bytes = await xlsx(sheets([e], meta), { title: 'Informe · ' + rep.athlete, when: now });
      save(fileName({ kind: 'athlete', athlete: rep.athlete, week: rep.kind === 'week' ? (rep.title.match(/^Semana (\d+)/) || [])[1] : '', from: e.from }), bytes);
      if (H) H.toast('Excel descargado.');
    } catch (err) { if (H) H.toast('No se pudo armar el Excel: ' + ((err && err.message) || err)); }
  }

  /* ---------- Excel del equipo (tarjeta en «Equipo») ---------- */
  function ensureRange() { if (!X.from || !X.to) { const r = range('this', ymdChile(Date.now())); X.from = X.from || r.from; X.to = X.to || r.to; } }
  function teamCard() {
    ensureRange();
    const today = ymdChile(Date.now()), cur = k => { const r = range(k, today); return r.from === X.from && r.to === X.to; };
    let h = '<div class="card sec" id="xlCard"><span class="eyebrow">Informe del equipo en Excel</span>';
    h += '<p class="muted">Un archivo .xlsx con las sesiones, series, encuestas de bienestar, la tendencia de 8 semanas y las observaciones de todos los atletas entre dos fechas. Cada hoja tiene la columna «Atleta» para filtrar u ordenar. <b>Contiene datos de salud:</b> guárdalo en un lugar privado.</p>';
    h += '<div class="rangebar" role="group" aria-label="Rango rápido">' + [['this', 'Esta semana'], ['last', 'Semana pasada'], ['4w', 'Últimas 4 semanas']].map(o => `<button class="pill" data-act="xl-range" data-v="${o[0]}" aria-pressed="${cur(o[0])}">${o[1]}</button>`).join('') + '</div>';
    h += `<div class="row2"><label class="fl"><span>Desde</span><input class="txt" type="date" id="xlFrom" data-as="xlfrom" value="${esc(X.from)}"></label><label class="fl"><span>Hasta</span><input class="txt" type="date" id="xlTo" data-as="xlto" value="${esc(X.to)}"></label></div>`;
    h += '<p class="muted small">La primera vez lee el historial de cada atleta que no hayas abierto antes en este dispositivo (lecturas de la cuota diaria); después, solo lo nuevo.</p>';
    if (X.err) h += window.HalterApp.errorBox(X.err, { title: 'Excel no descargado' });
    if (X.busy) h += '<p class="muted" role="status">' + esc(X.msg || 'Preparando…') + '</p>';
    else if (X.last) h += '<p class="muted" role="status">' + esc(X.last) + '</p>';
    h += `<div class="row-end"><button class="btn sm" data-act="xl-team"${X.busy ? ' disabled' : ''}>${X.busy ? 'Preparando…' : 'Descargar Excel'}</button></div></div>`;
    return h;
  }
  async function runTeam() {
    if (X.busy || !H) return;
    ensureRange();
    const bad = checkRange(X.from, X.to); if (bad) { X.err = bad; H.render(); return; }
    const members = (H.members() || []).slice().sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'es'));
    if (!members.length) { H.toast('Aún no hay atletas aprobados.'); return; }
    X.busy = true; X.err = ''; X.last = ''; X.msg = 'Preparando…'; H.render();
    const R = RP(), HA = root.HalterAssign, A = (HA && HA.state) || {}, remote = H.remote(), now = Date.now();
    const plans = {}; Object.keys(A.plans || {}).forEach(id => { const p = (A.planList || []).find(x => x.id === id); plans[id] = { name: p ? p.name || '' : '', weeks: A.plans[id].weeks || [] }; });
    let stale = 0, nSes = 0;
    try {
      const entries = [];
      for (let i = 0; i < members.length; i++) {
        const m = members[i];
        X.msg = 'Leyendo ' + (m.name || 'atleta') + ' (' + (i + 1) + ' de ' + members.length + ')…'; H.render();
        let list;
        if (root.HalterReads) { const r = await root.HalterReads.records(remote, m.id); list = r.list; if (r.stale) stale++; }
        else list = await remote.getCol('users/' + m.id + '/records');
        const recs = R.parseRecords(list), adj = {};
        const keys = {}; recs.sessions.forEach(s => { if (s.plan && s.endedAt && s.date >= X.from && s.date <= X.to) keys[s.plan.planId + '_' + s.plan.weekId] = 1; });
        for (const k of Object.keys(keys)) { try { const d = await remote.getDoc('adjustments/' + m.id + '_' + k); adj[k] = (d && d.pcts) || {}; } catch (e) { adj[k] = {}; } }
        const e = teamEntry({ athlete: m.name || m.email || 'Atleta', uid: m.id, current: HA && HA.summary ? HA.summary(m.id) : '', sessions: recs.sessions, wellness: recs.wellness, exNames: recs.exercises,
          names: A.names || {}, lang: (root.HalterApp && root.HalterApp.state() && root.HalterApp.state().profile && root.HalterApp.state().profile.exLang) || 'en', from: X.from, to: X.to, plans: plans, adjFor: (p, w) => adj[p + '_' + w] });
        nSes += e.ses.length; entries.push(e);
      }
      X.msg = 'Armando el archivo…'; H.render();
      const meta = { kind: 'team', title: 'Equipo', from: X.from, to: X.to, by: H.who ? H.who() : '', when: now };
      const bytes = await xlsx(sheets(entries, meta), { title: 'Informe del equipo', when: now });
      save(fileName(meta), bytes);
      X.last = 'Esta descarga: ' + new Date(now).toLocaleString('es-CL') + ' · ' + members.length + (members.length === 1 ? ' atleta' : ' atletas') + ' · ' + nSes + (nSes === 1 ? ' sesión' : ' sesiones') + (stale ? ' · sin conexión: ' + stale + ' con lo guardado en este dispositivo' : '') + '.';
      H.toast('Excel descargado.');
    } catch (e) {
      X.err = 'No se pudo armar el Excel: ' + (H.err ? H.err(e) : (e && e.message) || e) + ' No se descargó nada.'; H.toast(X.err);
    }
    X.busy = false; H.render();
  }
  function onAct(act, el) {
    if (act === 'xl-range') { const r = range(el && el.dataset ? el.dataset.v : 'this', ymdChile(Date.now())); X.from = r.from; X.to = r.to; X.err = ''; if (H) H.render(); return true; }
    if (act === 'xl-team') { runTeam(); return true; }
    return false;
  }

  root.HalterExport = { init: init, reset: reset, athlete: athlete, teamCard: teamCard, onAct: onAct, state: X, pure: pure };
})(typeof window !== 'undefined' ? window : globalThis);
