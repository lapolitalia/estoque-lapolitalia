// Teste da "Cotação da semana": cria a cotação, o fornecedor responde pelo link e o pedido é fechado.
// Uso: node test/mock-server.js & ; node test/cotacao-e2e.js "<link de conexão>" "<chave>"
const { chromium } = require('playwright');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const OUT = process.env.OUT || '/tmp';
async function novo(browser, vp) {
  const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
  await ctx.route('https://script.google.com/**', async route => {
    const u = route.request().url().replace('https://script.google.com', 'http://localhost:8080');
    const r = await route.fetch({ url: u });
    route.fulfill({ response: r, headers: { ...r.headers(), 'access-control-allow-origin': '*' } });
  });
  const p = await ctx.newPage();
  p.on('pageerror', e => { console.log('PAGEERROR', e.message); process.exitCode = 1; });
  p.on('console', m => { if (m.type() === 'error') console.log('CONSOLE', m.text()); });
  return p;
}
const ok = (c, m) => { if (!c) { console.log('FALHOU:', m); process.exitCode = 1; } else console.log('ok -', m); };
(async () => {
  const [link, key] = process.argv.slice(2);
  const post = ops => fetch('http://localhost:8080/macros/s/TESTE/exec', { method: 'POST', body: JSON.stringify({ k: key, ops }) }).then(r => r.json());
  const now = Date.now();
  await post([
    { col: 'produtos', id: 'S1', obj: { id: 'S1', nome: 'Nata', grupo: 'Laticínios', tipo: 'Insumo', un: 'kg', min: 20, pad: 'resfriado', val: { resfriado: 10 } } },
    { col: 'produtos', id: 'S2', obj: { id: 'S2', nome: 'Queijo Mussarela', grupo: 'Laticínios', tipo: 'Insumo', un: 'kg', min: 15, pad: 'resfriado', val: { resfriado: 10 } } },
    { col: 'fornecedores', id: 'F1', obj: { nome: 'Santa Clara', fone: '(54) 99999-1111', contato: 'Ana' } },
    { col: 'fornecedores', id: 'F2', obj: { nome: 'Maravilha', fone: '(54) 99999-2222', pedMin: 1000, prazoEnt: 2, prazoPag: '14 dias' } },
    { col: 'cotacoes', id: 'C1', obj: { pid: 'S1', nome: 'Nata', fid: 'F1', fnome: 'Santa Clara', preco: 20.31, un: 'kg', data: now - 20 * 864e5 } }
  ]);
  const browser = await chromium.launch();
  const A = await novo(browser, { width: 1100, height: 900 });
  await A.goto(link); await A.waitForSelector('#conn[hidden]', { state: 'attached', timeout: 10000 }); await sleep(1500);
  await A.goto('http://localhost:8080/#cotacoes'); await sleep(500);
  await A.click('#cqAbas button[data-a="rodada"]:visible, nav a[data-cq="rodada"]:visible');
  await A.click('#rdNova'); await sleep(600);
  ok(await A.locator('#cqRd tr[data-ri]').count() === 2, 'sugeriu os 2 produtos abaixo do mínimo');
  ok(await A.locator('.rdch.on').count() === 1, 'já marcou o fornecedor que tem preço (Santa Clara)');
  const nata = A.locator('#cqRd tr[data-ri="S1"]');
  await nata.locator('.re').fill('balde 3,5 kg'); await nata.locator('.rf').fill('3,5'); await nata.locator('.rq').fill('6'); await nata.locator('.rq').press('Tab'); await sleep(300);
  await A.click('#rdAddP'); await A.click('#cqRd .rdk h3'); // tira o foco para redesenhar
  await A.click('.rdch:has-text("Maravilha")'); await sleep(300);
  ok(await A.locator('.rdch.on').count() === 2, 'Maravilha incluída');
  await A.screenshot({ path: OUT + '/rd1-montar.png', fullPage: true });
  const links = await A.$$eval('#cqRd a.btnlink', as => as.map(a => a.href));
  ok(links.length === 2 && links.every(l => l.includes('cotacao.html#s=')), 'um link por fornecedor');
  // fornecedor 1 responde
  const F = await novo(browser, { width: 400, height: 860 });
  await F.goto(links[0]); await F.waitForSelector('#f');
  ok((await F.textContent('#sub')).includes('Santa Clara'), 'página mostra o nome do fornecedor');
  ok(await F.locator('[data-pid]').count() === 2, 'fornecedor vê os 2 itens');
  ok((await F.textContent('#m')).includes('balde 3,5 kg'), 'fornecedor vê a embalagem');
  await F.fill('[data-pid="S1"]', '69,65'); await F.fill('[data-pid="S2"]', '31,50'); await F.fill('#ent', 'quarta'); await F.fill('#obs', 'boleto 28 dias');
  await F.screenshot({ path: OUT + '/rd2-fornecedor.png', fullPage: true });
  await F.click('#env'); await F.waitForSelector('.ok');
  await F.screenshot({ path: OUT + '/rd3-enviado.png', fullPage: true });
  // fornecedor 2 responde
  await F.goto(links[1]); await F.reload(); await F.waitForSelector('#f');
  await F.fill('[data-pid="S1"]', '74,90'); await F.fill('[data-pid="S2"]', '29,80'); await F.click('#env'); await F.waitForSelector('.ok');
  // link inválido
  await F.goto(links[1].replace(/t=[^&]+/, 't=errado12345678')); await F.reload(); await F.waitForSelector('.err');
  ok((await F.textContent('.err')).includes('não vale mais'), 'link com código errado é recusado');
  // de volta ao app: respostas chegam sozinhas
  await A.evaluate(() => window.dispatchEvent(new Event('online'))); await sleep(400);
  await A.reload(); await sleep(1500);
  const sheets = await (await fetch('http://localhost:8080/__sheets')).json();
  ok((sheets.respostas || []).length === 3, 'duas respostas gravadas na planilha');
  const best = await A.$$eval('#cqRd tr[data-rg] td.best input.rm', is => is.map(i => i.value));
  ok(best.join('|') === '69,65|29,80', 'mais barato destacado em cada item: ' + best.join('|'));
  ok((await A.textContent('#cqRd')).includes('entrega quarta'), 'mostra prazo de entrega do fornecedor');
  ok((await A.textContent('#cqRd')).includes('R$ 19,90/kg'), 'converte o preço do balde para kg');
  const it = JSON.parse(sheets.rodadas[1][3]).itens.find(i => i.pid === 'S1');
  ok(it.f === 3.5 && it.q === 6 && it.emb === 'balde 3,5 kg', 'embalagem, fator e quantidade salvos');
  ok((await A.textContent('#cqRd')).includes('Maravilha: R$ 447,00 escolhido, abaixo do pedido mínimo de R$ 1.000,00'), 'avisa pedido mínimo na cotação');
  await A.screenshot({ path: OUT + '/rd4-respostas.png', fullPage: true });
  await A.click('#rdFecha'); await A.click('#dA button:has-text("Fechar pedido")'); await sleep(800);
  ok(await A.isVisible('#cq-pedido'), 'foi para Fazer pedido');
  const res = await A.textContent('#cqRes');
  ok(res.includes('Santa Clara') && res.includes('Maravilha'), 'pedido separado por fornecedor');
  ok(res.includes('R$ 417,90') && res.includes('21 kg'), 'Santa Clara: 6 baldes = 21 kg, total R$ 417,90');
  ok(res.includes('Abaixo do pedido mínimo de R$ 1.000,00') && res.includes('entrega em 2 dias · paga em 14 dias'), 'pedido mostra condições e aviso de mínimo');
  await A.screenshot({ path: OUT + '/rd5-pedido.png', fullPage: true });
  await sleep(1500);
  // cotação fechada não aceita mais resposta
  await F.goto(links[0]); await F.reload(); await sleep(800);
  ok((await F.textContent('#m')).includes('encerrada'), 'link de cotação fechada mostra encerrada');
  await browser.close();
})();
