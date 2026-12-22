// Teste da cotação automática semanal (lista fixa, sugestão pelas notas, abrir sozinha, pular feriado).
// Uso: node test/mock-server.js & ; node test/auto-e2e.js "<link de conexão>" "<chave>"
const { chromium } = require('playwright');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const OUT = process.env.OUT || '/tmp';
const ok = (c, m) => { if (!c) { console.log('FALHOU:', m); process.exitCode = 1; } else console.log('ok -', m); };
(async () => {
  const [link, key] = process.argv.slice(2);
  const post = ops => fetch('http://localhost:8080/macros/s/TESTE/exec', { method: 'POST', body: JSON.stringify({ k: key, ops }) }).then(r => r.json());
  const now = Date.now(), d = 864e5;
  const nf = (ch, it, pid, fid, q, preco, data) => ({ col: 'cotacoes', id: 'N' + ch + '_' + it, obj: { pid, nome: pid, fid, fnome: fid, preco, un: 'kg', data, obs: 'NF', origem: 'nf', q } });
  const ch = n => '4300000000000000000000000000000000000000000' + n;
  await post([
    { col: 'produtos', id: 'S1', obj: { id: 'S1', nome: 'Nata', grupo: 'Laticínios', tipo: 'Insumo', un: 'kg', min: 0, pad: 'resfriado', val: { resfriado: 10 } } },
    { col: 'produtos', id: 'S2', obj: { id: 'S2', nome: 'Queijo Mussarela', grupo: 'Laticínios', tipo: 'Insumo', un: 'kg', min: 15, pad: 'resfriado', val: { resfriado: 10 } } },
    { col: 'produtos', id: 'S3', obj: { id: 'S3', nome: 'Farinha', grupo: 'Secos', tipo: 'Insumo', un: 'kg', min: 0, pad: 'ambiente', val: { ambiente: 90 } } },
    { col: 'fornecedores', id: 'F1', obj: { nome: 'Santa Clara', fone: '(54) 99999-1111' } },
    { col: 'fornecedores', id: 'F2', obj: { nome: 'Maravilha', fone: '(54) 99999-2222' } },
    // Nata comprada em 4 semanas diferentes -> vira sugestão; Farinha só 1 vez -> não
    nf(ch(1), 1, 'S1', 'F1', 20, 18, now - 3 * d), nf(ch(2), 1, 'S1', 'F1', 20, 18, now - 10 * d),
    nf(ch(3), 1, 'S1', 'F1', 20, 18, now - 17 * d), nf(ch(4), 1, 'S1', 'F1', 20, 18, now - 24 * d),
    nf(ch(5), 1, 'S2', 'F2', 30, 30, now - 5 * d), nf(ch(6), 1, 'S3', 'F2', 100, 4, now - 5 * d),
  ]);
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 }, serviceWorkers: 'block' });
  await ctx.route('https://script.google.com/**', async route => {
    const u = route.request().url().replace('https://script.google.com', 'http://localhost:8080');
    const r = await route.fetch({ url: u });
    route.fulfill({ response: r, headers: { ...r.headers(), 'access-control-allow-origin': '*' } });
  });
  const A = await ctx.newPage();
  A.on('pageerror', e => { console.log('PAGEERROR', e.message); process.exitCode = 1; });
  await A.goto(link); await A.waitForSelector('#conn[hidden]', { state: 'attached', timeout: 10000 }); await sleep(1500);
  const abaRodada = async () => { await A.goto('http://localhost:8080/#cotacoes'); await sleep(800); await A.click('#cqAbas button[data-a="rodada"]:visible, nav a[data-cq="rodada"]:visible'); await sleep(500); };
  await abaRodada();
  ok(await A.locator('.caut').count() === 1, 'quadro da cotação automática aparece');
  ok((await A.textContent('.caut')).includes('desligada'), 'começa desligada');
  ok(await A.locator('[data-casg="S1"]').count() === 1, 'Nata sugerida pelas notas (4 semanas)');
  ok(await A.locator('[data-casg="S3"]').count() === 0, 'Farinha não sugerida (só 1 semana)');
  await A.click('[data-casg="S1"]'); await sleep(500);
  ok(await A.locator('[data-caq="S1"]').count() === 1, 'Nata entrou na lista fixa');
  ok(await A.inputValue('[data-caq="S1"]') === '10', 'quantidade sugerida: 80 kg em 8 semanas = 10 por semana');
  const hoje = new Date().getDay();
  await A.selectOption('#caDia', String(hoje)); await sleep(400);
  await A.check('#caOn'); await sleep(600);
  ok((await A.textContent('.caut summary')).includes('toda'), 'ligada, mostra o dia');
  await sleep(2500);
  // ao reabrir o app no dia marcado (depois das 6h), a cotação abre sozinha
  await A.reload(); await sleep(4500);
  const rods = async () => (await (await fetch(`http://localhost:8080/macros/s/TESTE/exec?k=${key}&desde=0`)).json()).dados.rodadas || [];
  const autos = (await rods()).filter(r => r.d && r.d.auto);
  if (new Date().getHours() >= 6) {
    ok(autos.length === 1, 'cotação automática foi aberta sozinha');
    const its = (autos[0] && autos[0].d.itens || []).map(i => i.pid).sort().join(',');
    ok(its === 'S1,S2', 'tem a lista fixa (Nata) e o que está abaixo do mínimo (Queijo)');
    await A.goto('http://localhost:8080/#cotacoes'); await sleep(900); await A.click('#cqAbas button[data-a="painel"]:visible, nav a[data-cq="painel"]:visible'); await sleep(500);
    ok((await A.textContent('#pnBox')).includes('Cotação automática'), 'Painel avisa para revisar e enviar');
    await A.screenshot({ path: OUT + '/auto-painel.png' });
    await A.reload(); await sleep(4500);
    ok((await rods()).filter(r => r.d && r.d.auto).length === 1, 'não abre de novo na mesma semana');
  } else console.log('(antes das 6h: pulando a checagem de abrir sozinha)');
  // pular feriado
  await abaRodada();
  const proxAntes = await A.textContent('.caut summary');
  await A.evaluate(() => document.querySelector(".caut").open = true); await A.click("#caPula"); await sleep(600);
  ok((await A.textContent('.caut')).includes('Puladas'), 'semana pulada aparece na lista');
  ok((await A.textContent('.caut summary')) !== proxAntes, 'próxima data avançou');
  await A.evaluate(() => document.querySelector('.caut').open = true);
  await A.locator('.caut').screenshot({ path: OUT + '/auto-quadro.png' });
  await browser.close();
})();
