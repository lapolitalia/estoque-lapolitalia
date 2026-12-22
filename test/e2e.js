// Teste ponta a ponta com Playwright: conectar, cadastrar, etiquetar, sincronizar entre 2 aparelhos, baixa, offline.
const { chromium } = require('playwright');
const fs = require('fs');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let offline = false;
async function novo(browser) {
  const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 420, height: 860 }, serviceWorkers: 'block' });
  await ctx.route('https://script.google.com/**', async route => {
    if (offline) return route.abort();
    const u = route.request().url().replace('https://script.google.com', 'http://localhost:8080');
    const r = await route.fetch({ url: u });
    route.fulfill({ response: r, headers: { ...r.headers(), 'access-control-allow-origin': '*' } });
  });
  const p = await ctx.newPage();
  p.on('pageerror', e => console.log('PAGEERROR', e.message));
  p.on('console', m => { if (m.type() === 'error') console.log('CONSOLE', m.text()); });
  return p;
}
(async () => {
  const link = process.argv[2];
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
  const A = await novo(browser);
  await A.goto('http://localhost:8080/');
  await A.waitForSelector('#conn:not([hidden])');
  await A.screenshot({ path: '/tmp/s1-conectar.png' });
  await A.goto(link);
  await A.waitForSelector('#conn[hidden]', { state: 'attached', timeout: 10000 });
  console.log('A conectado; sync =', await A.textContent('#sync'));
  // ajustes: equipe
  await A.goto('http://localhost:8080/#ajustes');
  await A.fill('#aEq .eq input', 'Maria');
  await A.click('#aEqAdd'); await A.fill('#aEq .eq:nth-child(2) input[aria-label="Nome"]', 'João');
  await A.fill('#aEq .eq:nth-child(2) input[aria-label="PIN"]', '1234');
  await A.click('#fA button.pri');
  await sleep(500);
  // produto
  await A.goto('http://localhost:8080/#produtos');
  await A.fill('#pNome', 'Lasanha Bolonhesa'); await A.fill('#pGrp', 'Massas');
  await A.fill('#v-congelado', '90'); await A.fill('#v-resfriado', '3');
  await A.click('#fP button.pri');
  await sleep(300);
  // escolher pessoa
  await A.click('#quem'); await A.click('#qLista button:has-text("João")');
  await A.fill('#qPinIn', '9999'); await A.click('#qPinOk');
  console.log('PIN errado ainda aberto:', await A.isVisible('#qDlg'));
  await A.fill('#qPinIn', '1234'); await A.click('#qPinOk');
  console.log('usuário:', await A.textContent('#quem'));
  // etiqueta
  await A.goto('http://localhost:8080/#etiquetar');
  const pid = await A.$eval('#eProd optgroup option', o => o.value);
  await A.evaluate(id => { const s = document.querySelector('#eProd'); s.value = id; s.dispatchEvent(new Event('change')); }, pid);
  await A.fill('#eQtd', '2,5'); await A.fill('#eCop', '3');
  const dl = A.waitForEvent('download');
  await A.click('#fE button[type=submit]');
  const d = await dl; await d.saveAs('/tmp/teste.pdf');
  console.log('PDF bytes', fs.statSync('/tmp/teste.pdf').size);
  await A.screenshot({ path: '/tmp/s2-etiquetar.png', fullPage: true });
  await sleep(1500);
  let sh = await (await fetch('http://localhost:8080/__sheets')).json();
  console.log('planilha etiquetas linhas:', sh.etiquetas.length - 1, 'resp:', sh.etiquetas[1]?.[13], 'produtos:', sh.produtos.length - 1, 'config:', sh.config.length - 1);
  // aparelho B via QR de conexão
  await A.goto('http://localhost:8080/#ajustes');
  await A.click('#aConMostra');
  const svg = await A.innerHTML('#aConImg'); console.log('QR conexão svg', svg.length > 500);
  const linkB = await A.evaluate(() => { const k = JSON.parse(localStorage.getItem('lapo-conexao')); return location.origin + '/#conectar=' + btoa(JSON.stringify(k)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); });
  const B = await novo(browser);
  await B.goto(linkB);
  await B.waitForSelector('#conn[hidden]', { state: 'attached' });
  await sleep(1500);
  console.log('B vê pergunta de pessoa:', await B.isVisible('#qDlg'));
  await B.click('#qLista button:has-text("Maria")');
  await B.goto('http://localhost:8080/#validades'); await sleep(300);
  const nB = await B.$$eval('#vList .item', x => x.length); console.log('B etiquetas ativas:', nB);
  // baixa por código no B
  const cod = await B.$eval('#vList .item .d', x => x.textContent.match(/LP[A-Z0-9]{6}/)[0]);
  await B.fill('#scan', 'http://localhost:8080/#' + cod); await B.click('#fScan button.pri');
  await B.click('#dA button:has-text("Usado")'); await sleep(1200);
  sh = await (await fetch('http://localhost:8080/__sheets')).json();
  const row = sh.etiquetas.find(r => r[0] === cod); console.log('planilha status', row[6], 'baixa por', row[15]);
  // A recebe a baixa
  await A.goto('http://localhost:8080/#validades'); await A.evaluate(() => window.dispatchEvent(new Event('online'))); await sleep(1500);
  console.log('A etiquetas ativas após sync:', await A.$$eval('#vList .item', x => x.length));
  // offline em A
  offline = true;
  await A.click('#vList .item button[data-a="descartado"]'); await sleep(800);
  console.log('A offline sync:', await A.textContent('#sync'));
  offline = false; await A.evaluate(() => window.dispatchEvent(new Event('online'))); await sleep(2000);
  console.log('A depois de voltar:', await A.textContent('#sync'));
  sh = await (await fetch('http://localhost:8080/__sheets')).json();
  console.log('descartados na planilha:', sh.etiquetas.filter(r => r[6] === 'descartado').length);
  // QR do label link: abrir #LPcode
  const cod2 = await A.$eval('#vList .item .d', x => x.textContent.match(/LP[A-Z0-9]{6}/)[0]);
  await A.goto('http://localhost:8080/#' + cod2); await sleep(600);
  console.log('dialogo pelo link do QR:', await A.textContent('#dT'), await A.isVisible('#dlg'));
  await A.screenshot({ path: '/tmp/s3-qr.png' });
  await A.click('#dA button:has-text("Fechar")');
  // telas
  for (const v of ['estoque', 'contagem', 'ajustes']) { await A.goto('http://localhost:8080/#' + v); await sleep(200); await A.screenshot({ path: `/tmp/s-${v}.png`, fullPage: true }); }
  await browser.close();
})().catch(e => { console.error('FALHOU', e); process.exit(1); });
