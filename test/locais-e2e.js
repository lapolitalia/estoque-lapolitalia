// Teste dos 5 estoques: local automático, produto em dois locais, filtro em Dar baixa, Estoque, Contagem e cadastro.
// Uso: node test/mock-server.js & ; node test/locais-e2e.js "<link de conexão>" "<chave>"
const { chromium } = require('playwright');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const OUT = process.env.OUT || '/tmp';
const ok = (c, m) => { if (!c) { console.log('FALHOU:', m); process.exitCode = 1; } else console.log('ok -', m); };
(async () => {
  const [link, key] = process.argv.slice(2);
  const post = ops => fetch('http://localhost:8080/macros/s/TESTE/exec', { method: 'POST', body: JSON.stringify({ k: key, ops }) }).then(r => r.json());
  const now = Date.now(), D = 864e5, ops = [{ col: 'config', id: 'geral', obj: { nome: 'Lapolitália', w: 60, h: 75, equipe: [{ n: 'Carla', g: true }, { n: 'Ana' }] } }];
  const P = (id, nome, grupo, un, pad, x = {}) => ops.push({ col: 'produtos', id, obj: { id, nome, grupo, tipo: 'Insumo', un, pad, val: { resfriado: 5, congelado: 90, ambiente: 180 }, ...x } });
  P('L1', 'Farinha de trigo', 'Insumos', 'kg', 'ambiente', { min: 20 });
  P('L2', 'Frango desfiado', 'Carne de Frango', 'kg', 'resfriado', { nfMap: [{ cnpj: '1', cod: 'F', f: 1 }] });
  P('L3', 'Marmita 500 ml', 'Embalagens', 'un', 'ambiente');
  P('L4', 'Detergente neutro', 'Produtos de limpeza', 'L', 'ambiente'); // nome antigo do grupo: continua indo para a sala de limpeza
  P('L5', 'Ervilha', 'Legumes pré-cozidos', 'kg', 'congelado');
  P('L6', 'Queijo muçarela', 'Laticínios', 'kg', 'resfriado', { mini: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' });
  P('L7', 'Molho bolonhesa', 'Molhos', 'kg', 'resfriado', { tipo: 'Pré-preparo' });
  P('L8', 'Lasanha pronta', 'Massas', 'kg', 'congelado', { tipo: 'Pronto da cozinha' });
  const E = (cod, pid, nome, cons, qtd, un, dias) => ops.push({ col: 'etiquetas', id: cod, obj: { id: cod, cod, pid, nome, cons, qtd, un, man: now, val: now + dias * D, lote: '221226', status: 'ativo', criado: now, mov: now, origem: 'recebimento' } });
  E('LPAAAAA2', 'L1', 'Farinha de trigo', 'ambiente', 25, 'kg', 180);
  E('LPAAAAA3', 'L2', 'Frango desfiado', 'resfriado', 3, 'kg', 4);
  E('LPAAAAA4', 'L2', 'Frango desfiado', 'congelado', 8, 'kg', 90);
  E('LPAAAAA5', 'L3', 'Marmita 500 ml', 'ambiente', 300, 'un', 400);
  E('LPAAAAA6', 'L4', 'Detergente neutro', 'ambiente', 5, 'L', 300);
  E('LPAAAAA7', 'L5', 'Ervilha', 'congelado', 10, 'kg', 200);
  await post(ops);
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, serviceWorkers: 'block', acceptDownloads: true });
  await ctx.route('https://script.google.com/**', async route => { const u = route.request().url().replace('https://script.google.com', 'http://localhost:8080'); const r = await route.fetch({ url: u }); route.fulfill({ response: r, headers: { ...r.headers(), 'access-control-allow-origin': '*' } }); });
  const A = await ctx.newPage();
  A.on('pageerror', e => { console.log('PAGEERROR', e.message); process.exitCode = 1; });
  const ir = async v => { await A.goto('http://localhost:8080/#' + v); await sleep(500); };
  await A.goto(link); await A.waitForSelector('#conn[hidden]', { state: 'attached', timeout: 10000 }); await sleep(2000);
  if (!(await A.locator('#qDlg[open]').count())) await A.click('#quem');
  await A.click('#qLista button:has-text("Ana")'); await sleep(400);
  // etiquetar: o local acompanha a conservação
  await A.click('#eOri button[data-o="recebimento"]'); await A.fill('#pkQ', 'Frango'); await sleep(300); await A.click('#pkL button:has-text("Frango")'); await sleep(300);
  ok((await A.textContent('#eLocal')).includes('Resfriamento'), 'frango resfriado: câmara de resfriamento');
  await A.click('#eCons button:has-text("Congelado")'); await sleep(300);
  ok((await A.textContent('#eLocal')).includes('Congelamento'), 'frango congelado: câmara de congelamento');
  await A.screenshot({ path: OUT + '/local-1-etiquetar.png' });
  // dar baixa (equipe)
  await ir('validades');
  await A.click('#v-validades details summary');
  for (const [k, n] of [['secos', 1], ['resf', 1], ['cong', 2], ['emb', 1], ['limp', 1], ['', 6]]) { await A.selectOption('#vLoc', k); await sleep(150); ok(await A.locator('#vList .item').count() === n, `Dar baixa em "${k || 'todos'}": ${n}`); }
  await A.screenshot({ path: OUT + '/local-2-dar-baixa.png' });
  // contagem por local
  await ir('contagem');
  const oc = await A.$$eval('#cEsc option', o => o.map(x => x.value));
  ok(oc.join() === ',l:secos,l:resf,l:cong,l:emb,l:limp', 'contagem oferece só todo o estoque e os cinco ambientes');
  await A.selectOption('#cEsc', 'l:cong'); await A.click('#fC button.pri'); await sleep(300);
  ok((await A.textContent('#cBox .tile b')) === '2', 'contagem do congelamento espera 2');
  await A.fill('#cScan', 'LPAAAAA3'); await A.press('#cScan', 'Enter'); await sleep(200);
  ok((await A.textContent('#toast')).includes('o lugar é Câmara Fria de Resfriamento'), 'contagem avisa o lugar certo do item');
  await A.screenshot({ path: OUT + '/local-3-contagem.png' });
  await A.click('#cCan'); await A.click('#dA button:has-text("Cancelar contagem")'); await sleep(300);
  // estoque (gestor)
  await A.click('#quem'); await A.click('#qLista button:has-text("Carla")'); await sleep(400);
  await ir('estoque');
  ok(await A.locator('#sLoc button').count() === 6, 'Estoque com todos + 5 locais');
  const fl = await A.$$eval('#sLoc button', bs => bs.map(b => [b.dataset.l, b.querySelector('img')?.naturalWidth || 0]));
  ok(fl.filter(([k, w]) => w === 600).map(([k]) => k).join() === 'secos,resf,cong,emb,limp', 'foto da porta carregada nos 5 locais');
  ok(await A.locator('#sLoc .sim').count() === 1, 'Todos os locais mantém o símbolo');
  await A.locator('#v-estoque').screenshot({ path: OUT + '/local-fotos.png', style: '#toast{display:none!important}' });
  await A.setViewportSize({ width: 390, height: 844 }); await sleep(200); await A.locator('#v-estoque').screenshot({ path: OUT + '/local-fotos-celular.png', style: '#toast{display:none!important}' }); await A.setViewportSize({ width: 1180, height: 820 });
  const fr = await A.textContent('#sTab tr:has-text("Frango")');
  ok(/Resfriamento: 3 kg/.test(fr) && /Congelamento: 8 kg/.test(fr) && /11 kg/.test(fr), 'frango aparece nos dois locais, total 11 kg');
  await A.screenshot({ path: OUT + '/local-4-estoque.png' });
  await A.click('#sLoc button[data-l="cong"]'); await sleep(200);
  ok(await A.locator('#sTab tbody tr').count() === 3, 'filtro Congelamento: 3 produtos');
  ok(/8 kg/.test(await A.textContent('#sTab tr:has-text("Frango") td:nth-child(6)')), 'quantidade aqui: 8 kg');
  await A.click('#sLoc button[data-l="resf"]'); await sleep(200);
  ok(/Sem estoque/.test(await A.textContent('#sTab tr:has-text("muçarela")')), 'produto sem estoque aparece no local de costume');
  await A.click('#sLoc button[data-l=""]'); await A.fill('#sBusca', 'mucarela'); await sleep(200);
  ok(await A.locator('#sTab tbody tr').count() === 1, 'busca sem acento acha o produto');
  await A.fill('#sBusca', '');
  ok(await A.locator('#sTab tr:has-text("muçarela") img.th').count() === 1 && await A.locator('#sTab span.th').count() === 7, 'foto do produto no Estoque (símbolo do grupo quando não tem foto)');
  // insumos x manipulados
  ok(await A.locator('#sTab section[data-tipo=ins] tbody tr').count() === 6 && await A.locator('#sTab section[data-tipo=man] tbody tr').count() === 2, 'Tudo: 6 insumos e 2 manipulados em blocos separados');
  await A.screenshot({ path: OUT + '/tipo-1-tudo.png', fullPage: true });
  await A.click('#sTipo button[data-t="man"]'); await sleep(200);
  ok(await A.locator('#sTab tbody tr').count() === 2 && /0 etiquetas/.test(await A.textContent('#sLoc button[data-l=""]')), 'só manipulados, com os locais contando só eles');
  await A.click('#sLoc button[data-l="cong"]'); await sleep(200);
  ok(await A.locator('#sTab tbody tr').count() === 1 && /Lasanha/.test(await A.textContent('#sTab')), 'manipulados + Congelamento: só a lasanha');
  await A.click('#sTipo button[data-t="ins"]'); await sleep(200);
  ok(await A.locator('#sTab tbody tr').count() === 2 && !/Lasanha/.test(await A.textContent('#sTab')), 'insumos + Congelamento: frango e ervilha');
  await A.click('#sTipo button[data-t=""]'); await A.click('#sLoc button[data-l=""]');
  // um grupo só, junto com local, tipo e busca
  const G = g => A.locator(`#sGrp button[data-g="${g}"]`), nT = () => A.locator('#sTab tbody tr').count();
  ok(await A.locator('#sGrp button').count() === 9 && /8/.test(await G('').textContent()), 'um botão por grupo, com a contagem');
  await G('Carne de Frango').click(); await sleep(200);
  ok(await nT() === 1 && /Frango desfiado/.test(await A.textContent('#sTab')), 'grupo Frango: só o frango');
  await A.screenshot({ path: OUT + '/grupo-frango.png', fullPage: true });
  await A.click('#sLoc button[data-l="secos"]'); await sleep(200);
  ok(await nT() === 0 && await G('Carne de Frango').count() === 1, 'grupo + local sem produto: lista vazia e o grupo continua à vista');
  await A.click('#sLoc button[data-l="cong"]'); await sleep(200); ok(await nT() === 1, 'grupo + congelamento');
  await A.click('#sTipo button[data-t="man"]'); await sleep(200); ok(await nT() === 0, 'grupo de insumo + manipulados: vazio');
  await A.click('#sTipo button[data-t=""]'); await A.click('#sLoc button[data-l=""]'); await A.fill('#sBusca', 'queijo'); await sleep(200); ok(await nT() === 0, 'grupo + busca de outro grupo: vazio');
  await A.fill('#sBusca', ''); await G('Carne de Frango').click(); await sleep(200); ok(await nT() === 8, 'tocar de novo no grupo volta a mostrar todos');
  // cadastro: mudar o local e não perder a ligação com a nota
  await ir('produtos');
  await A.click('#pTab button[data-ed="L2"]'); ok((await A.textContent('#pLoc option:first-child')).includes('Resfriamento'), 'cadastro mostra o local automático');
  await A.selectOption('#pLoc', 'cong'); await A.click('#fP .acts button.pri'); await sleep(1200);
  const sh = await (await fetch('http://localhost:8080/__sheets')).json(), l2 = JSON.parse(sh.produtos.find(r => r[0] === 'L2')[3]);
  ok(l2.loc === 'cong', 'local escolhido fica salvo'); ok((l2.nfMap || []).length === 1, 'editar o produto mantém a ligação com a nota fiscal');
  await ir('estoque'); ok(/Congelamento: 11 kg/.test(await A.textContent('#sTab tr:has-text("Frango")')), 'local escolhido vale para a conservação padrão');
  await A.setViewportSize({ width: 390, height: 844 }); await sleep(300);
  ok(await A.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'cabe na tela do celular');
  await A.screenshot({ path: OUT + '/local-5-celular.png' });
  // grupo Pré Preparo: o subgrupo mantém os botões da tela Etiquetar
  ops.length = 0;
  P('L7', 'Molho bolonhesa', 'Pré Preparo', 'kg', 'resfriado', { sub: 'Molhos', tipo: 'Pré-preparo' });
  P('L8', 'Lasanha pronta', 'Pré Preparo', 'kg', 'congelado', { sub: 'Massas', tipo: 'Pronto da cozinha' });
  P('L9', 'Base da casa', 'Pré Preparo', 'kg', 'resfriado', { tipo: 'Pré-preparo' });
  await post(ops);
  await A.setViewportSize({ width: 1180, height: 820 }); await A.goto('http://localhost:8080/#etiquetar'); await A.reload(); await sleep(2500);
  const bt = await A.$$eval('#pkSet button', b => b.map(x => x.dataset.s));
  ok(['pmolho', 'pmassa', 'ppre'].every(x => bt.includes(x)) && !bt.includes('out'), 'Pré Preparo mantém os botões pelo subgrupo: ' + bt.join());
  await A.click('#pkSet button[data-s="pmolho"]'); await sleep(200);
  ok(/Molho bolonhesa/.test(await A.textContent('#pkL')) && !/Lasanha/.test(await A.textContent('#pkL')), 'botão Molhos mostra só os molhos');
  await A.click('#pkSet button[data-s="ppre"]'); await sleep(200);
  ok(/Base da casa/.test(await A.textContent('#pkL')), 'produto sem subgrupo fica no botão Pré Preparo');
  await A.fill('#pkQ', 'molhos'); await sleep(300);
  ok(/Molho bolonhesa/.test(await A.textContent('#pkL')), 'busca encontra pelo subgrupo');
  await browser.close();
})();
