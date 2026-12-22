// Teste da conferência: pedido fechado x nota fiscal que chegou depois.
// Uso: node test/mock-server.js & ; node test/conferencia-e2e.js "<link de conexão>" "<chave>"
const { chromium } = require('playwright');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const OUT = process.env.OUT || '/tmp';
const ok = (c, m) => { if (!c) { console.log('FALHOU:', m); process.exitCode = 1; } else console.log('ok -', m); };
(async () => {
  const [link, key] = process.argv.slice(2);
  const post = ops => fetch('http://localhost:8080/macros/s/TESTE/exec', { method: 'POST', body: JSON.stringify({ k: key, ops }) }).then(r => r.json());
  const now = Date.now(), d = 864e5, CH = '43261212345678000190550010000045671000045670', CH2 = '43261298765432000110550010000088121000088120';
  await post([
    { col: 'produtos', id: 'S1', obj: { id: 'S1', nome: 'Nata', grupo: 'Laticínios', tipo: 'Insumo', un: 'kg', min: 20 } },
    { col: 'produtos', id: 'S2', obj: { id: 'S2', nome: 'Queijo Mussarela', grupo: 'Laticínios', tipo: 'Insumo', un: 'kg', min: 15 } },
    { col: 'produtos', id: 'S3', obj: { id: 'S3', nome: 'Farinha de trigo', grupo: 'Secos', tipo: 'Insumo', un: 'kg', min: 50 } },
    { col: 'fornecedores', id: 'F1', obj: { nome: 'Santa Clara' } },
    { col: 'fornecedores', id: 'F2', obj: { nome: 'Moinho Sul' } },
    { col: 'pedidos', id: 'P1', obj: { fid: 'F1', fnome: 'Santa Clara', itens: [{ pid: 'S1', nome: 'Nata', q: 21, un: 'kg', preco: 19.90 }, { pid: 'S2', nome: 'Queijo Mussarela', q: 10, un: 'kg', preco: 31.50 }], total: 732.9, nItens: 2, data: now - 3 * d, por: 'Carla', status: 'enviado', via: 'WhatsApp' } },
    { col: 'pedidos', id: 'P2', obj: { fid: 'F2', fnome: 'Moinho Sul', itens: [{ pid: 'S3', nome: 'Farinha de trigo', q: 100, un: 'kg', preco: 3.20 }], total: 320, nItens: 1, data: now - 2 * d, por: 'Carla', status: 'enviado', via: 'WhatsApp' } },
    // nota da Santa Clara: nata mais cara, mussarela veio 8 kg em vez de 10
    { col: 'cotacoes', id: 'N' + CH + '_1', obj: { pid: 'S1', nome: 'Nata', fid: 'F1', fnome: 'Santa Clara', preco: 21.50, un: 'kg', data: now - d, obs: 'NF 4567', origem: 'nf', q: 21 } },
    { col: 'cotacoes', id: 'N' + CH + '_2', obj: { pid: 'S2', nome: 'Queijo Mussarela', fid: 'F1', fnome: 'Santa Clara', preco: 31.50, un: 'kg', data: now - d, obs: 'NF 4567', origem: 'nf', q: 8 } },
    // nota do Moinho Sul: igual ao combinado
    { col: 'cotacoes', id: 'N' + CH2 + '_1', obj: { pid: 'S3', nome: 'Farinha de trigo', fid: 'F2', fnome: 'Moinho Sul', preco: 3.20, un: 'kg', data: now - d, obs: 'NF 8812', origem: 'nf', q: 100 } }
  ]);
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 760 }, serviceWorkers: 'block' });
  await ctx.route('https://script.google.com/**', async route => {
    const u = route.request().url().replace('https://script.google.com', 'http://localhost:8080');
    const r = await route.fetch({ url: u });
    route.fulfill({ response: r, headers: { ...r.headers(), 'access-control-allow-origin': '*' } });
  });
  const A = await ctx.newPage();
  A.on('pageerror', e => { console.log('PAGEERROR', e.message); process.exitCode = 1; });
  await A.goto(link); await A.waitForSelector('#conn[hidden]', { state: 'attached', timeout: 10000 }); await sleep(2000);
  await A.goto('http://localhost:8080/'); await sleep(1500);
  const al = A.locator('#alertaNF');
  ok(await al.isVisible(), 'aviso aparece na tela inicial');
  const t = await al.textContent();
  ok(t.includes('1 nota veio diferente') && t.includes('33,60'), 'aviso diz 1 nota e R$ 33,60 a mais: ' + t.trim());
  await A.screenshot({ path: OUT + '/conf1-aviso.png' });
  await A.click('#alertaNF a[data-conf]'); await sleep(800);
  ok(await A.locator('#cqAbas button[data-a="pedido"]:visible, nav a[data-cq="pedido"]:visible.on').count() === 1 && await A.locator('#cq-pedidos').isVisible(), 'clicar no aviso abre Pedidos feitos');
  const tab = await A.textContent('#cqPdTab');
  ok(tab.includes('NF 4567: R$ 33,60 a mais') || tab.includes('NF 4567: R$ 33,60 a mais'), 'pedido Santa Clara com diferença');
  ok(tab.includes('pedido 10 kg, veio 8 kg'), 'mostra a quantidade que faltou');
  ok(tab.includes('Conforme NF 8812'), 'pedido Moinho Sul conforme');
  await A.screenshot({ path: OUT + '/conf2-pedidos.png', fullPage: true });
  await A.click('#cqPdTab button[data-pdok="P1"]'); await sleep(800);
  ok(!(await al.isVisible()), 'depois do Ciente o aviso some');
  ok((await A.textContent('#cqPdTab')).includes('Visto'), 'pedido marcado como visto');
  await browser.close();
})();
