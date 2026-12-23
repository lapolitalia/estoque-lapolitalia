// Teste: as notas mostram o nome do cadastro (pelo CNPJ), e nome fantasia inútil vira razão social na leitura do XML.
// Uso: node test/mock-server.js & ; node test/nome-fornecedor-e2e.js "<link de conexão>" "<chave>"
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), vm = require('vm');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ok = (c, m) => { if (!c) { console.log('FALHOU:', m); process.exitCode = 1; } else console.log('ok -', m); };
(async () => {
  // servidor: escolha do nome na leitura do XML
  const gs = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'apps-script/Codigo.gs'), 'utf8'), gs);
  const nome = (f, r) => gs.nomeEmit_ ? gs.nomeEmit_(f, r) : f || r;
  ok(nome('********', 'PIPOCA BOA LTDA') === 'PIPOCA BOA LTDA', 'fantasia com asteriscos usa a razão social');
  ok(nome('170', 'ATACADO X SA') === 'ATACADO X SA', 'fantasia só com número usa a razão social');
  ok(nome('MATRIZ', 'ATACADO X SA') === 'ATACADO X SA' && nome('Business Place 1', 'FUTURA LTDA') === 'FUTURA LTDA', 'fantasia genérica usa a razão social');
  ok(nome('3A PROFISSIONAL', 'Y') === '3A PROFISSIONAL' && nome('D.MIX', 'Y') === 'D.MIX' && nome('BRF', 'Y') === 'BRF' && nome('G.PANIZ - FILIAL 2', 'Y') === 'G.PANIZ - FILIAL 2', 'fantasia boa continua');
  ok(nome('', 'BRIANCINI &amp;amp; CIA LTDA') === 'BRIANCINI & CIA LTDA', '&amp; vira &');
  ok(nome('170', '') === '170', 'sem razão social, fica o que veio');

  const [link, key] = process.argv.slice(2);
  const post = ops => fetch('http://localhost:8080/macros/s/TESTE/exec', { method: 'POST', body: JSON.stringify({ k: key, ops }) }).then(r => r.json());
  const now = Date.now(), nf = (id, num, cnpj, fornNome) => ({ col: 'notas', id: id.padEnd(44, '0'), obj: { id: id.padEnd(44, '0'), num, cnpj, fornNome, emi: now - 864e5, vNF: 200, nItens: 1, itens: [{ n: 1, cod: 'NATA', nome: 'NATA BALDE KG', un: 'KG', q: 10, vUn: 20, v: 200 }] } });
  await post([
    { col: 'produtos', id: 'S1', obj: { id: 'S1', nome: 'Nata', grupo: 'Laticínios', tipo: 'Insumo', un: 'kg', pad: 'resfriado', val: { resfriado: 10 }, nfMap: [{ cnpj: '22222222000122', cod: 'NATA', f: 1 }] } },
    { col: 'fornecedores', id: 'F22222222000122', obj: { nome: 'Stock Center', cnpj: '22.222.222/0001-22' } },
    nf('41', '901', '22222222000122', 'COMERCIAL ZAFFARI 20'), nf('42', '902', '33333333000133', 'BRIANCINI &amp;amp; CIA')
  ]);
  await fetch('http://localhost:8080/__seednf'); // traz "Distribuidora Planalto" com o mesmo CNPJ 22222222000122
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 }, serviceWorkers: 'block' });
  await ctx.route('https://script.google.com/**', async route => {
    const r = await route.fetch({ url: route.request().url().replace('https://script.google.com', 'http://localhost:8080') });
    route.fulfill({ response: r, headers: { ...r.headers(), 'access-control-allow-origin': '*' } });
  });
  const A = await ctx.newPage();
  A.on('pageerror', e => { console.log('PAGEERROR', e.message); process.exitCode = 1; });
  await A.goto(link); await A.waitForSelector('#conn[hidden]', { state: 'attached', timeout: 10000 }); await sleep(1500);
  await A.goto('http://localhost:8080/#etiquetar'); await sleep(800);
  await A.click('#eOri button[data-o="recebimento"]'); await sleep(300); await A.click('#eNfBtn'); await sleep(300);
  const lista = await A.innerText('#nfB');
  ok(lista.includes('Stock Center') && !lista.includes('ZAFFARI'), 'lista de notas usa o nome do cadastro');
  ok(lista.includes('BRIANCINI & CIA'), 'nota sem cadastro mostra o nome da nota, limpo');
  await A.locator('#nfB button[data-nf]', { hasText: '901' }).click(); await sleep(300);
  ok((await A.innerText('#nfT')).startsWith('Stock Center'), 'título da nota usa o nome do cadastro');
  for (const i of await A.locator("#nfB [data-k=val]").all()) await i.fill("10102030");
  await A.click('#nfB button[data-salva="0"]'); await sleep(1500);
  const sh = await (await fetch('http://localhost:8080/__sheets')).json();
  const e = sh.etiquetas.slice(1).map(r => JSON.parse(r[3])).find(x => x.nf === '901');
  ok(e && e.forn === 'Stock Center', 'etiqueta sai com o nome do cadastro');
  await A.goto('http://localhost:8080/#cotacoes'); await sleep(500);
  await A.click('#cqAbas button[data-a="cad"]'); await sleep(300); await A.click('#cqCad button[data-a="notas"]'); await sleep(1200);
  const itens = await A.innerText('#cqNL');
  ok(itens.includes('Stock Center') && !itens.includes('Planalto'), 'itens das notas usam o nome do cadastro');
  await A.fill('#cqNQ', 'stock center'); await sleep(300);
  ok((await A.innerText('#cqNL')).includes('MUSSARELA'), 'busca acha pelo nome do cadastro');
  await A.fill('#cqNQ', 'planalto'); await sleep(300);
  ok((await A.innerText('#cqNL')).includes('MUSSARELA'), 'busca também acha pelo nome que veio na nota');
  await browser.close();
})();
