// Teste do Painel de compras, do alerta de preço e do "Enviar para todos".
// Uso: node test/mock-server.js & ; node test/painel-e2e.js "<link de conexão>" "<chave>"
const { chromium } = require('playwright');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const OUT = process.env.OUT || '/tmp';
const ok = (c, m) => { if (!c) { console.log('FALHOU:', m); process.exitCode = 1; } else console.log('ok -', m); };
(async () => {
  const [link, key] = process.argv.slice(2);
  const post = ops => fetch('http://localhost:8080/macros/s/TESTE/exec', { method: 'POST', body: JSON.stringify({ k: key, ops }) }).then(r => r.json());
  const now = Date.now(), d = 864e5;
  const nf = (ch, it, pid, nome, fid, q, preco, data) => ({ col: 'cotacoes', id: 'N' + ch + '_' + it, obj: { pid, nome, fid, fnome: fid, preco, un: 'kg', data, obs: 'NF ' + ch.slice(-3), origem: 'nf', q } });
  await post([
    { col: 'produtos', id: 'S1', obj: { id: 'S1', nome: 'Nata', grupo: 'Laticínios', tipo: 'Insumo', un: 'kg', min: 20, pad: 'resfriado', val: { resfriado: 10 } } },
    { col: 'produtos', id: 'S2', obj: { id: 'S2', nome: 'Queijo Mussarela', grupo: 'Laticínios', tipo: 'Insumo', un: 'kg', min: 15, pad: 'resfriado', val: { resfriado: 10 } } },
    { col: 'produtos', id: 'S3', obj: { id: 'S3', nome: 'Farinha', grupo: 'Secos', tipo: 'Insumo', un: 'kg', min: 0, pad: 'ambiente', val: { ambiente: 90 } } },
    { col: 'fornecedores', id: 'F1', obj: { nome: 'Santa Clara', fone: '(54) 99999-1111', contato: 'Ana' } },
    { col: 'fornecedores', id: 'F2', obj: { nome: 'Maravilha', fone: '(54) 99999-2222' } },
    { col: 'fornecedores', id: 'F3', obj: { nome: 'Sem Fone' } },
    nf('43000000000000000000000000000000000000000001', 1, 'S1', 'Nata', 'F1', 20, 18.00, now - 40 * d),
    nf('43000000000000000000000000000000000000000002', 1, 'S1', 'Nata', 'F1', 20, 21.00, now - 2 * d),   // +16,7% -> alerta
    nf('43000000000000000000000000000000000000000001', 2, 'S2', 'Queijo', 'F1', 30, 30.00, now - 40 * d),
    nf('43000000000000000000000000000000000000000003', 1, 'S2', 'Queijo', 'F2', 30, 31.00, now - 3 * d),  // +3,3% -> sem alerta
    nf('43000000000000000000000000000000000000000003', 2, 'S3', 'Farinha', 'F2', 100, 4.00, now - 3 * d),
  ]);
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 }, serviceWorkers: 'block' });
  await ctx.addInitScript(() => { window.__ab = []; window.open = u => { window.__ab.push(u); return null } });
  await ctx.route('https://script.google.com/**', async route => {
    const u = route.request().url().replace('https://script.google.com', 'http://localhost:8080');
    const r = await route.fetch({ url: u });
    route.fulfill({ response: r, headers: { ...r.headers(), 'access-control-allow-origin': '*' } });
  });
  const A = await ctx.newPage();
  A.on('pageerror', e => { console.log('PAGEERROR', e.message); process.exitCode = 1; });
  await A.goto(link); await A.waitForSelector('#conn[hidden]', { state: 'attached', timeout: 10000 }); await sleep(1500);
  await A.goto('http://localhost:8080/#cotacoes'); await sleep(800);
  ok(await A.isVisible('#alertaPreco'), 'alerta de preço aparece');
  ok((await A.textContent('#alertaPreco')).includes('1 produto') && (await A.textContent('#alertaPreco')).includes('Nata'), 'alerta fala da Nata (só ela subiu mais de 10%)');
  ok(await A.isVisible('#pnBox'), 'painel é a primeira aba');
  const t = await A.textContent('#pnBox');
  const mesmoMes = new Date(now - 3 * d).getMonth() === new Date(now).getMonth() && new Date(now - 2 * d).getMonth() === new Date(now).getMonth();
  if (mesmoMes) ok(t.includes('1.750'), 'comprado no mês: 420 + 930 + 400 = R$ 1.750');
  ok(t.includes('+17%'), 'mostra a alta da Nata (+17%)');
  ok(await A.locator('#pnBox .pnabc').count() === 1, 'curva ABC aparece');
  ok(t.includes('abaixo do estoque mínimo'), '"Precisa de você" lista produtos abaixo do mínimo');
  await A.fill('#pnFat', '10000'); await A.press('#pnFat', 'Tab'); await sleep(500);
  if (mesmoMes) ok((await A.textContent('.pncres')).includes('17,5%'), 'custo de compra: 17,5% do faturamento');
  await A.click('#pnBox [data-agr="prod"]'); await sleep(200);
  ok((await A.textContent('.pnl')).includes('Farinha'), 'troca para gasto por produto');
  await A.screenshot({ path: OUT + '/painel.png', fullPage: true });
  await A.click('#alertaPreco [data-alta="ok"]'); await sleep(300);
  ok(!(await A.isVisible('#alertaPreco')), '"Já vi" esconde o alerta');
  // Enviar para todos
  await A.click('#cqAbas button[data-a="rodada"]:visible, nav a[data-cq="rodada"]:visible'); await A.click('#rdNova'); await sleep(600);
  for (const n of ['Maravilha', 'Sem Fone']) { const c = A.locator('.rdch:has-text("' + n + '")'); if (!(await c.getAttribute('class')).includes(' on')) { await c.click(); await sleep(300) } }
  const nF = await A.locator('.rdch.on').count();
  ok(nF === 3, '3 fornecedores marcados');
  let b = A.locator('[data-rdtodos="env"]');
  ok((await b.textContent()).includes('Enviar para todos'), 'botão Enviar para todos aparece');
  ok((await A.textContent('.rdtodos')).includes('sem WhatsApp: Sem Fone'), 'avisa quem não tem WhatsApp');
  await b.click(); await sleep(500);
  ok((await A.textContent('[data-rdtodos="env"]')).includes('próximo'), 'depois do 1º, pede o próximo');
  await A.click('[data-rdtodos="env"]'); await sleep(500);
  ok(await A.locator('[data-rdtodos="env"]').count() === 0, 'acabou a fila de quem tem WhatsApp');
  const ab = await A.evaluate(() => window.__ab);
  ok(ab.length === 2 && ab.every(u => u.startsWith('https://wa.me/55549999')), 'abriu o WhatsApp dos 2 com número');
  await A.screenshot({ path: OUT + '/enviar-todos.png', fullPage: true });
  // grade de respostas mostra alta vs. última compra
  await browser.close();
})();
