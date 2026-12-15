// Simula o Apps Script (Codigo.gs) e serve o app, para testes locais.
const http = require('http'), fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
function mkSheet(name) {
  const s = { name, v: [], frozen: 0,
    getLastRow: () => s.v.length,
    getDataRange: () => ({ getValues: () => s.v.map(r => r.slice()) }),
    getRange: (r, c, nr = 1, nc = 1) => ({
      setValues: vals => { for (let i = 0; i < nr; i++) { s.v[r - 1 + i] = s.v[r - 1 + i] || []; for (let j = 0; j < nc; j++) s.v[r - 1 + i][c - 1 + j] = vals[i][j]; } return { setFontWeight() {} }; },
      getValues: () => { const o = []; for (let i = 0; i < nr; i++) { const row = []; for (let j = 0; j < nc; j++) row.push((s.v[r - 1 + i] || [])[c - 1 + j] ?? ''); o.push(row); } return o; }
    }),
    setFrozenRows() {}, hideColumns() {}
  };
  return s;
}
const sheets = {};
const ss = { getSheetByName: n => sheets[n] || null, insertSheet: n => (sheets[n] = mkSheet(n)), getSheets: () => Object.values(sheets), setSpreadsheetTimeZone() {}, deleteSheet() {}, getId: () => 'x' };
const props = {};
const ctx = {
  SpreadsheetApp: { getActive: () => ss },
  ContentService: { MimeType: { JSON: 'json' }, createTextOutput: t => ({ t, setMimeType() { return this; } }) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] ?? null, setProperty: (k, v) => { props[k] = v; }, deleteProperty: k => { delete props[k]; } }) },
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  Utilities: { getUuid: () => require('crypto').randomUUID(), base64EncodeWebSafe: s => Buffer.from(s).toString('base64url'), formatDate: () => '2026-12-09' },
  ScriptApp: { getProjectTriggers: () => [], newTrigger: () => ({ timeBased: () => ({ everyDays: () => ({ atHour: () => ({ create() {} }) }) }) }), getService: () => ({ getUrl: () => 'https://script.google.com/macros/s/TESTE/exec' }) },
  DriveApp: { getFoldersByName: () => ({ hasNext: () => true, next: () => ({}) }) },
  Logger: { log: m => console.log('[gs]', m) },
  JSON, Date, Number, String, Object, Math
};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'apps-script/Codigo.gs'), 'utf8'), ctx);
vm.runInContext('backupDiario = function () {}', ctx);
ctx.configurar();
ctx.APP_URL = 'http://localhost:8080/';
vm.runInContext("APP_URL='http://localhost:8080/'", ctx);
ctx.mostrarLinkDeConexao();
global.SHEETS = sheets;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/__sheets') { res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify(Object.fromEntries(Object.entries(sheets).map(([k, s]) => [k, s.v])))); }
  if (u.pathname === '/__seednf') { // notas fiscais de exemplo para testar Cotações > Notas fiscais
    const d = Date.now(), nota = (ch, num, cnpj, forn, emi, itens) => ({ chave: ch.padEnd(44, '0'), num, cnpj, fornNome: forn, emi, itens });
    ctx.registraPrecos_([
      nota('1', '101', '11111111000111', 'Laticínios Serra', d - 60 * 864e5, [{ n: 1, cod: 'MUC', nome: 'QUEIJO MUCARELA FATIADO KG', un: 'KG', q: 20, vUn: 31.9, v: 638 }, { n: 2, cod: 'REQ', nome: 'REQUEIJAO CREMOSO 1,5KG', un: 'UN', q: 6, vUn: 24, v: 144 }]),
      nota('2', '102', '11111111000111', 'Laticínios Serra', d - 10 * 864e5, [{ n: 1, cod: 'MUC', nome: 'QUEIJO MUCARELA FATIADO KG', un: 'KG', q: 25, vUn: 33.5, v: 837.5 }]),
      nota('3', '555', '22222222000122', 'Distribuidora Planalto', d - 5 * 864e5, [{ n: 1, cod: '9001', nome: 'MUSSARELA PECA CX 4X3KG', un: 'CX', q: 2, vUn: 372, v: 744 }])
    ]);
    return res.end('ok');
  }
  if (u.pathname.startsWith('/macros/')) {
    res.setHeader('Access-Control-Allow-Origin', '*'); res.setHeader('content-type', 'application/json');
    if (process.env.OFFLINE && fs.existsSync('/tmp/offline')) { req.socket.destroy(); return; }
    if (req.method === 'GET') return res.end(ctx.doGet({ parameter: Object.fromEntries(u.searchParams) }).t);
    let b = ''; req.on('data', d => b += d); req.on('end', () => res.end(ctx.doPost({ postData: { contents: b } }).t)); return;
  }
  let f = path.join(ROOT, 'docs', u.pathname === '/' ? 'index.html' : u.pathname);
  if (!fs.existsSync(f)) { res.statusCode = 404; return res.end('404'); }
  res.setHeader('content-type', MIME[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).pipe(res);
}).listen(8080, () => console.log('ok 8080 KEY=' + props.CHAVE));
