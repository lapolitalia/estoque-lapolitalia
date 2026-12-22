/**
 * Servidor do app "Estoque e etiquetas" da Lapolitália.
 * Os dados ficam nesta planilha. Não apague nem renomeie as abas.
 *
 * Instalação (uma vez):
 *   1. Cole este código em Extensões > Apps Script da planilha.
 *   2. Execute a função "configurar" e autorize.
 *   3. Implantar > Nova implantação > App da Web
 *      (Executar como: Eu; Quem pode acessar: Qualquer pessoa).
 *   4. Copie a URL do App da Web para URL_APP_WEB, salve e execute "mostrarLinkDeConexao" e abra o link mostrado no registro.
 */

var APP_URL = 'https://lapolitalia.github.io/estoque-lapolitalia/'; // endereço do app
var URL_APP_WEB = ''; // URL do App da Web (Implantar > Gerenciar implantações). A da empresa fica só na planilha.
var COLS = ['produtos', 'etiquetas', 'contagens', 'config', 'notas', 'fornecedores', 'cotacoes', 'pedidos', 'rodadas', 'respostas'];
var BASE = ['id', 'atualizado', 'excluido', 'dados'];
var LEGIVEL = {
  produtos: [['Nome', 'nome'], ['Grupo', 'grupo'], ['Tipo', 'tipo'], ['Unidade', 'un'], ['Mínimo', 'min']],
  etiquetas: [['Código', 'cod'], ['Produto', 'nome'], ['Situação', 'status'], ['Conservação', 'cons'],
    ['Qtd', 'qtd'], ['Un', 'un'], ['Manipulação', 'man', 'd'], ['Validade', 'val', 'd'],
    ['Lote', 'lote'], ['Responsável', 'resp'], ['Entrada', 'origem'], ['Baixa por', 'baixaPor'], ['Movimento', 'mov', 'd']],
  notas: [['Número', 'num'], ['Fornecedor', 'fornNome'], ['CNPJ', 'cnpj'], ['Emissão', 'emi', 'd'], ['Valor', 'vNF'], ['Itens', 'nItens'], ['Recebida', 'recebida'], ['Recebida por', 'por']],
  fornecedores: [['Nome', 'nome'], ['CNPJ', 'cnpj'], ['Contato', 'contato'], ['WhatsApp', 'fone'], ['E-mail', 'email'], ['Obs.', 'obs']],
  cotacoes: [['Data', 'data', 'd'], ['Produto', 'nome'], ['Fornecedor', 'fnome'], ['Preço', 'preco'], ['Unidade', 'un'], ['Origem', 'obs'], ['Lançado por', 'por']],
  pedidos: [['Data', 'data', 'd'], ['Fornecedor', 'fnome'], ['Itens', 'nItens'], ['Total', 'total'], ['Situação', 'status'], ['Enviado por', 'por'], ['Via', 'via']],
  rodadas: [['Data', 'data', 'd'], ['Situação', 'status'], ['Itens', 'nItens'], ['Fornecedores', 'nForn'], ['Prazo', 'prazo', 'd'], ['Criada por', 'por']],
  respostas: [['Cotação', 'rid'], ['Fornecedor', 'fnome'], ['Respondida em', 'em', 'd'], ['Preços', 'nPrecos'], ['Entrega', 'entrega'], ['Obs.', 'obs']],
  contagens: [['Fim', 'fim', 'd'], ['Escopo', 'escopo'], ['Esperadas', 'esperadas'], ['Achadas', 'achadas'], ['Quem', 'resp']],
  config: []
};
var DIAS_HIST = 120;      // baixas mais antigas que isso não vão para os aparelhos (continuam na planilha)
var BACKUPS_DIARIOS = 30; // quantas cópias diárias guardar
var BACKUPS_SEMANAIS = 26;// quantas cópias semanais guardar (domingo)
var PASTA_BACKUP = 'Backups Estoque Lapolitália';

function resposta_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
function chaveOk_(k) {
  var c = PropertiesService.getScriptProperties().getProperty('CHAVE');
  return !!c && k === c;
}
function aba_(col) {
  var ss = SpreadsheetApp.getActive();
  var sh = ss.getSheetByName(col);
  if (!sh) {
    sh = ss.insertSheet(col);
    var cab = BASE.concat((LEGIVEL[col] || []).map(function (x) { return x[0]; }));
    sh.getRange(1, 1, 1, cab.length).setValues([cab]).setFontWeight('bold');
    sh.setFrozenRows(1);
    sh.hideColumns(2, 3);
  }
  return sh;
}

function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.acao === 'cot') return resposta_(cotPublica_(p.r, p.t)); // página do fornecedor (sem chave, só com o link dele)
  if (!chaveOk_(p.k)) return resposta_({ ok: false, erro: 'chave' });
  if (p.acao === 'ping') return resposta_({ ok: true, t: Date.now() });
  if (p.acao === 'foto') return resposta_(lerFoto_(p.id));
  if (p.acao === 'nfprecos') return resposta_({ ok: true, linhas: precosNF_() });
  var desde = Number(p.desde) || 0, t = Date.now(), lim = t - DIAS_HIST * 864e5, out = {};
  COLS.forEach(function (col) {
    var v = aba_(col).getDataRange().getValues(), r = [];
    for (var i = 1; i < v.length; i++) {
      var id = v[i][0], a = Number(v[i][1]) || 0;
      if (!id || a <= desde) continue;
      if (v[i][2] === true || v[i][2] === 'TRUE') { r.push({ id: String(id), x: 1 }); continue; }
      var d; try { d = JSON.parse(v[i][3]); } catch (err) { continue; }
      if (col === 'etiquetas' && !desde && d.status !== 'ativo' && (d.mov || 0) < lim) continue;
      if (col === 'notas' && !desde && (d.emi || 0) < t - 45 * 864e5 && !(d.receb && d.receb.em > t - 90 * 864e5)) continue; // com conferência, fica 90 dias
      r.push({ id: String(id), d: d });
    }
    out[col] = r;
  });
  return resposta_({ ok: true, t: t, dados: out });
}

function doPost(e) {
  var b;
  try { b = JSON.parse(e.postData.contents); } catch (err) { return resposta_({ ok: false, erro: 'json' }); }
  if (b.cot) return resposta_(cotResponder_(b.cot)); // fornecedor enviando os preços pelo link dele
  if (!chaveOk_(b.k)) return resposta_({ ok: false, erro: 'chave' });
  if (b.foto) return resposta_(salvarFoto_(b.foto));
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    var porCol = {};
    (b.ops || []).forEach(function (op) {
      if (COLS.indexOf(op.col) < 0 || !op.id) return;
      (porCol[op.col] = porCol[op.col] || []).push(op);
    });
    var t = Date.now();
    Object.keys(porCol).forEach(function (col) { grava_(col, porCol[col], t); });
    return resposta_({ ok: true, t: t });
  } finally {
    lock.releaseLock();
  }
}

/** Texto que começa com = + - @ viraria fórmula na planilha; o apóstrofo faz o Google guardar como texto. */
function texto_(v) { return typeof v === 'string' && /^[=+\-@]/.test(v) ? "'" + v : v; }

function linha_(col, op, t) {
  var d = op.del ? null : op.obj;
  var row = [String(op.id), t, !!op.del, d ? JSON.stringify(d) : ''];
  (LEGIVEL[col] || []).forEach(function (c) {
    var v = d ? d[c[1]] : '';
    if (c[2] === 'd' && v) v = new Date(Number(v));
    row.push(v == null ? '' : texto_(v));
  });
  return row;
}

function grava_(col, ops, t) {
  var sh = aba_(col), n = sh.getLastRow();
  var ids = n > 1 ? sh.getRange(2, 1, n - 1, 1).getValues().map(function (r) { return String(r[0]); }) : [];
  var idx = {};
  ids.forEach(function (id, i) { idx[id] = i + 2; });
  var novas = [];
  ops.forEach(function (op) {
    var row = linha_(col, op, t);
    var r = idx[String(op.id)];
    if (r) sh.getRange(r, 1, 1, row.length).setValues([row]);
    else { novas.push(row); idx[String(op.id)] = -1; }
  });
  if (novas.length) sh.getRange(sh.getLastRow() + 1, 1, novas.length, novas[0].length).setValues(novas);
}

/* ---------- instalação ---------- */
function configurar() {
  var pr = PropertiesService.getScriptProperties();
  if (!pr.getProperty('CHAVE')) pr.setProperty('CHAVE', Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '').slice(0, 8));
  var ss = SpreadsheetApp.getActive();
  ss.setSpreadsheetTimeZone('America/Sao_Paulo');
  COLS.forEach(aba_);
  var s1 = ss.getSheetByName('Página1') || ss.getSheetByName('Sheet1');
  if (s1 && ss.getSheets().length > 1 && s1.getLastRow() === 0) ss.deleteSheet(s1);
  ScriptApp.getProjectTriggers().forEach(function (tr) {
    if (tr.getHandlerFunction() === 'backupDiario') ScriptApp.deleteTrigger(tr);
  });
  ScriptApp.newTrigger('backupDiario').timeBased().everyDays(1).atHour(3).create();
  backupDiario();
  Logger.log('Pronto. Já existe um primeiro backup na pasta "' + PASTA_BACKUP + '" do Google Drive.');
  Logger.log('Próximo passo: faça a implantação como App da Web e depois execute "mostrarLinkDeConexao".');
}

function mostrarLinkDeConexao() {
  var url = URL_APP_WEB || ScriptApp.getService().getUrl();
  if (!url) { Logger.log('Faça primeiro: Implantar > Nova implantação > App da Web.'); return; }
  var k = PropertiesService.getScriptProperties().getProperty('CHAVE');
  var cod = Utilities.base64EncodeWebSafe(JSON.stringify({ u: url, k: k })).replace(/=+$/, '');
  Logger.log('Abra este link no primeiro aparelho (guarde-o com cuidado, ele dá acesso ao estoque):\n' + APP_URL + '#conectar=' + cod);
}

/** Troca a chave da empresa: todos os aparelhos precisam ser conectados de novo. Use se um aparelho for perdido. */
function trocarChave() {
  PropertiesService.getScriptProperties().deleteProperty('CHAVE');
  configurar();
  mostrarLinkDeConexao();
}

/* ---------- backup ---------- */
function pastaBackup_() {
  var it = DriveApp.getFoldersByName(PASTA_BACKUP);
  return it.hasNext() ? it.next() : DriveApp.createFolder(PASTA_BACKUP);
}
function subpasta_(pai, nome) {
  var it = pai.getFoldersByName(nome);
  return it.hasNext() ? it.next() : pai.createFolder(nome);
}
function limpa_(pasta, manter) {
  var fs = [], it = pasta.getFiles();
  while (it.hasNext()) fs.push(it.next());
  fs.sort(function (a, b) { return b.getDateCreated() - a.getDateCreated(); });
  fs.slice(manter).forEach(function (f) { f.setTrashed(true); });
}
function backupDiario() {
  // Salva uma cópia da planilha em Excel (.xlsx) na pasta de backup do Google Drive.
  var ss = SpreadsheetApp.getActive(), raiz = pastaBackup_(), hoje = new Date();
  var nome = 'Estoque ' + Utilities.formatDate(hoje, 'America/Sao_Paulo', 'yyyy-MM-dd') + '.xlsx';
  var url = 'https://docs.google.com/spreadsheets/d/' + ss.getId() + '/export?format=xlsx';
  var blob = UrlFetchApp.fetch(url, { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } }).getBlob().setName(nome);
  subpasta_(raiz, 'Diários').createFile(blob);
  limpa_(subpasta_(raiz, 'Diários'), BACKUPS_DIARIOS);
  if (hoje.getDay() === 0) {
    subpasta_(raiz, 'Semanais').createFile(blob.copyBlob().setName(nome));
    limpa_(subpasta_(raiz, 'Semanais'), BACKUPS_SEMANAIS);
  }
}

/* ---------- alerta de vencimento por e-mail ---------- */
/** Execute uma vez para ligar o alerta diário (7h). Pede autorização para enviar e-mail. */
function ativarAlertaDiario() {
  ScriptApp.getProjectTriggers().forEach(function (tr) {
    if (tr.getHandlerFunction() === 'alertaValidades') ScriptApp.deleteTrigger(tr);
  });
  ScriptApp.newTrigger('alertaValidades').timeBased().everyDays(1).atHour(7).create();
  alertaValidades(true);
  Logger.log('Alerta ligado: todo dia por volta das 7h. Um e-mail de teste foi enviado agora.');
}

function alertaValidades(teste) {
  var tz = 'America/Sao_Paulo', agora = new Date();
  var hoje = Utilities.formatDate(agora, tz, 'yyyy-MM-dd');
  var amanha = Utilities.formatDate(new Date(agora.getTime() + 864e5), tz, 'yyyy-MM-dd');
  var cfg = {};
  var vc = aba_('config').getDataRange().getValues();
  for (var i = 1; i < vc.length; i++) if (String(vc[i][0]) === 'geral' && vc[i][2] !== true && vc[i][2] !== 'TRUE') { try { cfg = JSON.parse(vc[i][3]) || {}; } catch (e) {} }
  var g = { venc: [], hoje: [], amanha: [] };
  var v = aba_('etiquetas').getDataRange().getValues();
  for (var j = 1; j < v.length; j++) {
    if (v[j][2] === true || v[j][2] === 'TRUE') continue;
    var d; try { d = JSON.parse(v[j][3]); } catch (e) { continue; }
    if (!d || d.status !== 'ativo' || !d.val) continue;
    var dv = Utilities.formatDate(new Date(Number(d.val)), tz, 'yyyy-MM-dd');
    if (Number(d.val) < agora.getTime()) g.venc.push(d);
    else if (dv === hoje) g.hoje.push(d);
    else if (dv === amanha) g.amanha.push(d);
  }
  var total = g.venc.length + g.hoje.length + g.amanha.length;
  if (!total && !teste) return;
  var CONSN = { congelado: 'Congelado', resfriado: 'Resfriado', descongelando: 'Descongelando', ambiente: 'Ambiente', quente: 'Quente' };
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function bloco(tit, cor, arr) {
    if (!arr.length) return '';
    arr.sort(function (a, b) { return a.val - b.val; });
    return '<h3 style="color:' + cor + ';margin:18px 0 6px">' + tit + ' (' + arr.length + ')</h3><table style="border-collapse:collapse;width:100%;font-size:14px">' +
      arr.map(function (e) {
        var q = e.rest != null ? e.rest : e.qtd;
        return '<tr><td style="padding:4px 6px;border-bottom:1px solid #eee"><b>' + esc(e.nome) + '</b></td><td style="padding:4px 6px;border-bottom:1px solid #eee">' +
          esc(CONSN[e.cons] || e.cons || '') + '</td><td style="padding:4px 6px;border-bottom:1px solid #eee;white-space:nowrap">' + (q != null ? esc(q + ' ' + (e.un || '')) : '') +
          '</td><td style="padding:4px 6px;border-bottom:1px solid #eee;white-space:nowrap">' + Utilities.formatDate(new Date(Number(e.val)), tz, 'dd/MM HH:mm') +
          '</td><td style="padding:4px 6px;border-bottom:1px solid #eee;color:#888">' + esc(e.cod) + '</td></tr>';
      }).join('') + '</table>';
  }
  var html = '<div style="font-family:Arial,sans-serif;max-width:640px">' +
    '<p>Bom dia! Estes são os itens do estoque que precisam de atenção hoje. Use primeiro o que vence antes.</p>' +
    (total ? bloco('Vencidos', '#c4161c', g.venc) + bloco('Vencem hoje', '#c25a00', g.hoje) + bloco('Vencem amanhã', '#8a6d00', g.amanha)
      : '<p><b>Nada vencido nem vencendo hoje ou amanhã.</b> (Este é o e-mail de teste do alerta.)</p>') +
    '<p style="margin-top:18px"><a href="' + APP_URL + '#validades" style="background:#c4161c;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">Abrir validades no app</a></p>' +
    '<p style="color:#888;font-size:12px">Enviado automaticamente pelo app de estoque da Lapolitália.</p></div>';
  var para = String(cfg.alerta || '').trim() || Session.getEffectiveUser().getEmail();
  var assunto = (total ? '⚠️ Validades: ' + (g.venc.length ? g.venc.length + ' vencido(s), ' : '') + g.hoje.length + ' hoje, ' + g.amanha.length + ' amanhã'
    : 'Alerta de validades ligado') + ' · ' + Utilities.formatDate(agora, tz, 'dd/MM');
  MailApp.sendEmail({ to: para, subject: assunto, htmlBody: html, name: 'Estoque Lapolitália' });
}

/* ---------- fotos dos produtos (Google Drive) ---------- */
var PASTA_FOTOS = 'Fotos dos produtos - Estoque Lapolitália';
function pastaFotos_() {
  var it = DriveApp.getFoldersByName(PASTA_FOTOS);
  return it.hasNext() ? it.next() : DriveApp.createFolder(PASTA_FOTOS);
}
function salvarFoto_(f) {
  if (!f || !f.b64 || String(f.b64).length > 2000000) return { ok: false, erro: 'foto' };
  var nome = String(f.nome || 'produto').replace(/[\\\/:*?"<>|]/g, ' ').slice(0, 80) + ' (' + String(f.pid || '') + ').jpg';
  var blob = Utilities.newBlob(Utilities.base64Decode(f.b64), 'image/jpeg', nome);
  var arq = pastaFotos_().createFile(blob);
  if (f.antiga) { try { var velha = DriveApp.getFileById(f.antiga), pv = velha.getParents(); if (pv.hasNext() && pv.next().getName() === PASTA_FOTOS) velha.setTrashed(true); } catch (e) {} } // só apaga fotos da pasta do app
  return { ok: true, id: arq.getId() };
}
function lerFoto_(id) {
  try {
    var arq = DriveApp.getFileById(String(id));
    var pais = arq.getParents();
    if (!pais.hasNext() || pais.next().getName() !== PASTA_FOTOS) return { ok: false, erro: 'foto' };
    return { ok: true, b64: Utilities.base64Encode(arq.getBlob().getBytes()) };
  } catch (e) { return { ok: false, erro: 'foto' }; }
}

/* ---------- notas fiscais (XML do Gmail) ---------- */
var ETIQUETA_GMAIL = 'COMPRAS/NFE';
/** Execute uma vez: liga a leitura automática dos XMLs (a cada 15 min). Pede autorização para ler o Gmail. */
function ativarNotas() {
  ScriptApp.getProjectTriggers().forEach(function (tr) {
    if (tr.getHandlerFunction() === 'importarNotas') ScriptApp.deleteTrigger(tr);
  });
  ScriptApp.newTrigger('importarNotas').timeBased().everyMinutes(15).create();
  var n = importarNotas();
  Logger.log('Leitura de notas ligada. Notas importadas agora: ' + n);
}

function importarNotas() {
  var lb = GmailApp.getUserLabelByName(ETIQUETA_GMAIL);
  if (!lb) { Logger.log('Etiqueta do Gmail não encontrada: ' + ETIQUETA_GMAIL); return 0; }
  var sh = aba_('notas'), n = sh.getLastRow();
  var tem = {};
  if (n > 1) sh.getRange(2, 1, n - 1, 1).getValues().forEach(function (r) { tem[String(r[0])] = 1; });
  var limite = Date.now() - 45 * 864e5, ops = [], notasPreco = [];
  var threads = lb.getThreads(0, 60);
  threads.forEach(function (th) {
    if (th.getLastMessageDate().getTime() < limite) return;
    th.getMessages().forEach(function (m) {
      m.getAttachments().forEach(function (a) {
        if (!/\.xml$/i.test(a.getName()) && !/xml/i.test(a.getContentType())) return;
        var nota; try { nota = lerXmlNFe_(a.getDataAsString('UTF-8')); } catch (e) { return; }
        if (!nota || tem[nota.id]) return;
        tem[nota.id] = 1;
        ops.push({ id: nota.id, obj: nota });
        notasPreco.push(nota);
      });
    });
  });
  if (ops.length) {
    var lock = LockService.getScriptLock(); lock.waitLock(25000);
    try { grava_('notas', ops, Date.now()); registraPrecos_(notasPreco); } finally { lock.releaseLock(); }
  }
  return ops.length;
}

/** Nome do fornecedor na nota: o nome fantasia, ou a razão social quando o fantasia não diz quem é ("170", "********", "MATRIZ"). */
function nomeEmit_(fant, razao) {
  function limpo(t) { t = String(t || ''); for (var i = 0; i < 3; i++) t = t.replace(/&amp;/gi, '&'); return t.replace(/\s+/g, ' ').trim(); }
  var f = limpo(fant), r = limpo(razao);
  var util = f.replace(/\b(matriz|filial|loja|business place|nome fantasia|fantasia|sem nome|nao informado|não informado)\b/gi, '').replace(/[^a-zà-ú]/gi, '');
  return util.length >= 2 ? f : (r || f);
}

function lerXmlNFe_(txt) {
  var doc = XmlService.parse(txt), raiz = doc.getRootElement();
  var ns = XmlService.getNamespace('http://www.portalfiscal.inf.br/nfe');
  function filho(el, nome) { return el ? el.getChild(nome, ns) : null; }
  function tx(el, nome) { var c = filho(el, nome); return c ? c.getText() : ''; }
  var nfe = raiz.getName() === 'NFe' ? raiz : filho(raiz, 'NFe');
  var inf = filho(nfe, 'infNFe');
  if (!inf) return null;
  var chave = String(inf.getAttribute('Id') ? inf.getAttribute('Id').getValue() : '').replace(/\D/g, '');
  if (chave.length !== 44) return null;
  var ide = filho(inf, 'ide'), emit = filho(inf, 'emit'), tot = filho(filho(inf, 'total'), 'ICMSTot');
  var itens = inf.getChildren('det', ns).map(function (det) {
    var p = filho(det, 'prod');
    var lotes = p.getChildren('rastro', ns).map(function (r) {
      return { lote: tx(r, 'nLote'), q: Number(tx(r, 'qLote')) || null, fab: tx(r, 'dFab'), val: tx(r, 'dVal') };
    });
    return {
      n: Number(det.getAttribute('nItem').getValue()), cod: tx(p, 'cProd'), ean: tx(p, 'cEAN'), nome: tx(p, 'xProd'),
      un: tx(p, 'uCom'), q: Number(tx(p, 'qCom')) || 0, vUn: Number(tx(p, 'vUnCom')) || 0, v: Number(tx(p, 'vProd')) || 0,
      lotes: lotes, info: tx(det, 'infAdProd').slice(0, 200)
    };
  });
  var dh = tx(ide, 'dhEmi') || tx(ide, 'dEmi');
  return {
    id: chave, chave: chave, num: tx(ide, 'nNF'), serie: tx(ide, 'serie'), emi: dh ? new Date(dh).getTime() : Date.now(),
    cnpj: tx(emit, 'CNPJ') || tx(emit, 'CPF'), fornNome: nomeEmit_(tx(emit, 'xFant'), tx(emit, 'xNome')), razao: nomeEmit_('', tx(emit, 'xNome')),
    vNF: Number(tx(tot, 'vNF')) || 0, nItens: itens.length, itens: itens, recebida: false, mov: Date.now()
  };
}

/* ---------- preços das notas (cotações) ---------- */
// Cada item de cada NF de compra vira uma linha na aba "precos_nf". O app usa essas linhas para montar o histórico de preços.
var CAB_PRECOS = ['Chave', 'Item', 'Emissão', 'CNPJ', 'Fornecedor', 'NF', 'Código', 'Produto na nota', 'Unidade', 'Quantidade', 'Valor unitário', 'Valor total'];
var INICIO_HISTORICO = '2026-01-01';
function abaPrecos_() {
  var ss = SpreadsheetApp.getActive(), sh = ss.getSheetByName('precos_nf');
  if (!sh) {
    sh = ss.insertSheet('precos_nf');
    sh.getRange(1, 1, 1, CAB_PRECOS.length).setValues([CAB_PRECOS]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}
function chavesPrecos_(sh) {
  var n = sh.getLastRow(), tem = {};
  if (n > 1) sh.getRange(2, 1, n - 1, 1).getValues().forEach(function (r) { tem[String(r[0])] = 1; });
  return tem;
}
/** Grava os itens das notas (se ainda não estão) e cadastra o fornecedor pelo CNPJ. */
function registraPrecos_(notas) {
  if (!notas || !notas.length) return 0;
  var sh = abaPrecos_(), tem = chavesPrecos_(sh), linhas = [], forn = {};
  notas.forEach(function (n) {
    if (!n || tem[n.chave]) return;
    tem[n.chave] = 1;
    (n.itens || []).forEach(function (it) {
      linhas.push(["'" + n.chave, it.n, new Date(n.emi), "'" + n.cnpj, texto_(n.fornNome), "'" + n.num, "'" + it.cod, texto_(it.nome), texto_(it.un), it.q, it.vUn, it.v]);
    });
    if (n.cnpj) forn[n.cnpj] = n.fornNome;
  });
  if (linhas.length) sh.getRange(sh.getLastRow() + 1, 1, linhas.length, CAB_PRECOS.length).setValues(linhas);
  // fornecedores novos
  var fs = aba_('fornecedores').getDataRange().getValues(), cnpjs = {}, nomes = {};
  for (var i = 1; i < fs.length; i++) {
    if (fs[i][2] === true || fs[i][2] === 'TRUE') continue;
    try { var d = JSON.parse(fs[i][3]); if (d.cnpj) cnpjs[String(d.cnpj).replace(/\D/g, '')] = 1; if (d.nome) nomes[normaliza_(d.nome)] = 1; } catch (e) {}
  }
  var ops = [];
  Object.keys(forn).forEach(function (c) {
    if (cnpjs[c] || nomes[normaliza_(forn[c])]) return;
    ops.push({ id: 'F' + c, obj: { nome: forn[c], cnpj: c, contato: '', fone: '', email: '', obs: 'Cadastrado pelas notas fiscais', criado: Date.now(), mov: Date.now() } });
  });
  if (ops.length) grava_('fornecedores', ops, Date.now());
  return linhas.length;
}
function normaliza_(t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, ''); }
function precosNF_() {
  var sh = SpreadsheetApp.getActive().getSheetByName('precos_nf');
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, CAB_PRECOS.length).getValues().map(function (r) {
    return [String(r[0]).replace(/\D/g, ''), Number(r[1]), r[2] instanceof Date ? r[2].getTime() : Number(r[2]) || 0, String(r[3]).replace(/\D/g, ''), String(r[4]), String(r[5]).replace(/^'/, ''), String(r[6]).replace(/^'/, ''), String(r[7]), String(r[8]), Number(r[9]) || 0, Number(r[10]) || 0];
  });
}

/**
 * Execute uma vez: lê todos os XMLs de NF-e do marcador COMPRAS/NFE desde 01/01/2026,
 * cadastra os fornecedores e grava os preços na aba "precos_nf".
 * Se demorar muito, ele para sozinho e avisa: é só executar de novo que continua de onde parou.
 */
function importarHistoricoNotas() {
  var lb = GmailApp.getUserLabelByName(ETIQUETA_GMAIL);
  if (!lb) { Logger.log('Etiqueta do Gmail não encontrada: ' + ETIQUETA_GMAIL); return; }
  var pr = PropertiesService.getScriptProperties();
  var ini = Number(pr.getProperty('HIST_POS')) || 0, t0 = Date.now();
  var desde = new Date(INICIO_HISTORICO + 'T00:00:00-03:00').getTime();
  var tem = chavesPrecos_(abaPrecos_()), total = 0, fim = false;
  while (!fim) {
    if (Date.now() - t0 > 3.5 * 60000) {
      pr.setProperty('HIST_POS', String(ini));
      Logger.log('Pausado para não passar do tempo do Google. Notas novas até agora: ' + total + '. Execute "importarHistoricoNotas" de novo para continuar.');
      return;
    }
    var ths = lb.getThreads(ini, 15);
    if (!ths.length) break;
    var notas = [];
    ths.forEach(function (th) {
      if (th.getLastMessageDate().getTime() < desde) { fim = true; return; }
      th.getMessages().forEach(function (m) {
        m.getAttachments().forEach(function (a) {
          if (!/\.xml$/i.test(a.getName()) && !/xml/i.test(a.getContentType())) return;
          var nota; try { nota = lerXmlNFe_(a.getDataAsString('UTF-8')); } catch (e) { return; }
          if (!nota || tem[nota.chave] || nota.emi < desde) return;
          tem[nota.chave] = 1; notas.push(nota);
        });
      });
    });
    if (notas.length) {
      var lock = LockService.getScriptLock(); lock.waitLock(25000);
      try { registraPrecos_(notas); } finally { lock.releaseLock(); }
      total += notas.length;
    }
    ini += ths.length;
    pr.setProperty('HIST_POS', String(ini)); // guarda o progresso a cada lote
  }
  pr.deleteProperty('HIST_POS');
  Logger.log('Pronto! Notas lidas desde ' + INICIO_HISTORICO + ': ' + total + '. Abra o app em Cotações > Notas fiscais para ligar os itens aos produtos.');
}


/* ---------- cotação da semana: link para o fornecedor ----------
 * O app cria uma "rodada" com os itens e um código secreto (tok) para cada fornecedor.
 * O fornecedor abre cotacao.html com esse código, vê só a lista dele e envia os preços.
 * As respostas ficam na aba "respostas" e chegam sozinhas no app. */
function lerRegistro_(col, id) {
  var sh = aba_(col), n = sh.getLastRow();
  if (n < 2 || !id) return null;
  var v = sh.getRange(2, 1, n - 1, 4).getValues();
  for (var i = 0; i < v.length; i++) {
    if (String(v[i][0]) !== String(id)) continue;
    if (v[i][2] === true || v[i][2] === 'TRUE') return null;
    try { return JSON.parse(v[i][3]); } catch (err) { return null; }
  }
  return null;
}
function cotAcha_(rid, tok) {
  if (!rid || !tok || String(tok).length < 12) return null;
  var r = lerRegistro_('rodadas', rid);
  if (!r) return null;
  var f = (r.forns || []).filter(function (x) { return x.tok && x.tok === String(tok); })[0];
  return f ? { r: r, f: f } : null;
}
function cotAberta_(r) { return r.status === 'aberta' && (!r.prazo || Date.now() <= Number(r.prazo)); }
function cotPublica_(rid, tok) {
  var a = cotAcha_(rid, tok);
  if (!a) return { ok: false, erro: 'link' };
  var cfg = lerRegistro_('config', 'geral') || {};
  var resp = lerRegistro_('respostas', rid + '_' + a.f.fid) || {};
  return {
    ok: true, emp: cfg.nome || 'Lapolitália', forn: a.f.nome || '', data: a.r.data || 0, prazo: a.r.prazo || 0,
    aberta: cotAberta_(a.r), obs: a.r.obsForn || '',
    itens: (a.r.itens || []).map(function (it) { return { pid: it.pid, nome: it.nomeForn || it.nome, emb: it.emb || it.un || '', q: it.q }; }),
    resp: { precos: resp.precos || {}, entrega: resp.entrega || '', obs: resp.obs || '', em: resp.em || 0 }
  };
}
function cotResponder_(c) {
  c = c || {};
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    var a = cotAcha_(c.r, c.t);
    if (!a) return { ok: false, erro: 'link' };
    if (!cotAberta_(a.r)) return { ok: false, erro: 'fechada' };
    var validos = {}, precos = {}, n = 0;
    (a.r.itens || []).forEach(function (it) { validos[it.pid] = 1; });
    Object.keys(c.precos || {}).forEach(function (pid) {
      var v = Number(c.precos[pid]);
      if (validos[pid] && isFinite(v) && v > 0 && v < 1e6) { precos[pid] = Math.round(v * 100) / 100; n++; }
    });
    var txt = function (s) { return String(s == null ? '' : s).slice(0, 300); };
    var t = Date.now();
    var obj = { rid: a.r.id, fid: a.f.fid, fnome: a.f.nome || '', precos: precos, nPrecos: n, entrega: txt(c.entrega), obs: txt(c.obs), em: t };
    grava_('respostas', [{ id: a.r.id + '_' + a.f.fid, obj: obj }], t);
    return { ok: true, em: t, n: n };
  } finally {
    lock.releaseLock();
  }
}
