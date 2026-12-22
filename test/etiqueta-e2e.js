// Teste da etiqueta sem QR code: desenho, PDF, leitor USB, digitação, contagem e câmera pelo código de barras.
// Uso: node test/mock-server.js & ; node test/etiqueta-e2e.js "<link de conexão>" "<chave>"
const { chromium } = require('playwright');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const OUT = process.env.OUT || '/tmp';
const ok = (c, m) => { if (!c) { console.log('FALHOU:', m); process.exitCode = 1; } else console.log('ok -', m); };
(async () => {
  const [link, key] = process.argv.slice(2), now = Date.now(), D = 864e5;
  const ops = [{ col: 'config', id: 'geral', obj: { nome: 'Lapolitália', cnpj: '00000000000000', fone: '5400000000', end: 'Passo Fundo - RS', w: 60, h: 75, tam: '60x75', qr: true, perguntar: false } },
    { col: 'produtos', id: 'P1', obj: { id: 'P1', nome: 'Molho Bolonhesa', grupo: 'Pré Preparo', sub: 'Molhos', tipo: 'Pré-preparo', un: 'kg', pad: 'congelado', val: { congelado: 30, resfriado: 3 } } }];
  const E = cod => ops.push({ col: 'etiquetas', id: cod, obj: { id: cod, cod, pid: 'P1', nome: 'Molho Bolonhesa', cons: 'congelado', qtd: 2, un: 'kg', man: now, val: now + 30 * D, lote: '221226', status: 'ativo', criado: now, mov: now, origem: 'producao' } });
  ['LPAAAAA2', 'LPAAAAA3', 'LPAAAAA4'].forEach(E);
  await fetch('http://localhost:8080/macros/s/TESTE/exec', { method: 'POST', body: JSON.stringify({ k: key, ops }) });
  const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const nova = async barras => {
    const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, serviceWorkers: 'block', acceptDownloads: true });
    await ctx.addInitScript(b => { if (b) window.BarcodeDetector = class { constructor(o) { this.f = o.formats; } async detect() { return this.f.includes('code_128') ? [{ rawValue: 'LPAAAAA4' }] : []; } }; else delete window.BarcodeDetector; }, barras);
    await ctx.route('https://script.google.com/**', async route => { const u = route.request().url().replace('https://script.google.com', 'http://localhost:8080'); const r = await route.fetch({ url: u }); route.fulfill({ response: r, headers: { ...r.headers(), 'access-control-allow-origin': '*' } }); });
    const A = await ctx.newPage(); A.on('pageerror', e => { console.log('PAGEERROR', e.message); process.exitCode = 1; });
    await A.goto(link); await A.waitForSelector('#conn[hidden]', { state: 'attached', timeout: 10000 }); await sleep(1500);
    if (await A.locator('#qDlg[open]').count()) await A.click('#qFecha');
    return A;
  };
  const A = await nova(true), ir = async v => { await A.goto('http://localhost:8080/#' + v); await sleep(400); };
  await ir('etiquetar'); await A.fill('#pkQ', 'bolonhesa'); await sleep(200); await A.click('#pkL button'); await sleep(300);
  // o desenho da etiqueta é SVG em mm: linhas, textos e um único path, o do código de barras
  const d = await A.$eval('#prev svg', v => { const ps = [...v.querySelectorAll('path')], R = [...(ps[0] ? ps[0].getAttribute('d') : '').matchAll(/M([\d.]+) [\d.]+h([\d.]+)v([\d.]+)/g)].map(m => m.slice(1).map(Number)), W = v.viewBox.baseVal.width, H = v.viewBox.baseVal.height, f = R[R.length - 1] || [0, 0]; return { desenhos: ps.length, barras: R.length, esq: R[0] && R[0][0], dir: W - f[0] - f[1], mod: Math.min(...R.map(x => x[1])), alt: R[0] && R[0][2], dentro: [...v.querySelectorAll('text')].every(t => +t.getAttribute('y') <= H) }; });
  ok(d.desenhos === 1 && d.barras > 30, 'etiqueta só com o código de barras, sem QR: ' + JSON.stringify(d));
  ok(d.esq >= 10 * d.mod && d.dir >= 10 * d.mod && d.dentro, 'margem branca dos dois lados do código de barras');
  await A.locator('#prev').screenshot({ path: OUT + '/etiqueta.png' });
  await ir('ajustes'); ok(!(await A.locator('#aQr').count()), 'Ajustes não oferece mais o QR na etiqueta');
  await A.click('#aConMostra'); ok((await A.innerHTML('#aConImg')).length > 500, 'QR para conectar aparelho novo continua');
  await ir('validades'); await A.fill('#scan', 'LPAAAAA2'); await A.press('#scan', 'Enter'); await sleep(300);
  ok(/Bolonhesa/.test(await A.textContent('#dT')), 'baixa digitando o número'); await A.click('#dA button:has-text("Usado")'); await sleep(400);
  await ir('estoque'); await A.keyboard.type('LPAAAAA3', { delay: 5 }); await A.keyboard.press('Enter'); await sleep(400);
  ok(await A.isVisible('#dlg') && /Bolonhesa/.test(await A.textContent('#dT')), 'leitor USB abre a etiqueta em qualquer tela'); await A.click('#dA button >> nth=-1'); await sleep(200);
  await ir('validades'); await A.click('button[data-cam="scan"]'); await sleep(1500);
  ok(await A.isVisible('#dlg') && /LPAAAAA4/.test(await A.textContent('#dP')), 'câmera lê o código de barras na baixa'); await A.click('#dA button >> nth=-1'); await sleep(200);
  await ir('contagem'); await A.selectOption('#cEsc', 'l:cong'); await A.click('#fC button.pri'); await sleep(200);
  await A.click('button[data-cam="cScan"]'); await sleep(1500); ok(/LPAAAAA4/.test(await A.textContent('#cBox .list')), 'câmera lê o código de barras na contagem');
  await A.fill('#cScan', 'lpaaaaa3'); await A.press('#cScan', 'Enter'); await sleep(200); ok(/LPAAAAA3/.test(await A.textContent('#cBox .list')), 'contagem digitando o número');
  const B = await nova(false); await B.goto('http://localhost:8080/#validades'); await sleep(400); await B.click('button[data-cam="scan"]'); await sleep(300);
  ok(/não lê código de barras/.test(await B.textContent('#camMsg')) && !(await B.isVisible('#camFoto')), 'aparelho sem leitura de código de barras avisa para digitar');
  await browser.close();
})();
