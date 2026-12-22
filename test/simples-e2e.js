// Teste das simplificações: modo equipe x gestor, etiqueta curta, dar baixa, cotações em 5 abas e estoque recolhido.
// Uso: node test/mock-server.js & ; node test/simples-e2e.js "<link de conexão>" "<chave>"
const { chromium } = require('playwright');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const OUT = process.env.OUT || '/tmp';
const ok = (c, m) => { if (!c) { console.log('FALHOU:', m); process.exitCode = 1; } else console.log('ok -', m); };
(async () => {
  const [link, key] = process.argv.slice(2);
  const post = ops => fetch('http://localhost:8080/macros/s/TESTE/exec', { method: 'POST', body: JSON.stringify({ k: key, ops }) }).then(r => r.json());
  const ops = [{ col: 'config', id: 'geral', obj: { nome: 'Lapolitália', w: 60, h: 60, equipe: [{ n: 'Carla', pin: '1234', g: true }, { n: 'Ana' }] } }];
  ['Lasanha bolonhesa', 'Frango desfiado', 'Massa de pastel'].forEach((n, i) => ops.push({ col: 'produtos', id: 'S' + i, obj: { id: 'S' + i, nome: n, grupo: 'Produção', tipo: 'Produzido', un: 'kg', pad: 'resfriado', val: i < 2 ? { resfriado: 5, congelado: 90 } : { congelado: 60 } } }));
  await post(ops);
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1024, height: 768 }, serviceWorkers: 'block', acceptDownloads: true });
  await ctx.route('https://script.google.com/**', async route => { const u = route.request().url().replace('https://script.google.com', 'http://localhost:8080'); const r = await route.fetch({ url: u }); route.fulfill({ response: r, headers: { ...r.headers(), 'access-control-allow-origin': '*' } }); });
  const A = await ctx.newPage();
  A.on('pageerror', e => { console.log('PAGEERROR', e.message); process.exitCode = 1; });
  await A.goto(link); await A.waitForSelector('#conn[hidden]', { state: 'attached', timeout: 10000 }); await sleep(2000);
  // escolhe Ana (equipe)
  if (!(await A.locator('#qDlg[open]').count())) await A.click('#quem');
  await A.click('#qLista button:has-text("Ana")'); await sleep(400);
  ok(await A.locator('body.equipe').count() === 1, 'Ana entra no modo equipe');
  const vis = await A.$$eval('#nav a', as => as.filter(a => a.offsetParent).map(a => a.textContent.trim()));
  ok(vis.length === 3, 'equipe vê só 3 abas: ' + vis.join(', '));
  await A.goto('http://localhost:8080/#cotacoes'); await sleep(500);
  ok(A.url().endsWith('#etiquetar') && await A.locator('#v-etiquetar.on').count() === 1, 'equipe não abre Cotações pelo endereço');
  // etiqueta curta
  ok(!(await A.locator('#eMaisOp').evaluate(d => d.open)), '"Mais opções" começa fechado');
  ok(!(await A.locator('#eLote').isVisible()) && !(await A.locator('#eMan').isVisible()), 'lote e datas escondidos');
  await A.fill('#pkQ', 'Lasanha'); await sleep(300); await A.click('#pkL button:has-text("Lasanha")'); await sleep(400);
  const res = await A.textContent('#eResumo');
  ok(/Validade \d\d\/\d\d/.test(res) && res.includes('Ana'), 'resumo mostra validade e responsável: ' + res.trim());
  await A.fill('#eQtd', '2,5');
  await A.screenshot({ path: OUT + '/s1-etiqueta-equipe.png', fullPage: true });
  await A.click('#eSo'); await sleep(600);
  // produto sem prazo resfriado: pede validade e abre Mais opções
  await A.click('#pkTroca'); await A.fill('#pkQ', 'Massa'); await sleep(300); await A.click('#pkL button:has-text("Massa")'); await sleep(300);
  await A.click('#eCons button:has-text("Resfriado")'); await sleep(300);
  ok((await A.textContent('#eResumo')).includes('Sem validade'), 'avisa quando não há validade');
  await A.click('#eSo'); await sleep(300);
  ok(await A.locator('#eMaisOp').evaluate(d => d.open), 'abre "Mais opções" para preencher a validade');
  // dar baixa
  await A.goto('http://localhost:8080/#validades'); await sleep(600);
  ok(await A.locator('#vTiles .tile').count() === 3, 'Dar baixa mostra só 3 quadros');
  ok(await A.locator('#vList .item').count() === 1, 'etiqueta salva aparece na lista');
  await A.screenshot({ path: OUT + '/s2-dar-baixa.png', fullPage: true });
  const cod = await A.$eval('#vList .item .d', d => d.textContent.match(/LP[A-Z0-9]{6}/)[0]);
  await A.fill('#scan', cod); await A.press('#scan', 'Enter'); await sleep(300);
  await A.click('#dA button:has-text("Usado")'); await sleep(500);
  ok(await A.locator('#vList .item').count() === 0, 'baixa pelo código funciona');
  // gestor
  await A.click('#quem'); await A.click('#qLista button:has-text("Carla")'); await A.fill('#qPinIn', '1234'); await A.click('#qPinOk'); await sleep(400);
  ok(await A.locator('body.equipe').count() === 0, 'Carla (gestor) vê tudo');
  await A.goto('http://localhost:8080/#cotacoes'); await sleep(600);
  ok(await A.locator('#cqAbas button').count() === 5, 'Cotações com 5 abas (Painel primeiro)');
  await A.click('#cqAbas button[data-a="pedido"]:visible, nav a[data-cq="pedido"]:visible'); await sleep(300);
  ok(await A.locator('#cq-pedido').isVisible() && await A.locator('#cq-pedidos').isVisible(), 'Pedidos junta fazer e feitos');
  await A.click('#cqAbas button[data-a="cad"]:visible, nav a[data-cq="cad"]:visible'); await sleep(300);
  ok(await A.locator('#cqCad').isVisible() && await A.locator('#cq-fornecedores').isVisible(), 'Cadastros abre em Fornecedores');
  await A.click('#cqCad button[data-a="notas"]'); await sleep(300);
  ok(await A.locator('#cq-notas').isVisible() && !(await A.locator('#cq-fornecedores').isVisible()), 'troca para Notas fiscais');
  await A.click('#cqAbas button[data-a="comparar"]:visible, nav a[data-cq="comparar"]:visible'); await sleep(300);
  await A.screenshot({ path: OUT + '/s3-cotacoes.png' });
  await A.goto('http://localhost:8080/#estoque'); await sleep(600);
  ok(await A.locator('#v-estoque details.sec').count() === 5 && !(await A.locator('#dsTab').isVisible()), 'Estoque com seções recolhidas');
  await A.screenshot({ path: OUT + '/s4-estoque.png', fullPage: true });
  // Ajustes: não deixa o gestor se tirar
  await A.goto('http://localhost:8080/#ajustes'); await sleep(600);
  ok(await A.locator('#aEq input[data-g]').count() === 2, 'Ajustes mostra a opção Gestor');
  await browser.close();
})();
