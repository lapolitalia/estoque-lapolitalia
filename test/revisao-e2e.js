// Teste dos erros achados na revisão geral de 22/12/2026.
// Uso: node test/mock-server.js & ; node test/revisao-e2e.js "<link de conexão>" "<chave>"
const { chromium } = require('playwright');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ok = (c, m) => { if (!c) { console.log('FALHOU:', m); process.exitCode = 1; } else console.log('ok -', m); };
(async () => {
  const [link, key] = process.argv.slice(2), now = Date.now(), D = 864e5;
  const post = ops => fetch('http://localhost:8080/macros/s/TESTE/exec', { method: 'POST', body: JSON.stringify({ k: key, ops }) }).then(r => r.json());
  const abas = async () => (await fetch('http://localhost:8080/__sheets')).json();
  const linhas = async c => (await abas())[c].slice(1).filter(r => r[2] !== true).map(r => JSON.parse(r[3]));
  const P = (id, nome, x = {}) => ({ col: 'produtos', id, obj: { id, nome, grupo: 'Carne de Frango', tipo: 'Insumo', un: 'kg', pad: 'resfriado', val: { resfriado: 3, congelado: 90 }, ...x } });
  const nota = (ch, x = {}) => ({ col: 'notas', id: ch, obj: { id: ch, chave: ch, num: ch.slice(-3), emi: now - D, cnpj: '111', fornNome: 'Granja', vNF: 40, nItens: 1, itens: [{ n: 1, cod: 'F', nome: 'FRANGO', un: 'KG', q: 4, vUn: 10, v: 40, lotes: [] }], recebida: false, mov: now, ...x } });
  const N1 = '1'.repeat(41) + '101', N2 = '1'.repeat(41) + '102';
  await post([
    { col: 'config', id: 'geral', obj: { nome: 'Lapolitália', w: 60, h: 75, equipe: [{ n: 'Carla', g: true }], cqAuto: { on: true, dia: 5, lista: [], pula: [] } } },
    P('A1', 'Frango inteiro', { nfMap: [{ cnpj: '111', cod: 'F', f: 1 }] }),
    P('A2', 'Recheio de frango', { grupo: 'Pré Preparo', sub: 'Recheios', tipo: 'Pré-preparo', ficha: { rend: 10, itens: [{ pid: 'A1', q: 3 }, { pid: 'APAGADO', q: 5 }] } }),
    nota(N1), nota(N2, { recebida: true, mov: now - 12 * D, receb: { temp: true, nota: 4, em: now - 12 * D } }),
    { col: 'fornecedores', id: 'F1', obj: { id: 'F1', nome: '=IMPORTXML("x")', cnpj: '111', obs: '' } }
  ]);
  ok((await abas()).fornecedores[1][4].startsWith("'="), 'texto que começa com = não vira fórmula na planilha');
  const browser = await chromium.launch();
  const novo = async () => {
    const c = await browser.newContext({ viewport: { width: 800, height: 1280 }, serviceWorkers: 'block', acceptDownloads: true });
    await c.route('https://script.google.com/**', async route => { const r = await route.fetch({ url: route.request().url().replace('https://script.google.com', 'http://localhost:8080') }); route.fulfill({ response: r, headers: { ...r.headers(), 'access-control-allow-origin': '*' } }); });
    await c.addInitScript(() => { localStorage.setItem('lapo-user', '"Carla"'); localStorage.setItem('lapo-ativo', String(Date.now())); });
    const p = await c.newPage(); p.setDefaultTimeout(8000);
    p.on('pageerror', e => { console.log('PAGEERROR', e.message); process.exitCode = 1; });
    await p.goto(link); await p.waitForSelector('#conn[hidden]', { state: 'attached' }); await sleep(1500); return p;
  };
  const ir = async (p, v) => { await p.evaluate(v => { location.hash = v; }, v); await sleep(300); };
  const atualiza = async p => { await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await sleep(1200); };
  const A = await novo(), B = await novo();
  const escolhe = async (nome, q, un) => { await ir(A, 'etiquetar'); if (await A.isVisible('#pkTroca')) await A.click('#pkTroca'); await A.fill('#pkQ', nome); await sleep(150); await A.click(`#pkL button:has-text("${nome}")`); await A.selectOption('#eUn', un); await A.fill('#eQtd', q); };
  // toque duplo em Imprimir
  await escolhe('Frango inteiro', '500', 'g');
  await A.dblclick('#fE button[type=submit]'); await sleep(1500);
  ok((await linhas('etiquetas')).length === 1, 'toque duplo em Imprimir cria só uma etiqueta');
  await sleep(1300); await A.dblclick('#eSo'); await sleep(1200); // já passou o intervalo: a mesma etiqueta pode sair de novo
  const reps = await linhas('etiquetas'); ok(reps.length === 2, 'depois do intervalo a etiqueta igual pode ser repetida');
  await post([{ col: 'etiquetas', id: reps[1].id, del: true }]); await atualiza(A);
  // etiqueta em gramas de produto em kg
  await ir(A, 'estoque');
  ok(/: 0,5 kg/.test(await A.textContent('#sTab tr:has-text("Frango inteiro")')), '500 g contam como 0,5 kg no estoque');
  ok(await A.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Estoque cabe na largura do tablet em pé');
  // ponto separa milhar quando há vírgula
  await escolhe('Frango inteiro', '1.500,5', 'g'); await A.click('#eSo'); await sleep(1200);
  ok((await linhas('etiquetas')).some(e => e.qtd === 1500.5), '1.500,5 é lido como mil e quinhentos e meio');
  // receita com ingrediente excluído
  await escolhe('Recheio de frango', '10', 'kg');
  ok(/1 ingrediente desta receita não existe mais/.test(await A.textContent('#ficL')), 'avisa ingrediente excluído na ficha técnica');
  // contagem: a escolha não volta sozinha
  await ir(A, 'contagem'); await A.selectOption('#cEsc', 'l:cong'); await A.evaluate(() => document.activeElement.blur());
  await atualiza(A);
  ok(await A.$eval('#cEsc', s => s.value) === 'l:cong', 'a atualização automática não desfaz o local escolhido na Contagem');
  // nota fiscal: validade vencida e a mesma nota em dois aparelhos
  const abre = async p => { await ir(p, 'etiquetar'); await p.click('#eOri button[data-o="recebimento"]'); await p.click('#eNfBtn'); await p.click(`button[data-nf="${N1}"]`); await sleep(200); };
  await abre(A); await abre(B);
  const n0 = (await linhas('etiquetas')).length;
  await A.fill('[data-k=val]', '01012026'); await A.click('[data-salva="0"]'); await sleep(800);
  ok((await linhas('etiquetas')).length === n0 && /já passou/.test(await A.textContent('#toast')), 'nota com validade vencida não é salva');
  await A.fill('[data-k=val]', '10102030'); await A.click('[data-salva="0"]'); await sleep(1000);
  ok((await linhas('etiquetas')).length === n0 + 1, 'nota recebida no primeiro aparelho');
  await atualiza(B); await B.fill('[data-k=val]', '10102030'); await B.click('[data-salva="0"]'); await sleep(1000);
  ok((await linhas('etiquetas')).length === n0 + 1 && /já foi recebida/.test(await B.textContent('#toast')), 'a mesma nota não entra duas vezes');
  // nota do fornecedor continua por 90 dias
  ok(await A.evaluate(ch => !!JSON.parse(localStorage.getItem('lapo-cache-v2')).nf[ch], N2), 'conferência de 12 dias atrás continua no aparelho');
  // cotação automática sem lista
  await ir(A, 'cotacoes'); await A.click('#cqAbas button[data-a="painel"]'); await sleep(300);
  ok(/lista fixa está vazia/.test(await A.textContent('.pnpend')), 'Painel avisa que a cotação automática não vai abrir');
  await A.click('.pnpend button[data-pn="lista"]'); await atualiza(A);
  ok(await A.isVisible('#caAdd'), 'o botão leva para a lista fixa, que não fecha na atualização automática');
  await browser.close();
})();
