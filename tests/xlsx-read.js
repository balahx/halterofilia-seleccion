/* Lector mínimo de .xlsx para las pruebas (export-unit.js y export-e2e.js): abre el ZIP, comprueba CRC y tamaños, y lee las celdas.
   No es una prueba: tools/run-tests.js lo salta. */
const zlib = require('zlib');
const { crc32 } = require('../export.js');
/* Lector mínimo de ZIP (directorio central) para revisar lo que se escribió */
function unzip(u8) {
  const b = Buffer.from(u8), files = {};
  let e = b.length - 22; while (e >= 0 && b.readUInt32LE(e) !== 0x06054b50) e--;
  const n = b.readUInt16LE(e + 10); let p = b.readUInt32LE(e + 16);
  for (let i = 0; i < n; i++) {
    if (b.readUInt32LE(p) !== 0x02014b50) throw new Error('directorio central dañado');
    const method = b.readUInt16LE(p + 10), crc = b.readUInt32LE(p + 16), csize = b.readUInt32LE(p + 20), usize = b.readUInt32LE(p + 24), nl = b.readUInt16LE(p + 28), el = b.readUInt16LE(p + 30), cl = b.readUInt16LE(p + 32), off = b.readUInt32LE(p + 42);
    const name = b.slice(p + 46, p + 46 + nl).toString('utf8');
    if (b.readUInt32LE(off) !== 0x04034b50) throw new Error('cabecera local dañada: ' + name);
    const start = off + 30 + b.readUInt16LE(off + 26) + b.readUInt16LE(off + 28), body = b.slice(start, start + csize);
    const data = method === 8 ? zlib.inflateRawSync(body) : body;
    if (data.length !== usize) throw new Error('tamaño distinto: ' + name);
    if (crc32(new Uint8Array(data)) !== crc) throw new Error('CRC distinto: ' + name);
    files[name] = { text: data.toString('utf8'), method: method };
    p += 46 + nl + el + cl;
  }
  return files;
}
/* Celdas de una hoja: { A1: 'texto' | número } */
function cells(xml) {
  const out = {}, re = /<c r="([A-Z]+\d+)"([^>]*)>(?:<v>([^<]*)<\/v>|<is><t[^>]*>([\s\S]*?)<\/t><\/is>)<\/c>/g; let m;
  const un = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  while ((m = re.exec(xml))) out[m[1]] = m[3] != null ? +m[3] : un(m[4]);
  return out;
}
const sheetByName = (files, name) => { const wb = files['xl/workbook.xml'].text, re = /<sheet name="([^"]+)" sheetId="(\d+)"/g; let m; while ((m = re.exec(wb))) if (m[1] === name) return cells(files['xl/worksheets/sheet' + m[2] + '.xml'].text); return null; };
const col = (sh, header) => { const k = Object.keys(sh).find(c => /^[A-Z]+1$/.test(c) && sh[c] === header); return k ? k.replace(/1$/, '') : null; };
const colVals = (sh, header) => { const c = col(sh, header); if (!c) return []; const v = []; for (let r = 2; sh[c + r] !== undefined || Object.keys(sh).some(k => k === 'A' + r); r++) v.push(sh[c + r]); return v; };

module.exports = { unzip, cells, sheetByName, col, colVals };
