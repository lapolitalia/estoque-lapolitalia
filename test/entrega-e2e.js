// Teste da conferência da entrega (checklist + nota do fornecedor) ao receber uma nota fiscal.
// Uso: node test/mock-server.js & ; node test/entrega-e2e.js "<link de conexão>" "<chave>"
const { chromium } = require('playwright');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const OUT = process.env.OUT || '/tmp';
const ok = (c, m) => { if (!c) { console.log('FALHOU:', m); process.exitCode = 1; } else console.log('ok -', m); };
(async () => {
  const [link, key] = process.argv.slice(2);
  const post = ops => fetch('http://localhost:8080/macros/s/TESTE/exec', { method: 'POST', body: JSON.stringify({ k: key, ops }) }).then(r => r.json());
  const now = Date.now(), ch = '43261211111111000111550010000001011000000101';
  await post([
    { col: 'produtos', id: 'S1', obj: { id: 'S1', nome: 'Nata', grupo: 'Laticínios', tipo: 'Insumo', un: 'kg', min: 20, pad: 'resfriado', val: { resfriado: 10 }, nfMap: [{ cnpj: '11111111000111', cod: 'NATA', f: 1 }] } },
    { col: 'fornecedores', id: 'F1', obj: { nome: 'Santa Clara', cnpj: '11111111000111', fone: '(54) 99999-1111' } },
    { col: 'notas', id: ch, obj: { id: ch, num: '101', cnpj: '11111111000111', fornNome: 'Santa Clara', emi: now - 864e5, vNF: 200, nItens: 1, itens: [{ n: 1, cod: 'NATA', nome: 'NATA BALDE KG', un: 'KG', q: 10, vUn: 20, v: 200 }] } }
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
  await A.goto('http://localhost:8080/#etiquetar'); await sleep(800);
  await A.click('#eOri button[data-o="recebimento"]'); await sleep(300); await A.click('#eNfBtn'); await sleep(300);
  await A.click('#nfB button[data-nf]'); await sleep(300);
  ok(await A.isVisible('#nfChk'), 'conferência da entrega aparece ao receber a nota');
  await A.click('#nfChk [data-ck="temp"][data-v="1"]');
  await A.click('#nfChk [data-ck="emb"][data-v="0"]');
  await A.click('#nfChk [data-ck="val"][data-v="1"]');
  await A.click('#nfChk [data-ck="qtd"][data-v="1"]');
  await A.click('#nfChk [data-ck="hora"][data-v="0"]');
  await A.fill('#nfCkT', '4');
  await A.click('#nfChk [data-nota="3"]');
  await A.fill('#nfCkObs', '2 caixas amassadas');
  ok(await A.locator('#nfChk .estrelas button.on').count() === 3, '3 estrelas marcadas');
  ok(await A.locator('#nfChk button.nao').count() === 2, '2 respostas "Não" marcadas');
  await A.screenshot({ path: OUT + '/entrega-checklist.png' , fullPage: false});
  await A.locator('#nfChk').screenshot({ path: OUT + '/entrega-checklist-card.png' });
  for (const i of await A.locator("#nfB [data-k=val]").all()) await i.fill("10102030");
  await A.click('#nfB button[data-salva="0"]'); await sleep(1500);
  const sheets = await (await fetch('http://localhost:8080/__sheets')).json();
  const nota = (sheets.notas || []).map(r => { try { return JSON.parse(r[3]) } catch { return null } }).find(o => o && o.num === '101');
  ok(nota && nota.receb && nota.receb.nota === 3 && nota.receb.emb === false && nota.receb.tempC === 4 && nota.receb.obs === '2 caixas amassadas', 'conferência gravada na planilha');
  await A.goto('http://localhost:8080/#cotacoes'); await sleep(800);
  await A.click('#cqAbas button[data-a="painel"]:visible, nav a[data-cq="painel"]:visible'); await sleep(400);
  const t = await A.textContent('#pnBox');
  ok(t.includes('Desempenho dos fornecedores') && t.includes('★ 3') && t.includes('2 caixas amassadas'), 'Painel mostra nota e problema da entrega');
  await A.locator('#pnBox .card').last().screenshot({ path: OUT + '/entrega-painel.png' });
  await A.click('#cqAbas button[data-a="cad"]:visible, nav a[data-cq="cad"]:visible'); await sleep(400);
  const f = await A.textContent('#cqFTab');
  ok(f.includes('★ 3') && f.includes('1 com problema'), 'lista de fornecedores mostra a nota');
  await browser.close();
})();
