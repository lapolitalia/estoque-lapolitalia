// Teste: limpeza e embalagens podem ficar sem validade (etiqueta e nota fiscal); comida continua exigindo.
// Uso: node test/mock-server.js & ; node test/sem-validade-e2e.js "<link de conexão>" "<chave>"
const { chromium } = require('playwright');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const OUT = process.env.OUT || '/tmp';
const ok = (c, m) => { if (!c) { console.log('FALHOU:', m); process.exitCode = 1; } else console.log('ok -', m); };
(async () => {
  const [link, key] = process.argv.slice(2);
  const post = ops => fetch('http://localhost:8080/macros/s/TESTE/exec', { method: 'POST', body: JSON.stringify({ k: key, ops }) }).then(r => r.json());
  const now = Date.now(), ops = [{ col: 'config', id: 'geral', obj: { nome: 'Lapolitália', w: 60, h: 75, equipe: [{ n: 'Carla', g: true }] } }], ch = '9'.repeat(44);
  const P = (id, nome, grupo) => ops.push({ col: 'produtos', id, obj: { id, nome, grupo, tipo: 'Insumo', un: 'un', pad: 'ambiente', val: {}, nfMap: [{ cnpj: '1', cod: id, f: 1 }] } });
  P('V1', 'Esponja de louça', 'Produtos de limpeza'); P('V2', 'Garfo descartável', 'Embalagens'); P('V3', 'Farinha de trigo', 'Mercearia e secos');
  const it = (n, cod, nome) => ({ n, cod, nome, un: 'UN', q: 2, vUn: 5, v: 10, lotes: [] });
  ops.push({ col: 'notas', id: ch, obj: { id: ch, num: '77', cnpj: '1', fornNome: 'Atacado Teste', emi: now, vNF: 30, nItens: 3, itens: [it(1, 'V1', 'ESPONJA'), it(2, 'V2', 'GARFO'), it(3, 'V3', 'FARINHA')], mov: now } });
  await post(ops);
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1180, height: 900 }, deviceScaleFactor: 2, serviceWorkers: 'block', acceptDownloads: true });
  await ctx.route('https://script.google.com/**', async route => { const u = route.request().url().replace('https://script.google.com', 'http://localhost:8080'); const r = await route.fetch({ url: u }); route.fulfill({ response: r, headers: { ...r.headers(), 'access-control-allow-origin': '*' } }); });
  const A = await ctx.newPage();
  A.on('pageerror', e => { console.log('PAGEERROR', e.message); process.exitCode = 1; });
  const ativas = async () => { await sleep(1200); const sh = await (await fetch('http://localhost:8080/__sheets')).json(); return sh.etiquetas.slice(1).filter(r => r[3]).map(r => JSON.parse(r[3])); };
  await A.goto(link); await A.waitForSelector('#conn[hidden]', { state: 'attached', timeout: 10000 }); await sleep(2000);
  if (!(await A.locator('#qDlg[open]').count())) await A.click('#quem');
  await A.click('#qLista button:has-text("Carla")'); await sleep(400);
  await A.click('#eOri button[data-o="recebimento"]');
  const escolhe = async n => { if (await A.locator('#pkTroca').isVisible()) await A.click('#pkTroca'); await A.fill('#pkQ', n); await sleep(200); await A.click(`#pkL button:has-text("${n}")`); await sleep(200); };
  // etiqueta sem validade
  await escolhe('Esponja'); await A.fill('#eQtd', '12');
  ok((await A.textContent('#fvTit')).startsWith('Validade opcional') && (await A.textContent('#eResumo')).includes('Sem validade (opcional'), 'esponja: validade opcional na tela');
  ok(!(await A.textContent('#prev')).includes('VALIDADE'), 'etiqueta impressa sem a linha VALIDADE');
  await A.screenshot({ path: OUT + '/semval-1-etiqueta.png' });
  await A.click('#eSo'); let e = await ativas(); ok(e.length === 1 && !e[0].val, 'esponja salva sem validade');
  // com data preenchida continua valendo
  await escolhe('Garfo'); await A.fill('#eQtd', '50'); await A.fill('#fvTxt', '10/10/2030'); await sleep(200); await A.click('#eSo');
  e = await ativas(); ok(e.length === 2 && e.some(x => x.pid === 'V2' && x.val > now), 'garfo com data preenchida guarda a data');
  // comida continua exigindo
  await escolhe('Farinha'); await A.fill('#eQtd', '5'); await A.click('#eSo'); e = await ativas(); ok(e.length === 2, 'farinha sem validade não salva');
  // nota fiscal
  await A.evaluate(() => document.querySelector('#eNfBtn').click()); await sleep(300); await A.click('#nfB button[data-nf]'); await sleep(300);
  ok((await A.locator('.nfi label:has-text("(opcional)")').count()) === 2, 'nota: validade opcional em 2 dos 3 itens');
  await A.click('#nfB button[data-salva="0"]'); e = await ativas(); ok(e.length === 2 && (await A.textContent('#toast')).includes('Farinha'), 'nota: farinha ainda pede validade');
  await A.locator('.nfi').nth(2).locator('[data-k=val]').fill('10102030'); await A.click('#nfB button[data-salva="0"]'); e = await ativas();
  ok(e.length > 2 && e.filter(x => x.nf === '77' && !x.val).every(x => x.pid !== 'V3') && e.some(x => x.nf === '77' && x.pid === 'V1' && !x.val), 'nota recebida com limpeza e embalagem sem validade');
  // nada conta como vencido
  await A.goto('http://localhost:8080/#validades'); await sleep(500);
  ok((await A.textContent('#vTiles .tile.late b')) === '0', 'sem validade não aparece como vencido');
  ok((await A.textContent('#vList .item:last-child .v')) === 'sem validade' && !(await A.textContent('#vList')).includes('31/12/69'), 'lista mostra "sem validade" por último');
  await A.goto('http://localhost:8080/#estoque'); await sleep(400);
  ok((await A.textContent('#sTab tr:has-text("Esponja") td:last-child')) === '', 'Estoque não marca vencidas');
  await A.goto('http://localhost:8080/#contagem'); await A.selectOption('#cEsc', 'l:limp'); await A.click('#fC button.pri'); await sleep(200);
  await A.fill('#cScan', e.find(x => x.pid === 'V1').cod); await A.press('#cScan', 'Enter'); await sleep(200);
  ok((await A.textContent('#toast')).includes('válida'), 'contagem lê como válida');
  await browser.close();
})();
