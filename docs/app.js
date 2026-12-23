/* Estoque e etiquetas · Lapolitália
   Os dados ficam na planilha Google da empresa (via Apps Script).
   Este aparelho guarda uma cópia local e uma fila do que ainda não foi enviado, para funcionar mesmo com internet ruim. */
'use strict';
{
new MutationObserver(()=>{for(const c of document.querySelectorAll('.stack td:not([data-l])')){let i=0,p=c;while(p=p.previousElementSibling)i+=p.colSpan;c.dataset.l=c.closest('table').rows[0].cells[i]?.textContent||''}}).observe(document,{childList:true,subtree:true});

const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const CONS=[['congelado','Congelado','-18 °C ou inferior'],['resfriado','Resfriado','0 a 5 °C'],['descongelando','Resfriado / descongelando','0 a 5 °C'],['ambiente','Ambiente','Local seco e arejado'],['quente','Quente','Acima de 60 °C']];
const CONS_OFF=new Set(['quente']);const consUso=()=>CONS.filter(c=>!CONS_OFF.has(c[0]));
const consN=k=>(CONS.find(c=>c[0]===k)||[k,k])[1];
/* ---------- os 5 estoques da empresa ---------- */
// O local não é gravado na etiqueta: sai do produto e da conservação, então o que já está no estoque aparece no lugar certo
// e o mesmo produto pode estar em dois locais (parte resfriada, parte congelada).
const LOCAIS=[['secos','Sala Insumos secos','🌾','#b07d2b'],['resf','Câmara Fria de Resfriamento','🧊','#1f6fb2'],['cong','Câmara Fria de Congelamento','❄️','#3b3f9e'],['emb','Sala Embalagens','📦','#5f6b75'],['limp','Sala Material de Limpeza','🧽','#2e8b57']];
// foto da porta de cada local (docs/locais/<local>.jpg, 600 x 900); se não abrir, aparece o símbolo
const locInfo=k=>LOCAIS.find(l=>l[0]===k)||LOCAIS[0];
const locN=k=>locInfo(k)[2]+' '+locInfo(k)[1];
const LCONS={congelado:'cong',resfriado:'resf',descongelando:'resf'};
const G_LIMP='Material de Limpeza',G_LIMP0='Produtos de limpeza',G_PRE='Pré Preparo';
const ehLimp=g=>g===G_LIMP||g===G_LIMP0; // o nome antigo continua valendo
function localDe(p,cons){p=p||{};const pad=p.pad||'resfriado';cons=cons||pad;
  if(p.loc&&cons===pad)return p.loc;
  if(ehLimp(p.grupo))return'limp';if(p.grupo==='Embalagens')return'emb';
  return LCONS[cons]||'secos'}
const semValOk=p=>!!p&&(ehLimp(p.grupo)||p.grupo==='Embalagens');
// hortifrúti inteiro (menos ovo, que traz a data na cartela) também pode ficar sem validade no recebimento
const semValRec=p=>semValOk(p)||!!p&&p.grupo==='Hortifrúti'&&!/^ovos?\b/i.test(p.nome||'');
const localEtq=e=>localDe(S.prod[e.pid]||{grupo:e.grupo},e.cons);
const DEFCFG={impressora:'Elgin L42 PRO FULL',balanca:'Urano UR 10000 Light',balMin:2,balE:.1,nome:'Lapolitália',cnpj:'',fone:'',end:'Passo Fundo - RS',resp:'',tam:'60x60',w:60,h:60,folha:'rolo',qr:true,perguntar:true};
const S={prod:{},etq:{},hist:[],cfg:{...DEFCFG},cons:'resfriado',filtro:'todos',editP:null,loaded:false,all:[],sel:new Set(),ori:'producao',contagens:[],cont:null,online:null};
const toast=m=>{const t=$('#toast');t.textContent=m;t.classList.add('on');clearTimeout(toast.t);toast.t=setTimeout(()=>t.classList.remove('on'),2600)};
const pad=n=>String(n).padStart(2,'0');
const dtLocal=ms=>{const d=new Date(ms);return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`};
const parseLocal=v=>{if(!v)return null;const [a,b='00:00']=v.split('T');const [y,m,d]=a.split('-').map(Number);const [h,mi]=b.split(':').map(Number);return new Date(y,m-1,d,h,mi).getTime()};
const fdt=ms=>{const d=new Date(ms);return `${pad(d.getDate())}/${pad(d.getMonth()+1)}/${String(d.getFullYear()).slice(2)} ${pad(d.getHours())}:${pad(d.getMinutes())}`};
const fd=ms=>fdt(ms).slice(0,8);
const fdtL=ms=>{const d=new Date(ms);return `${pad(d.getDate())}/${pad(d.getMonth()+1)}/${d.getFullYear()} - ${pad(d.getHours())}:${pad(d.getMinutes())}`};
// "1.500,5" é mil e quinhentos e meio: com vírgula, o ponto separa milhar
const num=v=>{let s=String(v??'');if(s.includes(','))s=s.replace(/\./g,'').replace(',','.');const n=parseFloat(s);return isFinite(n)?n:null};
const fnum=n=>n==null?'':String(Math.round(n*1000)/1000).replace('.',',');
const uid=()=>{const a='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';let s='';const r=crypto.getRandomValues(new Uint8Array(6));for(const x of r)s+=a[x%a.length];return s};
const dayStart=ms=>{const d=new Date(ms);d.setHours(0,0,0,0);return d.getTime()};
// limpeza e embalagens podem ficar sem validade: val vazio nunca conta como vencido e fica por último na ordem
const fval=e=>e.val?fdt(e.val):'sem validade';
const porVal=(a,b)=>(a.val||9e15)-(b.val||9e15);
const venceu=e=>!!e.val&&e.val<Date.now();
function prazo(ms){if(!ms)return['','Sem validade'];const d=Math.round((dayStart(ms)-dayStart(Date.now()))/864e5);if(ms<Date.now())return['late','Vencido'];if(d===0)return['today','Vence hoje'];if(d===1)return['tom','Vence amanhã'];if(d<=7)return['ok',`Vence em ${d} dias`];return['','Mais de 7 dias']}
const lsGet=(k,d)=>{try{const v=localStorage.getItem(k);return v==null?d:JSON.parse(v)}catch{return d}};
const lsSet=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));return true}catch{return false}};

/* ---------- conexão com a planilha ---------- */
const APPURL=new URL('./',location.href).href;
const LS='lapo-cache-v2',FILA='lapo-fila',CON='lapo-conexao',DIAS_HIST=120;
const codeOf=t=>{const m=String(t||'').toUpperCase().match(/LP[A-Z0-9]{6}/g);return m?m[m.length-1]:String(t||'').trim().toUpperCase().replace(/^#/,'')};
let CONN=lsGet(CON,null);
let L={prod:{},etq:{},cont:{},nf:{},forn:{},cot:{},ped:{},rod:{},resp:{},cfg:null,t:0};
let fila=[];
const KM={produtos:'prod',etiquetas:'etq',contagens:'cont',notas:'nf',fornecedores:'forn',cotacoes:'cot',pedidos:'ped',rodadas:'rod',respostas:'resp'};
function lsLoad(){const o=lsGet(LS,null);if(o)L={prod:o.prod||{},etq:o.etq||{},cont:o.cont||{},nf:o.nf||{},forn:o.forn||{},cot:o.cot||{},ped:o.ped||{},rod:o.rod||{},resp:o.resp||{},srv:o.srv,cfg:o.cfg||null,t:o.t||0};fila=lsGet(FILA,[])}
// a nota com conferência da entrega fica 90 dias, que é o período da nota do fornecedor no Painel
function podar(){const lim=Date.now()-DIAS_HIST*864e5;for(const [id,n] of Object.entries(L.nf||{}))if(!(n.receb&&n.receb.em>Date.now()-90*864e5)&&((n.recebida&&(n.mov||0)<Date.now()-10*864e5)||(n.emi||0)<Date.now()-45*864e5))delete L.nf[id];for(const [id,e] of Object.entries(L.etq))if(e.status!=='ativo'&&(e.mov||0)<lim)delete L.etq[id]}
function lsSave(){if(!lsSet(LS,L)){podar();lsSet(LS,L)}}
const filaSave=()=>lsSet(FILA,fila);
function aplica(col,id,obj){if(col==='config'){if(id==='geral')L.cfg=obj;return}const m=L[KM[col]];if(!m)return;if(obj)m[id]={...obj,id};else delete m[id]}
function localDerive(){S.prod={...L.prod};S.etq={};const all=Object.values(L.etq);S.all=all;S.contagens=Object.values(L.cont).sort((a,b)=>b.fim-a.fim);for(const e of all)if(e.status==='ativo')S.etq[e.id]=e;S.hist=all.filter(e=>e.status!=='ativo').sort((a,b)=>b.mov-a.mov).slice(0,80);S.cfg={...DEFCFG,...(L.cfg||{})};render()}
async function put(col,id,obj){aplica(col,id,obj);fila.push({col,id,obj});filaSave();lsSave();localDerive();envia()}
async function del(col,id){aplica(col,id,null);fila.push({col,id,del:true});filaSave();lsSave();localDerive();envia()}
const b64d=s=>{s=s.replace(/-/g,'+').replace(/_/g,'/');while(s.length%4)s+='=';return atob(s)};
const b64e=s=>btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const linkConexao=()=>CONN?APPURL+'#conectar='+b64e(JSON.stringify({u:CONN.u,k:CONN.k})):'';
async function api(params){const u=new URL(CONN.u);for(const[k,v]of Object.entries(params))u.searchParams.set(k,v);u.searchParams.set('k',CONN.k);const r=await fetch(u,{cache:'no-store'});return r.json()}
let enviando=false,reenvio=null;
async function envia(){
  if(enviando||!fila.length||!CONN)return;enviando=true;setSync();
  try{while(fila.length){const lote=fila.slice(0,40);const r=await fetch(CONN.u,{method:'POST',body:JSON.stringify({k:CONN.k,ops:lote})});const j=await r.json();
      if(!j.ok){if(j.erro==='chave'){chaveInvalida();break}throw new Error(j.erro||'erro')}
      fila.splice(0,lote.length);filaSave()}
    S.online=true}
  catch(e){S.online=false;clearTimeout(reenvio);reenvio=setTimeout(envia,15000)}
  finally{enviando=false;setSync()}}
let buscando=false;
async function busca(){
  if(buscando||!CONN)return;buscando=true;
  try{const desde=L.t?L.t-90000:0;const j=await api({acao:'dados',desde});
    if(!j.ok){if(j.erro==='chave')chaveInvalida();throw new Error(j.erro||'erro')}
    const pend=new Set(fila.map(o=>o.col+'|'+o.id));
    if(!desde){L.prod={};L.etq={};L.cont={};L.nf={};L.srv={cot:!!(j.dados&&j.dados.cotacoes),rod:!!(j.dados&&j.dados.rodadas)};if(L.srv.cot){L.forn={};L.cot={};L.ped={}}if(L.srv.rod){L.rod={};L.resp={}}}
    for(const [col,rows] of Object.entries(j.dados||{}))for(const r of rows){if(pend.has(col+'|'+r.id))continue;aplica(col,r.id,r.x?null:r.d)}
    if(!desde)for(const o of fila)aplica(o.col,o.id,o.del?null:o.obj);
    L.t=j.t;podar();lsSave();S.online=true;
    if(!S.loaded){S.loaded=true;$('#banner').textContent='';setTimeout(talvezAviso,800);setTimeout(()=>{if(CONN&&Date.now()-lsGet('lapo-nf-busca',0)>3*36e5)cqNBuscar(true)},2500)}
    localDerive();setTimeout(()=>caChecar().catch(()=>{}),2000)}
  catch(e){S.online=false;if(!S.loaded)$('#banner').textContent='Sem conexão com a planilha agora. Confira a internet; o app tenta de novo sozinho.'}
  finally{buscando=false;setSync()}}
function setSync(){const n=fila.length;$('#sync').textContent=S.online===false?(n?`● sem internet · ${n} para enviar`:'● sem internet'):enviando||n?`● enviando ${n}…`:S.online?'● conectado':'';
  $('#modo').textContent=S.online===false?'Sem conexão no momento. O que for feito fica guardado neste aparelho e é enviado sozinho quando a internet voltar.':'Os dados ficam salvos na planilha Google da empresa, com cópia automática todo dia no Google Drive.'}
function chaveInvalida(){CONN=null;try{localStorage.removeItem(CON)}catch{}mostraConn('A chave da empresa foi trocada ou o link não vale mais. Conecte este aparelho de novo.')}
function mostraConn(msg){$('#conn').hidden=false;$('#connMsg').textContent=msg||''}
async function conectar(texto){
  const m=String(texto||'').match(/conectar=([A-Za-z0-9_-]+)/);
  if(!m){$('#connMsg').textContent='Este não é um QR de conexão do estoque.';return false}
  let c;try{c=JSON.parse(b64d(m[1]))}catch{$('#connMsg').textContent='Link de conexão inválido.';return false}
  if(!c||!/^https:\/\/script\.google(usercontent)?\.com\//.test(c.u)||!c.k){$('#connMsg').textContent='Link de conexão inválido.';return false}
  $('#connMsg').textContent='Conectando…';
  try{const prev=CONN;CONN={u:c.u,k:c.k};const j=await api({acao:'ping'});if(!j.ok){CONN=prev;$('#connMsg').textContent='A planilha recusou este link. Peça um QR de conexão novo.';return false}}
  catch{$('#connMsg').textContent='Não consegui falar com a planilha. Confira a internet e tente de novo.';return false}
  const mudou=lsGet(CON,null)?.u!==c.u;lsSet(CON,CONN);if(mudou){L={prod:{},etq:{},cont:{},nf:{},forn:{},cot:{},ped:{},cfg:null,t:0};lsSave()}
  $('#conn').hidden=true;toast('Aparelho conectado ao estoque da empresa.');iniciar();route();return true}
$('#connCam').addEventListener('click',()=>abrirCamera(t=>conectar(t)));
$('#connOk').addEventListener('click',()=>conectar($('#connLink').value));

/* código de barras Code 128 (B) para leitores 1D */
const C128='212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112'.split(' ');
function code128(t){const v=[104];for(const ch of String(t))v.push(Math.max(0,Math.min(94,ch.charCodeAt(0)-32)));let ck=104;for(let i=1;i<v.length;i++)ck+=v[i]*i;v.push(ck%103,106);return v.map(x=>C128[x]).join('').split('').map(Number)}
function barPlan(p){const ws=code128(p.code),mods=ws.reduce((a,b)=>a+b,0),dot=25.4/203;let mw=Math.floor(Math.min(.38,(p.w-2.5)/mods)/dot)*dot;if(mw<dot)mw=Math.min(.38,(p.w-2.5)/mods);const bw=mods*mw,x0=p.x+Math.max(0,(p.w-bw)/2)*0;const R=[];let x=x0,bar=true;for(const w of ws){if(bar)R.push([x,w*mw]);x+=w*mw;bar=!bar}return R}
/* ---------- layout da etiqueta (mm) ---------- */
const cv=document.createElement('canvas').getContext('2d');
const PT=0.3528;
const tw=(t,fs,b)=>{cv.font=(b?'bold ':'')+'100px Arial,Helvetica,sans-serif';return cv.measureText(t).width/100*fs*PT};
function fitLine(t,fs,b,w){let f=fs;while(f>4&&tw(t,f,b)>w)f-=.25;if(tw(t,f,b)<=w)return[t,f];let s=t;while(s.length>1&&tw(s+'…',f,b)>w)s=s.slice(0,-1);return[s+'…',f]}
// nome na etiqueta: até 3 linhas do mesmo tamanho, na altura de 2 linhas cheias, evitando separar "c/ Sal", "14,5 kg" ou "(tira c/ 50 un)"
function quebraNome(nome,fs,w){const a=quebraEm(nome,fs,w,true),b=quebraEm(nome,fs,w,false);return a.fs>=b.fs*.95?a:b}
function quebraEm(nome,fs,w,junta){
  const gr=[];for(const p of nome.split(/\s+/)){const u=gr[gr.length-1];
    if(u&&(/(^|\s)\(?(C\/|S\/|P\/)$/.test(u)||(junta&&(/(^|\s)(DE|DA|DO|EM|E|A|COM|SEM|PARA)$/.test(u)||/^\([^)]*$/.test(u)))||(/\d$/.test(u)&&/^(KG|G|L|ML|CM|M|UN|X)\)?$/.test(p))))gr[gr.length-1]+=' '+p;else gr.push(p)}
  const cabe=ls=>Math.min(fs,ls.length>1?2*fs/ls.length:fs,...ls.map(l=>fs*w/tw(l,fs,1)));
  const sobra=ls=>{const t=ls.map(l=>tw(l,fs,1));return Math.max(...t)-Math.min(...t)};
  const J=(a,b)=>gr.slice(a,b).join(' '),n=gr.length;let r={ls:[J(0,n)],fs:cabe([J(0,n)])};if(r.fs>=fs)return r;
  const testa=(ls,ganho)=>{const f=cabe(ls);if(f>r.fs*ganho||(ls.length===r.ls.length&&(f>r.fs+.01||(f>r.fs-.01&&sobra(ls)<sobra(r.ls)))))r={ls,fs:f}};
  for(let i=1;i<n;i++)testa([J(0,i),J(i,n)],1);
  for(let i=1;i<n;i++)for(let k=i+1;k<n;k++)testa([J(0,i),J(i,k),J(k,n)],1.15);
  return r}
function layout(e,cfg){
  const W=+cfg.w||60,H=+cfg.h||60,m=W<45?1.6:2.4,full=W-2*m,P=[],qrOn=cfg.qr!==false,alta=H/W>=1.2;
  const B=[];
  B.push({k:'title',t:(e.nome||'Produto').toUpperCase(),fs:11});
  B.push({k:'row',l:consN(e.cons).toUpperCase(),v:e.qtd!=null&&e.qtd!==''?fnum(e.qtd)+' '+(e.un||''):'',fs:6.2,lb:1,vb:1});
  B.push({k:'hl'});
  if(e.vo)B.push({k:'row',l:'VAL. ORIGINAL:',v:fd(parseLocal(e.vo+'T00:00')).replace(/\/(\d\d)$/,'/20$1'),fs:6.2,lb:1});
  B.push({k:'row',l:e.origem==='recebimento'?'RECEBIDO EM:':'MANIPULAÇÃO:',v:e.man?fdtL(e.man):'--',fs:6.2,lb:1});
  if(e.val||!semValRec(e))B.push(alta?{k:'big',l:'VALIDADE:',v:e.val?fdtL(e.val):'--',fs:7.4}:{k:'row',l:'VALIDADE:',v:e.val?fdtL(e.val):'--',fs:7.4,lb:1,vb:1});
  if(e.forn)B.push({k:'row',l:'MARCA / FORN.:',v:e.forn,fs:6.2,lb:1});
  if(e.sif)B.push({k:'row',l:'SIF:',v:e.sif,fs:6.2,lb:1});
  if(e.lote)B.push({k:'row',l:'LOTE:',v:e.lote,fs:6.2,lb:1});
  if(e.obs)B.push({k:'text',t:e.obs,fs:5.6,b:0});
  B.push({k:'hl'});
  const F=[];
  if(e.resp)F.push({t:'RESP.: '+nomeCurto(e.resp),fs:6.2,b:1});
  if(cfg.nome)F.push({t:cfg.nome.toUpperCase(),fs:5.2,b:1});
  if(cfg.cnpj)F.push({t:'CNPJ: '+cfg.cnpj,fs:5,b:0});
  for(const s of String(cfg.end||'').split(/\s*\|\s*|\n/).filter(Boolean))F.push({t:s.toUpperCase(),fs:5,b:0});
  if(cfg.fone)F.push({t:'FONE: '+cfg.fone,fs:5,b:0});
  const BH=e.cod?6.2:0;if(BH)F.push({bar:1});
  F.push({t:'#'+(e.cod||''),fs:7.2,b:1,code:1});
  const LH=1.3,hlH=1.6;
  const hOf=b=>b.k==='hl'?hlH:b.k==='title'?b.fs*PT*LH*2:b.k==='big'?b.fs*PT*LH*1.7:b.fs*PT*LH;
  const need=B.reduce((s,b)=>s+(b.k==='hl'?0:hOf(b)),0)+F.reduce((s,f)=>s+(f.bar?0:f.fs*PT*LH),0);
  const fixed=B.filter(b=>b.k==='hl').length*hlH+1+BH;
  const k=Math.min(1.35,Math.max(.45,(H-2*m-fixed)/need));
  // etiqueta alta (ex.: 60 × 75): o rodapé fica no tamanho normal e o espaço que sobra aumenta o nome, a validade e as linhas de cima
  const needB=B.reduce((s,b)=>s+(b.k==='hl'?0:hOf(b)),0),needF=need-needB;
  const kB=alta?Math.min(1.9,Math.max(k,(H-2*m-fixed-needF*k)/needB)):k;
  B.forEach(b=>{if(b.fs)b.fs*=kB});F.forEach(f=>{if(f.fs)f.fs*=k});
  let y=m;
  for(const b of B){
    if(b.k==='title'){const{ls,fs}=quebraNome(b.t,b.fs,full),alto=b.fs*PT*1.18*(ls.length>1?2:1);
      ls.forEach((l,i)=>{const[t,f]=fitLine(l,fs,1,full);P.push({t:'text',x:m,y:y+i*fs*PT*1.18+f*PT*.92,fs:f,b:1,s:t})});y+=alto;
      if(ls.length===1)y+=b.fs*PT*.25;y+=b.fs*PT*.15;continue}
    if(b.k==='hl'){y+=hlH*.35;P.push({t:'hl',x:m,w:full,y});y+=hlH*.65;continue}
    if(b.k==='big'){const lf=b.fs*.7;P.push({t:'text',x:m,y:y+lf*PT*.95,fs:lf,b:1,s:b.l});y+=lf*PT*LH;const[t,f]=fitLine(b.v,b.fs,1,full);P.push({t:'text',x:m,y:y+f*PT*.95,fs:f,b:1,s:t});y+=b.fs*PT*LH;continue}
    if(b.k==='text'){const[t,f]=fitLine(b.t,b.fs,0,full);P.push({t:'text',x:m,y:y+f*PT*.95,fs:f,b:0,s:t});y+=b.fs*PT*LH;continue}
    const lw=tw(b.l,b.fs,b.lb);let vfs=b.fs,v=b.v;
    if(v){const r=fitLine(v,b.fs,b.vb,Math.max(4,full-lw-1.5));v=r[0];vfs=r[1]}
    P.push({t:'text',x:m,y:y+b.fs*PT*.95,fs:b.fs,b:b.lb,s:b.l});
    if(v)P.push({t:'text',x:W-m,y:y+b.fs*PT*.95,fs:vfs,b:b.vb,s:v,a:'r'});
    y+=b.fs*PT*LH;
  }
  const fh=F.reduce((s,f)=>s+(f.bar?BH:f.fs*PT*LH),0);
  let fy=Math.max(y,H-m-fh);
  const qs=qrOn&&e.cod?Math.min(W*.3,Math.max(0,H-m-fy-.3),fh):0;
  const colW=full-(qs>5?qs+1.5:0);
  for(const f of F){if(f.bar){P.push({t:'bar',x:m,y:fy+.4,w:colW,h:BH-.9,code:e.cod});fy+=BH;continue}const[t,ff]=fitLine(f.t,f.fs,f.b,colW);P.push({t:'text',x:m,y:fy+f.fs*PT*.95,fs:ff,b:f.b,s:t});fy+=f.fs*PT*LH}
  if(qs>5)P.push({t:'qr',x:W-m-qs,y:H-m-qs,s:qs,code:e.cod});
  return{W,H,P};
}
function qrMat(code){const q=qrcode(0,'M');q.addData(APPURL+'#'+code);q.make();const n=q.getModuleCount(),M=[];for(let r=0;r<n;r++)for(let c=0;c<n;c++)if(q.isDark(r,c))M.push([r,c]);return{n,M}}
function toSVG(Lo){
  let o=`<svg viewBox="0 0 ${Lo.W} ${Lo.H}" xmlns="http://www.w3.org/2000/svg" font-family="Arial,Helvetica,sans-serif" role="img" aria-label="Prévia da etiqueta" style="white-space:pre"><rect width="${Lo.W}" height="${Lo.H}" fill="#fff"/>`;
  for(const p of Lo.P){
    if(p.t==='hl')o+=`<line x1="${p.x}" x2="${p.x+p.w}" y1="${p.y}" y2="${p.y}" stroke="#000" stroke-width="0.25"/>`;
    else if(p.t==='text')o+=`<text x="${p.x}" y="${p.y}" font-size="${p.fs*PT}" font-weight="${p.b?700:400}" fill="#000" text-anchor="${p.a==='c'?'middle':p.a==='r'?'end':'start'}">${esc(p.s)}</text>`;
    else if(p.t==='bar')o+=`<path fill="#000" d="${barPlan(p).map(([x,w])=>`M${x.toFixed(3)} ${p.y.toFixed(3)}h${w.toFixed(3)}v${p.h.toFixed(3)}h-${w.toFixed(3)}z`).join('')}"/>`;
    else if(p.t==='qr'&&window.qrcode){const{n,M}=qrMat(p.code),c=p.s/n;o+=`<path fill="#000" d="${M.map(([r,cc])=>`M${(p.x+cc*c).toFixed(3)} ${(p.y+r*c).toFixed(3)}h${c.toFixed(3)}v${c.toFixed(3)}h-${c.toFixed(3)}z`).join('')}"/>`}
  }
  return o+'</svg>';
}
function drawPDF(doc,Lo,ox,oy){
  for(const p of Lo.P){
    if(p.t==='hl'){doc.setDrawColor(0);doc.setLineWidth(.25);doc.line(ox+p.x,oy+p.y,ox+p.x+p.w,oy+p.y)}
    else if(p.t==='text'){doc.setFont('helvetica',p.b?'bold':'normal');doc.setFontSize(p.fs);doc.setTextColor(0,0,0);doc.text(p.s,ox+p.x,oy+p.y,{align:p.a==='c'?'center':p.a==='r'?'right':'left'})}
    else if(p.t==='bar'){doc.setFillColor(0,0,0);for(const[x,w]of barPlan(p))doc.rect(ox+x,oy+p.y,w,p.h,'F')}
    else if(p.t==='qr'){const{n,M}=qrMat(p.code),c=p.s/n;doc.setFillColor(0,0,0);for(const[r,cc]of M)doc.rect(ox+p.x+cc*c,oy+p.y+r*c,c+.01,c+.01,'F')}
  }
}
async function salvarArquivo(nome,blob){
  const celular=matchMedia('(pointer:coarse)').matches;
  if(celular&&navigator.canShare&&/pdf/.test(blob.type)){try{const f=new File([blob],nome,{type:blob.type});if(navigator.canShare({files:[f]})){await navigator.share({files:[f],title:nome});return}}catch(err){if(err&&err.name==='AbortError')return}}
  const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=nome;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000)}
async function baixarPDF(list){
  if(!window.jspdf||!window.qrcode){toast('Biblioteca de PDF ainda carregando, tente de novo.');return}
  const cfg=S.cfg,W=+cfg.w,H=+cfg.h;const{jsPDF}=window.jspdf;let doc;
  if(cfg.folha==='a4'){doc=new jsPDF({unit:'mm',format:'a4'});const g=4,cols=Math.max(1,Math.floor((210-14+g)/(W+g))),rows=Math.max(1,Math.floor((297-14+g)/(H+g)));
    list.forEach((e,i)=>{const k=i%(cols*rows);if(i&&!k)doc.addPage();const x=7+(k%cols)*(W+g),y=7+Math.floor(k/cols)*(H+g);doc.setDrawColor(200);doc.rect(x,y,W,H);drawPDF(doc,layout(e,cfg),x,y)})}
  else{doc=new jsPDF({unit:'mm',format:[W,H],orientation:W>H?'landscape':'portrait'});list.forEach((e,i)=>{if(i)doc.addPage([W,H],W>H?'landscape':'portrait');drawPDF(doc,layout(e,cfg),0,0)})}
  const blob=doc.output('blob');const nome='etiquetas-'+(list[0].nome||'').toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,30)+'-'+fd(Date.now()).replace(/\//g,'')+'.pdf';
  try{await salvarArquivo(nome,blob);toast('PDF pronto: abra e imprima em tamanho real.')}catch{toast('Não foi possível baixar o PDF.')}
}
function baixaCSV(nome,rows){const t='﻿'+rows.map(r=>r.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(';')).join('\r\n');salvarArquivo(nome,new Blob([t],{type:'text/csv;charset=utf-8'}))}

/* nome na etiqueta: se for longo, primeiro + último sobrenome */
const nomeCurto=n=>{n=String(n||'').trim().toUpperCase().replace(/\s+/g,' ');if(n.length<=20)return n;const w=n.split(' ').filter(x=>!/^(DE|DA|DO|DOS|DAS|E)$/.test(x));return w.length>1?w[0]+' '+w[w.length-1]:n};
/* ---------- equipe: quem está usando ---------- */
const equipe=()=>Array.isArray(S.cfg.equipe)?S.cfg.equipe.filter(p=>p&&p.n):String(S.cfg.resp||'').split(',').map(s=>s.trim()).filter(Boolean).map(n=>({n,pin:''}));
const ICOS=['','👩‍🍳','👨‍🍳','🍝','🍕','🥩','🐟','🥗','🧀','🍰','🍞','🥖','🌶️','🍅','🧄','🫒','🍋','🍓','🌻','🌷','⭐','❤️','🦋','🐝','🐱','🐶','🦊','🐼','⚽','🎵'];
const CORES=['#c4161c','#1f6fb2','#2e8b57','#8e44ad','#d35400','#00838f','#6d4c41','#ad1457','#3949ab','#558b2f','#b8860b','#455a64'];
const corDe=n=>{const i=equipe().findIndex(x=>x.n===n);if(i>=0)return CORES[i%CORES.length];let h=0;for(const c of String(n))h=(h*31+c.charCodeAt(0))%CORES.length;return CORES[h]};
const iniciais=n=>{const w=String(n||'').trim().split(/\s+/).filter(x=>!/^(de|da|do|dos|das|e)$/i.test(x));return((w[0]||'?')[0]+(w.length>1?w[w.length-1][0]:'')).toUpperCase()};
const avatar=(p,cls='')=>p&&p.ico?`<span class="av emo ${cls}" aria-hidden="true">${p.ico}</span>`:`<span class="av ${cls}" style="background:${corDe(p&&p.n)}" aria-hidden="true">${esc(iniciais(p&&p.n))}</span>`;
const pessoa=n=>equipe().find(x=>x.n===n)||{n};
let USER=lsGet('lapo-user',null)??(()=>{try{return localStorage.getItem('lapo-resp')||''}catch{return''}})();
function setUser(n){USER=n||'';lsSet('lapo-user',USER);marcaAtivo();$('#quem').innerHTML=USER?avatar(pessoa(USER),'mini')+' '+esc(nomeCurto(USER)):'Quem está usando?';$('#eResp').value=USER;const c=$('#cResp');if(c)c.value=USER;aplicaPerfil()}
/* equipe x gestor: a equipe vê só Etiquetar, Dar baixa e Contagem */
const GVIEWS=['estoque','cotacoes','produtos','ajustes'];
const ehGestor=()=>!equipe().some(p=>p.g)||!!pessoa(USER).g;
function aplicaPerfil(){const g=ehGestor();document.body.classList.toggle('equipe',!g);if(!g&&GVIEWS.includes(location.hash.slice(1)))location.hash='etiquetar'}
const marcaAtivo=()=>lsSet('lapo-ativo',Date.now());
let ultMarca=0;addEventListener('pointerdown',()=>{if(Date.now()-ultMarca>60000){ultMarca=Date.now();marcaAtivo()}},{passive:true});
function escolherPessoa(){
  const eq=equipe(),d=$('#qDlg');$('#qPin').hidden=true;$('#qLista').hidden=false;
  $('#qLista').innerHTML=eq.length?eq.map((p,i)=>`<button type="button" data-p="${i}" class="${p.n===USER?'on':''}">${avatar(p)}<span>${esc(p.n)}</span></button>`).join(''):'<p class="note" style="grid-column:1/-1">Ninguém cadastrado ainda. Cadastre a equipe em Ajustes &gt; Equipe.</p>';
  if(!d.open)d.showModal()}
$('#quem').addEventListener('click',escolherPessoa);
$('#qFecha').addEventListener('click',()=>$('#qDlg').close());
$('#qLista').addEventListener('click',ev=>{const b=ev.target.closest('button[data-p]');if(!b)return;const p=equipe()[+b.dataset.p];if(!p)return;
  if(p.pin){$('#qLista').hidden=true;$('#qPin').hidden=false;$('#qPinL').textContent='PIN de '+p.n;$('#qPinIn').value='';$('#qPin').dataset.n=p.n;$('#qPinIn').focus();return}
  setUser(p.n);$('#qDlg').close();toast('Olá, '+p.n+'!')});
const confPin=()=>{const n=$('#qPin').dataset.n,p=equipe().find(x=>x.n===n);if(p&&String(p.pin)===$('#qPinIn').value.trim()){setUser(n);$('#qDlg').close();toast('Olá, '+n+'!')}else{toast('PIN não confere.');$('#qPinIn').value='';$('#qPinIn').focus()}};
$('#qPinOk').addEventListener('click',confPin);$('#qPinIn').addEventListener('keydown',ev=>{if(ev.key==='Enter'){ev.preventDefault();confPin()}});
$('#qPinVolta').addEventListener('click',escolherPessoa);

/* ---------- leitor USB (funciona como teclado): capta a leitura em qualquer tela ---------- */
const LEITOR={b:'',t0:0,tl:0,alvo:null,v0:''};
const campoLeitor=el=>el&&el.matches&&el.matches('#scan,#rdCod,#trQ,[data-leitor]');
const editavel=el=>el&&(el.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
document.addEventListener('keydown',ev=>{
  if(ev.ctrlKey||ev.altKey||ev.metaKey)return;const agora=performance.now(),el=document.activeElement;
  if(ev.key==='Enter'){const b=LEITOR.b,rap=b.length>=6&&(LEITOR.tl-LEITOR.t0)/(b.length-1||1)<45&&agora-LEITOR.tl<120;LEITOR.b='';
    if(!rap||campoLeitor(el))return;
    const dig=b.replace(/\D/g,''),cod=codeOf(b),ehNF=/\d{44}/.test(dig),ehLP=/^LP[A-Z0-9]{6}$/.test(cod);if(!ehNF&&!ehLP)return;
    ev.preventDefault();ev.stopPropagation();
    if(editavel(el)&&LEITOR.alvo===el&&typeof el.value==='string'&&el.value.endsWith(b))el.value=el.value.slice(0,-b.length);
    usarLeitura(b,ehNF?'nf':'lp');return}
  if(ev.key.length!==1){return}
  if(!LEITOR.b||agora-LEITOR.tl>80){LEITOR.b='';LEITOR.t0=agora;LEITOR.alvo=el}
  LEITOR.b+=ev.key;LEITOR.tl=agora},true);
function usarLeitura(t,tipo){
  if(tipo==='nf'){for(const d of document.querySelectorAll('dialog[open]'))if(d.id!=='nfDlg')d.close();nfAbrirDlg();nfPorChave(t);return}
  const cod=codeOf(t);
  if($('#rdW')&&!$('#rdW').hidden&&location.hash==='#etiquetar'&&$('#rdW').offsetParent){$('#rdCod').value=cod;$('#rdCod').dispatchEvent(new Event('input'));$('#rdQ').focus();return}
  for(const d of document.querySelectorAll('dialog[open]'))d.close();
  abrirCodigo(cod)}
/* ---------- aviso de vencimentos na tela ---------- */
const diaKey=(d=new Date())=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
function vencLista(){const a=new Date();a.setHours(0,0,0,0);const h0=a.getTime(),h1=h0+864e5,h2=h1+864e5,agora=Date.now();const g={venc:[],hoje:[],amanha:[]};
  for(const e of Object.values(S.etq||{})){if(!e.val)continue;const v=+e.val;if(v<agora)g.venc.push(e);else if(v<h1)g.hoje.push(e);else if(v<h2)g.amanha.push(e)}
  for(const k in g)g[k].sort((x,y)=>x.val-y.val);return g}
function talvezAviso(){if(!S.loaded||!CONN)return;const d=$('#avDlg');if(d.open||$('#qDlg').open||document.querySelector('dialog[open]'))return;if(lsGet('lapo-aviso','')===diaKey()||Date.now()-(S.avAdiado||0)<20*60000)return;
  const g=vencLista(),n=g.venc.length+g.hoje.length+g.amanha.length;if(!n)return;
  const bl=(t,c,arr)=>arr.length?`<h4 class="av-${c}">${t} (${arr.length})</h4><ul>`+arr.slice(0,40).map(e=>`<li><b>${esc(e.nome)}</b><span>${esc(consN(e.cons))} · ${e.rest!=null?fnum(e.rest):fnum(e.qtd)} ${esc(e.un||'')} · ${fdt(e.val)} · ${esc(e.cod||e.id)}</span></li>`).join('')+(arr.length>40?`<li>… e mais ${arr.length-40}</li>`:'')+'</ul>':'';
  $('#avL').innerHTML=bl('Vencidos','v',g.venc)+bl('Vencem hoje','h',g.hoje)+bl('Vencem amanhã','a',g.amanha);
  $('#avQuem').textContent=USER?'Confirmando como '+nomeCurto(USER):'';d.showModal()}
$('#avOk').addEventListener('click',async()=>{if(!USER){$('#avDlg').close();escolherPessoa();S.avPend=true;return}
  const g=vencLista(),dia=diaKey();lsSet('lapo-aviso',dia);$('#avDlg').close();
  await put('config','aviso-'+dia+'-'+uid(),{tipo:'aviso',dia,por:USER,em:Date.now(),venc:g.venc.length,hoje:g.hoje.length,amanha:g.amanha.length});toast('Obrigado, '+nomeCurto(USER)+'! Use primeiro o que vence antes.')});
$('#avVer').addEventListener('click',()=>{$('#avDlg').close();location.hash='#validades';S.avAdiado=Date.now()});
$('#qDlg').addEventListener('close',()=>{if(S.avPend&&USER){S.avPend=false;setTimeout(talvezAviso,300)}else setTimeout(talvezAviso,300)});
function talvezPerguntar(){if(!CONN||!S.loaded||!equipe().length)return;const parado=Date.now()-(lsGet('lapo-ativo',0)||0)>30*60000;if(!USER||(S.cfg.perguntar!==false&&parado))escolherPessoa();marcaAtivo()}
document.addEventListener('visibilitychange',()=>{if(!document.hidden){talvezPerguntar();setTimeout(talvezAviso,800);busca();envia()}});

/* ---------- câmera ao vivo ---------- */
let camStream=null,camCb=null,fotoCb=null,det=null;
try{if('BarcodeDetector' in window)det=new BarcodeDetector({formats:['qr_code']})}catch{det=null}
let det128=null;try{if('BarcodeDetector' in window)det128=new BarcodeDetector({formats:['code_128','itf','qr_code']})}catch{det128=null}
function pararCam(){if(camStream){camStream.getTracks().forEach(t=>t.stop());camStream=null}}
function fecharCamera(){pararCam();const d=$('#camDlg');if(d.open)d.close()}
let camDet=null;
async function abrirCamera(cb,modo){
  camCb=cb;camDet=modo==='nf'?det128:det;const d=$('#camDlg');$('#camMsg').textContent=modo==='nf'?(det128?'Aponte para o código de barras da DANFE (a folha que vem com a mercadoria).':'Este aparelho não lê código de barras pela câmera. Feche e digite a chave ou escolha a nota na lista.'):'Aponte para o QR code.';if(!d.open)d.showModal();
  if(!navigator.mediaDevices?.getUserMedia){$('#camMsg').textContent='Este navegador não abre a câmera ao vivo. Use "Tirar foto em vez disso".';return}
  try{camStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280}},audio:false});
    if(!d.open){pararCam();return}
    const v=$('#camV');v.srcObject=camStream;await v.play();loopCam()}
  catch(e){$('#camMsg').textContent='Não consegui abrir a câmera. Libere o acesso à câmera para este site, ou use "Tirar foto em vez disso".'}}
async function loopCam(){
  const v=$('#camV'),c=document.createElement('canvas'),x=c.getContext('2d',{willReadFrequently:true});
  while(camStream){let txt=null;
    try{if(v.readyState>=2&&v.videoWidth){if(camDet){const r=await camDet.detect(v);if(r&&r[0])txt=r[0].rawValue}
      else if(window.jsQR){const w=Math.min(720,v.videoWidth),h=Math.round(v.videoHeight*w/v.videoWidth);c.width=w;c.height=h;x.drawImage(v,0,0,w,h);const r=jsQR(x.getImageData(0,0,w,h).data,w,h,{inversionAttempts:'dontInvert'});if(r&&r.data)txt=r.data}}}catch{}
    if(txt){try{navigator.vibrate&&navigator.vibrate(80)}catch{}const cb=camCb;fecharCamera();cb&&cb(txt);return}
    await new Promise(r=>setTimeout(r,160))}}
$('#camDlg').addEventListener('close',pararCam);
$('#camFecha').addEventListener('click',fecharCamera);
$('#camFoto').addEventListener('click',()=>{fotoCb=camCb;fecharCamera();const i=$('#camIn');i.value='';i.click()});
document.addEventListener('click',ev=>{const b=ev.target.closest('button[data-cam]');if(!b)return;const id=b.dataset.cam;abrirCamera(t=>{const inp=$('#'+id);if(!inp)return;inp.value=codeOf(t);inp.form.requestSubmit()})});
async function lerQR(file){
  if(!window.jsQR)throw new Error('leitor ainda carregando');
  const url=URL.createObjectURL(file);try{const img=await new Promise((ok,no)=>{const im=new Image();im.onload=()=>ok(im);im.onerror=()=>no(new Error('imagem inválida'));im.src=url});
  for(const max of[1000,1600,700]){const k=Math.min(1,max/Math.max(img.naturalWidth,img.naturalHeight));const w=Math.round(img.naturalWidth*k),h=Math.round(img.naturalHeight*k);const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(img,0,0,w,h);const r=jsQR(x.getImageData(0,0,w,h).data,w,h,{inversionAttempts:'attemptBoth'});if(r&&r.data)return r.data}
  return null}finally{URL.revokeObjectURL(url)}}
$('#camIn').addEventListener('change',async()=>{const f=$('#camIn').files[0];if(!f||!fotoCb)return;toast('Lendo o QR code…');
  try{const t=await lerQR(f);if(!t){toast('Não achei o QR code na foto. Tente mais perto e com luz.');return}const cb=fotoCb;fotoCb=null;cb(t)}catch(err){toast('Não consegui ler a foto: '+(err&&err.message||'erro'))}});

/* ---------- tela Etiquetar ---------- */
const GICO={'Pré Preparo':'👩‍🍳','Material de Limpeza':'🧽','Produtos de limpeza':'🧽','Grãos':'🌾','Carne de Gado':'🥩','Carnes bovinas':'🥩','Carne de Porco':'🥓','Carnes suínas':'🥓','Suínos':'🥓','Carne de Frango':'🍗','Carnes de frango':'🍗','Frango':'🍗','Carne de Peixe':'🐟','Carnes de peixe':'🐟','Peixes e frutos do mar':'🐟','Laticínios':'🧀','Hortifrúti':'🥬','Legumes pré-cozidos':'🥦','Legumes congelados':'🥦','Conservas':'🥫','Insumos':'🌾','Insumos secos':'🌾','Mercearia e secos':'🌾','Temperos':'🧂','Sementes e castanhas':'🌰','Embalagens':'📦','Molhos':'🍅','Massas':'🍝','Massas recheadas e lasanhas':'🍝','Recheios':'🥟','Cremes, caldas e coberturas':'🍮','Bolos e cucas':'🍰','Sobremesas e doces':'🍨','Salgados e biscoitos':'🥐','Pães':'🍞','Pizzas':'🍕','Sopas e caldos':'🍲','Marmitas':'🍱','Papinhas':'🥣','Pratos e acompanhamentos':'🍛'};
const thumb=(p,cls='')=>p&&p.mini?`<img class="th ${cls}" src="${esc(p.mini)}" alt="">`:`<span class="th ${cls}" aria-hidden="true">${(p&&p.grupo===G_PRE&&GICO[p.sub])||GICO[p&&p.grupo]||'🍽️'}</span>`;
const prodList=()=>Object.values(S.prod).sort((a,b)=>a.nome.localeCompare(b.nome,'pt'));
function valPara(p,cons,man){if(!p||!p.val)return null;const v=num(p.val[cons]);if(v==null)return null;return man+(cons==='quente'?v*36e5:v*864e5)}
// Os prazos do cadastro valem só para o que é aberto ou manipulado na empresa. No recebimento, o produto chega
// fechado e usa a data da embalagem, a não ser que a pessoa marque "Aberto ou manipulado aqui".
const fechado=()=>S.ori==='recebimento'&&!S.aberto;
const valForm=(p,cons,man)=>fechado()?null:valPara(p,cons,man);
const semValForm=p=>fechado()?semValRec(p):semValOk(p);
function abUpd(){const p=S.prod[$('#eProd').value];$('#eAbW').hidden=!(S.ori==='recebimento'&&valPara(p,S.cons,1));if($('#eAbW').hidden)S.aberto=false;
  for(const b of document.querySelectorAll('#eAb button'))b.classList.toggle('on',(b.dataset.ab==='1')===!!S.aberto);$('#eManL').textContent=fechado()?'Recebido em':'Manipulação'}
$('#eAb').addEventListener('click',ev=>{const b=ev.target.closest('button');if(!b)return;S.aberto=b.dataset.ab==='1';recalc()});
function formEtq(){const p=S.prod[$('#eProd').value];return{nome:p?p.nome:'',pid:p?p.id:'',cons:S.cons,qtd:num($('#eQtd').value),un:$('#eUn').value,man:parseLocal($('#eMan').value),val:parseLocal($('#eVal').value),lote:$('#eLote').value.trim(),resp:$('#eResp').value.trim(),forn:$('#eForn').value.trim(),sif:$('#eSif').value.trim(),vo:$('#eVo').value,obs:$('#eObs').value.trim(),origem:fechado()?'recebimento':'producao',nf:$('#eNf').value.trim(),grupo:p?(p.grupo||''):'',por:USER}}
function pesos(){return $('#ePesW').hidden?[]:$('#ePes').value.split(/;|\s+e\s+|\n/).map(x=>num(x.trim())).filter(x=>x>0)}
function pesUpd(){const p=S.prod[$('#eProd').value];$('#ePesW').hidden=!(S.ori==='recebimento'&&p&&!p.cx&&['kg','g','L'].includes($('#eUn').value));const ps=pesos();if(ps.length){$('#eCop').value=ps.length;$('#eQtd').value=fnum(Math.round(ps.reduce((a,b)=>a+b,0)/ps.length*1000)/1000)}}
function recalc(){abUpd();frescoMan();S.valEd=false;const p=S.prod[$('#eProd').value];pesUpd();$('#eFoto').innerHTML=p?thumb(p):'';const man=parseLocal($('#eMan').value)||Date.now();const v=valForm(p,S.cons,man);if(v)$('#eVal').value=dtLocal(v);else $('#eVal').value=S.fvMs?dtLocal(S.fvMs):'';fvUpd();ficUpd();rdUpd();prev()}
function balAviso(qs,un){const c=S.cfg||{};const kg=qs.map(q=>conv(q,un,'kg')).filter((q,i)=>BASEU[un]&&BASEU[un][0]==='kg');if(!kg.length)return'';const av=[];
  if(c.balMin>0&&kg.some(q=>q<c.balMin-1e-9))av.push(`Abaixo de ${fnum(c.balMin)} kg: a ${c.balanca||'balança'} não pesa com precisão, use uma balança menor.`);
  if(c.balE>0&&kg.some(q=>q>=(c.balMin||0)&&Math.abs(q/c.balE-Math.round(q/c.balE))>1e-6))av.push(`A balança marca de ${fnum(c.balE)} em ${fnum(c.balE)} kg; confira o peso.`);return av.join(' ')}
function prev(){const e={...formEtq(),cod:'LP7K2QM9'};if(!e.nome)e.nome='Escolha um produto';$('#prev').innerHTML=toSVG(layout(e,S.cfg));const p=S.prod[$('#eProd').value];
  $('#prevInfo').textContent=`Etiqueta ${S.cfg.w} × ${S.cfg.h} mm`+(p&&!fechado()&&!semValOk(p)&&!valPara(p,S.cons,1)?' · este produto não tem prazo cadastrado para '+consN(S.cons).toLowerCase()+', preencha a validade':'');const qs=pesos().length?pesos():(num($('#eQtd').value)>0?[num($('#eQtd').value)]:[]);const ba=balAviso(qs,$('#eUn').value);if(ba)$('#prevInfo').textContent+=' · ⚠ '+ba;
  const f=formEtq();$('#eLocal').hidden=!p;if(p)$('#eLocal').innerHTML='Guardar em: <b>'+esc(locN(localDe(p,S.cons)))+'</b>';$('#eResumo').innerHTML=!p?'':f.val?`Validade <b>${esc(fdt(f.val))}</b> · lote ${esc(f.lote||'-')}${f.resp?' · '+esc(f.resp):''}`:semValForm(p)?`Sem validade (opcional para este produto) · lote ${esc(f.lote||'-')}${f.resp?' · '+esc(f.resp):''}`:fechado()?'<b style="color:var(--red)">⚠ Falta a data da embalagem.</b>':'<b style="color:var(--red)">⚠ Sem validade para esta conservação: abra "Mais opções" e preencha.</b>'}
/* manipulação e lote acompanham a hora atual, a não ser que alguém mude à mão */
S.manEd=false;
function frescoMan(){if(S.manEd)return;const now=Date.now();$('#eMan').value=dtLocal(now);if(!S.loteEd)$('#eLote').value=fd(now).replace(/\//g,'')}

/* ---------- escolha do produto por setor ---------- */
const SETORES=[
  ['gado','🐄','Carne de gado',['Carne de Gado','Carnes bovinas']],['frango','🐔','Carne de frango',['Carne de Frango','Carnes de frango','Frango']],['porco','🐷','Carne de porco',['Carne de Porco','Carnes suínas','Suínos']],
  ['peixe','🐟','Carne de peixe',['Carne de Peixe','Carnes de peixe','Peixes e frutos do mar']],['lat','🧀','Laticínios',['Laticínios']],['hort','🥬','Hortifrúti',['Hortifrúti','Legumes pré-cozidos','Legumes congelados']],
  ['temp','🧂','Temperos',['Temperos']],['graos','🌾','Grãos',['Grãos']],['ins','🛒','Insumos',['Insumos','Insumos secos','Mercearia e secos','Conservas','Sementes e castanhas']],['emb','📦','Embalagens',['Embalagens']],['limp','🧽','Limpeza',[G_LIMP,G_LIMP0]],
  ['precheio','🥟','Recheios',['Recheios']],['pcob','🍮','Coberturas',['Cremes, caldas e coberturas']],['pmolho','🍅','Molhos',['Molhos']],
  ['pmassa','🍝','Massas',['Massas','Massas recheadas e lasanhas']],['pprato','🍲','Pratos',['Pratos e acompanhamentos','Sopas e caldos','Marmitas']],
  ['pdoce','🍰','Doces',['Sobremesas e doces','Bolos e cucas']],['psalg','🥐','Salgados',['Salgados e biscoitos']],['ppre','👩‍🍳','Pré Preparo',[G_PRE]]];
const SCOR={top:'#b8860b',gado:'#a1281e',frango:'#d08a00',porco:'#c2557a',peixe:'#1f6fb2',lat:'#3d7cc9',hort:'#2e8b57',temp:'#7a8f1f',ins:'#8d6e3f',graos:'#b07d2b',emb:'#5f6b75',limp:'#2e8b57',precheio:'#b5651d',pcob:'#8e44ad',pmolho:'#c4161c',pmassa:'#d35400',pprato:'#00838f',pdoce:'#ad1457',psalg:'#9a7b00',ppre:'#6d4c41',out:'#666'};
const GSET={};for(const s of SETORES)if(s[3])for(const g of s[3])GSET[g]=s[0];
// no grupo Pré Preparo, o subgrupo (Molhos, Massas…) é que diz o botão
const setorDe=p=>(p.grupo===G_PRE&&GSET[p.sub])||GSET[p.grupo]||'out';
const noModo=p=>S.ori==='recebimento'?p.tipo==='Insumo'||!p.tipo:p.tipo&&p.tipo!=='Insumo';
const semAc=t=>String(t||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
function maisUsados(){const lim=Date.now()-30*864e5,n={};for(const e of S.all||[])if(e.pid&&(e.man||e.mov||0)>lim)n[e.pid]=(n[e.pid]||0)+1;
  return Object.entries(n).sort((a,b)=>b[1]-a[1]).map(([id])=>S.prod[id]).filter(p=>p&&noModo(p)).slice(0,12)}
function pkItens(){const q=semAc($('#pkQ').value.trim());const todos=prodList();
  if(q){const ws=q.split(/\s+/);return todos.filter(p=>{const t=semAc(p.nome+' '+(p.nomeCompra||'')+' '+(p.grupo||'')+' '+(p.sub||''));return ws.every(w=>t.includes(w))}).sort((a,b)=>(noModo(b)-noModo(a))).slice(0,60)}
  const k=S.pkSet||'',ps=todos.filter(noModo);

  return ps.filter(p=>setorDe(p)===k)}
function renderPk(){const sel=S.prod[$('#eProd').value],ab=!sel||S.pkAberto;
  $('#pkEsc').hidden=ab;$('#pkW').hidden=!ab;
  if(sel)$('#pkEsc').innerHTML=`${thumb(sel)}<b>${esc(sel.nome)}</b><button type="button" class="sm" id="pkTroca">Trocar</button>`;
  if(!ab)return;const ps=prodList().filter(noModo),cont={top:maisUsados().length};
  for(const p of ps){const k=setorDe(p);cont[k]=(cont[k]||0)+1}
  const lst=[...SETORES,['out','📋','Outros']].filter(s=>cont[s[0]]).sort((a,b)=>a[2].localeCompare(b[2],'pt'));
  if(!S.pkUser||!S.pkSet||!cont[S.pkSet])S.pkSet=lst[0]?lst[0][0]:'';
  $('#pkSet').innerHTML=lst.map(s=>`<button type="button" data-s="${s[0]}" style="--c:${SCOR[s[0]]||'#666'}" class="${S.pkSet===s[0]&&!$('#pkQ').value?'on':''}"><span>${s[1]}</span>${esc(s[2])}<small>${cont[s[0]]}</small></button>`).join('');
  const it=pkItens(),q=$('#pkQ').value.trim(),sx=lst.find(x=>x[0]===S.pkSet)||['out','📋','Outros'];
  $('#pkH').style.setProperty('--c',q?'#444':SCOR[sx[0]]||'#666');
  $('#pkH').innerHTML=q?`🔎 Resultado da busca <small>${it.length} produto${it.length===1?'':'s'}</small>`:`${sx[1]} ${esc(sx[2])} <small>${it.length} produto${it.length===1?'':'s'}</small>`;
  $('#pkL').innerHTML=it.length?it.map(p=>`<button type="button" data-id="${esc(p.id)}" style="--c:${SCOR[setorDe(p)]||'#666'}" class="${noModo(p)?'':'fora'}">${thumb(p)}<span>${esc(p.nome)}</span></button>`).join(''):`<p class="note">${$('#pkQ').value?'Nenhum produto com esse nome.':S.pkSet==='top'?'Os produtos mais etiquetados nos últimos 30 dias aparecem aqui. Escolha um setor acima.':'Nada neste setor.'}</p>`}
function escolheProd(id){const sel=$('#eProd');sel.value=id;S.pkAberto=false;$('#pkQ').value='';sel.dispatchEvent(new Event('change'));renderPk()}
$('#pkSet').addEventListener('click',ev=>{const b=ev.target.closest('button[data-s]');if(!b)return;S.pkSet=b.dataset.s;S.pkUser=true;$('#pkQ').value='';renderPk()});
$('#pkL').addEventListener('click',ev=>{const b=ev.target.closest('button[data-id]');if(b)escolheProd(b.dataset.id)});
$('#pkQ').addEventListener('input',renderPk);
$('#pkQ').addEventListener('keydown',ev=>{if(ev.key==='Enter'){ev.preventDefault();const b=$('#pkL button[data-id]');if(b)escolheProd(b.dataset.id)}});
$('#pkEsc').addEventListener('click',ev=>{if(ev.target.closest('#pkTroca')){S.pkAberto=true;renderPk();$('#pkQ').focus()}});
function renderEtq(){
  const sel=$('#eProd'),cur=sel.value,ps=prodList();
  const grp={};for(const p of ps)(grp[p.grupo||p.tipo||'Outros']??=[]).push(p);
  sel.innerHTML=ps.length?'<option value="">Escolha…</option>'+Object.entries(grp).map(([g,a])=>`<optgroup label="${esc(g)}">${a.map(p=>`<option value="${esc(p.id)}">${esc(p.nome)}</option>`).join('')}</optgroup>`).join(''):'<option value="">Cadastre produtos na aba Produtos</option>';
  if(S.prod[cur])sel.value=cur;
  for(const b of document.querySelectorAll('#eOri button'))b.classList.toggle('on',b.dataset.o===S.ori);nfBtnUpd();abUpd();
  $('#eCons').innerHTML=consUso().map(c=>`<button type="button" data-c="${c[0]}" class="${S.cons===c[0]?'on':''}">${c[1]}</button>`).join('');
  $('#respL').innerHTML=equipe().map(p=>`<option value="${esc(p.n)}">`).join('');
  if(!document.activeElement||document.activeElement.id!=='pkQ')renderPk();
  prev();
}
$('#eProd').addEventListener('change',()=>{const p=S.prod[$('#eProd').value];S.aberto=false;fvReset();S.rd=[];rdRender();if(p){S.cons=p.pad||S.cons;if(CONS_OFF.has(S.cons))S.cons='resfriado';$('#eUn').value=p.un||'kg';$('#eForn').value='';$('#eSif').value='';$('#eVo').value='';$('#eNf').value='';$('#eRs').value='';S.manEd=false;if(S.ori==='recebimento')$('#eMaisOp').open=true;if(p.qp)$('#eQtd').value=p.qp;$('#eFd').value='';if(p.cx){$('#eCop').value=p.cx;$('#eFd').value=1}}$('#eFdW').hidden=!(p&&p.cx);$('#ePes').value='';if(p&&p.cx)$('#eFdL').textContent=`Fardos/caixas (${p.cx} pacotes cada)`;renderEtq();recalc()});
$('#eOri').addEventListener('click',ev=>{const b=ev.target.closest('button');if(!b)return;S.ori=b.dataset.o;if(S.ori==='recebimento')$('#eMaisOp').open=true;S.aberto=false;renderEtq();recalc()});
$('#eCons').addEventListener('click',ev=>{const b=ev.target.closest('button');if(!b)return;S.cons=b.dataset.c;renderEtq();recalc()});
$('#eMan').addEventListener('change',()=>{S.manEd=true;recalc()});$('#eLote').addEventListener('input',()=>{S.loteEd=true});$('#eVal').addEventListener('input',()=>{S.valEd=true});
for(const id of['eNf','eQtd','eUn','eVal','eLote','eResp','eForn','eSif','eVo','eObs'])$('#'+id).addEventListener('input',prev);
// ---- Validade pela foto da embalagem (produtos sem prazo cadastrado) ----
const MESES={JAN:1,FEV:2,FEB:2,MAR:3,ABR:4,APR:4,MAI:5,MAY:5,JUN:6,JUL:7,AGO:8,AUG:8,SET:9,SEP:9,OUT:10,OCT:10,NOV:11,DEZ:12,DEC:12};
function fimDia(a,m,d){if(a<100)a+=2000;if(m<1||m>12||a<2000||a>2099)return null;const ult=new Date(a,m,0).getDate();if(d==null)d=ult;if(d<1||d>ult)return null;return new Date(a,m-1,d,23,59).getTime()}
function achaValidade(txt){
  let t=' '+String(txt).toUpperCase().replace(/\r/g,'')+' ';
  t=t.replace(/(?<=\d)[OQD](?=[\d\/.\-])/g,'0').replace(/(?<=[\/.\-])[OQD](?=\d)/g,'0').replace(/(?<=\d)[IL|](?=[\d\/.\-])/g,'1').replace(/(?<=[\/.\-])[IL|](?=\d)/g,'1');
  const M='(JAN|FEV|FEB|MAR|ABR|APR|MAI|MAY|JUN|JUL|AGO|AUG|SET|SEP|OUT|OCT|NOV|DEZ|DEC)[A-Z]*';const c=[];let m;
  const add=(i,ms)=>{if(ms)c.push({i,ms})};
  for(const r=/(?<!\d)(\d{1,2})\s?[\/.\-]\s?(\d{1,2})\s?[\/.\-]\s?(\d{4}|\d{2})(?!\d)/g;(m=r.exec(t));)add(m.index,fimDia(+m[3],+m[2],+m[1]));
  for(const r=new RegExp('(?<!\\d)(\\d{1,2})\\s?[\\/.\\- ]\\s?'+M+'\\s?[\\/.\\- ]?\\s?(\\d{4}|\\d{2})(?!\\d)','g');(m=r.exec(t));)add(m.index,fimDia(+m[3],MESES[m[2]],+m[1]));
  if(!c.length){
    for(const r=/(?<![\d\/.\-])(\d{1,2})\s?[\/.\-]\s?(\d{4}|\d{2})(?![\d\/.\-])/g;(m=r.exec(t));)add(m.index,fimDia(+m[2],+m[1]));
    for(const r=new RegExp('(?<![A-Z])'+M+'\\s?[\\/.\\- ]\\s?(\\d{4}|\\d{2})(?!\\d)','g');(m=r.exec(t));)add(m.index,fimDia(+m[2],MESES[m[1]]));
    for(const r=/(?:VAL|VENC|VENCE|VALIDADE|EXP|V)\W{0,3}(\d{2})(\d{2})(\d{2}|\d{4})(?!\d)/g;(m=r.exec(t));)add(m.index,fimDia(+m[3],+m[2],+m[1]));
  }
  if(!c.length)return null;
  const antes=i=>t.slice(Math.max(0,i-14),i);
  const val=c.filter(x=>/(VAL|VENC|VENCE|EXP|CONSUMIR|BB|V)\W*\S{0,4}\W*$/.test(antes(x.i)));
  const fab=c.filter(x=>/(FAB|F|EMB|PROD|P|LOTE|L)\W*\S{0,4}\W*$/.test(antes(x.i)));
  const pool=val.length?val:(c.filter(x=>!fab.includes(x)).length?c.filter(x=>!fab.includes(x)):c);
  return Math.max(...pool.map(x=>x.ms));
}
function fvTexto(ms){return fd(ms).length===8?fd(ms).slice(0,6)+new Date(ms).getFullYear():fd(ms)}
function fvSet(ms,origem){S.fvMs=ms;S.fvOcr=origem==='foto';$('#fvTxt').classList.toggle('lido',S.fvOcr);$('#fvOkL').hidden=!S.fvOcr;$('#fvOk').checked=false;
  if(ms){$('#eVal').value=dtLocal(ms);const d=new Date(ms);$('#eVo').value=`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`}else{$('#eVal').value=''}
  prev()}
function fvReset(){S.fvMs=null;S.fvOcr=false;$('#fvTxt').value='';$('#fvTxt').classList.remove('lido');$('#fvMsg').textContent='';$('#fvOkL').hidden=true;$('#fvOk').checked=false;$('#fvImg').hidden=true;$('#fvImg').removeAttribute('src')}
function fvUpd(){const p=S.prod[$('#eProd').value];$('#fv').hidden=!(p&&!valForm(p,S.cons,1));$('#fvTit').textContent=semValForm(p)?'Validade opcional: se a embalagem tiver data, tire uma foto ou digite. Senão, deixe em branco.':'Este produto usa a validade da embalagem. Tire uma foto da data ou digite.'}
$('#fvTxt').addEventListener('input',()=>{const d=$('#fvTxt').value.replace(/\D/g,'').slice(0,8);let v=d;if(d.length>4)v=d.slice(0,2)+'/'+d.slice(2,4)+'/'+d.slice(4);else if(d.length>2)v=d.slice(0,2)+'/'+d.slice(2);$('#fvTxt').value=v;
  let ms=null;if(d.length===8||d.length===6)ms=fimDia(+d.slice(4),+d.slice(2,4),+d.slice(0,2));
  $('#fvMsg').textContent=ms?(ms<Date.now()?'Atenção: esta data já passou. Confira.':'Validade: '+fvTexto(ms)):(d.length>=6?'Data inválida.':'');
  fvSet(ms,'digitado')});
$('#fvBtn').addEventListener('click',()=>{$('#fvIn').value='';$('#fvIn').click()});
let ocrW=null;
function carregaScript(src){return new Promise((ok,er)=>{const s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=()=>er(new Error('sem internet para carregar o leitor'));document.head.appendChild(s)})}
async function leitor(){if(!ocrW)ocrW=(async()=>{const b=new URL('vendor/tesseract/',location.href).href;if(!window.Tesseract)await carregaScript(b+'tesseract.min.js');
  return Tesseract.createWorker('eng',1,{workerPath:b+'worker.min.js',corePath:b,langPath:b.replace(/\/$/,''),gzip:true})})().catch(e=>{ocrW=null;throw e});return ocrW}
async function prepFoto(f){const img=await createImageBitmap(f,{imageOrientation:'from-image'}).catch(()=>createImageBitmap(f));const k=Math.min(1,2000/Math.max(img.width,img.height));const w=Math.round(img.width*k),h=Math.round(img.height*k);
  const cv=document.createElement('canvas');cv.width=w;cv.height=h;const g=cv.getContext('2d');g.drawImage(img,0,0,w,h);const d=g.getImageData(0,0,w,h),a=d.data;let mn=255,mx=0;
  for(let i=0;i<a.length;i+=4){const y=a[i]*.299+a[i+1]*.587+a[i+2]*.114;a[i]=y;if(y<mn)mn=y;if(y>mx)mx=y}const r=Math.max(1,mx-mn);
  for(let i=0;i<a.length;i+=4){const y=(a[i]-mn)*255/r;a[i]=a[i+1]=a[i+2]=y}g.putImageData(d,0,0);return cv}
$('#fvIn').addEventListener('change',async()=>{const f=$('#fvIn').files[0];if(!f)return;
  const u=URL.createObjectURL(f);$('#fvImg').src=u;$('#fvImg').hidden=false;$('#fvMsg').textContent='Lendo a data da foto… (na primeira vez pode levar até um minuto)';$('#fvBtn').disabled=true;
  try{const [w,cv]=await Promise.all([leitor(),prepFoto(f)]);const r=await w.recognize(cv);const ms=achaValidade(r.data.text);
    if(ms){$('#fvTxt').value=fvTexto(ms);fvSet(ms,'foto');$('#fvMsg').textContent='Li '+fvTexto(ms)+'. Confira com a embalagem. Se estiver errado, corrija no campo acima.'+(ms<Date.now()?' Atenção: esta data já passou.':'')}
    else{$('#fvMsg').textContent='Não consegui ler a data. Tente outra foto mais de perto e com luz, ou digite a validade.';$('#fvTxt').focus()}
  }catch(e){$('#fvMsg').textContent='Não consegui ler a foto ('+(e&&e.message||'erro')+'). Digite a validade.'}
  finally{$('#fvBtn').disabled=false}});
$('#fvOk').addEventListener('change',prev);
$('#ePes').addEventListener('input',()=>{pesUpd();prev()});$('#eUn').addEventListener('change',pesUpd);
$('#eFd').addEventListener('input',()=>{const p=S.prod[$('#eProd').value];const n=parseInt($('#eFd').value)||0;if(p&&p.cx&&n>0)$('#eCop').value=Math.min(200,n*p.cx)});

async function salvarEtq(pdf){
  if(!S.manEd){if(S.valEd||!$('#fv').hidden)frescoMan();else recalc()}
  const f=formEtq();if(!f.pid){toast('Escolha um produto.');return}
  if(f.man&&!f.val&&fechado()&&!semValForm(S.prod[f.pid])){toast('Digite a data da embalagem ou tire uma foto dela.');$('#fvTxt').focus();return}
  if(!f.man||(!f.val&&!semValForm(S.prod[f.pid]))){$('#eMaisOp').open=true;toast('Preencha a validade em "Mais opções".');$('#eVal').focus();return}
  if(f.val&&f.val<=f.man){toast('A validade precisa ser depois da manipulação.');return}
  if(!$('#fv').hidden&&S.fvOcr&&!$('#fvOk').checked){toast('Confira a data lida da foto e marque "Conferi a data com a embalagem".');$('#fvOkL').scrollIntoView({block:'center'});return}
  const n=Math.max(1,Math.min(200,parseInt($('#eCop').value)||1)),now=Date.now(),list=[];
  // o mesmo formulário salvo de novo em menos de 2,5 s é toque duplo, não outra etiqueta
  const igual=[f.pid,f.origem,f.cons,f.qtd,f.un,f.lote,n,$('#ePes').value].join('|');if(S.salvou&&S.salvou.k===igual&&now-S.salvou.t<2500)return;
  const ref='LOTE '+f.lote+' '+f.nome;let rd=null;const fontes=[];
  if(!$('#rdW').hidden&&S.rd.length){const qOutU=(f.qtd||0)*n;if(!(qOutU>0)){toast('Preencha a quantidade produzida para calcular o rendimento.');return}rd=consomeRd(ref);rd.qOut=r3(conv(qOutU,f.un,rd.un));rd.perda=rd.qIn>0?Math.round((1-rd.qOut/rd.qIn)*1000)/10:null;rd.custoKg=rd.custo!=null&&rd.qOut>0?Math.round(rd.custo/rd.qOut*100)/100:null;for(const x of rd.ins)fontes.push({cod:x.cod,q:x.q})}
  const pl=planoFicha(),usaFicha=pl&&!pl.sem&&$('#ficOk').checked&&!$('#fic').hidden;let fich=null;if(usaFicha){fich=consomeFicha(pl,ref,rd?new Set(rd.ins.map(x=>x.pid)):null);for(const x of fich)fontes.push(...x.fontes);const c=fich.reduce((s,x)=>s+(x.custo||0),0)+(rd&&rd.custo||0);f.ficha={itens:fich,custo:Math.round(c*100)/100,parcial:pl.fora>0||fich.some(x=>x.custo==null)};if(!f.ficha.parcial||c>0)f.custoUn=Math.round(c/pl.tot*conv(1,f.un,pl.p.un)*100)/100}
  else if(rd&&rd.custo!=null&&f.qtd>0)f.custoUn=Math.round(rd.custo/((f.qtd||0)*n)*100)/100;
  if(fontes.length)f.fontes=fontes;
  const rsT=$('#eRs').value.replace(/R\$|\s/g,''),rs=num(rsT.includes(',')?rsT.replace(/\./g,''):rsT),pc=rs!=null&&rs>0?Math.round(rs/n*100)/100:null,pkg=pc!=null&&f.qtd>0?{preco:pc,custoUn:Math.round(pc/f.qtd*100)/100}:pc!=null?{preco:pc}:{};
  const ps=pesos(),sp=ps.reduce((a,b)=>a+b,0);
  for(let i=0;i<n;i++){const id='LP'+uid();const e={...f,...pkg,id,cod:id,status:'ativo',criado:now,mov:now};if(ps.length===n){e.qtd=ps[i];if(rs>0){e.preco=Math.round(rs*ps[i]/sp*100)/100;e.custoUn=Math.round(rs/sp*100)/100}}list.push(e)}
  if(rd)list[0].rend=rd;S.salvou={k:igual,t:now};
  for(const e of list){aplica('etiquetas',e.id,e);fila.push({col:'etiquetas',id:e.id,obj:e})}
  filaSave();lsSave();localDerive();envia();if(rd){S.rd=[];rdRender()}
  toast((rd&&rd.perda!=null?`Perda: ${fnum(rd.perda)}%. `:'')+(n===1?'Etiqueta salva no estoque.':n+' etiquetas salvas no estoque.')+(fich?' Baixa feita em '+fich.length+' ingrediente(s).':''));ficUpd();
  if(pdf)await baixarPDF(list);
}
$('#fE').addEventListener('submit',ev=>{ev.preventDefault();salvarEtq(true)});
$('#eSo').addEventListener('click',()=>salvarEtq(false));

/* ---------- Validades ---------- */
const grupos=()=>[...new Set(prodList().map(p=>p.grupo).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt'));
const grpOf=e=>(S.prod[e.pid]||{}).grupo||e.grupo||'';
const STN={usado:['p-ok','Usado'],descartado:['p-late','Descartado'],nao_encontrada:['p-mid','Não encontrada']};
const stExtra=()=>String(S.cfg.status||'').split(',').map(x=>x.trim()).filter(Boolean);
const stInfo=k=>STN[k]||['p-mid',k];
function renderVal(){
  const at=Object.values(S.etq);const cnt=k=>at.filter(e=>prazo(e.val)[0]===k).length;
  for(const id of [...S.sel])if(!S.etq[id])S.sel.delete(id);
  $('#vTiles').innerHTML=[['late',cnt('late'),'Vencidos'],['today',cnt('today'),'Vencem hoje'],['',cnt('tom'),'Vencem amanhã'],].map(([c,n,t])=>`<div class="tile ${c}"><b>${n}</b><span>${t}</span></div>`).join('');
  $('#vFil').innerHTML=[['todos','Todos'],...consUso().filter(c=>c[0]!=='ambiente').map(c=>[c[0],c[1]])].map(([k,t])=>`<button type="button" class="sm ${S.filtro===k?'on':''}" data-f="${k}">${t}</button>`).join('');
  const gs=grupos(),gv=$('#vGrp').value;$('#vGrp').innerHTML='<option value="">Todos os grupos</option>'+gs.map(g=>`<option>${esc(g)}</option>`).join('');if(gs.includes(gv))$('#vGrp').value=gv;
  const g=$('#vGrp').value,lo=$('#vLoc').value,ate=$('#vAte').value?parseLocal($('#vAte').value+'T23:59'):null;
  const vis=at.filter(e=>(S.filtro==='todos'||e.cons===S.filtro)&&(!g||grpOf(e)===g)&&(!lo||localEtq(e)===lo)&&(!ate||(e.val&&e.val<=ate))).sort(porVal);
  $('#vBulkX').innerHTML=stExtra().map(x=>`<button type="button" class="sm" data-b="${esc(x)}">${esc(x)}</button>`).join('');$('#vBulk').hidden=!S.sel.size;$('#vSelN').textContent=S.sel.size+(S.sel.size===1?' selecionada':' selecionadas');
  S.vis=vis;
  if(!vis.length){$('#vList').innerHTML=`<div class="empty" style="margin-top:12px">${at.length?'Nada com estes filtros.':'Nenhuma etiqueta ativa. Gere a primeira na aba Etiquetar.'}</div>`;return}
  const G=[['late','Vencidos'],['today','Vencem hoje'],['tom','Vencem amanhã'],['ok','Próximos 7 dias'],['','Mais adiante']];
  $('#vList').innerHTML=G.map(([k,t])=>{const a=vis.filter(e=>prazo(e.val)[0]===k);if(!a.length)return'';return`<div class="grp">${t}<small>${a.length}</small><button type="button" class="sm" data-all="${k}" style="margin-left:auto">Selecionar todos</button></div><div class="list">${a.map(e=>`<div class="item ${k}"><input type="checkbox" data-s="${esc(e.id)}" ${S.sel.has(e.id)?'checked':''} aria-label="Selecionar ${esc(e.nome)}"><div class="pn">${thumb(S.prod[e.pid]||{grupo:grpOf(e)})}<div><div class="n">${esc(e.nome)}</div><div class="d">${esc(consN(e.cons))} · ${e.qtd!=null?esc((e.rest!=null?'resta '+fnum(e.rest):fnum(e.qtd))+' '+e.un)+' · ':''}lote ${esc(e.lote||'-')} · ${esc(e.cod)}${e.resp?' · '+esc(e.resp):''}${e.origem==='recebimento'?' · recebimento':''}</div><div class="loc" style="--c:${locInfo(localEtq(e))[3]}">${esc(locN(localEtq(e)))}</div></div></div><div class="v">${fval(e)}</div><div class="b"><button class="sm bx" data-a="usado" data-id="${esc(e.id)}">✓ Usado</button><button class="sm bx" data-a="descartado" data-id="${esc(e.id)}">🗑 Descartado</button><button class="sm" data-a="pdf" data-id="${esc(e.id)}">Reimprimir</button>${stExtra().length?`<button class="sm" data-a="mais" data-id="${esc(e.id)}">Outra baixa…</button>`:''}</div></div>`).join('')}</div>`}).join('');
}
$('#vGrp').addEventListener('change',renderVal);$('#vLoc').addEventListener('change',renderVal);$('#vAte').addEventListener('change',renderVal);
$('#vList').addEventListener('change',ev=>{const c=ev.target.closest('input[data-s]');if(!c)return;c.checked?S.sel.add(c.dataset.s):S.sel.delete(c.dataset.s);renderVal()});
$('#vBulk').addEventListener('click',async ev=>{const b=ev.target.closest('button[data-b]');if(!b)return;const ids=[...S.sel].filter(id=>S.etq[id]);const a=b.dataset.b;
  if(a==='limpar'){S.sel.clear();renderVal();return}
  if(a==='pdf'){baixarPDF(ids.map(id=>S.etq[id]).sort(porVal));return}
  if(a==='excluir'){const i=await ask(`Excluir ${ids.length} etiqueta(s)?`,'Elas somem do estoque e do histórico. Use para etiquetas impressas por engano.',['Excluir','Cancelar']);if(i!==0)return;for(const id of ids)await del('etiquetas',id);S.sel.clear();toast(`${ids.length} etiqueta(s) excluída(s).`);renderVal();return}
  const i=await ask(`Dar baixa em ${ids.length} etiqueta(s)?`,`Todas serão marcadas como ${stInfo(a)[1].toLowerCase()}.`,['Confirmar','Cancelar']);if(i!==0)return;
  baixaVarias(ids,a);S.sel.clear();toast(`${ids.length} etiqueta(s) com baixa como ${stInfo(a)[1].toLowerCase()}.`);renderVal()});
$('#vFil').addEventListener('click',ev=>{const b=ev.target.closest('button');if(!b)return;S.filtro=b.dataset.f;renderVal()});
function ask(t,p,btns){return new Promise(r=>{$('#dT').textContent=t;$('#dP').textContent=p;$('#dA').innerHTML=btns.map((b,i)=>`<button class="${i===0?'pri':''}" data-i="${i}">${esc(b)}</button>`).join('');const d=$('#dlg');d.onclose=()=>r(d.returnValue===''?null:+d.returnValue);$('#dA').onclick=ev=>{const b=ev.target.closest('button');if(b){d.close(b.dataset.i)}};d.returnValue='';d.showModal()})}
function baixaVarias(ids,st){const now=Date.now();for(const id of ids){const e=S.etq[id];if(!e)continue;const o={...e,status:st,mov:now,baixaPor:USER};aplica('etiquetas',id,o);fila.push({col:'etiquetas',id,obj:o})}filaSave();lsSave();localDerive();envia()}
async function baixa(id,st,quiet){const e=S.etq[id];if(!e){toast('Código não encontrado entre as etiquetas ativas.');return}
  await put('etiquetas',id,{...e,status:st,mov:Date.now(),baixaPor:USER});if(!quiet)toast(`${e.nome}: baixa como ${stInfo(st)[1].toLowerCase()}.`)}
$('#vList').addEventListener('click',async ev=>{const sa=ev.target.closest('button[data-all]');if(sa){for(const e of (S.vis||[]).filter(e=>prazo(e.val)[0]===sa.dataset.all))S.sel.add(e.id);renderVal();return}const b=ev.target.closest('button[data-a]');if(!b)return;const id=b.dataset.id;if(b.dataset.a==='pdf'){const e=S.etq[id];if(e)baixarPDF([e]);return}if(b.dataset.a==='mais'){const x=stExtra();const i=await ask('Tipo de baixa',(S.etq[id]||{}).nome||'',[...x,'Cancelar']);if(i!=null&&i<x.length)baixa(id,x[i]);return}baixa(id,b.dataset.a)});
$('#fScan').addEventListener('submit',async ev=>{ev.preventDefault();const c=codeOf($('#scan').value);if(!c)return;const e=S.etq[c];if(!e){const o=S.all.find(x=>x.cod===c);toast(o?`${o.nome}: já teve baixa (${stInfo(o.status)[1].toLowerCase()}).`:'Código não encontrado entre as etiquetas ativas.');$('#scan').value='';return}
  const i=await ask(e.nome,`${locN(localEtq(e))} · ${consN(e.cons)} · ${e.val?'validade '+fdt(e.val):'sem validade'} · ${e.cod}`,['✓ Usado','🗑 Descartado','Cancelar']);if(i===0||i===1){await baixa(c,i===0?'usado':'descartado');$('#scan').value='';$('#scan').focus()}});

/* ---------- Estoque ---------- */
// quantidade da etiqueta na unidade do produto (etiqueta em g de um produto em kg)
const qtdUn=(e,p,cheia)=>conv(num(cheia?e.qtd:e.rest??e.qtd)||0,e.un,p.un);
function saldos(){return prodList().map(p=>{const a=Object.values(S.etq).filter(e=>e.pid===p.id);const q=a.reduce((s,e)=>s+qtdUn(e,p),0);const min=num(p.min);const st=!a.length?['p-late','Sem estoque']:(min!=null&&q<min)?['p-tom','Abaixo do mínimo']:['p-ok','OK'];const loc={};for(const e of a){const o=loc[localEtq(e)]??={n:0,q:0,venc:0};o.n++;o.q+=qtdUn(e,p);if(venceu(e))o.venc++}const lim=Date.now()-30*864e5;const uso=S.all.filter(e=>e.pid===p.id&&e.status==='usado'&&e.mov>=lim).reduce((s,e)=>s+qtdUn(e,p,true),0)/30;const ate=uso>0?Date.now()+Math.max(0,(q-(min||0)))/uso*864e5:null;return{p,loc,n:a.length,q,min,st,uso,ate,venc:a.filter(venceu).length}})}
function entradas(){const o=$('#enOri').value,lim=Date.now()-30*864e5;return S.all.filter(e=>e.criado>=lim&&(!o||(e.origem||'producao')===o)).sort((a,b)=>b.criado-a.criado)}
$('#enOri').addEventListener('change',()=>renderEst());
$('#fTr').addEventListener('submit',ev=>{ev.preventDefault();rastrear($('#trQ').value)});
$('#enCsv').addEventListener('click',()=>{const rows=[['data','codigo','produto','grupo','entrada','conservacao','quantidade','unidade','lote','fornecedor','nf','sif','validade','responsavel','situacao']];for(const e of entradas())rows.push([fdt(e.criado),e.cod,e.nome,grpOf(e),e.origem==='recebimento'?'Recebimento':'Produção',consN(e.cons),fnum(e.qtd),e.un,e.lote,e.forn,e.nf,e.sif,e.val?fdt(e.val):'',e.resp,(STN[e.status]||[,'Ativa'])[1]]);baixaCSV('entradas-'+fd(Date.now()).replace(/\//g,'')+'.csv',rows)});
$('#sCtl').addEventListener('change',()=>renderEst());$('#sBusca').addEventListener('input',()=>renderEst());
$('#sLoc').addEventListener('error',ev=>{const m=ev.target;if(m.tagName!=='IMG')return;const x=document.createElement('span');x.className='sim';x.textContent=m.dataset.i;m.replaceWith(x)},true);
$('#sLoc').addEventListener('click',ev=>{const b=ev.target.closest('button[data-l]');if(!b)return;S.eLoc=b.dataset.l;renderEst()});
// onde o produto está: os locais com etiqueta ativa; sem nenhuma, o local de costume
const ondeEsta=r=>{const ks=LOCAIS.map(l=>l[0]).filter(k=>r.loc[k]);return ks.length?ks:[localDe(r.p)]};
// insumo é o que se compra; manipulado é o que a cozinha faz (tipo Pré-preparo ou Pronto da cozinha no cadastro)
const manipulado=p=>!!p.tipo&&p.tipo!=='Insumo';
const ESTTIPO=[['ins','Insumos comprados','🛒',p=>!manipulado(p)],['man','Manipulados na cozinha','👩‍🍳',manipulado]];
$('#sTipo').addEventListener('click',ev=>{const b=ev.target.closest('button[data-t]');if(!b)return;S.eTipo=b.dataset.t;renderEst()});
$('#sGrp').addEventListener('click',ev=>{const b=ev.target.closest('button[data-g]');if(!b)return;S.eGrp=S.eGrp===b.dataset.g?'':b.dataset.g;renderEst()});
function renderEst(){renderRd();
  const tp=S.eTipo||'',fT=ESTTIPO.find(x=>x[0]===tp),s0=saldos().filter(r=>!fT||fT[3](r.p)),ctl=s0.filter(r=>r.p.ctl),lo=S.eLoc||'',ws=semAc($('#sBusca').value.trim()).split(/\s+/).filter(Boolean),base=($('#sCtl').checked?ctl:s0).filter(r=>ws.every(w=>semAc(r.p.nome+' '+(r.p.nomeCompra||'')).includes(w))),sg=base.filter(r=>!lo||r.loc[lo]||localDe(r.p)===lo),gr=S.eGrp||'',s=sg.filter(r=>!gr||r.p.grupo===gr),sem=7*864e5;
  $('#sTipo').innerHTML=[['','Tudo','📋'],...ESTTIPO].map(([k,t,i])=>`<button type="button" data-t="${k}" class="${tp===k?'on':''}">${i} ${t}</button>`).join('');
  // grupos que existem no tipo, local e busca atuais; o escolhido continua à vista mesmo sem produto
  const gn={};if(gr)gn[gr]=0;for(const r of sg)if(r.p.grupo)gn[r.p.grupo]=(gn[r.p.grupo]||0)+1;
  $('#sGrp').innerHTML=[['',sg.length],...Object.entries(gn).sort((a,b)=>a[0].localeCompare(b[0],'pt'))].map(([g,n])=>`<button type="button" data-g="${esc(g)}" class="${gr===g?'on':''}" aria-pressed="${gr===g}">${g?`${GICO[g]||'🍽️'} ${esc(g)}`:'Todos os grupos'} <small>${n}</small></button>`).join('');
  $('#sLoc').innerHTML=[['','Todos os locais','',''],...LOCAIS].map(([k,t,i,c])=>{const n=k?s0.reduce((a,r)=>a+(r.loc[k]?.n||0),0):s0.reduce((a,r)=>a+r.n,0);return`<button type="button" data-l="${k}" style="--c:${c||'#8c1517'}" class="${lo===k?'on':''}">${k?`<img src="locais/${k}.jpg" alt="" data-i="${i}">`:`<span class="sim">📍</span>`}<b>${esc(t)}</b><small>${n} etiqueta${n===1?'':'s'}</small></button>`}).join('');
  $('#sTiles').innerHTML=[['',ctl.length,'Itens controlados'],['late',ctl.filter(r=>r.st[0]==='p-late').length,'Controlados sem estoque'],['today',ctl.filter(r=>r.st[0]==='p-tom').length,'Abaixo do mínimo'],['',s0.filter(r=>r.ate&&r.ate<Date.now()+sem).length,'Repor nesta semana']].map(([c,n,t])=>`<div class="tile ${c}"><b>${n}</b><span>${t}</span></div>`).join('');
  const tab=s=>`<table class="stack"><thead><tr><th>Produto</th><th>Onde está</th><th>Grupo</th><th>Situação</th><th class="num">Etiquetas${lo?' aqui':''}</th>${lo?'<th class="num">Quantidade aqui</th>':''}<th class="num">${lo?'Total na empresa':'Quantidade'}</th><th class="num">Mínimo</th><th class="num">Uso por dia</th><th>Repor até</th><th class="num">Vencidas</th></tr></thead><tbody>${s.map(r=>`<tr><td><div class="pn">${thumb(r.p)}<div><b>${esc(r.p.nome)}</b>${r.p.ctl?' ◆':''}</div></div></td><td>${ondeEsta(r).map(k=>`<span class="loc${r.n?'':' vazio'}" style="--c:${locInfo(k)[3]}">${esc(locN(k))}${r.loc[k]?': '+esc(fnum(r3(r.loc[k].q))+' '+(r.p.un||'')):''}</span>`).join('')}</td><td>${esc([r.p.grupo,r.p.sub].filter(Boolean).join(' / ')||r.p.tipo||'')}${manipulado(r.p)?`<br><span class="note">${esc(r.p.tipo)}</span>`:''}</td><td><span class="pill ${r.st[0]}">${r.st[1]}</span></td><td class="num">${lo?r.loc[lo]?.n||0:r.n}</td>${lo?`<td class="num"><b>${esc(fnum(r3(r.loc[lo]?.q||0))+' '+(r.p.un||''))}</b></td>`:''}<td class="num">${esc(fnum(r.q)+' '+(r.p.un||''))}</td><td class="num">${r.min!=null?esc(fnum(r.min)):'–'}</td><td class="num">${r.uso?esc(fnum(Math.round(r.uso*100)/100)):'–'}</td><td>${r.ate?(r.ate<Date.now()?'<b>já</b>':fd(r.ate)):'–'}</td><td class="num">${(lo?r.loc[lo]?.venc:r.venc)||''}</td></tr>`).join('')}</tbody></table>`;
  $('#sTab').innerHTML=s.length?ESTTIPO.map(([k,t,i,f])=>{const a=s.filter(r=>f(r.p));return a.length?`<section data-tipo="${k}"><h3>${i} ${t} <small class="note">${a.length} produto${a.length===1?'':'s'}</small></h3>${tab(a)}</section>`:''}).join(''):`<div class="empty">${s0.length?'Nenhum produto aqui com estes filtros.':'Cadastre produtos para ver o estoque.'}</div>`;
  const en=entradas();$('#enTab').innerHTML=en.length?`<table class="stack"><thead><tr><th>Quando</th><th>Produto</th><th>Entrada</th><th class="num">Qtd</th><th>Lote</th><th>Fornecedor / NF</th><th>Quem</th></tr></thead><tbody>${en.slice(0,60).map(e=>`<tr><td>${fdt(e.criado)}</td><td>${esc(e.nome)}</td><td>${e.origem==='recebimento'?'Recebimento':'Produção'}</td><td class="num">${e.qtd!=null?esc(fnum(e.qtd)+' '+e.un):''}</td><td>${esc(e.lote||'')}</td><td>${esc([e.forn,e.nf?'NF '+e.nf:''].filter(Boolean).join(' · '))}</td><td>${esc(e.resp||'')}</td></tr>`).join('')}</tbody></table>`:'<div class="empty">Nenhuma entrada nos últimos 30 dias.</div>';
  $('#hTab').innerHTML=S.hist.length?`<table class="stack"><thead><tr><th>Quando</th><th>Produto</th><th>Baixa</th><th class="num">Qtd</th><th>Código</th><th>Quem</th></tr></thead><tbody>${S.hist.slice(0,40).map(e=>`<tr><td>${fdt(e.mov)}</td><td>${esc(e.nome)}</td><td><span class="pill ${stInfo(e.status)[0]}">${esc(stInfo(e.status)[1])}</span></td><td class="num">${e.qtd!=null?esc(fnum(e.qtd)+' '+e.un):''}</td><td>${esc(e.cod)}</td><td>${esc(e.baixaPor||'')}</td></tr>`).join('')}</tbody></table>`:'<div class="empty">Nenhuma baixa ainda.</div>';
}
$('#cpCompra').addEventListener('click',async()=>{const a=saldos().filter(r=>r.st[0]!=='p-ok');const t=a.length?'Lista de compras / produção - '+fd(Date.now())+'\n'+a.map(r=>`- ${r.p.nome}: tem ${fnum(r.q)} ${r.p.un||''}${r.min!=null?`, mínimo ${fnum(r.min)}`:''}`).join('\n'):'';if(!t){toast('Tudo acima do mínimo.');return}try{await navigator.clipboard.writeText(t);toast('Lista copiada.')}catch{toast('Não consegui copiar neste aparelho.')}});
$('#csv').addEventListener('click',()=>{const rows=[['codigo','produto','tipo','conservacao','quantidade','unidade','manipulacao','validade','lote','responsavel','local']];for(const e of Object.values(S.etq).sort(porVal))rows.push([e.cod,e.nome,(S.prod[e.pid]||{}).tipo||'',consN(e.cons),fnum(e.rest??e.qtd),e.un,fdt(e.man),e.val?fdt(e.val):'',e.lote,e.resp,locInfo(localEtq(e))[1]]);baixaCSV('estoque-'+fd(Date.now()).replace(/\//g,'')+'.csv',rows)});

/* ---------- Contagem ---------- */
const CK='lapo-contagem';
S.cont=lsGet(CK,null);
const saveCont=()=>{try{S.cont?localStorage.setItem(CK,JSON.stringify(S.cont)):localStorage.removeItem(CK)}catch{}};
const escopoN=v=>!v?'Todo o estoque':v.startsWith('l:')?locInfo(v.slice(2))[1]:v.startsWith('c:')?consN(v.slice(2)):'Grupo '+v.slice(2);
const noEscopo=(e,v)=>!v||(v.startsWith('l:')?localEtq(e)===v.slice(2):v.startsWith('c:')?e.cons===v.slice(2):grpOf(e)===v.slice(2));
function renderCont(){
  const box=$('#cBox'),esc0=$('#cEsc')?.value,resp0=$('#cResp')?.value; // a atualização automática não desfaz a escolha
  if(!S.cont){
    const opts=[['','Todo o estoque'],...LOCAIS.map(l=>['l:'+l[0],locN(l[0])])]; // só ambientes; contagem antiga por grupo continua aparecendo no histórico
    box.innerHTML=`<div class="grid"><form class="card" id="fC"><h3 style="margin-top:0">Nova contagem</h3><p class="note" style="margin-top:0">Escolha o que vai contar e leia ou digite o código de cada etiqueta encontrada. No fim, o app mostra o que não foi achado.</p><label for="cEsc">O que contar</label><select id="cEsc">${opts.map(([v,t])=>`<option value="${esc(v)}">${esc(t)}</option>`).join('')}</select><label for="cResp">Responsável</label><input id="cResp" list="respL"><div class="acts"><button class="pri">Começar contagem</button></div></form>
    <div><h3 style="margin-top:0">Contagens anteriores</h3>${S.contagens.length?`<table class="stack"><thead><tr><th>Data</th><th>Escopo</th><th class="num">Esperadas</th><th class="num">Achadas</th><th class="num">Não achadas</th><th class="num">Vencidas</th><th>Quem</th></tr></thead><tbody>${S.contagens.slice(0,30).map(c=>`<tr><td>${fdt(c.fim)}</td><td>${esc(escopoN(c.escopo))}</td><td class="num">${c.esperadas}</td><td class="num">${c.achadas}</td><td class="num">${(c.faltando||[]).length}</td><td class="num">${c.vencidas||0}</td><td>${esc(c.resp||'')}</td></tr>`).join('')}</tbody></table>`:'<div class="empty">Nenhuma contagem ainda.</div>'}</div></div>`;
    if(esc0!=null){$('#cEsc').value=esc0;$('#cResp').value=resp0}else $('#cResp').value=USER;
    $('#fC').onsubmit=ev=>{ev.preventDefault();S.cont={ini:Date.now(),escopo:$('#cEsc').value,resp:$('#cResp').value.trim(),lidas:[]};saveCont();renderCont();$('#cScan').focus()};
    return}
  const c=S.cont,esp=Object.values(S.etq).filter(e=>noEscopo(e,c.escopo)),lid=new Set(c.lidas.map(l=>l.cod));
  const falt=esp.filter(e=>!lid.has(e.cod)),venc=c.lidas.filter(l=>l.st==='vencida').length;
  box.innerHTML=`<p class="note" style="margin-top:0">${esc(escopoN(c.escopo))} · começou ${fdt(c.ini)}${c.resp?' · '+esc(c.resp):''}</p>
  <div class="tiles"><div class="tile"><b>${esp.length}</b><span>Esperadas</span></div><div class="tile"><b>${c.lidas.length}</b><span>Lidas</span></div><div class="tile today"><b>${falt.length}</b><span>Faltam</span></div><div class="tile late"><b>${venc}</b><span>Vencidas achadas</span></div></div>
  <form class="scan" id="fCS"><input id="cScan" placeholder="Leia ou digite o código da etiqueta" aria-label="Código da etiqueta" autocomplete="off"><button type="button" class="cam" data-cam="cScan">Ler com a câmera</button><button class="pri">Contar</button></form>
  <div class="acts" style="margin:0 0 16px"><button type="button" class="pri" id="cFim">Finalizar contagem</button><button type="button" id="cCan">Cancelar</button></div>
  <div class="grid"><div><h3 style="margin-top:0">Lidas</h3><div class="list">${c.lidas.length?c.lidas.slice().reverse().map(l=>`<div class="item ${l.st==='vencida'?'late':l.st==='válida'?'ok':''}" style="grid-template-columns:minmax(0,1fr) auto"><div><div class="n">${esc(l.nome||l.cod)}</div><div class="d">${esc(l.cod)}</div></div><span class="pill ${l.st==='vencida'?'p-late':l.st==='válida'?'p-ok':'p-mid'}">${esc(l.st)}</span></div>`).join(''):'<div class="empty">Nada lido ainda.</div>'}</div></div>
  <div><h3 style="margin-top:0">Ainda não encontradas</h3><div class="list">${falt.length?falt.sort((a,b)=>a.nome.localeCompare(b.nome,'pt')).map(e=>`<div class="item" style="grid-template-columns:minmax(0,1fr) auto"><div><div class="n">${esc(e.nome)}</div><div class="d">${esc(e.cod)} · ${esc(consN(e.cons))} · ${e.val?'val. '+fdt(e.val):'sem validade'}</div></div></div>`).join(''):'<div class="empty">Tudo encontrado.</div>'}</div></div></div>`;
  $('#fCS').onsubmit=ev=>{ev.preventDefault();let cod=codeOf($('#cScan').value);$('#cScan').value='';if(!cod)return;
    if(lid.has(cod)){toast('Esta etiqueta já foi contada.');return}
    const e=S.etq[cod];const st=!e?'desconhecida':!noEscopo(e,c.escopo)?'fora do escopo':venceu(e)?'vencida':'válida';
    c.lidas.push({cod,nome:e?e.nome:'',st});saveCont();renderCont();toast(e?`${e.nome}: ${st==='fora do escopo'?'o lugar é '+locInfo(localEtq(e))[1]:st}`:'Código não encontrado entre as etiquetas ativas.');$('#cScan').focus()};
  $('#cCan').onclick=async()=>{const i=await ask('Cancelar a contagem?','O que foi lido até agora será perdido.',['Cancelar contagem','Voltar']);if(i===0){S.cont=null;saveCont();renderCont()}};
  $('#cFim').onclick=async()=>{const i=await ask('Finalizar contagem',`${falt.length} etiqueta(s) não foram encontradas. Quer marcá-las como "não encontrada" e tirá-las do estoque?`,['Finalizar e marcar','Finalizar sem alterar','Voltar']);if(i==null||i===2)return;
    if(i===0)baixaVarias(falt.map(e=>e.id),'nao_encontrada');
    const id='C'+uid();const doc={id,ini:c.ini,fim:Date.now(),escopo:c.escopo,resp:c.resp,esperadas:esp.length,achadas:c.lidas.filter(l=>l.st==='válida'||l.st==='vencida').length,vencidas:venc,faltando:falt.map(e=>e.cod),marcou:i===0,lidas:c.lidas.map(l=>l.cod+':'+l.st)};
    S.cont=null;saveCont();await put('contagens',id,doc);toast('Contagem salva.')}
}

/* ---------- Produtos ---------- */
function renderProd(){
  $('#subL').innerHTML=[...new Set(prodList().map(p=>p.sub).filter(Boolean))].map(g=>`<option value="${esc(g)}">`).join('');
  $('#grpL').innerHTML=[...new Set([...grupos(),G_LIMP])].map(g=>`<option value="${esc(g)}">`).join('');
  const q=$('#pBusca').value.trim().toLowerCase();const ps=prodList().filter(p=>!q||p.nome.toLowerCase().includes(q));
  $('#pTab').innerHTML=ps.length?`<table class="stack"><thead><tr><th>Produto</th><th>Padrão</th><th>Validades</th><th></th></tr></thead><tbody>${ps.map(p=>`<tr><td><div class="pn">${thumb(p)}<div><b>${esc(p.nome)}</b><br><span class="note">${esc([[p.grupo,p.sub].filter(Boolean).join(' / '),p.tipo,p.un,p.cx?`fardo c/ ${p.cx}${p.qp?' × '+fnum(p.qp)+' '+(p.un||''):''}`:'',p.ctl?'controlado':''].filter(Boolean).join(' · '))}</span></div></div></td><td>${esc(consN(p.pad))}<br><span class="note">${esc(locN(localDe(p)))}</span></td><td>${CONS.filter(c=>num(p.val?.[c[0]])!=null).map(c=>esc(c[1])+' '+esc(p.val[c[0]])+(c[0]==='quente'?'h':'d')).join(' · ')||'–'}</td><td><button class="sm" data-ed="${esc(p.id)}">Editar</button></td></tr>`).join('')}</tbody></table>`:`<div class="empty">${Object.keys(S.prod).length?'Nenhum produto encontrado.':'Nenhum produto cadastrado ainda. Use o formulário ao lado.'}</div>`;
}
function fillP(p){S.editP=p?p.id:null;$('#pGrp').value=p?.grupo||'';$('#pSub').value=p?.sub||'';$('#pCtl').checked=!!p?.ctl;$('#pTit').textContent=p?'Editar produto':'Novo produto';$('#pNome').value=p?.nome||'';{const t=p?.tipo==='Em processo'?'Pré-preparo':p?.tipo==='Produção própria'?'Pronto da cozinha':(p?.tipo||'Pronto da cozinha');$('#pTipo').value=t;}$('#pUn').value=p?.un||'kg';$('#pMin').value=p?.min??'';$('#pCx').value=p?.cx??'';$('#pQp').value=p?.qp??'';$('#pPad').value=p?.pad||'resfriado';$('#pLoc').value=p?.loc||'';pLocAuto();for(const c of CONS)$('#v-'+c[0]).value=p?.val?.[c[0]]??'';$('#pDel').hidden=!p;fichaFill(p);S.fotoPend=null;$('#pFotoMsg').textContent=p&&p.foto?'Foto guardada no Drive da empresa.':'';$('#pFotoBtn').textContent=p&&p.mini?'📷 Trocar foto':'📷 Tirar foto do produto';$('#pFotoV').innerHTML=thumb(p||{grupo:$('#pGrp').value},'g')}
$('#pBusca').addEventListener('input',renderProd);
const pLocAuto=()=>{$('#pLoc').options[0].textContent='Automático: '+locInfo(localDe({grupo:$('#pGrp').value.trim(),pad:$('#pPad').value}))[1]};
$('#pGrp').addEventListener('input',pLocAuto);$('#pPad').addEventListener('change',pLocAuto);
/* ---------- Foto do produto ---------- */
async function reduz(f,max,q,quad){const img=await createImageBitmap(f,{imageOrientation:'from-image'}).catch(()=>createImageBitmap(f));let sx=0,sy=0,sw=img.width,sh=img.height;
  if(quad){const m=Math.min(sw,sh);sx=(sw-m)/2;sy=(sh-m)/2;sw=sh=m}const k=Math.min(1,max/Math.max(sw,sh));const cv=document.createElement('canvas');cv.width=Math.round(sw*k);cv.height=Math.round(sh*k);
  cv.getContext('2d').drawImage(img,sx,sy,sw,sh,0,0,cv.width,cv.height);return cv.toDataURL('image/jpeg',q)}
async function enviaFoto(b64,p,antiga){const r=await fetch(CONN.u,{method:'POST',body:JSON.stringify({k:CONN.k,foto:{b64,pid:p.id,nome:p.nome,antiga:antiga||''}})});return r.json()}
$('#pFotoBtn').addEventListener('click',()=>{$('#pFotoIn').value='';$('#pFotoIn').click()});
$('#pFotoIn').addEventListener('change',async()=>{const f=$('#pFotoIn').files[0];if(!f)return;try{const mini=await reduz(f,96,.7,true),full=await reduz(f,800,.8,false);S.fotoPend={mini,b64:full.split(',')[1]};$('#pFotoV').innerHTML=`<img class="th g" src="${mini}" alt="">`;$('#pFotoMsg').textContent='Foto pronta. Toque em Salvar produto para guardar.'}catch{toast('Não consegui abrir a foto.')}});
$('#pGrp').addEventListener('input',()=>{if(!S.fotoPend&&!(S.prod[S.editP]||{}).mini)$('#pFotoV').innerHTML=thumb({grupo:$('#pGrp').value},'g')});
$('#pFotoV').addEventListener('click',async()=>{const p=S.prod[S.editP];if(!p||!p.foto||S.fotoPend)return;try{$('#pFotoMsg').textContent='Abrindo a foto grande…';const j=await api({acao:'foto',id:p.foto});if(j.ok){$('#dT').textContent=p.nome;$('#dP').innerHTML=`<img src="data:image/jpeg;base64,${j.b64}" alt="" style="max-width:100%;border-radius:10px">`;$('#dA').innerHTML='<button data-i="0">Fechar</button>';$('#dA').onclick=()=>$('#dlg').close();$('#dlg').showModal()}$('#pFotoMsg').textContent='Foto guardada no Drive da empresa.'}catch{$('#pFotoMsg').textContent='Sem internet para abrir a foto grande.'}});
/* ---------- Ficha técnica ---------- */
const BASEU={g:['kg',.001],kg:['kg',1],ml:['L',.001],L:['L',1]};
function conv(q,de,para){if(q==null)return null;if(de===para)return q;const a=BASEU[de],b=BASEU[para];if(a&&b&&a[0]===b[0])return q*a[1]/b[1];return q}
const resta=e=>num(e.rest??e.qtd);
function custoDe(pid){const p=S.prod[pid];if(!p)return null;let best=null;for(const e of S.all)if(e.pid===pid&&e.custoUn!=null&&(!best||e.criado>best.criado))best=e;return best?conv(1,p.un,best.un)*best.custoUn:null}
/* custo por unidade da etiqueta: o dela ou, sem ele, o último do produto */
function custoEtq(e){if(e.custoUn!=null)return e.custoUn;const c=custoDe(e.pid);return c==null?null:c*conv(1,e.un,S.prod[e.pid].un)}
function nomesIns(){const m=new Map(),cnt={};for(const p of prodList())if(p.grupo!=='Embalagens'||1)cnt[p.nome]=(cnt[p.nome]||0)+1;
  for(const p of prodList()){const n=cnt[p.nome]>1?`${p.nome} (cód ${p.id.replace(/^S/,'')})`:p.nome;m.set(n,p.id)}S.insNome=m;S.insRev=new Map([...m].map(([n,id])=>[id,n]));return m}
const fiRow=(it)=>{const p=it&&S.prod[it.pid];return`<div class="fi"><input list="insL" placeholder="Ingrediente" aria-label="Ingrediente" value="${esc(p?S.insRev.get(p.id)||p.nome:'')}"><input inputmode="decimal" placeholder="Qtd" aria-label="Quantidade" value="${it&&it.q!=null?esc(fnum(it.q)):''}"><span class="un">${esc(p?p.un||'':'')}</span><button type="button" class="sm" data-rm aria-label="Remover">×</button></div>`};
function fichaFill(p){nomesIns();$('#insL').innerHTML=[...S.insNome.keys()].map(n=>`<option value="${esc(n)}">`).join('');const f=p&&p.ficha;$('#pRend').value=f&&f.rend!=null?fnum(f.rend):'';$('#pFicha').innerHTML=(f&&f.itens&&f.itens.length?f.itens:[null]).map(fiRow).join('');fichaUpd()}
function fichaRows(){return[...$('#pFicha').querySelectorAll('.fi')].map(r=>{const[a,b]=r.querySelectorAll('input');const nm=a.value.trim();return{r,nm,pid:S.insNome&&S.insNome.get(nm),q:num(b.value)}})}
function fichaUpd(){$('#pRendL').textContent=`A receita rende (${$('#pUn').value})`;$('#pFichaW').hidden=$('#pTipo').value==='Insumo';let tot=0,sem=[];
  for(const x of fichaRows()){const p=x.pid&&S.prod[x.pid];x.r.querySelector('.un').textContent=p?p.un||'':'';if(p&&x.q){const c=custoDe(p.id);if(c==null)sem.push(p.nome);else tot+=c*x.q}}
  const rend=num($('#pRend').value);const ok=fichaRows().some(x=>x.pid&&x.q);
  $('#pFichaCusto').textContent=!ok?'':`Custo da receita: R$ ${fnum(Math.round(tot*100)/100)}`+(rend?` · R$ ${fnum(Math.round(tot/rend*100)/100)} por ${$('#pUn').value}`:'')+(sem.length?` · sem preço de compra ainda: ${sem.slice(0,4).join(', ')}${sem.length>4?'…':''} (o custo aparece quando houver recebimento com valor pago)`:'')}
function fichaLer(){if($('#pTipo').value==='Insumo')return null;const rs=fichaRows().filter(x=>x.nm||x.q!=null);if(!rs.length)return null;
  const bad=rs.find(x=>!x.pid);if(bad){toast(`Ingrediente não encontrado: "${bad.nm||'(vazio)'}". Escolha um da lista.`);bad.r.querySelector('input').focus();return false}
  const semq=rs.find(x=>!(x.q>0));if(semq){toast('Preencha a quantidade de '+S.prod[semq.pid].nome+'.');semq.r.querySelectorAll('input')[1].focus();return false}
  const rend=num($('#pRend').value);if(!(rend>0)){toast('Preencha quanto a receita rende.');$('#pRend').focus();return false}
  return{rend,itens:rs.map(x=>({pid:x.pid,q:x.q}))}}
$('#pFichaAdd').addEventListener('click',()=>{$('#pFicha').insertAdjacentHTML('beforeend',fiRow(null));$('#pFicha').lastElementChild.querySelector('input').focus()});
$('#pFicha').addEventListener('click',ev=>{const b=ev.target.closest('button[data-rm]');if(b){b.parentElement.remove();fichaUpd()}});
$('#pFicha').addEventListener('input',fichaUpd);$('#pRend').addEventListener('input',fichaUpd);$('#pUn').addEventListener('change',fichaUpd);$('#pTipo').addEventListener('change',fichaUpd);
// Produção: quanto vai gastar de cada ingrediente
function planoFicha(){const p=S.prod[$('#eProd').value];if(!p||!p.ficha||!p.ficha.itens?.length||S.ori==='recebimento')return null;
  const n=Math.max(1,Math.min(200,parseInt($('#eCop').value)||1)),q=num($('#eQtd').value);const tot=q!=null?conv(q*n,$('#eUn').value,p.un):null;
  if(!(tot>0))return{p,sem:true};const fat=tot/p.ficha.rend;
  const itens=p.ficha.itens.map(it=>{const ing=S.prod[it.pid];if(!ing)return null;const need=it.q*fat;const tem=Object.values(S.etq).filter(e=>e.pid===it.pid).reduce((s,e)=>s+(conv(resta(e),e.un,ing.un)||0),0);const cu=custoDe(it.pid);return{pid:it.pid,nome:ing.nome,un:ing.un,need,tem,cu,custo:cu!=null?cu*need:null}}).filter(Boolean);
  const custo=itens.reduce((s,x)=>s+(x.custo||0),0),fora=p.ficha.itens.length-itens.length;return{p,tot,itens,custo,fora,parcial:fora>0||itens.some(x=>x.custo==null)}}
const r2=n=>fnum(Math.round(n*1000)/1000);
function ficUpd(){const pl=planoFicha();$('#fic').hidden=!pl;if(!pl)return;
  if(pl.sem){$('#ficL').innerHTML='<p class="note">Preencha a quantidade produzida para o app calcular os ingredientes.</p>';return}
  $('#ficL').innerHTML=`<table class="ftab"><thead><tr><th>Ingrediente</th><th class="num">Usa</th><th class="num">Tem</th><th class="num">Custo</th></tr></thead><tbody>${pl.itens.map(x=>`<tr><td>${esc(x.nome)}</td><td class="num">${esc(r2(x.need)+' '+x.un)}</td><td class="num ${x.tem+1e-9<x.need?'falta':''}">${esc(r2(x.tem))}</td><td class="num">${x.custo!=null?'R$ '+esc(fnum(Math.round(x.custo*100)/100)):'–'}</td></tr>`).join('')}</tbody></table><p class="note">Produzindo ${esc(r2(pl.tot)+' '+pl.p.un)}. Custo ${pl.parcial?'parcial ':''}R$ ${esc(fnum(Math.round(pl.custo*100)/100))} · R$ ${esc(fnum(Math.round(pl.custo/pl.tot*100)/100))} por ${esc(pl.p.un)}.${pl.itens.some(x=>x.tem+1e-9<x.need)?' Em vermelho: o estoque registrado não tem tudo; o app dá baixa no que houver.':''}</p>${pl.fora?`<p class="aviso">⚠️ ${pl.fora} ingrediente${pl.fora>1?'s':''} desta receita não ${pl.fora>1?'existem':'existe'} mais no cadastro. Corrija a ficha técnica em Produtos.</p>`:''}`}
for(const id of['eQtd','eCop','eUn'])$('#'+id).addEventListener('input',ficUpd);$('#eUn').addEventListener('change',ficUpd);
// dá baixa nos ingredientes (primeiro o que vence antes) e devolve o resumo com custo
function consomeFicha(pl,ref,skip){const now=Date.now(),out=[];
  for(const x of pl.itens){if(skip&&skip.has(x.pid))continue;let need=x.need,custo=0,conhecido=true;const ing=S.prod[x.pid];const fts=[];
    const ls=Object.values(S.etq).filter(e=>e.pid===x.pid&&resta(e)>0).sort(porVal);
    for(const e of ls){if(need<=1e-9)break;const have=conv(resta(e),e.un,ing.un);const take=Math.min(have,need);need-=take;fts.push({cod:e.cod,q:r3(take)});
      const cu=e.custoUn!=null?e.custoUn/conv(1,e.un,ing.un):x.cu;if(cu!=null)custo+=cu*take;else conhecido=false;
      const left=have-take;const o=left<=1e-9?{...e,rest:0,status:'usado',mov:now,baixaPor:USER,usoEm:ref}:{...e,rest:Math.round(conv(left,ing.un,e.un)*1000)/1000,mov:now,usoEm:ref};
      aplica('etiquetas',e.id,o);fila.push({col:'etiquetas',id:e.id,obj:o})}
    if(need>1e-9){if(x.cu!=null)custo+=x.cu*need;else conhecido=false}
    out.push({pid:x.pid,nome:x.nome,q:Math.round(x.need*1000)/1000,un:x.un,falta:need>1e-9?Math.round(need*1000)/1000:0,custo:conhecido?Math.round(custo*100)/100:null,fontes:fts})}
  return out}
$('#pTab').addEventListener('click',ev=>{const b=ev.target.closest('button[data-ed]');if(b){fillP(S.prod[b.dataset.ed]);$('#pNome').focus()}});
$('#pNovo').addEventListener('click',()=>fillP(null));
$('#pDel').addEventListener('click',async()=>{const p=S.prod[S.editP];if(!p)return;const i=await ask('Excluir '+p.nome+'?','As etiquetas já geradas continuam no estoque.',['Excluir','Cancelar']);if(i===0){await del('produtos',p.id);fillP(null);toast('Produto excluído.')}});
$('#fP').addEventListener('submit',async ev=>{ev.preventDefault();const nome=$('#pNome').value.trim();if(!nome)return;const id=S.editP||('P'+uid());const val={};for(const c of CONS){const v=num($('#v-'+c[0]).value);if(v!=null)val[c[0]]=v}
  const p={...(S.prod[id]||{}),id,nome,grupo:$('#pGrp').value.trim(),sub:$('#pSub').value.trim(),ctl:$('#pCtl').checked,tipo:$('#pTipo').value,un:$('#pUn').value,min:num($('#pMin').value),cx:num($('#pCx').value),qp:num($('#pQp').value),pad:$('#pPad').value,loc:$('#pLoc').value,val,mov:Date.now()};delete p.ficha;const fic=fichaLer();if(fic===false)return;if(fic)p.ficha=fic;const ant=S.prod[id];if(ant&&ant.mini){p.mini=ant.mini;p.foto=ant.foto}if(S.fotoPend){p.mini=S.fotoPend.mini;const fp=S.fotoPend;S.fotoPend=null;try{const j=await enviaFoto(fp.b64,p,ant&&ant.foto);if(j&&j.ok)p.foto=j.id;else throw 0}catch{toast('Sem internet: a foto pequena foi salva; a grande não foi para o Drive.')}}
  await put('produtos',id,p);toast('Produto salvo.');fillP(null)});

/* ---------- Ajustes ---------- */
const eqRow=p=>`<div class="eq"><select aria-label="Figura">${ICOS.map(x=>`<option value="${x}"${x===(p.ico||'')?' selected':''}>${x||'Aa'}</option>`).join('')}</select><input placeholder="Nome" value="${esc(p.n||'')}" aria-label="Nome"><input placeholder="PIN (opcional)" inputmode="numeric" maxlength="4" value="${esc(p.pin||'')}" aria-label="PIN"><label class="eqg"><input type="checkbox" data-g${p.g?' checked':''}> Gestor</label><button type="button" class="sm" data-rm>Remover</button></div>`;
function fillA(){const c=S.cfg;$('#aSt').value=c.status||'';$('#aImp').value=c.impressora||'';$('#aBal').value=c.balanca||'';$('#aBalMin').value=c.balMin!=null?fnum(c.balMin):'';$('#aBalE').value=c.balE!=null?fnum(c.balE):'';$('#aNome').value=c.nome||'';$('#aCnpj').value=c.cnpj||'';$('#aFone').value=c.fone||'';$('#aEnd').value=c.end||'';$('#aTam').value=[...$('#aTam').options].some(o=>o.value===c.tam)?c.tam:'custom';$('#aW').value=c.w;$('#aH').value=c.h;$('#aFol').value=c.folha||'rolo';$('#aQr').checked=c.qr!==false;$('#aPerg').checked=c.perguntar!==false;$('#aCus').style.display=$('#aTam').value==='custom'?'':'none';
  const eq=equipe();$('#aEq').innerHTML=(eq.length?eq:[{n:'',pin:''}]).map(eqRow).join('')}
$('#fA').addEventListener('input',()=>{S.aSujo=true});
$('#aEqAdd').addEventListener('click',()=>{S.aSujo=true;$('#aEq').insertAdjacentHTML('beforeend',eqRow({}));$('#aEq').lastElementChild.querySelector('input').focus()});
$('#aEq').addEventListener('click',ev=>{const b=ev.target.closest('button[data-rm]');if(b){S.aSujo=true;b.parentElement.remove()}});
$('#aTam').addEventListener('change',()=>{const v=$('#aTam').value;$('#aCus').style.display=v==='custom'?'':'none';if(v!=='custom'){const[w,h]=v.split('x');$('#aW').value=w;$('#aH').value=h}});
$('#fA').addEventListener('submit',async ev=>{ev.preventDefault();const w=Math.max(20,Math.min(200,+$('#aW').value||60)),h=Math.max(15,Math.min(250,+$('#aH').value||40));
  const eq=[...$('#aEq').querySelectorAll('.eq')].map(r=>{const[a,b]=r.querySelectorAll('input'),ic=r.querySelector('select').value;const o={n:a.value.trim(),pin:b.value.replace(/\D/g,'').slice(0,4)};if(ic)o.ico=ic;if(r.querySelector('input[data-g]').checked)o.g=true;return o}).filter(p=>p.n);
  if(eq.some(p=>p.g)&&!eq.some(p=>p.g&&p.n===USER)){toast(USER?'Marque você também ('+USER+') como gestor, senão você perde o acesso aos Ajustes.':'Toque em "Quem está usando?" e escolha seu nome antes de marcar gestores.');return}
  const c={...S.cfg,impressora:$('#aImp').value.trim(),balanca:$('#aBal').value.trim(),balMin:num($('#aBalMin').value),balE:num($('#aBalE').value),status:$('#aSt').value.trim(),nome:$('#aNome').value.trim(),cnpj:$('#aCnpj').value.trim(),fone:$('#aFone').value.trim(),end:$('#aEnd').value.trim(),equipe:eq,resp:eq.map(p=>p.n).join(', '),perguntar:$('#aPerg').checked,tam:$('#aTam').value,w,h,folha:$('#aFol').value,qr:$('#aQr').checked};
  S.aSujo=false;await put('config','geral',c);const semPin=eq.filter(p=>p.g&&!p.pin).map(p=>p.n);toast((eq.length?'Ajustes salvos. Equipe: '+eq.map(p=>p.n).join(', ')+'.':'Ajustes salvos.')+(semPin.length?' Atenção: coloque PIN no gestor '+semPin.join(', ')+'.':''));aplicaPerfil()});
$('#aConMostra').addEventListener('click',()=>{const box=$('#aConQr');box.hidden=!box.hidden;if(box.hidden)return;const q=qrcode(0,'L');q.addData(linkConexao());q.make();$('#aConImg').innerHTML=q.createSvgTag({cellSize:4,margin:2,scalable:true})});
$('#aConCopia').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(linkConexao());toast('Link copiado. Envie só para quem pode usar o estoque.')}catch{toast('Não consegui copiar neste aparelho.')}});
$('#aSai').addEventListener('click',async()=>{const n=fila.length;const i=await ask('Desconectar este aparelho?',n?`Atenção: ${n} registro(s) ainda não foram enviados e serão perdidos.`:'Os dados continuam na planilha. Para usar de novo, será preciso ler o QR de conexão.',['Desconectar','Cancelar']);if(i!==0)return;
  for(const k of[CON,LS,FILA,CK])try{localStorage.removeItem(k)}catch{}location.hash='';location.reload()});

/* ---------- link do QR da etiqueta ---------- */
async function abrirCodigo(cod){
  const e=S.etq[cod];
  if(!e){const o=S.all.find(x=>x.cod===cod);toast(o?`${o.nome}: já teve baixa (${stInfo(o.status)[1].toLowerCase()}).`:'Etiqueta não encontrada.');return}
  const em=S.cont&&noEscopo(e,S.cont.escopo);
  const btns=em?['Contar nesta contagem','Usado','Descartado','Origem','Fechar']:['Usado','Descartado','Reimprimir','Origem','Fechar'];
  const i=await ask(e.nome,`${consN(e.cons)} · ${e.val?'validade '+fdt(e.val)+' · '+prazo(e.val)[1]:'sem validade'} · ${e.cod}`,btns);if(i==null)return;const a=btns[i];
  if(a==='Origem'){mostraOrigem(e);return}if(a==='Usado')baixa(cod,'usado');else if(a==='Descartado')baixa(cod,'descartado');else if(a==='Reimprimir')baixarPDF([e]);
  else if(a.startsWith('Contar')){location.hash='contagem';setTimeout(()=>{const inp=$('#cScan');if(inp){inp.value=cod;inp.form.requestSubmit()}},50)}}
function checaPend(){if(S.pend&&S.loaded&&!$('#dlg').open&&!$('#qDlg').open){const c=S.pend;S.pend=null;abrirCodigo(c)}}

/* ---------- Rendimento (de qual caixa saiu e quanto pesou) ---------- */
S.rd=[];
function rdUpd(){const p=S.prod[$('#eProd').value];$('#rdW').hidden=!(S.ori!=='recebimento'&&p&&p.tipo!=='Insumo');rdRes()}
function rdRender(){$('#rdL').innerHTML=S.rd.map((x,i)=>{const e=S.etq[x.cod]||S.all.find(y=>y.cod===x.cod)||{};return`<div class="rdi"><span>${thumb(S.prod[e.pid]||{grupo:e.grupo})} <b>${esc(e.nome||x.cod)}</b> · ${esc(x.cod)}${e.forn?' · '+esc(e.forn):''}${e.lote?' · lote '+esc(e.lote):''}</span><span><b>${esc(fnum(x.q)+' '+(e.un||''))}</b> <button type="button" class="sm" data-rdx="${i}" aria-label="Remover">×</button></span></div>`}).join('');rdRes()}
function rdRes(){const el=$('#rdRes');if(!el)return;if(!S.rd.length||$('#rdW').hidden){el.textContent='';return}
  const qIn=S.rd.reduce((a,x)=>{const e=S.etq[x.cod];return a+(e?conv(x.q,e.un,'kg'):0)},0),n=Math.max(1,parseInt($('#eCop').value)||1),q=num($('#eQtd').value);
  if(!(q>0)){el.textContent=`Entrada: ${fnum(r3(qIn))} kg. Preencha a quantidade produzida para ver a perda.`;return}
  const qOut=conv(q*n,$('#eUn').value,'kg');el.textContent=`Entrada: ${fnum(r3(qIn))} kg · saída: ${fnum(r3(qOut))} kg · perda: ${fnum(Math.round((1-qOut/qIn)*1000)/10)}%`}
function rdAdd(){const cod=codeOf($('#rdCod').value);if(!cod)return;const e=S.etq[cod];if(!e){toast('Etiqueta não encontrada entre as ativas.');return}
  if(e.pid===$('#eProd').value){toast('Essa etiqueta é do próprio produto que está sendo feito.');return}if(S.rd.some(x=>x.cod===cod)){toast('Essa caixa já está na lista.');return}
  const tem=resta(e),q=num($('#rdQ').value)??tem;if(!(q>0)){toast('Informe o peso usado.');return}if(tem!=null&&q>tem+1e-6){toast(`Na caixa só resta ${fnum(tem)} ${e.un}.`);return}
  S.rd.push({cod,q});$('#rdCod').value='';$('#rdQ').value='';rdRender()}
function consomeRd(ref){const now=Date.now(),ins=[];let custo=0,ok=true,qIn=0;
  for(const x of S.rd){const e=S.etq[x.cod];if(!e)continue;const tem=resta(e),left=tem!=null?tem-x.q:0;
    const o=left<=1e-9?{...e,rest:0,status:'usado',mov:now,baixaPor:USER,usoEm:ref}:{...e,rest:r3(left),mov:now,usoEm:ref};aplica('etiquetas',e.id,o);fila.push({col:'etiquetas',id:e.id,obj:o});
    const cu=custoEtq(e);if(cu!=null)custo+=cu*x.q;else ok=false;qIn+=conv(x.q,e.un,'kg');
    ins.push({cod:e.cod,pid:e.pid,nome:e.nome,forn:e.forn||'',nf:e.nf||'',lote:e.lote||'',sif:e.sif||'',q:x.q,un:e.un,custoUn:cu})}
  return{ins,qIn:r3(qIn),un:'kg',custo:ok?Math.round(custo*100)/100:null}}
$('#rdAdd').addEventListener('click',rdAdd);$('#rdCod').addEventListener('keydown',ev=>{if(ev.key==='Enter'){ev.preventDefault();$('#rdQ').focus()}});$('#rdQ').addEventListener('keydown',ev=>{if(ev.key==='Enter'){ev.preventDefault();rdAdd()}});
$('#rdCam').addEventListener('click',()=>abrirCamera(t=>{$('#rdCod').value=codeOf(t);const e=S.etq[codeOf(t)];$('#rdQ').placeholder=e&&resta(e)!=null?'resta '+fnum(resta(e))+' '+e.un:'Peso usado';$('#rdQ').focus()}));
$('#rdL').addEventListener('click',ev=>{const b=ev.target.closest('button[data-rdx]');if(b){S.rd.splice(+b.dataset.rdx,1);rdRender()}});
for(const id of['eQtd','eCop'])$('#'+id).addEventListener('input',rdRes);
function renderDs(){const lim=Date.now()-90*864e5,g={};for(const e of S.all)if(e.status==='descartado'&&(e.mov||0)>=lim){const o=g[e.pid||e.nome]??={nome:e.nome,n:0,q:0,un:e.un,v:0,sem:0};o.n++;const q=num(e.rest??e.qtd)||0;o.q+=conv(q,e.un,o.un)||0;const cu=custoEtq(e);if(cu!=null)o.v+=cu*q;else o.sem++}
  const rows=Object.values(g).sort((a,b)=>b.v-a.v||b.n-a.n),tv=rows.reduce((a,o)=>a+o.v,0);
  $('#dsTab').innerHTML=rows.length?`<p class="note" style="margin-top:0">Total descartado: <b>R$ ${brl(tv)}</b> em ${rows.reduce((a,o)=>a+o.n,0)} etiquetas.</p><table class="stack"><thead><tr><th>Produto</th><th class="num">Etiquetas</th><th class="num">Quantidade</th><th class="num">Valor</th></tr></thead><tbody>${rows.map(o=>`<tr><td><b>${esc(o.nome)}</b></td><td class="num">${o.n}</td><td class="num">${esc(fnum(r3(o.q))+' '+(o.un||''))}</td><td class="num">${o.v?'R$ '+brl(o.v):'–'}${o.sem?' <span class="note">('+o.sem+' sem custo)</span>':''}</td></tr>`).join('')}</tbody></table>`:'<div class="empty">Nenhum descarte nos últimos 90 dias.</div>'}
function renderRd(){renderDs();const lim=Date.now()-90*864e5,g={};
  for(const e of S.all)if(e.rend&&e.criado>=lim)for(const x of e.rend.ins){const k=e.pid+'|'+x.pid+'|'+(x.forn||'');const o=g[k]??={out:e.nome,in:x.nome,forn:x.forn||'(sem fornecedor)',n:0,qi:0,qo:0,c:0,cq:0};
    const share=e.rend.qIn>0?conv(x.q,x.un,'kg')/e.rend.qIn:0;o.n++;o.qi+=conv(x.q,x.un,'kg');o.qo+=e.rend.qOut*share;if(x.custoUn!=null){o.c+=x.custoUn*x.q;o.cq+=e.rend.qOut*share}}
  const rows=Object.values(g).sort((a,b)=>a.out.localeCompare(b.out,'pt')||((1-b.qo/b.qi)-(1-a.qo/a.qi)));
  $('#rdTab').innerHTML=rows.length?`<table class="stack"><thead><tr><th>Produto feito</th><th>Matéria-prima</th><th>Fornecedor</th><th class="num">Vezes</th><th class="num">Entrou</th><th class="num">Saiu</th><th class="num">Perda</th><th class="num">Custo real/kg</th></tr></thead><tbody>${rows.map(o=>`<tr><td><b>${esc(o.out)}</b></td><td>${esc(o.in)}</td><td>${esc(o.forn)}</td><td class="num">${o.n}</td><td class="num">${fnum(r3(o.qi))} kg</td><td class="num">${fnum(r3(o.qo))} kg</td><td class="num"><b>${fnum(Math.round((1-o.qo/o.qi)*1000)/10)}%</b></td><td class="num">${o.cq>0?'R$ '+brl(o.c/o.cq):'–'}</td></tr>`).join('')}</tbody></table>`:'<div class="empty">Ainda não há produção com rendimento informado.</div>'}

/* ---------- Rastreabilidade: de onde veio e para onde foi ---------- */
const porCod=cod=>S.all.find(e=>e.cod===cod);
function origem(e,nivel=0,vis=new Set()){if(!e||vis.has(e.cod)||nivel>6)return'';vis.add(e.cod);const ind='&nbsp;'.repeat(nivel*4);
  const linha=`${ind}${nivel?'↳ ':''}<b>${esc(e.nome)}</b> · ${esc(e.cod)} · ${e.origem==='recebimento'?'recebido':'feito'} ${fd(e.criado||e.man)}${e.forn?' · '+esc(e.forn):''}${e.nf?' · NF '+esc(e.nf):''}${e.lote?' · lote '+esc(e.lote):''}${e.sif?' · SIF '+esc(e.sif):''}${e.resp?' · '+esc(e.resp):''}<br>`;
  const fs=e.fontes||[];return linha+fs.map(f=>{const x=porCod(f.cod);return x?origem(x,nivel+1,vis):`${'&nbsp;'.repeat((nivel+1)*4)}↳ ${esc(f.cod)} (fora do histórico deste aparelho)<br>`}).join('')}
function destinos(cods){const out=[],vis=new Set(cods);let fr=[...cods];while(fr.length){const nx=[];for(const e of S.all)if(!vis.has(e.cod)&&(e.fontes||[]).some(f=>fr.includes(f.cod))){vis.add(e.cod);out.push(e);nx.push(e.cod)}fr=nx}return out}
function mostraOrigem(e){$('#dT').textContent='Origem de '+e.nome;$('#dP').innerHTML=`<div style="font-size:14px;line-height:1.6">${origem(e)}</div>`+((e.fontes||[]).length?'':'<p class="note">Sem matéria-prima registrada (recebimento ou produção sem ficha/rendimento).</p>');$('#dA').innerHTML='<button data-i="0">Fechar</button>';$('#dA').onclick=()=>$('#dlg').close();if(!$('#dlg').open)$('#dlg').showModal()}
function rastrear(t){t=String(t||'').trim().toLowerCase();if(!t)return;const base=S.all.filter(e=>e.origem==='recebimento'&&[e.lote,e.nf,e.forn,e.sif,e.cod].some(v=>v&&String(v).toLowerCase()===t||(v&&t.length>=4&&String(v).toLowerCase().includes(t))));
  const ds=destinos(base.map(e=>e.cod));
  $('#trRes').innerHTML=!base.length?'<p class="note">Nada encontrado nos recebimentos deste aparelho (últimos 120 dias).</p>':`<p class="note">${base.length} recebimento(s) encontrado(s) e ${ds.length} produto(s) feito(s) com eles.</p><table class="stack"><thead><tr><th>Etiqueta</th><th>Produto</th><th>Tipo</th><th>Data</th><th>Situação</th></tr></thead><tbody>${[...base,...ds].map(e=>`<tr><td>${esc(e.cod)}</td><td><b>${esc(e.nome)}</b>${e.forn?'<br><span class="note">'+esc([e.forn,e.nf?'NF '+e.nf:'',e.lote?'lote '+e.lote:''].filter(Boolean).join(' · '))+'</span>':''}</td><td>${e.origem==='recebimento'?'Recebido':'Feito'}</td><td>${fd(e.criado||e.man)}</td><td>${e.status==='ativo'?'<b>no estoque</b>':esc(stInfo(e.status)[1])}</td></tr>`).join('')}</tbody></table>`}

/* ---------- Recebimento por nota fiscal (XML da NF-e) ---------- */
const brl=n=>(+n||0).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});
const r3=n=>Math.round(n*1000)/1000;
/* nome do fornecedor de uma nota: vale o do cadastro (pelo CNPJ); sem cadastro, o nome que veio na nota */
const nomeLimpo=t=>{t=String(t||'');for(let i=0;i<3;i++)t=t.replace(/&amp;/gi,'&');return t.replace(/\s+/g,' ').trim()};
const fornCnpj=cnpj=>{const d=soDig(cnpj);return d?Object.values(L.forn||{}).find(f=>soDig(f.cnpj)===d):null};
const nomeNF=(cnpj,nome)=>fornCnpj(cnpj)?.nome||nomeLimpo(nome)||'CNPJ '+cnpj;
const nfPend=()=>Object.values(L.nf||{}).filter(n=>!n.recebida).sort((a,b)=>b.emi-a.emi);
function nfBtnUpd(){$('#eNfW').hidden=S.ori!=='recebimento';const n=nfPend().length;$('#eNfN').textContent=n?`(${n} nova${n>1?'s':''})`:''}
const UNF={KG:['kg',1],KGS:['kg',1],G:['kg',.001],GR:['kg',.001],L:['L',1],LT:['L',1],ML:['L',.001],UN:['un',1],UND:['un',1],UNID:['un',1],PC:['un',1],PCA:['un',1]};
function fatorPadrao(it,p){const u=UNF[String(it.un||'').toUpperCase().trim()];
  if(!u)return p.cx>0&&p.qp>0?p.cx*p.qp:(p.cx>0&&p.un==='un'?p.cx:null);
  if(u[0]==='un')return p.un==='un'?1:(p.qp>0?p.qp:null);
  const b=BASEU[p.un];return b&&b[0]===u[0]?u[1]/b[1]:null}
function nfMapa(cnpj,cod){for(const p of Object.values(S.prod))for(const m of(p.nfMap||[]))if(m.cnpj===cnpj&&m.cod===cod)return{pid:p.id,f:m.f};return null}
const dataTxt=ms=>{const d=new Date(ms);return`${pad(d.getDate())}/${pad(d.getMonth()+1)}/${d.getFullYear()}`};
const isoDia=ms=>{const d=new Date(ms);return`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`};
function parseDia(t){const d=String(t||'').replace(/\D/g,'');if(d.length===8||d.length===6)return fimDia(+d.slice(4),+d.slice(2,4),+d.slice(0,2));return null}
function nfDefPes(r){const p=S.prod[r.pid];if(!p||!(r.f>0))return'';const tot=r3(r.it.q*r.f);if(p.qp>0){const k=Math.round(tot/p.qp);if(k>=1&&k<=200&&Math.abs(k*p.qp-tot)<.001*Math.max(1,tot))return Array(k).fill(fnum(p.qp)).join('; ')}return fnum(tot)}
function nfAbrirDlg(){nomesIns();$('#insL').innerHTML=[...S.insNome.keys()].map(n=>`<option value="${esc(n)}">`).join('');nfLista();if(!$('#nfDlg').open)$('#nfDlg').showModal()}
function nfLista(){S.nfAt=null;$('#nfT').textContent='Receber por nota fiscal';const ps=nfPend();
  $('#nfB').innerHTML=`<button type="button" class="pri" id="nfCam" style="width:100%">📷 Ler o código de barras da DANFE</button><label for="nfCh">Ou digite a chave de acesso (44 números)</label><input id="nfCh" inputmode="numeric" autocomplete="off"><h3>Notas que chegaram</h3>`+
  (ps.length?'<div class="nfl">'+ps.map(n=>`<button type="button" data-nf="${esc(n.id)}"><b>${esc(nomeNF(n.cnpj,n.fornNome))}</b> · NF ${esc(n.num)}<br><span class="note">${fd(n.emi)} · ${n.nItens} ${n.nItens===1?'item':'itens'} · R$ ${brl(n.vNF)}</span></button>`).join('')+'</div>':'<p class="note">Nenhuma nota nova. As notas chegam do Gmail (etiqueta COMPRAS/NFE) a cada 15 minutos.</p>')}
function nfPorChave(t){const ch=String(t||'').replace(/\D/g,'');const m=ch.match(/\d{44}/);if(!m){toast('Não achei a chave de 44 números.');return}
  const n=L.nf[m[0]];if(!n){toast('Nota ainda não chegou no app. Ela vem do Gmail em até 15 minutos depois do e-mail. Confira se o XML está na etiqueta COMPRAS/NFE.');return}
  if(n.recebida){toast(`Esta nota já foi recebida${n.por?' por '+n.por:''} em ${fd(n.recebidaEm||n.mov)}.`);return}nfAbre(n.id)}
function nfAbre(id){const n=L.nf[id];if(!n)return;S.nfAt=id;S.nfChk={...(n.receb||{})};const ign=new Set(S.cfg.nfIgn||[]);
  S.nfRows=n.itens.map(it=>{const m=nfMapa(n.cnpj,it.cod),p=m&&S.prod[m.pid];const lt=(it.lotes||[])[0];const r={it,on:!ign.has(n.cnpj+'|'+it.cod),pid:p?p.id:'',f:m?m.f:null,cons:p?p.pad||'resfriado':'resfriado',lote:lt&&lt.lote||'',valTxt:lt&&lt.val?dataTxt(parseLocal(lt.val+'T12:00')):''};if(p&&r.f==null)r.f=fatorPadrao(it,p);r.pes=nfDefPes(r);return r});
  nfRender()}
function nfRender(){const n=L.nf[S.nfAt];$('#nfT').textContent=`${nomeNF(n.cnpj,n.fornNome)} · NF ${n.num}`;
  $('#nfB').innerHTML=`<button type="button" class="sm" id="nfVolta">← Outras notas</button><p class="note">${fd(n.emi)} · R$ ${brl(n.vNF)} · desmarque o que não vai para o estoque (ex.: revenda). O app lembra na próxima nota.</p>`+S.nfRows.map((r,i)=>{const it=r.it,p=S.prod[r.pid];
    return`<div class="nfi ${r.on?'':'off'}" data-i="${i}"><div class="top"><input type="checkbox" data-k="on" ${r.on?'checked':''} aria-label="Receber este item">${p?thumb(p):''}<div><b>${esc(it.nome)}</b><div class="note" style="margin-top:2px">${esc(fnum(it.q)+' '+it.un)} × R$ ${brl(it.vUn)} = R$ ${brl(it.v)} · cód. ${esc(it.cod)}${it.info?' · '+esc(it.info):''}</div></div></div>`+
    (!r.on?'':`<label>Produto do app</label><input list="insL" data-k="prod" value="${esc(p?S.insRev.get(p.id)||p.nome:'')}" placeholder="Escolha o produto da lista">`+(!p?'':`<div class="row"><div><label>1 ${esc(it.un)} = quantos ${esc(p.un)}?</label><input data-k="f" inputmode="decimal" value="${r.f!=null?esc(fnum(r.f)):''}"></div><div><label>Conservação</label><select data-k="cons">${CONS.map(c=>`<option value="${c[0]}" ${c[0]===r.cons?'selected':''}>${c[1]}</option>`).join('')}</select></div></div>
    <p class="note">Guardar em: <b>${esc(locN(localDe(p,r.cons)))}</b></p>
    <label>${esc(p.un)} em cada etiqueta (separe com ;)${r.f>0?` · nota: ${esc(fnum(r3(it.q*r.f))+' '+p.un)}`:''}</label><input data-k="pes" inputmode="decimal" value="${esc(r.pes)}"><div class="aviso" data-av>${nfAviso(r)}</div>
    <div class="row"><div><label>Lote</label><input data-k="lote" value="${esc(r.lote)}"></div><div><label>Validade${semValRec(p)?' (opcional)':' da embalagem'}</label><input data-k="val" inputmode="numeric" placeholder="dd/mm/aaaa" maxlength="10" value="${esc(r.valTxt)}"></div></div>`))+`</div>`}).join('')+
  nfChkHtml()+`<div class="nfs"><div class="acts" style="margin-top:0"><button type="button" class="pri" data-salva="1">Salvar e baixar PDF</button><button type="button" data-salva="0">Só salvar no estoque</button></div><p class="note" id="nfTot"></p></div>`;nfTot()}
/* conferência da entrega: checklist rápido + nota do fornecedor */
const CHK=[['temp','🌡️ Chegou na temperatura certa'],['emb','📦 Embalagens fechadas e limpas'],['val','📅 Validades boas'],['qtd','⚖️ Quantidade igual à nota'],['hora','🕗 Chegou no horário combinado']];
function nfChkHtml(){const c=S.nfChk||{};
  return`<div class="chk" id="nfChk"><h3>✅ Conferência da entrega</h3><p class="note">Toque em Sim ou Não. Leva 10 segundos e ajuda a cobrar o fornecedor.</p>
    ${CHK.map(([k,t])=>`<div class="chkl"><span>${t}</span><div class="chkb"><button type="button" class="sm${c[k]===true?' sim':''}" data-ck="${k}" data-v="1" aria-pressed="${c[k]===true}">Sim</button><button type="button" class="sm${c[k]===false?' nao':''}" data-ck="${k}" data-v="0" aria-pressed="${c[k]===false}">Não</button></div></div>`).join('')}
    <div class="row"><div><label for="nfCkT">Temperatura medida (°C, opcional)</label><input id="nfCkT" inputmode="decimal" value="${c.tempC!=null?esc(fnum(c.tempC)):''}" placeholder="ex.: 4"></div><div><label>Nota do fornecedor nesta entrega</label><div class="estrelas">${[1,2,3,4,5].map(i=>`<button type="button" data-nota="${i}" class="${(c.nota||0)>=i?'on':''}" aria-label="${i} estrela${i>1?'s':''}">★</button>`).join('')}</div></div></div>
    <label for="nfCkObs">O que aconteceu? (se teve problema)</label><input id="nfCkObs" value="${esc(c.obs||'')}" placeholder="ex.: 2 caixas amassadas, chegou às 11h">
  </div>`}
function nfChkFill(){const el=$('#nfChk');if(el)el.outerHTML=nfChkHtml()}
const nfChkVazio=()=>{const c=S.nfChk||{};return!CHK.some(([k])=>c[k]!=null)&&!c.nota&&c.tempC==null&&!c.obs};
const recebProb=r=>CHK.some(([k])=>r[k]===false);
/* entregas conferidas por fornecedor: fid -> {n, notas:[...], prob} */
function recebPorForn(desde){const out={};const fs=fornList();for(const n of Object.values(L.nf||{})){const r=n.receb;if(!r||!(r.em>=(desde||0)))continue;const f=fs.find(x=>x.cnpj&&soDig(x.cnpj)===soDig(n.cnpj))||fs.find(x=>semAc(x.nome)===semAc(n.fornNome||''));if(!f)continue;
    const o=out[f.id]??={n:0,notas:[],prob:0,ult:null};o.n++;if(r.nota)o.notas.push(r.nota);if(recebProb(r)){o.prob++;if(!o.ult||r.em>o.ult.em)o.ult={...r,num:n.num}}}
  for(const o of Object.values(out))o.media=o.notas.length?o.notas.reduce((a,b)=>a+b,0)/o.notas.length:null;return out}
const estrelasTxt=m=>m==null?'–':'★ '+m.toLocaleString('pt-BR',{maximumFractionDigits:1});
function nfQts(r){return String(r.pes||'').split(';').map(x=>num(x.trim())).filter(x=>x>0)}
function nfAviso(r){const p=S.prod[r.pid];if(!p)return'';const ps=nfQts(r),sm=r3(ps.reduce((a,b)=>a+b,0)),tot=r.f>0?r3(r.it.q*r.f):null;const av=[];
  if(tot!=null&&ps.length&&Math.abs(sm-tot)>.01)av.push(`Soma das etiquetas: ${fnum(sm)} ${p.un} (nota: ${fnum(tot)} ${p.un}).`);const b=balAviso(ps,p.un);if(b)av.push(b);return esc(av.join(' '))}
function nfTot(){const n=S.nfRows.filter(r=>r.on&&S.prod[r.pid]).reduce((a,r)=>a+nfQts(r).length,0);const el=$('#nfTot');if(el)el.textContent=n?`${n} etiqueta${n>1?'s':''} no total.`:''}
$('#eNfBtn').addEventListener('click',nfAbrirDlg);
$('#nfX').addEventListener('click',()=>$('#nfDlg').close());
$('#nfB').addEventListener('click',ev=>{const t=ev.target;const b=t.closest('button[data-nf]');if(b){nfAbre(b.dataset.nf);return}
  if(t.closest('#nfCam')){abrirCamera(x=>{nfAbrirDlg();nfPorChave(x)},'nf');return}
  if(t.closest('#nfVolta')){nfLista();return}
  const ck=t.closest('button[data-ck]');if(ck){const k=ck.dataset.ck,v=ck.dataset.v==='1';S.nfChk[k]=S.nfChk[k]===v?undefined:v;nfChkFill();return}
  const nt=t.closest('button[data-nota]');if(nt){const v=+nt.dataset.nota;S.nfChk.nota=S.nfChk.nota===v?0:v;nfChkFill();return}
  const sv=t.closest('button[data-salva]');if(sv)nfSalvar(sv.dataset.salva==='1')});
$('#nfB').addEventListener('input',ev=>{const t=ev.target;if(t.id==='nfCkT'){S.nfChk.tempC=t.value.trim()?num(t.value):null;return}if(t.id==='nfCkObs'){S.nfChk.obs=t.value.slice(0,300);return}if(t.id==='nfCh'){if(t.value.replace(/\D/g,'').length>=44)nfPorChave(t.value);return}
  const box=t.closest('.nfi');if(!box)return;const r=S.nfRows[+box.dataset.i],k=t.dataset.k;
  if(k==='pes'){r.pes=t.value;box.querySelector('[data-av]').innerHTML=nfAviso(r);nfTot()}
  else if(k==='lote')r.lote=t.value;
  else if(k==='val'){const d=t.value.replace(/\D/g,'').slice(0,8);t.value=d.length>4?d.slice(0,2)+'/'+d.slice(2,4)+'/'+d.slice(4):d.length>2?d.slice(0,2)+'/'+d.slice(2):d;r.valTxt=t.value}
  else if(k==='f'){r.f=num(t.value);r.pes=nfDefPes(r);const pi=box.querySelector('[data-k=pes]');if(pi)pi.value=r.pes;box.querySelector('[data-av]').innerHTML=nfAviso(r);nfTot()}});
$('#nfB').addEventListener('change',ev=>{const t=ev.target;const box=t.closest('.nfi');if(!box)return;const r=S.nfRows[+box.dataset.i],k=t.dataset.k;
  if(k==='on'){r.on=t.checked;nfRender()}
  else if(k==='prod'){const id=S.insNome.get(t.value.trim());if(!id){toast('Escolha um produto da lista.');return}const p=S.prod[id];r.pid=id;r.cons=p.pad||'resfriado';r.f=fatorPadrao(r.it,p);r.pes=nfDefPes(r);nfRender()}
  else if(k==='cons'){r.cons=t.value;nfRender()}});
async function nfSalvar(pdf){const n=L.nf[S.nfAt];if(!n)return;if(n.recebida){toast(`Esta nota já foi recebida${n.por?' por '+n.por:''}.`);nfLista();return}
  const now=Date.now(),list=[],prodUp={},ign=new Set(S.cfg.nfIgn||[]);const resp=$('#eResp').value.trim()||USER||'';
  for(const r of S.nfRows){const key=n.cnpj+'|'+r.it.cod;if(!r.on){ign.add(key);continue}ign.delete(key);const p=S.prod[r.pid];
    if(!p){toast('Escolha o produto do app para: '+r.it.nome);return}
    if(!(r.f>0)){toast(`Preencha quantos ${p.un} tem 1 ${r.it.un} em: ${r.it.nome}`);return}
    const ps=nfQts(r);if(!ps.length){toast('Preencha as quantidades das etiquetas de: '+p.nome);return}if(ps.length>200){toast('Muitas etiquetas em '+p.nome+' (máximo 200).');return}
    const vt=r.valTxt?parseDia(r.valTxt):null;if(r.valTxt&&!vt){toast('Validade inválida em: '+p.nome);return}
    const val=vt;if(!val&&!semValRec(p)){toast('Falta a validade de: '+p.nome);return}if(val&&val<=now){toast('A validade de '+p.nome+' já passou. Confira a data.');return}
    const custoUn=Math.round(r.it.vUn/r.f*100)/100;
    for(const q of ps){const id='LP'+uid();list.push({nome:p.nome,pid:p.id,cons:r.cons,qtd:q,un:p.un,man:now,val,lote:r.lote.trim(),resp,forn:nomeNF(n.cnpj,n.fornNome),sif:'',vo:vt?isoDia(vt):'',obs:'',origem:'recebimento',nf:n.num,nfChave:n.id,grupo:p.grupo||'',por:USER,preco:Math.round(custoUn*q*100)/100,custoUn,id,cod:id,status:'ativo',criado:now,mov:now})}
    const base=prodUp[p.id]||p;prodUp[p.id]={...base,nfMap:[...(base.nfMap||[]).filter(x=>!(x.cnpj===n.cnpj&&x.cod===r.it.cod)),{cnpj:n.cnpj,cod:r.it.cod,f:r.f}],mov:now}}
  if(!list.length){toast('Nenhum item marcado para receber.');return}
  const ops=[...list.map(e=>({col:'etiquetas',id:e.id,obj:e})),...Object.values(prodUp).map(p=>({col:'produtos',id:p.id,obj:p})),{col:'notas',id:n.id,obj:{...n,recebida:true,por:USER,recebidaEm:now,mov:now,...(nfChkVazio()?{}:{receb:{...S.nfChk,por:resp||USER,em:now}})}}];
  const ig=[...ign];if(JSON.stringify(ig.sort())!==JSON.stringify([...(S.cfg.nfIgn||[])].sort()))ops.push({col:'config',id:'geral',obj:{...(L.cfg||{}),nfIgn:ig}});
  for(const o of ops){aplica(o.col,o.id,o.obj);fila.push(o)}filaSave();lsSave();localDerive();envia();$('#nfDlg').close();
  toast(`${list.length} etiqueta${list.length>1?'s':''} da NF ${n.num} salva${list.length>1?'s':''} no estoque.`);if(pdf)await baixarPDF(list)}

/* ---------- Cotações e pedidos de compra ---------- */
// Cada preço lançado vira um registro (histórico). O preço atual de um fornecedor é o último lançado por ele.
const reais=n=>n==null||!isFinite(n)?'–':'R$ '+n.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});
const preco=v=>{let s=String(v??'').replace(/[R$\s]/g,'');if(!s)return null;if(s.includes(','))s=s.replace(/\./g,'').replace(',','.');const n=parseFloat(s);return isFinite(n)&&n>0?Math.round(n*10000)/10000:null};
const pctTxt=p=>(p>0?'+':'')+Math.round(p*100)+'%';
const DIAS_VELHA=30;
const fornList=()=>Object.values(L.forn||{}).sort((a,b)=>a.nome.localeCompare(b.nome,'pt'));
const fornNome=fid=>(L.forn?.[fid]||{}).nome||'Fornecedor excluído';
const CQ={aba:lsGet('lapo-cq-aba','painel'),abre:null,ped:lsGet('lapo-pedido',{}),pedTodos:false,lanF:'',edF:null};
/* preços atuais: pid -> [{fid,preco,data,obs,velha}] do mais barato ao mais caro */
function precosAtuais(){const ult={};for(const c of Object.values(L.cot||{})){if(!L.forn?.[c.fid]||!S.prod[c.pid])continue;const k=c.pid+'|'+c.fid;if(!ult[k]||c.data>ult[k].data)ult[k]=c}
  const m={},lim=Date.now()-DIAS_VELHA*864e5;for(const c of Object.values(ult))(m[c.pid]??=[]).push({fid:c.fid,preco:c.preco,data:c.data,obs:c.obs||'',velha:c.data<lim});
  for(const a of Object.values(m))a.sort((x,y)=>x.preco-y.preco);return m}
/* último preço pago na nota fiscal (recebimentos), por unidade do produto */
function ultPago(){const m={};for(const e of S.all||[])if(e.origem==='recebimento'&&e.pid&&e.custoUn!=null&&(!m[e.pid]||e.criado>m[e.pid].criado))m[e.pid]={preco:conv(1,S.prod[e.pid]?.un||e.un,e.un)*e.custoUn,forn:e.forn||'',criado:e.criado};return m}
function cqServidorOk(){return !L.srv||L.srv.cot!==false}
function renderCot(){
  if(!$('#v-cotacoes').classList.contains('on'))return;
  const gr=cqGrupo(CQ.aba);for(const b of document.querySelectorAll('#cqAbas button'))b.classList.toggle('on',b.dataset.a===gr);for(const a of document.querySelectorAll('nav a[data-cq]'))a.classList.toggle('on',a.dataset.cq===gr);
  $('#cqCad').hidden=gr!=='cad';for(const b of document.querySelectorAll('#cqCad button'))b.classList.toggle('on',b.dataset.a===CQ.aba);
  for(const x of['painel','comparar','rodada','lancar','notas','pedido','fornecedores','pedidos'])$('#cq-'+x).hidden=cqGrupo(x)!==gr||(gr==='cad'&&x!==CQ.aba);
  $('#cqAviso').hidden=cqServidorOk();
  const foco=document.activeElement&&document.activeElement.closest('#v-cotacoes');
  if(CQ.aba==='painel')renderPainel();renderCqComparar();if(CQ.aba==='rodada'){nomesIns();if(!$('#insL').options.length)$('#insL').innerHTML=[...S.insNome.keys()].map(n=>`<option value="${esc(n)}">`).join('');renderCqRodada()}renderCqForn(foco&&document.activeElement.closest('#cq-fornecedores'));renderCqPedidos();
  if(!(foco&&document.activeElement.closest('#cqPedL')))renderCqPedido();
  if(!(foco&&document.activeElement.closest('#cq-lancar')))renderCqLancarTopo();
}
function cqGrupos(sel){const g=grupos();const el=$(sel);const v=el.value;el.innerHTML='<option value="">Todos os grupos</option>'+g.map(x=>`<option${x===v?' selected':''}>${esc(x)}</option>`).join('')}
/* --- comparar --- */
function renderCqComparar(){
  cqGrupos('#cqGrp');const pa=precosAtuais(),pg=ultPago(),q=semAc($('#cqBusca').value.trim()),g=$('#cqGrp').value,soRep=$('#cqRep').checked;
  const rep=new Set(saldos().filter(r=>(r.min>0&&r.q<r.min)||(r.ate&&r.ate<Date.now()+7*864e5)).map(r=>r.p.id));
  const ids=Object.keys(pa).filter(pid=>{const p=S.prod[pid];return p&&(!q||semAc(p.nome).includes(q))&&(!g||p.grupo===g)&&(!soRep||rep.has(pid))}).sort((a,b)=>S.prod[a].nome.localeCompare(S.prod[b].nome,'pt'));
  const todos=Object.values(pa);let econ=0;for(const a of todos)if(a.length>1)econ++;
  $('#cqTiles').innerHTML=[['',todos.length,'Produtos com preço'],['',fornList().length,'Fornecedores'],['ok',econ,'Com 2 ou mais preços para comparar'],['today',todos.filter(a=>a.some(x=>x.velha)).length,`Com preço de mais de ${DIAS_VELHA} dias`]].map(([c,n,t])=>`<div class="tile ${c}"><b>${n}</b><span>${t}</span></div>`).join('');
  if(!ids.length){$('#cqTab').innerHTML=`<div class="empty">${todos.length?'Nenhum produto encontrado com esse filtro.':'Ainda não há preços. Cadastre os fornecedores e use <b>Lançar preços</b>.'}</div>`;return}
  $('#cqTab').innerHTML=`<div class="cql">${ids.map(pid=>{const p=S.prod[pid],a=pa[pid],b=a[0],c=a[a.length-1],pago=pg[pid];
    const dif=a.length>1&&b.preco>0?(c.preco-b.preco)/b.preco:0;const ab=CQ.abre===pid;
    return`<div class="cqi${ab?' ab':''}"><button type="button" class="cqh" data-pid="${esc(pid)}" aria-expanded="${ab}">
      <span class="cqn">${thumb(p)}<span><b>${esc(p.nome)}</b><small>${esc([p.grupo,'por '+(p.un||'un')].filter(Boolean).join(' · '))}</small></span></span>
      <span class="cqb"><small>Mais barato</small><b>${reais(b.preco)}</b><span>${esc(fornNome(b.fid))}${b.velha?' <i class="pill p-tom">antigo</i>':''}</span></span>
      <span class="cqo">${a.length>1?`<small>${a.length} fornecedores</small><span>até ${reais(c.preco)} <i class="pill p-late">${pctTxt(dif)}</i></span>`:'<small>Só 1 preço</small>'}${pago?`<span class="note">Pago na última NF: ${reais(pago.preco)}${pago.preco>b.preco*1.005?` <i class="pill p-tom">${pctTxt((pago.preco-b.preco)/b.preco)}</i>`:''}</span>`:''}</span></button>
      ${ab?cqDetalhe(pid,a):''}</div>`}).join('')}</div>`}
function cqDetalhe(pid,a){const p=S.prod[pid];const h=Object.values(L.cot||{}).filter(c=>c.pid===pid&&L.forn?.[c.fid]).sort((x,y)=>y.data-x.data);
  const min=a[0].preco;
  const lin=a.map((x,i)=>`<tr><td>${i===0?'🏆 ':''}<b>${esc(fornNome(x.fid))}</b>${x.obs?`<br><span class="note">${esc(x.obs)}</span>`:''}</td><td class="num"><b>${reais(x.preco)}</b>/${esc(p.un||'un')}</td><td class="num">${i?`<span class="pill p-late">${pctTxt((x.preco-min)/min)}</span>`:'<span class="pill p-ok">melhor</span>'}</td><td>${fd(x.data)}${x.velha?' <span class="pill p-tom">antigo</span>':''}</td></tr>`).join('');
  const hist=h.slice(0,30).map(c=>`<tr><td>${fd(c.data)}</td><td>${esc(fornNome(c.fid))}</td><td class="num">${reais(c.preco)}</td><td>${esc(c.origem==='nf'?c.obs:(c.por||''))}</td><td><button type="button" class="sm" data-delc="${esc(c.id)}" title="Apagar este preço">Apagar</button></td></tr>`).join('');
  return`<div class="cqd"><table class="stack"><thead><tr><th>Fornecedor</th><th class="num">Preço atual</th><th class="num">Diferença</th><th>Cotado em</th></tr></thead><tbody>${lin}</tbody></table>
    ${cqGrafico(h)}
    <h4>Histórico de preços</h4><table class="stack"><thead><tr><th>Data</th><th>Fornecedor</th><th class="num">Preço</th><th>Origem / quem lançou</th><th></th></tr></thead><tbody>${hist}</tbody></table>
    <div class="acts"><button type="button" class="pri sm" data-pedir="${esc(pid)}">Colocar no pedido</button></div></div>`}
/* gráfico simples do preço ao longo do tempo, uma linha por fornecedor */
function cqGrafico(h){const pts=h.filter(c=>c.preco>0);if(pts.length<2)return'';const fs=[...new Set(pts.map(c=>c.fid))];
  const t0=Math.min(...pts.map(c=>c.data)),t1=Math.max(...pts.map(c=>c.data)),p0=Math.min(...pts.map(c=>c.preco)),p1=Math.max(...pts.map(c=>c.preco));
  const W=600,H=160,ml=8,mr=8,mt=12,mb=22,X=t=>ml+(t1>t0?(t-t0)/(t1-t0):.5)*(W-ml-mr),Y=v=>mt+(p1>p0?1-(v-p0)/(p1-p0):.5)*(H-mt-mb);
  const cores=['#c4161c','#2563a8','#2f6a3a','#c25a00','#6b3fa0','#0e7c86','#8a6d00'];
  const ls=fs.map((f,i)=>{const s=pts.filter(c=>c.fid===f).sort((a,b)=>a.data-b.data);const cor=cores[i%cores.length];
    return`<polyline fill="none" stroke="${cor}" stroke-width="2.5" points="${s.map(c=>X(c.data).toFixed(1)+','+Y(c.preco).toFixed(1)).join(' ')}"/>${s.map(c=>`<circle cx="${X(c.data).toFixed(1)}" cy="${Y(c.preco).toFixed(1)}" r="4" fill="${cor}"><title>${esc(fornNome(f))}: ${reais(c.preco)} em ${fd(c.data)}</title></circle>`).join('')}`}).join('');
  return`<h4>Evolução do preço</h4><div class="cqg"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Gráfico do preço ao longo do tempo"><line x1="${ml}" x2="${W-mr}" y1="${H-mb}" y2="${H-mb}" stroke="currentColor" stroke-opacity=".2"/><text x="${ml}" y="${H-6}" font-size="12" fill="currentColor" opacity=".6">${fd(t0)}</text><text x="${W-mr}" y="${H-6}" font-size="12" fill="currentColor" opacity=".6" text-anchor="end">${fd(t1)}</text>${ls}</svg>
    <div class="cqleg">${fs.map((f,i)=>`<span><i style="background:${cores[i%cores.length]}"></i>${esc(fornNome(f))}</span>`).join('')}<span class="note">de ${reais(p0)} a ${reais(p1)}</span></div></div>`}
/* --- painel de compras --- */
const MES_N=['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'];
const mesIni=(t,k=0)=>{const d=new Date(t);return new Date(d.getFullYear(),d.getMonth()+k,1).getTime()};
const ALTA_LIM=0.10;
/* compras das notas ligadas aos produtos: uma linha por produto e nota (soma as linhas repetidas da mesma nota) */
function nfCompras(){const g={};for(const [id,c] of Object.entries(L.cot||{})){if(c.origem!=='nf'||!(c.q>0)||!(c.preco>0)||!S.prod[c.pid])continue;const ch=id.slice(1).split('_')[0];
    const o=g[c.pid+'|'+ch]??={pid:c.pid,ch,fid:c.fid,data:c.data,num:(c.obs||'').replace(/^NF\s*/,''),q:0,v:0};o.q+=c.q;o.v+=c.q*c.preco}
  return Object.values(g).map(o=>({...o,preco:o.v/o.q}))}
/* variação de cada produto: última compra comparada com a compra anterior (qualquer fornecedor) */
function variacoes(cs){const por={};for(const c of cs)(por[c.pid]??=[]).push(c);const out=[];
  for(const [pid,a] of Object.entries(por)){if(a.length<2)continue;a.sort((x,y)=>x.data-y.data);const u=a[a.length-1],ant=a[a.length-2];out.push({pid,u,ant,var:(u.preco-ant.preco)/ant.preco})}
  return out}
function altasPreco(cs){const lim=Date.now()-30*864e5;return variacoes(cs||nfCompras()).filter(x=>x.var>=ALTA_LIM&&x.u.data>=lim).sort((a,b)=>b.var-a.var)}
const altaKey=x=>x.pid+'|'+x.u.ch;
function altasNovas(){const vis=new Set(lsGet('lapo-altas-visto',[]));return altasPreco().filter(x=>!vis.has(altaKey(x)))}
function renderAltaAlerta(){const el=$('#alertaPreco');if(!el)return;const a=altasNovas();if(!a.length){el.hidden=true;el.innerHTML='';return}el.hidden=false;
  const ex=a.slice(0,2).map(x=>`${esc(S.prod[x.pid].nome)} ${pctTxt(x.var)}`).join(', ');
  el.innerHTML=`📈 <b>${a.length} produto${a.length>1?'s':''} ${a.length>1?'vieram':'veio'} mais de 10% mais caro${a.length>1?'s':''}</b> que na compra anterior (${ex}${a.length>2?'…':''}). <a href="#cotacoes" data-alta="ver">Ver no painel</a> · <a href="#" data-alta="ok">Já vi</a>`}
/* economia nas cotações fechadas: preço escolhido comparado com a média dos preços recebidos */
function econRodada(r){let e=0;const mel=rdMelhores(r);for(const it of r.itens||[]){const a=mel[it.pid]||[];if(a.length<2||!(it.q>0))continue;const ch=rdEscolha(r,it,a);const med=a.reduce((s,x)=>s+x.v,0)/a.length;if(ch)e+=(med-ch.v)*it.q}return e}
function svgBarras(d,fmt){if(!d.length)return'';const W=600,H=190,ml=6,mr=6,mt=26,mb=24,max=Math.max(...d.map(x=>x.v),1),bw=(W-ml-mr)/d.length,g=Math.min(10,bw*.25);
  return`<svg class="pnb" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(d.map(x=>x.l+': '+fmt(x.v)).join('; '))}"><line x1="${ml}" x2="${W-mr}" y1="${H-mb}" y2="${H-mb}" stroke="currentColor" stroke-opacity=".25"/>${d.map((x,i)=>{const h=(H-mt-mb)*x.v/max,X=ml+i*bw+g/2,Y=H-mb-h,w=bw-g;
    return`<g><title>${esc(x.l)}: ${esc(fmt(x.v))}</title><rect x="${X.toFixed(1)}" y="${(H-mb-(H-mt-mb)).toFixed(1)}" width="${w.toFixed(1)}" height="${(H-mt-mb).toFixed(1)}" fill="transparent"/>${h>0?`<path d="M${X.toFixed(1)},${H-mb} V${(Y+Math.min(4,h)).toFixed(1)} q0,-${Math.min(4,h).toFixed(1)} ${Math.min(4,h).toFixed(1)},-${Math.min(4,h).toFixed(1)} H${(X+w-Math.min(4,h)).toFixed(1)} q${Math.min(4,h).toFixed(1)},0 ${Math.min(4,h).toFixed(1)},${Math.min(4,h).toFixed(1)} V${H-mb} Z" fill="${x.on?'var(--red)':'light-dark(#e3a3a5,#7a2a2d)'}"/>`:''}
      <text x="${(X+w/2).toFixed(1)}" y="${H-7}" font-size="13" text-anchor="middle" fill="currentColor" opacity=".7">${esc(x.l)}</text>${x.on||i===d.length-1?`<text x="${(X+w/2).toFixed(1)}" y="${(Y-7).toFixed(1)}" font-size="13" font-weight="600" text-anchor="middle" fill="currentColor">${esc(fmt(x.v))}</text>`:''}</g>`}).join('')}</svg>`}
const reaisK=v=>v>=1e4?'R$ '+(v/1e3).toLocaleString('pt-BR',{maximumFractionDigits:0})+' mil':reais(v);
function hbar(v,max){return`<span class="pnh"><i style="width:${max>0?Math.max(2,v/max*100).toFixed(1):0}%"></i></span>`}
const PN={k:0,agr:'forn'};
const mesKey=t=>{const d=new Date(t);return d.getFullYear()+'-'+pad(d.getMonth()+1)};
const mesNome=t=>{const d=new Date(t);return MES_N[d.getMonth()]+'/'+String(d.getFullYear()).slice(2)};
function renderPainel(){const box=$('#pnBox');if(!box)return;if(document.activeElement&&document.activeElement.id==='pnFat')return;
  const now=Date.now(),k=PN.k,m0=mesIni(now,k),mF=mesIni(now,k+1),m1=mesIni(now,k-1),d90=now-90*864e5,atual=k===0;
  const cs=nfCompras(),noMes=(c,kk)=>c.data>=mesIni(now,kk)&&c.data<mesIni(now,kk+1),gm=kk=>cs.filter(c=>noMes(c,kk)).reduce((s,c)=>s+c.v,0);
  const gasto=gm(k),gAnt=gm(k-1),comp=gAnt>0?(gasto/gAnt-1):null;
  const rods=rdList().filter(r=>r.status==='fechada'),rMes=rods.filter(r=>(r.fechada||r.mov)>=m0&&(r.fechada||r.mov)<mF),econ=rMes.reduce((s,r)=>s+econRodada(r),0);
  const altasM=variacoes(cs).filter(x=>x.var>=ALTA_LIM&&x.u.data>=m0&&x.u.data<mF);
  const fat=(S.cfg.fat||{})[mesKey(m0)]||0,cpct=fat>0?gasto/fat:null;
  const meses=[];for(let j=k-5;j<=k;j++)meses.push({l:MES_N[new Date(mesIni(now,j)).getMonth()],v:gm(j),on:j===k});
  const vr=variacoes(cs).filter(x=>x.u.data>=d90),sobe=vr.filter(x=>x.var>0.005).sort((a,b)=>b.var-a.var).slice(0,8),desce=vr.filter(x=>x.var<-0.005).sort((a,b)=>a.var-b.var).slice(0,5);
  const dist={};for(const c of cs)if(noMes(c,k)){const key=PN.agr==='forn'?c.fid:c.pid;dist[key]=(dist[key]||0)+c.v}
  const dTop=Object.entries(dist).sort((a,b)=>b[1]-a[1]),dMax=dTop[0]?.[1]||0,dMostra=dTop.slice(0,10),dResto=dTop.slice(10).reduce((s,x)=>s+x[1],0);
  const pp={};for(const c of cs)if(c.data>=d90)pp[c.pid]=(pp[c.pid]||0)+c.v;const abc=Object.entries(pp).sort((a,b)=>b[1]-a[1]),t90=abc.reduce((s,x)=>s+x[1],0);let acc=0;
  const cls=abc.map(([pid,v])=>{acc+=v;const p=t90?acc/t90:0;return{pid,v,p,c:p<=.8||acc===v?'A':p<=.95?'B':'C'}});const pcC=c=>t90?Math.round(cls.filter(x=>x.c===c).reduce((s,x)=>s+x.v,0)/t90*100):0;const nA=cls.filter(x=>x.c==='A').length,nB=cls.filter(x=>x.c==='B').length,nC=cls.length-nA-nB;
  const r90=rdList().filter(r=>r.data>=d90),desemp={};let conv=0,resp=0;
  for(const r of r90){const mel=rdMelhores(r);for(const f of r.forns||[]){const o=desemp[f.fid]??={conv:0,resp:0,ganha:0,dif:0};const rp=rdResp(r,f.fid);if(f.env||rp){o.conv++;conv++}if(rp){o.resp++;resp++}}for(const a of Object.values(mel))if(a.length>1&&desemp[a[0].fid])desemp[a[0].fid].ganha++}
  for(const p of Object.values(L.ped||{})){if(p.data<d90)continue;const c=confPedido(p);if(c&&c.prob){const o=desemp[p.fid]??={conv:0,resp:0,ganha:0,dif:0};o.dif++}}
  const rb=recebPorForn(d90);for(const fid of Object.keys(rb))desemp[fid]??={conv:0,resp:0,ganha:0,dif:0};
  const dl=Object.entries(desemp).filter(([fid])=>L.forn?.[fid]).sort((a,b)=>((rb[b[0]]?.prob||0)-(rb[a[0]]?.prob||0))||(b[1].ganha-a[1].ganha)||(b[1].resp-a[1].resp)).slice(0,12);
  /* precisa de você */
  const pend=[];const abertas=rdList().filter(r=>r.status!=='fechada');
  for(const r of abertas){const fs=r.forns||[],nE=fs.filter(f=>!f.env&&!rdResp(r,f.fid)).length,nR=fs.filter(f=>rdResp(r,f.fid)).length,nW=fs.filter(f=>f.env&&!rdResp(r,f.fid)).length;
    if(r.auto&&nE===fs.length)pend.push(['tom',`🗓️ Cotação automática de ${fd(r.data)} pronta: revise os ${(r.itens||[]).length} produtos e envie`,'rd:'+r.id,'Revisar']);
    else if(nE)pend.push(['tom',`Cotação de ${fd(r.data)}: ${nE} fornecedor${nE>1?'es':''} ainda sem o link`,'rd:'+r.id,'Enviar']);
    else if(!rdAberta(r)||(nR&&!nW))pend.push(['ok',`Cotação de ${fd(r.data)}: ${nR} de ${fs.length} responderam. Pronta para fechar o pedido`,'rd:'+r.id,'Abrir']);
    else if(nW)pend.push(['',`Cotação de ${fd(r.data)}: esperando ${nW} fornecedor${nW>1?'es':''} responder (até ${fd(r.prazo)})`,'rd:'+r.id,'Abrir'])}
  const ca=caCfg();if(ca.on&&!caItens().length)pend.push(['late',`Cotação automática de ${fd(caProxima())} não vai abrir: a lista fixa está vazia e nada está abaixo do mínimo`,'lista','Montar lista']);
  const cp=confPend();if(cp.length)pend.push(['late',`${cp.length} nota${cp.length>1?'s':''} diferente${cp.length>1?'s':''} do pedido`,'ped','Conferir']);
  const an=altasNovas();if(an.length)pend.push(['late',`${an.length} produto${an.length>1?'s':''} subiu mais de 10% na última compra`,'altas','Ver']);
  const ab=saldos().filter(x=>x.min>0&&x.q<x.min).length;if(ab)pend.push(['tom',`${ab} produto${ab>1?'s':''} abaixo do estoque mínimo`,'nova','Nova cotação']);
  const tile=(c,v,t,s)=>`<div class="tile ${c}"><b>${v}</b><span>${t}</span>${s?`<small>${s}</small>`:''}</div>`;
  const linV=x=>{const p=S.prod[x.pid];return`<tr><td><b>${esc(p.nome)}</b><br><span class="note">${esc(fornNome(x.u.fid))} · NF ${esc(x.u.num)} · ${fd(x.u.data)}</span></td><td class="num">${reais(x.ant.preco)} → <b>${reais(x.u.preco)}</b>/${esc(p.un||'un')}</td><td class="num"><span class="pill ${x.var>=ALTA_LIM?'p-late':x.var>0?'p-tom':'p-ok'}">${pctTxt(x.var)}</span></td></tr>`};
  const opM=[];for(let j=0;j>=-11;j--)opM.push(`<option value="${j}"${j===k?' selected':''}>${j===0?'Este mês ('+mesNome(mesIni(now,0))+')':mesNome(mesIni(now,j))}</option>`);
  box.innerHTML=`<div class="pntop"><div><label for="pnMes">Período</label><select id="pnMes">${opM.join('')}</select></div><p class="note">Números das notas fiscais de compra já ligadas aos produtos e das cotações da semana.</p></div>
    <div class="card pnpend"><h3>🔔 Precisa de você</h3>${pend.length?`<ul>${pend.map(([c,t,a,b])=>`<li><span class="dot ${c}"></span><span>${esc(t)}</span><button type="button" class="sm" data-pn="${esc(a)}">${esc(b)}</button></li>`).join('')}</ul>`:'<p class="note">Nada pendente agora. 👍</p>'}</div>
    <div class="tiles pnt">${tile('',reaisK(gasto),atual?'Comprado neste mês':'Comprado em '+mesNome(m0),comp!=null?`${pctTxt(comp)} que ${mesNome(m1)}${atual?' (o mês ainda não acabou)':''}`:'')}
      ${tile('ok',reaisK(econ),'Economia nas cotações',`${rMes.length} cotação${rMes.length!==1?'ões':''} fechada${rMes.length!==1?'s':''} no período · comparado com a média dos preços recebidos`)}
      ${tile(altasM.length?'late':'',altasM.length,'Produtos que subiram mais de 10%','comparado com a compra anterior')}
      ${tile('',conv?Math.round(resp/conv*100)+'%':'–','Fornecedores que responderam',conv?`${resp} de ${conv} pedidos de preço em 90 dias`:'nenhuma cotação enviada em 90 dias')}</div>
    <div class="card pncusto"><h3>💰 Custo de compra</h3><p class="note">Digite o faturamento de ${mesNome(m0)} para ver quanto dele foi para compras.</p>
      <div class="row"><div><label for="pnFat">Faturamento de ${mesNome(m0)}</label><input id="pnFat" inputmode="decimal" placeholder="R$ 0,00" value="${fat?esc(fat.toFixed(2).replace('.',',')):''}"></div><div class="pncres">${cpct!=null?`<b class="${cpct>.4?'ruim':cpct>.3?'medio':'bom'}">${(cpct*100).toLocaleString('pt-BR',{maximumFractionDigits:1})}%</b><span>do faturamento foi para compras (${reais(gasto)} de ${reais(fat)})</span>`:'<span class="note">Ainda sem faturamento.</span>'}</div></div></div>
    <div class="png">
      <div class="card"><h3>Compras por mês</h3>${meses.some(x=>x.v>0)?svgBarras(meses,reaisK):'<div class="empty">Ainda sem notas ligadas aos produtos.</div>'}</div>
      <div class="card"><div class="pnh3"><h3>Onde foi o dinheiro</h3><div class="seg pnagr"><button type="button" class="sm${PN.agr==='forn'?' on':''}" data-agr="forn">Por fornecedor</button><button type="button" class="sm${PN.agr==='prod'?' on':''}" data-agr="prod">Por produto</button></div></div>
        ${dTop.length?`<table class="pnl"><tbody>${dMostra.map(([id,v])=>`<tr><td>${esc(PN.agr==='forn'?fornNome(id):S.prod[id]?.nome||'')}</td><td class="pnhc">${hbar(v,dMax)}</td><td class="num"><b>${reaisK(v)}</b><br><span class="note">${gasto?Math.round(v/gasto*100):0}%</span></td></tr>`).join('')}${dResto>0?`<tr><td class="note">Outros (${dTop.length-10})</td><td class="pnhc">${hbar(dResto,dMax)}</td><td class="num">${reaisK(dResto)}</td></tr>`:''}</tbody></table>`:'<div class="empty">Nenhuma compra neste período.</div>'}</div>
    </div>
    <div class="card" id="pnAltas"><h3>📈 Preços que mais subiram <span class="note">(últimos 90 dias)</span></h3><p class="note">Última compra comparada com a compra anterior do mesmo produto. Vermelho é mais de 10%.</p>
      ${sobe.length?`<table class="stack"><thead><tr><th>Produto</th><th class="num">Antes → agora</th><th class="num">Variação</th></tr></thead><tbody>${sobe.map(linV).join('')}</tbody></table>`:'<div class="empty">Nenhum preço subiu.</div>'}
      ${desce.length?`<h4>📉 Os que baixaram</h4><table class="stack"><tbody>${desce.map(linV).join('')}</tbody></table>`:''}</div>
    <div class="card"><h3>🔤 Curva ABC <span class="note">(últimos 90 dias)</span></h3><p class="note">Os produtos <b>A</b> são os poucos que pesam mais no gasto (até 80% do total). São os que mais valem a pena cotar toda semana.</p>
      ${cls.length?`<div class="pnabc"><span class="pill p-late">A: ${nA} produto${nA!==1?'s':''} · ${pcC('A')}% do gasto</span><span class="pill p-tom">B: ${nB} · ${pcC('B')}%</span><span class="pill">C: ${nC} · ${pcC('C')}%</span></div>
      <table class="stack"><thead><tr><th>Produto</th><th class="num">Gasto</th><th class="num">% do total</th><th class="num">Acumulado</th></tr></thead><tbody>${cls.filter(x=>x.c==='A').map(x=>`<tr><td><b>${esc(S.prod[x.pid].nome)}</b></td><td class="num">${reais(x.v)}</td><td class="num">${Math.round(x.v/t90*100)}%</td><td class="num">${Math.round(x.p*100)}%</td></tr>`).join('')}</tbody></table>`:'<div class="empty">Ainda sem compras nos últimos 90 dias.</div>'}</div>
    <div class="card"><h3>🚚 Desempenho dos fornecedores <span class="note">(últimos 90 dias)</span></h3><p class="note">Nota e problemas vêm da conferência feita ao receber a nota fiscal.</p>
      ${dl.length?`<table class="stack"><thead><tr><th>Fornecedor</th><th class="num">Respondeu</th><th class="num">Mais barato em</th><th class="num">Notas diferentes do pedido</th><th class="num">Nota nas entregas</th><th>Problemas na entrega</th></tr></thead><tbody>${dl.map(([fid,o])=>{const e=rb[fid];return`<tr><td><b>${esc(fornNome(fid))}</b></td><td class="num">${o.conv?o.resp+' de '+o.conv:'–'}</td><td class="num">${o.ganha} produto${o.ganha!==1?'s':''}</td><td class="num">${o.dif?`<span class="pill p-late">${o.dif}</span>`:'0'}</td><td class="num">${e?`<b class="estr">${estrelasTxt(e.media)}</b><br><span class="note">${e.n} entrega${e.n>1?'s':''}</span>`:'–'}</td><td>${e&&e.prob?`<span class="pill p-late">${e.prob}</span>${e.ult?.obs?`<br><span class="note">${esc(e.ult.obs)}</span>`:''}`:e?'<span class="pill p-ok">nenhum</span>':'–'}</td></tr>`}).join('')}</tbody></table>`:'<div class="empty">Ainda sem cotações ou entregas conferidas nos últimos 90 dias.</div>'}</div>`}
$('#pnBox').addEventListener('change',async ev=>{const t=ev.target;if(t.id==='pnMes'){PN.k=+t.value;renderPainel();return}
  if(t.id==='pnFat'){const v=t.value.trim()?preco(t.value):0;if(v==null){toast('Valor inválido.');return}const fat={...(S.cfg.fat||{})};const key=mesKey(mesIni(Date.now(),PN.k));if(v)fat[key]=v;else delete fat[key];t.blur();await put('config','geral',{...(L.cfg||{}),fat});toast('Faturamento salvo.')}});
$('#pnBox').addEventListener('click',ev=>{const b=ev.target.closest('button');if(!b)return;
  if(b.dataset.agr){PN.agr=b.dataset.agr;renderPainel();return}
  const a=b.dataset.pn;if(!a)return;
  if(a.startsWith('rd:')){CQ.aba='rodada';lsSet('lapo-cq-aba',CQ.aba);CQ.rd=a.slice(3);lsSet('lapo-cq-rd',CQ.rd);renderCot();renderCqRodada(true);scrollTo(0,0);return}
  if(a==='ped'){CQ.aba='pedidos';lsSet('lapo-cq-aba',CQ.aba);renderCot();setTimeout(()=>$('#cq-pedidos').scrollIntoView({block:'start'}),100);return}
  if(a==='lista'){CQ.aba='rodada';lsSet('lapo-cq-aba',CQ.aba);rdAbre('');renderCot();const d=$('#cqRd .caut');if(d)d.open=true;scrollTo(0,0);return}
  if(a==='altas'){$('#pnAltas').scrollIntoView({block:'start',behavior:'smooth'});lsSet('lapo-altas-visto',[...new Set([...lsGet('lapo-altas-visto',[]),...altasPreco().map(altaKey)])]);renderAltaAlerta();return}
  if(a==='nova'){CQ.aba='rodada';lsSet('lapo-cq-aba',CQ.aba);CQ.rd='';renderCot();rdNova();return}});
/* --- lançar preços --- */
function renderCqLancarTopo(){const sel=$('#cqLF'),v=CQ.lanF;sel.innerHTML='<option value="">Escolha o fornecedor…</option>'+fornList().map(f=>`<option value="${esc(f.id)}"${f.id===v?' selected':''}>${esc(f.nome)}</option>`).join('');if(v&&!L.forn?.[v]){CQ.lanF='';}
  cqGrupos('#cqLGrp');if(!$('#cqLD').value)$('#cqLD').value=isoHoje();renderCqLancar()}
const isoHoje=()=>{const d=new Date();return`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`};
function renderCqLancar(){const fid=CQ.lanF,box=$('#cqLL');$('#cqLW').hidden=!fid;if(!fid){box.innerHTML='';return}
  const pa=precosAtuais(),q=semAc($('#cqLBusca').value.trim()),g=$('#cqLGrp').value,so=$('#cqLSo').checked;
  const antes={};for(const el of box.querySelectorAll('[data-lp]'))antes[el.dataset.lp]=[el.querySelector('.lp').value,el.querySelector('.lo').value];
  const ps=prodList().filter(p=>(!q||semAc(p.nome).includes(q))&&(!g||p.grupo===g)&&(!so||(pa[p.id]||[]).some(x=>x.fid===fid)||antes[p.id]?.[0]));
  box.innerHTML=ps.length?ps.map(p=>{const meu=(pa[p.id]||[]).find(x=>x.fid===fid),melhor=(pa[p.id]||[])[0],a=antes[p.id]||['',''];
    return`<div class="cqlr" data-lp="${esc(p.id)}"><div class="cqn">${thumb(p)}<span><b>${esc(p.nome)}</b><small>${meu?`Último deste fornecedor: ${reais(meu.preco)} (${fd(meu.data)})`:'Sem preço deste fornecedor'}${melhor&&melhor.fid!==fid?` · melhor: ${reais(melhor.preco)} ${esc(fornNome(melhor.fid))}`:''}</small></span></div>
      <label class="cqin"><span>R$ por ${esc(p.un||'un')}</span><input class="lp" inputmode="decimal" placeholder="${meu?esc(fnum(meu.preco)):'0,00'}" value="${esc(a[0])}" aria-label="Preço de ${esc(p.nome)} por ${esc(p.un||'un')}"></label>
      <input class="lo" placeholder="Obs. (ex.: caixa 10 kg, prazo)" value="${esc(a[1])}" aria-label="Observação"><span class="lv"></span></div>`}).join(''):'<div class="empty">Nenhum produto encontrado.</div>';
  for(const r of box.querySelectorAll('[data-lp]'))cqLV(r);cqLConta()}
function cqLV(r){const pid=r.dataset.lp,v=preco(r.querySelector('.lp').value),pa=precosAtuais()[pid]||[],meu=pa.find(x=>x.fid===CQ.lanF),out=r.querySelector('.lv');
  if(v==null){out.innerHTML=r.querySelector('.lp').value.trim()?'<span class="aviso">Preço inválido</span>':'';return}
  const outros=pa.filter(x=>x.fid!==CQ.lanF),melhorOutro=outros[0];let t=[];
  if(meu&&meu.preco>0){const d=(v-meu.preco)/meu.preco;if(Math.abs(d)>=.005)t.push(`<span class="pill ${d>0?'p-late':'p-ok'}">${d>0?'subiu':'baixou'} ${pctTxt(d)}</span>`)}
  if(melhorOutro)t.push(v<=melhorOutro.preco?'<span class="pill p-ok">🏆 mais barato</span>':`<span class="pill p-tom">${pctTxt((v-melhorOutro.preco)/melhorOutro.preco)} que ${esc(fornNome(melhorOutro.fid))}</span>`);
  if(meu&&meu.preco>0&&(v/meu.preco>3||v/meu.preco<.33))t.push('<span class="aviso">Confira: muito diferente do último</span>');
  out.innerHTML=t.join(' ')}
function cqLConta(){const n=[...$('#cqLL').querySelectorAll('.lp')].filter(i=>preco(i.value)!=null).length;$('#cqLN').textContent=n?`${n} preço${n>1?'s':''} para salvar`:'';$('#cqLSalva').disabled=!n}
async function cqLSalvar(){const fid=CQ.lanF;if(!fid){toast('Escolha o fornecedor.');return}
  const d=parseLocal($('#cqLD').value+'T12:00')||Date.now();const rows=[...$('#cqLL').querySelectorAll('[data-lp]')];let n=0,bad=0;const ops=[];
  for(const r of rows){const t=r.querySelector('.lp').value.trim();if(!t)continue;const v=preco(t);if(v==null){bad++;continue}const p=S.prod[r.dataset.lp];if(!p)continue;
    const id='C'+uid()+uid();ops.push({col:'cotacoes',id,obj:{pid:p.id,nome:p.nome,fid,fnome:fornNome(fid),preco:v,un:p.un||'',data:d,obs:r.querySelector('.lo').value.trim(),por:USER,criado:Date.now()}});n++}
  if(bad){toast(`Confira ${bad} preço${bad>1?'s':''} com valor inválido.`);return}
  if(!n){toast('Digite pelo menos um preço.');return}
  for(const o of ops){aplica(o.col,o.id,o.obj);fila.push(o)}filaSave();lsSave();
  for(const r of rows){r.querySelector('.lp').value='';r.querySelector('.lo').value=''}
  localDerive();envia();renderCqLancar();toast(`${n} preço${n>1?'s':''} de ${fornNome(fid)} salvo${n>1?'s':''}.`)}
/* --- fornecedores --- */
function fCond(f){if(!f)return'';const a=[];if(f.prazoEnt!=null)a.push('entrega em '+fnum(f.prazoEnt)+' dia'+(f.prazoEnt==1?'':'s'));if(f.prazoPag)a.push('paga '+(/vista/i.test(f.prazoPag)?'à vista':'em '+f.prazoPag));if(f.pedMin>0)a.push('pedido mínimo '+reais(f.pedMin));return a.join(' · ')}
function renderCqForn(editando){const rbF=recebPorForn(Date.now()-90*864e5),todos=fornList(),fs=todos.filter(f=>!f.fora),fora=todos.filter(f=>f.fora),pa=precosAtuais(),n={},ganha={};for(const [pid,a] of Object.entries(pa)){for(const x of a)n[x.fid]=(n[x.fid]||0)+1;if(a.length>1)ganha[a[0].fid]=(ganha[a[0].fid]||0)+1}
  $('#cqFTab').innerHTML=fs.length?`<table class="stack"><thead><tr><th>Fornecedor</th><th>Contato</th><th class="num">Produtos com preço</th><th class="num">Mais barato em</th><th></th></tr></thead><tbody>${fs.map(f=>`<tr><td><b>${esc(f.nome)}</b>${rbF[f.id]?` <span class="estr" title="${rbF[f.id].n} entregas conferidas">${estrelasTxt(rbF[f.id].media)}</span>${rbF[f.id].prob?` <span class="pill p-late">${rbF[f.id].prob} com problema</span>`:''}`:''}${fCond(f)?`<br><span class="note">${esc(fCond(f))}</span>`:''}${f.obs?`<br><span class="note">${esc(f.obs)}</span>`:''}</td><td>${esc([f.contato,f.fone,f.email].filter(Boolean).join(' · '))||'–'}</td><td class="num">${n[f.id]||0}</td><td class="num">${ganha[f.id]||0}</td><td><div class="acts" style="margin:0"><button type="button" class="sm" data-edf="${esc(f.id)}">Editar</button><button type="button" class="sm" data-fora="${esc(f.id)}" title="Não aparece mais na Cotação da semana">Tirar da cotação</button></div></td></tr>`).join('')}</tbody></table>`:'<div class="empty">Nenhum fornecedor cadastrado ainda.</div>';
  if(fora.length)$('#cqFTab').innerHTML+=`<details class="sec"><summary>🚫 Fora da cotação (${fora.length})</summary><p class="note" style="margin-top:0">Não aparecem na Cotação da semana. Os preços e notas deles continuam guardados.</p><div class="forachips">${fora.map(f=>`<span class="forach">${esc(f.nome)} <button type="button" class="sm" data-dentro="${esc(f.id)}">Voltar</button></span>`).join('')}</div></details>`;
  const sug=new Set();for(const nf of Object.values(L.nf||{}))if(nf.fornNome)sug.add(nomeNF(nf.cnpj,nf.fornNome));for(const e of S.all||[])if(e.forn)sug.add(e.forn);for(const f of fs)sug.delete(f.nome);
  $('#cqFSug').innerHTML=[...sug].sort().map(s=>`<option value="${esc(s)}">`).join('');
  if(!editando)cqFFill(CQ.edF?L.forn?.[CQ.edF]:null)}
function cqFFill(f){CQ.edF=f?f.id:null;$('#cqFTit').textContent=f?'Editar fornecedor':'Novo fornecedor';$('#cqFNome').value=f?.nome||'';$('#cqFCont').value=f?.contato||'';$('#cqFFone').value=f?.fone||'';$('#cqFMail').value=f?.email||'';$('#cqFCnpj').value=f?.cnpj||'';$('#cqFObs').value=f?.obs||'';$('#cqFEnt').value=f?.prazoEnt!=null?fnum(f.prazoEnt):'';$('#cqFPag').value=f?.prazoPag||'';$('#cqFMin').value=f?.pedMin?String(f.pedMin).replace('.',','):'';$('#cqFDel').hidden=!f}
const soDig=t=>String(t||'').replace(/\D/g,'');
function waNum(f){let d=soDig(f&&f.fone);if(!d)return'';d=d.replace(/^0+/,'');if(d.length===10||d.length===11)d='55'+d;return d}
/* --- pedido --- */
function sugestao(r){const alvo=(r.min||0)+r.uso*7;const s=alvo-r.q;return s>0?Math.ceil(s*10)/10:0}
const pedSave=()=>lsSet('lapo-pedido',CQ.ped);
function renderCqPedido(){const pa=precosAtuais(),sd=saldos(),todos=CQ.pedTodos||$('#cqPTodos').checked;
  const rows=sd.filter(r=>todos||CQ.ped[r.p.id]||(r.min>0&&r.q<r.min)||(r.ate&&r.ate<Date.now()+7*864e5)).filter(r=>todos?(pa[r.p.id]||CQ.ped[r.p.id]):true);
  const q=semAc($('#cqPBusca').value.trim());const vis=rows.filter(r=>!q||semAc(r.p.nome).includes(q));
  $('#cqPedL').innerHTML=vis.length?`<table class="stack cqpt"><thead><tr><th>Produto</th><th class="num">Tem / mínimo</th><th>Quantidade</th><th>Fornecedor</th><th class="num">Subtotal</th></tr></thead><tbody>${vis.map(r=>{const p=r.p,it=CQ.ped[p.id]||{},a=pa[p.id]||[];const fid=it.fid&&a.some(x=>x.fid===it.fid)?it.fid:(a[0]?.fid||'');const pr=(a.find(x=>x.fid===fid)||{}).preco;const qv=it.q!=null?it.q:'';const sg=sugestao(r);
    return`<tr data-pp="${esc(p.id)}"><td><b>${esc(p.nome)}</b>${r.st[0]!=='p-ok'?` <span class="pill ${r.st[0]}">${r.st[1]}</span>`:''}</td><td class="num">${esc(fnum(r.q))} / ${r.min!=null?esc(fnum(r.min)):'–'} ${esc(p.un||'')}</td>
      <td><div class="cqq"><input class="pq" inputmode="decimal" value="${esc(qv===''?'':fnum(qv))}" placeholder="${sg?esc(fnum(sg)):'0'}" aria-label="Quantidade de ${esc(p.nome)}"><span>${esc(p.un||'')}</span>${sg&&qv===''?`<button type="button" class="sm" data-sug="${esc(fnum(sg))}" title="Usar a sugestão">Usar ${esc(fnum(sg))}</button>`:''}</div></td>
      <td>${a.length?`<select class="pf" aria-label="Fornecedor de ${esc(p.nome)}">${a.map((x,i)=>`<option value="${esc(x.fid)}"${x.fid===fid?' selected':''}>${i===0?'🏆 ':''}${esc(fornNome(x.fid))} · ${reais(x.preco)}</option>`).join('')}</select>`:'<span class="note">Sem preço. Lance a cotação.</span>'}</td>
      <td class="num">${qv!==''&&pr!=null?reais(qv*pr):''}</td></tr>`}).join('')}</tbody></table>`:`<div class="empty">${todos?'Nenhum produto com preço lançado.':'Nada abaixo do mínimo ou para repor nesta semana. Marque <b>Mostrar todos os produtos com preço</b> para montar um pedido.'}</div>`;
  renderCqResumo()}
function pedPorForn(){const pa=precosAtuais(),g={};for(const [pid,it] of Object.entries(CQ.ped)){const p=S.prod[pid];if(!p||!(it.q>0))continue;const a=pa[pid]||[];const fid=it.fid&&a.some(x=>x.fid===it.fid)?it.fid:a[0]?.fid;if(!fid)continue;const pr=a.find(x=>x.fid===fid).preco;
  (g[fid]??=[]).push({pid,nome:p.nome,q:it.q,un:p.un||'',preco:pr,melhor:a[0].preco,maior:a[a.length-1].preco})}
  for(const a of Object.values(g))a.sort((x,y)=>x.nome.localeCompare(y.nome,'pt'));return g}
function pedTexto(fid,its){const f=L.forn[fid]||{},emp=S.cfg.nome||'Lapolitália';const tot=its.reduce((s,i)=>s+i.q*i.preco,0);
  return`Olá${f.contato?', '+f.contato:''}! Segue o pedido da ${emp} (${fd(Date.now()).replace(/\/(\d\d)$/,'/20$1')}):\n\n${its.map(i=>`• ${i.nome}: ${fnum(i.q)} ${i.un} (${reais(i.preco)}/${i.un})`).join('\n')}\n\nTotal estimado: ${reais(tot)}\nPreços conforme a cotação. Por favor, confirme o recebimento e a data de entrega.${USER?'\n\n'+USER:''}\nObrigado!`}
function renderCqResumo(){const g=pedPorForn(),fids=Object.keys(g).sort((a,b)=>fornNome(a).localeCompare(fornNome(b),'pt'));let tot=0,eco=0;
  $('#cqRes').innerHTML=fids.length?fids.map(fid=>{const its=g[fid],f=L.forn[fid]||{},t=its.reduce((s,i)=>s+i.q*i.preco,0);tot+=t;for(const i of its)eco+=i.q*(i.maior-i.preco);
    return`<div class="card cqr"><div class="cqrh"><h3>${esc(f.nome)}</h3><b>${reais(t)}</b></div>${fCond(f)?`<p class="note" style="margin:0 0 6px">${esc(fCond(f))}</p>`:''}${f.pedMin>0&&t<f.pedMin-0.005?`<p class="aviso">⚠️ Abaixo do pedido mínimo de ${reais(f.pedMin)}. Faltam ${reais(f.pedMin-t)}.</p>`:''}<ul>${its.map(i=>`<li><span>${esc(i.nome)}</span><span>${esc(fnum(i.q)+' '+i.un)} × ${reais(i.preco)}${i.preco>i.melhor?' <span class="pill p-tom">não é o mais barato</span>':''}</span></li>`).join('')}</ul>
      <div class="acts"><button type="button" class="pri" data-env="wa" data-f="${esc(fid)}">Enviar no WhatsApp</button><button type="button" data-env="mail" data-f="${esc(fid)}">E-mail</button><button type="button" data-env="copia" data-f="${esc(fid)}">Copiar texto</button></div>
      ${!f.fone&&!f.email?'<p class="note">Cadastre o WhatsApp ou e-mail deste fornecedor para enviar direto.</p>':''}</div>`}).join('')+
    `<div class="cqtot"><span>Total do pedido: <b>${reais(tot)}</b></span>${eco>0.005?`<span class="pill p-ok">Economia de ${reais(eco)} comparado com o fornecedor mais caro</span>`:''}<button type="button" class="sm" id="cqLimpa">Limpar pedido</button></div>`
    :'<div class="empty">Preencha as quantidades ao lado para montar o pedido. O app separa por fornecedor.</div>'}
async function pedEnviar(fid,modo){const its=pedPorForn()[fid];if(!its)return;const f=L.forn[fid]||{},txt=pedTexto(fid,its);
  if(modo==='wa'){const n=waNum(f);window.open('https://wa.me/'+n+'?text='+encodeURIComponent(txt),'_blank')}
  else if(modo==='mail'){location.href='mailto:'+encodeURIComponent(f.email||'')+'?subject='+encodeURIComponent('Pedido '+(S.cfg.nome||'Lapolitália')+' - '+fd(Date.now()))+'&body='+encodeURIComponent(txt)}
  else{try{await navigator.clipboard.writeText(txt);toast('Texto do pedido copiado.')}catch{toast('Não consegui copiar neste aparelho.')}}
  const i=await ask('O pedido foi enviado?',`Se sim, ele vai para "Pedidos feitos" e sai da lista de ${f.nome}.`,['Sim, foi enviado','Ainda não']);
  if(i!==0)return;const now=Date.now(),id='P'+uid()+uid(),tot=its.reduce((s,x)=>s+x.q*x.preco,0);
  await put('pedidos',id,{fid,fnome:f.nome||'',itens:its.map(x=>({pid:x.pid,nome:x.nome,q:x.q,un:x.un,preco:x.preco})),total:Math.round(tot*100)/100,nItens:its.length,data:now,por:USER,status:'enviado',via:modo==='wa'?'WhatsApp':modo==='mail'?'E-mail':'Copiado'});
  for(const x of its)delete CQ.ped[x.pid];pedSave();renderCqPedido();toast('Pedido de '+(f.nome||'')+' guardado em Pedidos feitos.')}
/* --- pedidos feitos --- */
/* conferência: compara o pedido com a nota fiscal do mesmo fornecedor que chegou depois dele */
const CONF_TOL=0.005;
function confPedido(p){if(!p||!p.fid||!(p.itens||[]).length)return null;const pids=new Set(p.itens.map(i=>i.pid));
  const nfs={};for(const [id,c] of Object.entries(L.cot||{})){if(c.origem!=='nf'||c.fid!==p.fid||!pids.has(c.pid))continue;if(c.data<p.data-2*864e5||c.data>p.data+30*864e5)continue;const ch=id.slice(1).split('_')[0];(nfs[ch]??={ch,num:(c.obs||'').replace(/^NF\s*/,''),data:c.data,its:[]}).its.push(c)}
  const nf=Object.values(nfs).sort((a,b)=>a.data-b.data)[0];if(!nf)return null;
  let extra=0,menos=0,prob=0;const itens=p.itens.map(i=>{const cs=nf.its.filter(c=>c.pid===i.pid);if(!cs.length){prob++;return{...i,falta:true}}
    const qN=cs.reduce((s,c)=>s+(c.q||0),0),vN=cs.reduce((s,c)=>s+(c.q||0)*c.preco,0),prN=qN>0?vN/qN:cs[0].preco;
    const dPr=prN-i.preco,dif=Math.round(dPr*(qN||i.q)*100)/100,caro=prN>i.preco*(1+CONF_TOL)+0.005,qtd=Math.abs(qN-i.q)>Math.max(0.01,i.q*CONF_TOL);
    if(caro){extra+=dif;prob++}else if(dif<0)menos+=-dif;if(qtd)prob++;return{...i,qN,prN,dif,caro,qtd}});
  return{nf:nf.num,ch:nf.ch,data:nf.data,itens,extra:Math.round(extra*100)/100,menos:Math.round(menos*100)/100,prob}}
function confPend(){return Object.values(L.ped||{}).map(p=>({p,c:confPedido(p)})).filter(x=>x.c&&x.c.prob&&x.p.confVisto!==x.c.ch)}
function renderConfAlerta(){const el=$('#alertaNF');if(!el)return;const a=confPend();if(!a.length){el.hidden=true;return}
  const tot=a.reduce((s,x)=>s+x.c.extra,0);el.hidden=false;
  el.innerHTML=`⚠️ <b>${a.length} nota${a.length>1?'s':''} ${a.length>1?'vieram':'veio'} diferente${a.length>1?'s':''} do pedido</b>${tot>0.005?`: ${reais(tot)} a mais do que o combinado`:''}. <a href="#cotacoes" data-conf="1">Ver conferência</a>`}
function confHtml(p){const c=confPedido(p);if(!c)return`<span class="pill">Aguardando a nota</span>`;
  const head=c.prob?`<span class="pill p-late">⚠️ NF ${esc(c.nf)}: ${c.extra>0.005?reais(c.extra)+' a mais':'diferente'}</span>`:`<span class="pill p-ok">✓ Conforme NF ${esc(c.nf)}</span>`;
  const lin=c.itens.filter(i=>i.falta||i.caro||i.qtd).map(i=>i.falta?`<li><b>${esc(i.nome)}</b>: não veio na nota</li>`:`<li><b>${esc(i.nome)}</b>: ${i.caro?`combinado ${reais(i.preco)}/${esc(i.un)}, veio ${reais(i.prN)}/${esc(i.un)} (<b>${reais(i.dif)} a mais</b>)`:''}${i.caro&&i.qtd?'; ':''}${i.qtd?`pedido ${esc(fnum(i.q))} ${esc(i.un)}, veio ${esc(fnum(i.qN))} ${esc(i.un)}`:''}</li>`).join('');
  return head+(lin?`<ul class="confl">${lin}</ul>${p.confVisto===c.ch?'<span class="note">Visto</span>':`<button type="button" class="sm" data-pdok="${esc(p.id)}" data-ch="${esc(c.ch)}">Ciente</button>`}`:'')+(c.menos>0.005&&!c.prob?`<br><span class="note">Veio ${reais(c.menos)} mais barato</span>`:'')}
function renderCqPedidos(){const ps=Object.values(L.ped||{}).sort((a,b)=>b.data-a.data).slice(0,100);renderConfAlerta();
  $('#cqPdTab').innerHTML=ps.length?`<table class="stack"><thead><tr><th>Data</th><th>Fornecedor</th><th>Itens</th><th class="num">Total</th><th>Situação</th><th>Conferência da nota</th><th></th></tr></thead><tbody>${ps.map(p=>`<tr><td>${fdt(p.data)}<br><span class="note">${esc([p.por,p.via].filter(Boolean).join(' · '))}</span></td><td><b>${esc(p.fnome)}</b></td><td>${(p.itens||[]).map(i=>esc(`${i.nome} ${fnum(i.q)} ${i.un}`)+` <span class="note">${reais(i.preco)}/${esc(i.un)}</span>`).join('<br>')}</td><td class="num">${reais(p.total)}</td><td><span class="pill ${p.status==='recebido'?'p-ok':'p-tom'}">${p.status==='recebido'?'Recebido':'Enviado'}</span></td><td class="confc">${confHtml(p)}</td><td><div class="acts" style="margin:0">${p.status!=='recebido'?`<button type="button" class="sm" data-pdr="${esc(p.id)}">Chegou</button>`:''}<button type="button" class="sm" data-pdx="${esc(p.id)}">Repetir</button><button type="button" class="sm" data-pdd="${esc(p.id)}">Excluir</button></div></td></tr>`).join('')}</tbody></table>`:'<div class="empty">Nenhum pedido enviado ainda.</div>'}
/* --- cotação da semana: a mesma lista vai para vários fornecedores, cada um responde pelo seu link --- */
// rodada = {id,data,prazo,status:'aberta'|'fechada',por,itens:[{pid,nome,emb,f,q}],forns:[{fid,nome,tok,env}],esc:{pid:fid},man:{fid:{pid:preço por emb}},obsForn}
// resposta (aba respostas, gravada pelo servidor quando o fornecedor envia) = {rid,fid,fnome,precos:{pid:preço por emb},entrega,obs,em}
CQ.rd=lsGet('lapo-cq-rd','');
const rdList=()=>Object.values(L.rod||{}).sort((a,b)=>b.data-a.data);
const rdTok=()=>{const r=crypto.getRandomValues(new Uint8Array(12));return b64e(String.fromCharCode(...r))};
const rdResp=(r,fid)=>(L.resp||{})[r.id+'_'+fid]||null;
const rdAberta=r=>r.status==='aberta'&&(!r.prazo||Date.now()<=r.prazo);
function rdVal(r,fid,pid){const m=r.man?.[fid]?.[pid];if(m!=null)return{v:m,man:true};const x=rdResp(r,fid)?.precos?.[pid];return x!=null?{v:x,man:false}:null}
function rdLink(r,f){return CONN?APPURL+'cotacao.html#s='+b64e(CONN.u)+'&r='+encodeURIComponent(r.id)+'&t='+encodeURIComponent(f.tok):''}
function rdFimDia(ms){const d=new Date(ms);d.setHours(23,59,0,0);return d.getTime()}
function rdItem(p,q){const em=(p.un||'un');return{pid:p.id,nome:p.nome,emb:em,f:1,q:q>0?q:null}}
function rdSugestoes(){return saldos().filter(r=>r.min>0&&r.q<r.min).map(r=>rdItem(r.p,sugestao(r)))}
/* --- cotação automática: abre sozinha no dia da semana escolhido, como rascunho para revisar --- */
const DIAS_S=['domingo','segunda','terça','quarta','quinta','sexta','sábado'];
const caCfg=()=>({on:false,dia:5,lista:[],pula:[],...(S.cfg.cqAuto||{})});
const isoD=t=>{const d=new Date(t);return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())};
/* dia marcado desta semana (semana começa na segunda) */
function caDiaSemana(t,dia){const d=new Date(t);d.setHours(6,0,0,0);const seg=(d.getDay()+6)%7;d.setDate(d.getDate()-seg+((dia+6)%7));return d.getTime()}
function caProxima(){const c=caCfg(),now=Date.now();let t=caDiaSemana(now,c.dia);const feita=k=>c.pula.includes(k)||rdList().some(r=>r.auto===k);
  if(rdFimDia(t)<now&&feita(isoD(t))||feita(isoD(t)))t+=7*864e5;for(let i=0;i<10&&c.pula.includes(isoD(t));i++)t+=7*864e5;return t}
function caItens(){const c=caCfg(),its=[],tem=new Set();for(const x of c.lista){const p=S.prod[x.pid];if(!p||tem.has(p.id))continue;tem.add(p.id);its.push(rdItem(p,x.q))}
  for(const it of rdSugestoes())if(!tem.has(it.pid)){tem.add(it.pid);its.push(it)}return its}
async function caAbre(k,manual){const its=caItens();if(!its.length){if(manual)toast('A lista está vazia. Inclua produtos na lista fixa.');return null}
  const r=rdMonta(its,{auto:k});r.id='RA'+k.replace(/-/g,'');await rdSalva(r);return r}
let caUlt=0;
async function caChecar(){if(Date.now()-caUlt<36e5||!CONN||!ehGestor())return;caUlt=Date.now();const c=caCfg();if(!c.on)return;const now=Date.now(),t=caDiaSemana(now,c.dia),k=isoD(t);
  if(now<t||c.pula.includes(k)||rdList().some(r=>r.auto===k))return;const r=await caAbre(k);if(r)toast('🗓️ A cotação de '+DIAS_S[c.dia]+' foi aberta. Revise e envie para os fornecedores.')}
/* sugestão da lista fixa: o que aparece nas notas em 3 ou mais das últimas 8 semanas, com a média por semana */
function caSugestao(){const lim=Date.now()-56*864e5,m={};for(const c of nfCompras()){if(c.data<lim)continue;const o=m[c.pid]??={sem:new Set(),q:0};o.sem.add(Math.floor((c.data-lim)/(7*864e5)));o.q+=c.q}
  const na=new Set(caCfg().lista.map(x=>x.pid));return Object.entries(m).filter(([pid,o])=>o.sem.size>=3&&!na.has(pid)&&S.prod[pid]).map(([pid,o])=>({pid,q:Math.round(o.q/8*10)/10,n:o.sem.size})).sort((a,b)=>b.n-a.n||S.prod[a.pid].nome.localeCompare(S.prod[b.pid].nome,'pt'))}
async function caSalva(fn){const c=caCfg();fn(c);await put('config','geral',{...(L.cfg||{}),cqAuto:c})}
function caHtml(){const c=caCfg(),sg=caSugestao(),prox=caProxima(),k=isoD(prox),hoje=isoD(Date.now());
  const lis=c.lista.filter(x=>S.prod[x.pid]).map(x=>{const p=S.prod[x.pid];return`<span class="cach"><b>${esc(p.nome)}</b><input class="caq" data-caq="${esc(p.id)}" inputmode="decimal" value="${x.q!=null?esc(fnum(x.q)):''}" placeholder="qtd" aria-label="Quantidade de ${esc(p.nome)}"><small>${esc(p.un||'')}</small><button type="button" class="sm" data-carm="${esc(p.id)}" aria-label="Tirar ${esc(p.nome)}">✕</button></span>`}).join('');
  return`<details class="card caut"${($('#cqRd .caut')?.open??!c.on)?' open':''}><summary><b>🗓️ Cotação automática</b> ${c.on?`<span class="pill p-ok">toda ${DIAS_S[c.dia]}</span> <span class="note">próxima: ${DIAS_S[new Date(prox).getDay()]} ${fd(prox)}</span>`:'<span class="pill">desligada</span>'}</summary>
    <p class="note">No dia marcado, o app já abre a cotação com a lista fixa e com o que estiver abaixo do mínimo. Um gestor revisa e envia. Nada é enviado nem comprado sozinho.</p>
    <div class="row"><div><label class="fvok"><input type="checkbox" id="caOn" ${c.on?'checked':''}> Abrir a cotação sozinha toda semana</label></div><div><label for="caDia">Dia</label><select id="caDia">${DIAS_S.map((d,i)=>`<option value="${i}"${i===c.dia?' selected':''}>${d}</option>`).join('')}</select></div></div>
    ${c.on?`<div class="acts"><button type="button" class="sm" id="caAgora">Abrir agora a desta semana</button><button type="button" class="sm" id="caPula">Pular ${DIAS_S[new Date(prox).getDay()]} ${fd(prox)} (feriado)</button>${c.pula.length?`<span class="note">Puladas: ${c.pula.slice(-3).map(x=>x.split('-').reverse().slice(0,2).join('/')).join(', ')}</span>`:''}</div>`:''}
    <h4>Lista fixa (o que vocês compram toda semana)</h4>
    ${lis?`<div class="cachs">${lis}</div>`:'<p class="note">Ainda vazia.</p>'}
    <div class="row rdadd"><div><input id="caAdd" list="insL" placeholder="🔎 Incluir produto na lista fixa"></div><div style="flex:none"><button type="button" id="caAddB">Incluir</button></div></div>
    ${sg.length?`<h4>Sugestão pelas notas fiscais <span class="note">(comprados em 3 ou mais das últimas 8 semanas)</span></h4><div class="cachs">${sg.slice(0,30).map(x=>`<button type="button" class="sm" data-casg="${esc(x.pid)}" data-q="${x.q}">+ ${esc(S.prod[x.pid].nome)} <small>≈ ${esc(fnum(x.q))} ${esc(S.prod[x.pid].un||'')}/semana</small></button>`).join('')}</div><div class="acts"><button type="button" class="sm" id="caSgTodos">Incluir todas as ${Math.min(sg.length,30)} sugestões</button></div>`:''}
  </details>`}
async function rdSalva(r){r.nItens=(r.itens||[]).length;r.nForn=(r.forns||[]).length;r.mov=Date.now();await put('rodadas',r.id,r)}
const rdCur=()=>CQ.rd&&L.rod?.[CQ.rd]?structuredClone(L.rod[CQ.rd]):null;
function rdAbre(id){CQ.rd=id||'';lsSet('lapo-cq-rd',CQ.rd);renderCqRodada(true)}
function rdMonta(its,extra){const now=Date.now(),pa=precosAtuais();
  const cont={};for(const it of its)for(const x of pa[it.pid]||[])cont[x.fid]=(cont[x.fid]||0)+1;
  const fs=Object.keys(cont).filter(f=>L.forn?.[f]&&!L.forn[f].fora).sort((a,b)=>cont[b]-cont[a]).slice(0,extra?5:3);
  return{id:'R'+uid()+uid(),data:now,prazo:rdFimDia(now+2*864e5),status:'aberta',por:USER,itens:its,forns:fs.map(fid=>({fid,nome:fornNome(fid),tok:rdTok()})),esc:{},man:{},obsForn:'',...(extra||{})}}
async function rdNova(){const its=rdSugestoes(),r=rdMonta(its);
  await rdSalva(r);rdAbre(r.id);toast(its.length?`Cotação criada com ${its.length} produto${its.length>1?'s':''} abaixo do mínimo.`:'Cotação criada. Inclua os produtos que quer cotar.')}
function rdTexto(r,f){const emp=S.cfg.nome||'Lapolitália',fo=L.forn?.[f.fid]||{};
  return`Olá${fo.contato?', '+fo.contato:''}! Aqui é da ${emp}. Pode me passar o preço destes itens?\n\nÉ só abrir o link e preencher (não precisa de senha):\n${rdLink(r,f)}\n\n${(r.itens||[]).map(i=>`• ${i.nome}: ${fnum(i.q)||'?'} ${i.emb}`).join('\n')}\n\n${r.prazo?'Responder até '+fd(r.prazo)+'. ':''}Obrigado!${USER?'\n'+USER:''}`}
/* melhor preço de cada item na rodada, por unidade do produto */
function rdMelhores(r){const out={};for(const it of r.itens||[]){const a=[];for(const f of r.forns||[]){const x=rdVal(r,f.fid,it.pid);if(x&&x.v>0)a.push({fid:f.fid,v:x.v,un:x.v/(it.f||1),man:x.man})}a.sort((x,y)=>x.un-y.un);out[it.pid]=a}return out}
function rdEscolha(r,it,a){const e=r.esc?.[it.pid];return a.find(x=>x.fid===e)||a[0]||null}
/* envio em sequência: um toque por fornecedor (o WhatsApp só abre com um toque) */
function rdFilaEnvio(r){return(r.forns||[]).filter(f=>!f.env&&!rdResp(r,f.fid)&&waNum(L.forn?.[f.fid]))}
function rdFilaLemb(r){const h=Date.now()-6*36e5;return(r.forns||[]).filter(f=>f.env&&!rdResp(r,f.fid)&&waNum(L.forn?.[f.fid])&&!(f.lemb>h)&&f.env<h)}
function rdTodosHtml(r){const fs=r.forns||[];if(!fs.length)return'';const q=rdFilaEnvio(r),lb=rdAberta(r)?rdFilaLemb(r):[],sem=fs.filter(f=>!f.env&&!rdResp(r,f.fid)&&!waNum(L.forn?.[f.fid]));
  const nEnv=fs.filter(f=>f.env||rdResp(r,f.fid)).length,nResp=fs.filter(f=>rdResp(r,f.fid)).length;
  return`<div class="rdtodos">${q.length?`<button type="button" class="pri grande" data-rdtodos="env">📲 ${nEnv?'Enviar para o próximo':'Enviar para todos'}: ${esc(q[0].nome)} <small>(${nEnv+1} de ${nEnv+q.length})</small></button>`:lb.length?`<button type="button" class="grande" data-rdtodos="lemb">🔔 Lembrar quem não respondeu: ${esc(lb[0].nome)} <small>(faltam ${lb.length})</small></button>`:''}
    <span class="note">${nEnv} de ${fs.length} receberam · ${nResp} respondeu${nResp!==1?'ram':''}${sem.length?` · sem WhatsApp: ${esc(sem.map(f=>f.nome).join(', '))} (use Copiar mensagem)`:''}</span></div>`}
function renderCqRodada(forca){const box=$('#cqRd');if(!box)return;if(!forca&&((document.activeElement&&document.activeElement.closest('#cqRd'))||Date.now()-(CQ.rdEdit||0)<400))return;
  const r=rdCur();
  if(!r){const rs=rdList();
    box.innerHTML=`<p class="note" style="margin-top:0">Monte a lista do que quer comprar, mande um link para cada fornecedor pelo WhatsApp e os preços chegam sozinhos aqui, lado a lado. Depois é só fechar o pedido com o mais barato.</p>
      <div class="acts" style="margin:0 0 14px"><button type="button" class="pri" id="rdNova">+ Nova cotação</button></div>${ehGestor()?caHtml():''}
      ${rs.length?`<table class="stack"><thead><tr><th>Data</th><th>Situação</th><th class="num">Itens</th><th>Respostas</th><th></th></tr></thead><tbody>${rs.slice(0,40).map(x=>{const n=(x.forns||[]).filter(f=>rdResp(x,f.fid)).length;
        return`<tr><td><b>${fd(x.data)}</b><br><span class="note">${esc(x.por||'')}</span></td><td><span class="pill ${x.status==='fechada'?'p-ok':rdAberta(x)?'p-tom':'p-late'}">${x.status==='fechada'?'Pedido fechado':rdAberta(x)?'Aberta até '+fd(x.prazo):'Prazo encerrado'}</span>${x.auto?' <span class="pill">🗓️ automática</span>':''}</td><td class="num">${(x.itens||[]).length}</td><td>${n} de ${(x.forns||[]).length} fornecedores</td><td><button type="button" class="sm" data-rdab="${esc(x.id)}">Abrir</button></td></tr>`}).join('')}</tbody></table>`:'<div class="empty">Nenhuma cotação ainda.</div>'}`;
    return}
  const pa=precosAtuais(),sd=Object.fromEntries(saldos().map(x=>[x.p.id,x])),fech=r.status==='fechada',mel=rdMelhores(r),fsSel=new Set((r.forns||[]).map(f=>f.fid));
  const its=(r.itens||[]).filter(i=>S.prod[i.pid]);
  const lin1=its.map(it=>{const p=S.prod[it.pid],s=sd[it.pid],b=(pa[it.pid]||[])[0];
    return`<tr data-ri="${esc(it.pid)}"><td><b>${esc(p.nome)}</b>${s&&s.min>0&&s.q<s.min?' <span class="pill p-tom">abaixo do mínimo</span>':''}</td><td class="num">${s?esc(fnum(s.q)):'–'} / ${s&&s.min!=null?esc(fnum(s.min)):'–'} ${esc(p.un||'')}</td>
      <td><input class="re" value="${esc(it.emb||'')}" placeholder="${esc(p.un||'un')}" aria-label="Embalagem de ${esc(p.nome)}" ${fech?'disabled':''}></td>
      <td><div class="cqq"><input class="rf" inputmode="decimal" value="${esc(fnum(it.f||1))}" aria-label="Quantos ${esc(p.un)} tem 1 embalagem" ${fech?'disabled':''}><span>${esc(p.un||'')}</span></div></td>
      <td><div class="cqq"><input class="rq" inputmode="decimal" value="${esc(fnum(it.q))}" aria-label="Quantidade de ${esc(p.nome)}" ${fech?'disabled':''}><span>${esc(it.emb||p.un||'')}</span></div></td>
      <td class="num">${b?`${reais(b.preco)}/${esc(p.un||'un')}<br><span class="note">${esc(fornNome(b.fid))}</span>`:'<span class="note">sem preço</span>'}</td>
      <td>${fech?'':`<button type="button" class="sm" data-rdrm="${esc(it.pid)}" title="Tirar da cotação">Tirar</button>`}</td></tr>`}).join('');
  const fsAll=fornList().filter(f=>!f.fora||fsSel.has(f.id));
  const chips=fsAll.map(f=>`<button type="button" class="sm rdch${fsSel.has(f.id)?' on':''}" data-rdf="${esc(f.id)}" ${fech?'disabled':''} aria-pressed="${fsSel.has(f.id)}">${fsSel.has(f.id)?'✓ ':''}${esc(f.nome)}</button>`).join('');
  const envs=(r.forns||[]).map(f=>{const fo=L.forn?.[f.fid]||{},rp=rdResp(r,f.fid);
    return`<tr><td><b>${esc(f.nome)}</b><br><span class="note">${esc(fo.fone||fo.email||'sem WhatsApp cadastrado')}</span></td>
      <td>${rp?`<span class="pill p-ok">Respondeu ${fdt(rp.em)}</span>`:f.env?`<span class="pill p-tom">Enviado ${fdt(f.env)} · aguardando</span>`:'<span class="pill">Ainda não enviado</span>'}</td>
      <td><div class="acts" style="margin:0">${fech?'':`<button type="button" class="sm pri" data-rdwa="${esc(f.fid)}">WhatsApp</button><button type="button" class="sm" data-rdcp="${esc(f.fid)}">Copiar mensagem</button>`}<a class="sm btnlink" href="${esc(rdLink(r,f))}" target="_blank" rel="noopener">Ver link</a></div></td></tr>`}).join('');
  let tot=0;const porF={};const un0={};for(const c of nfCompras())if(!un0[c.pid]||c.data>un0[c.pid].data)un0[c.pid]=c;
  const grid=its.map(it=>{const p=S.prod[it.pid],a=mel[it.pid]||[],ch=rdEscolha(r,it,a),best=a[0];
    if(ch){tot+=ch.v*(it.q||0);porF[ch.fid]=(porF[ch.fid]||0)+ch.v*(it.q||0)}
    return`<tr data-rg="${esc(it.pid)}"><td><b>${esc(p.nome)}</b><br><span class="note">${esc(fnum(it.q))} ${esc(it.emb||p.un)}</span></td>${(r.forns||[]).map(f=>{const x=rdVal(r,f.fid,it.pid),isB=best&&x&&best.fid===f.fid,isC=ch&&ch.fid===f.fid;
      return`<td class="num rdc${isB?' best':''}"><label class="rdl">${x?`<input type="radio" name="rde_${esc(it.pid)}" value="${esc(f.fid)}" ${isC?'checked':''} ${fech?'disabled':''} aria-label="Comprar de ${esc(f.nome)}">`:''}<input class="rm" data-f="${esc(f.fid)}" inputmode="decimal" value="${x?esc(x.v.toFixed(2).replace('.',',')):''}" placeholder="–" ${fech?'disabled':''} aria-label="Preço de ${esc(f.nome)} para ${esc(p.nome)}"></label>${x&&(it.f||1)!==1?`<span class="note">${reais(x.v/(it.f||1))}/${esc(p.un)}</span>`:''}${x&&x.man?'<span class="note">digitado</span>':''}${x&&un0[it.pid]&&x.v/(it.f||1)>un0[it.pid].preco*(1+ALTA_LIM)?`<span class="pill p-late" title="Última compra: ${esc(reais(un0[it.pid].preco))} em ${fd(un0[it.pid].data)}">${pctTxt(x.v/(it.f||1)/un0[it.pid].preco-1)} que a última compra</span>`:''}</td>`}).join('')}</tr>`}).join('');
  const rsps=(r.forns||[]).map(f=>{const rp=rdResp(r,f.fid);return rp&&(rp.entrega||rp.obs)?`<li><b>${esc(f.nome)}:</b> ${esc([rp.entrega&&'entrega '+rp.entrega,rp.obs].filter(Boolean).join(' · '))}</li>`:''}).join('');
  const nResp=(r.forns||[]).filter(f=>rdResp(r,f.fid)).length;
  box.innerHTML=`<div class="rdtop"><button type="button" class="sm" id="rdVolta">← Todas as cotações</button><h3>Cotação de ${fd(r.data)}</h3><span class="pill ${fech?'p-ok':rdAberta(r)?'p-tom':'p-late'}">${fech?'Pedido fechado':rdAberta(r)?'Aberta até '+fd(r.prazo):'Prazo encerrado'}</span><span style="flex:1"></span><button type="button" class="sm" id="rdDel">Excluir</button></div>
    <div class="card rdk"><h3>1. O que cotar</h3><p class="note">A embalagem é como o fornecedor vende (ex.: balde 3,5 kg). Diga quanto tem em 1 embalagem para o app comparar o preço certo.</p>
      ${its.length?`<table class="stack rdt"><thead><tr><th>Produto</th><th class="num">Tem / mínimo</th><th>Embalagem</th><th>1 embalagem =</th><th>Quantidade</th><th class="num">Melhor preço hoje</th><th></th></tr></thead><tbody>${lin1}</tbody></table>`:'<div class="empty">Nenhum produto. Inclua abaixo.</div>'}
      ${fech?'':`<div class="row rdadd"><div><input id="rdAddP" list="insL" placeholder="🔎 Incluir produto"></div><div style="flex:none"><button type="button" id="rdAdd">Incluir</button> <button type="button" id="rdSug">Incluir os abaixo do mínimo</button></div></div>`}</div>
    <div class="card rdk"><h3>2. Fornecedores e prazo</h3><div class="rdchips">${chips||'<span class="note">Cadastre fornecedores na aba Fornecedores.</span>'}</div>
      <div class="row" style="margin-top:10px"><div><label for="rdPrazo">Responder até</label><input type="date" id="rdPrazo" value="${r.prazo?new Date(r.prazo).toLocaleDateString('sv-SE'):''}" ${fech?'disabled':''}></div><div><label for="rdObs">Recado para os fornecedores (opcional)</label><input id="rdObs" value="${esc(r.obsForn||'')}" placeholder="Ex.: entrega até quinta" ${fech?'disabled':''}></div></div></div>
    <div class="card rdk"><h3>3. Pedir preço</h3><p class="note">Cada fornecedor recebe um link só dele. Ele abre no celular, preenche e os preços aparecem abaixo sozinhos.</p>
      ${fech?'':rdTodosHtml(r)}${envs?`<table class="stack"><tbody>${envs}</tbody></table>`:'<div class="empty">Escolha os fornecedores no passo 2.</div>'}</div>
    <div class="card rdk"><h3>4. Respostas <span class="note">(${nResp} de ${(r.forns||[]).length})</span></h3><p class="note">Preço por embalagem. <b style="color:var(--ok)">Verde</b> é o mais barato e já vem marcado. Toque na bolinha para escolher outro. Dá para digitar um preço que veio por telefone.</p>
      ${its.length&&(r.forns||[]).length?`<div class="rdgw"><table class="rdg"><thead><tr><th>Produto</th>${(r.forns||[]).map(f=>`<th class="num">${esc(f.nome)}</th>`).join('')}</tr></thead><tbody>${grid}</tbody></table></div>`:''}
      ${rsps?`<ul class="rdobs">${rsps}</ul>`:''}${Object.entries(porF).filter(([fid,v])=>v>0&&L.forn?.[fid]?.pedMin>v+0.005).map(([fid,v])=>`<p class="aviso">⚠️ ${esc(fornNome(fid))}: ${reais(v)} escolhido, abaixo do pedido mínimo de ${reais(L.forn[fid].pedMin)}.</p>`).join('')}
      <div class="cqtot"><span>Total escolhido: <b>${reais(tot)}</b></span>${fech?'<span class="pill p-ok">Pedido já foi fechado</span>':`<button type="button" class="pri" id="rdFecha">Fechar pedido →</button>`}</div></div>`}
async function rdMuda(fn){const r=rdCur();if(!r)return;fn(r);await rdSalva(r)}
async function rdFechar(){const r=rdCur();if(!r)return;const mel=rdMelhores(r),now=Date.now(),ops=[];let n=0;const ped={};
  for(const it of r.itens||[]){const p=S.prod[it.pid];if(!p)continue;const a=mel[it.pid]||[];
    for(const x of a){const rp=rdResp(r,x.fid);ops.push({col:'cotacoes',id:'Q'+r.id+'_'+x.fid+'_'+it.pid,obj:{pid:p.id,nome:p.nome,fid:x.fid,fnome:fornNome(x.fid),preco:Math.round(x.un*10000)/10000,un:p.un||'',data:rp&&!x.man?rp.em:now,obs:'Cotação de '+fd(r.data),origem:'cotacao',por:USER,criado:now}})}
    const ch=rdEscolha(r,it,a);if(ch&&it.q>0){ped[it.pid]={q:Math.round(it.q*(it.f||1)*1000)/1000,fid:ch.fid};n++}}
  if(!n){toast('Nenhum item com preço e quantidade para pedir.');return}
  const i=await ask('Fechar o pedido?',`${n} item${n>1?'s':''} vão para "Fazer pedido", já separados por fornecedor com o preço escolhido. Os preços desta cotação entram no histórico.`,['Fechar pedido','Cancelar']);if(i!==0)return;
  r.status='fechada';r.fechada=now;r.nItens=(r.itens||[]).length;r.nForn=(r.forns||[]).length;r.mov=now;ops.push({col:'rodadas',id:r.id,obj:r});
  for(const o of ops){aplica(o.col,o.id,o.obj);fila.push(o)}filaSave();lsSave();
  CQ.ped={...CQ.ped,...ped};pedSave();localDerive();envia();CQ.aba='pedido';lsSet('lapo-cq-aba',CQ.aba);renderCot();toast('Pedido montado. Confira e envie para cada fornecedor.')}
/* --- eventos --- */
$('#cqRd').addEventListener('focusout',()=>setTimeout(()=>{if(!document.activeElement||!document.activeElement.closest('#cqRd'))renderCqRodada(true)},450));
$('#cqRd').addEventListener('click',async ev=>{const b=ev.target.closest('button');if(!b)return;
  if(b.id==='rdNova')return rdNova();
  if(b.id==='caAgora'){const k=isoD(caProxima());const r=await caAbre(k,true);if(r){rdAbre(r.id);toast('Cotação aberta. Revise e envie.')}return}
  if(b.id==='caPula'){const k=isoD(caProxima());await caSalva(c=>{c.pula=[...new Set([...c.pula,k])].slice(-20)});toast('Esta semana não vai abrir sozinha.');return renderCqRodada(true)}
  if(b.id==='caAddB'){const pid=S.insNome&&S.insNome.get($('#caAdd').value.trim());if(!pid){toast('Escolha um produto da lista.');return}await caSalva(c=>{if(!c.lista.some(x=>x.pid===pid))c.lista=[...c.lista,{pid,q:null}]});return renderCqRodada(true)}
  if(b.dataset.carm){await caSalva(c=>{c.lista=c.lista.filter(x=>x.pid!==b.dataset.carm)});return renderCqRodada(true)}
  if(b.dataset.casg){await caSalva(c=>{if(!c.lista.some(x=>x.pid===b.dataset.casg))c.lista=[...c.lista,{pid:b.dataset.casg,q:+b.dataset.q||null}]});return renderCqRodada(true)}
  if(b.id==='caSgTodos'){const sg=caSugestao().slice(0,30);await caSalva(c=>{for(const x of sg)if(!c.lista.some(y=>y.pid===x.pid))c.lista.push({pid:x.pid,q:x.q})});toast(sg.length+' produtos incluídos na lista fixa.');return renderCqRodada(true)}
  if(b.dataset.rdab)return rdAbre(b.dataset.rdab);
  if(b.id==='rdVolta')return rdAbre('');
  if(b.id==='rdDel'){const r=rdCur();if(!r)return;const i=await ask('Excluir esta cotação?','Os links enviados aos fornecedores deixam de funcionar. Os preços que já foram para o histórico continuam lá.',['Excluir','Cancelar']);if(i!==0)return;await del('rodadas',r.id);rdAbre('');return}
  if(b.id==='rdFecha')return rdFechar();
  if(b.dataset.rdrm){await rdMuda(r=>{r.itens=(r.itens||[]).filter(i=>i.pid!==b.dataset.rdrm)});return renderCqRodada(true)}
  if(b.dataset.rdf){const fid=b.dataset.rdf;await rdMuda(r=>{r.forns=r.forns||[];if(r.forns.some(f=>f.fid===fid))r.forns=r.forns.filter(f=>f.fid!==fid);else r.forns.push({fid,nome:fornNome(fid),tok:rdTok()})});return renderCqRodada(true)}
  if(b.id==='rdAdd'){const pid=S.insNome&&S.insNome.get($('#rdAddP').value.trim());if(!pid){toast('Escolha um produto da lista.');return}const r=rdCur();if((r.itens||[]).some(i=>i.pid===pid)){toast('Esse produto já está na cotação.');return}
    const s=saldos().find(x=>x.p.id===pid);await rdMuda(r=>{r.itens=[...(r.itens||[]),rdItem(S.prod[pid],s?sugestao(s):0)]});return renderCqRodada(true)}
  if(b.id==='rdSug'){let n=0;await rdMuda(r=>{const tem=new Set((r.itens||[]).map(i=>i.pid));for(const it of rdSugestoes())if(!tem.has(it.pid)){r.itens.push(it);n++}});toast(n?`${n} produto${n>1?'s':''} incluído${n>1?'s':''}.`:'Nada novo abaixo do mínimo.');return renderCqRodada(true)}
  if(b.dataset.rdtodos){const r=rdCur();if(!r)return;if(!(r.itens||[]).length){toast('Inclua os produtos antes de enviar.');return}if(!CONN){toast('Aparelho não conectado à planilha.');return}
    const lemb=b.dataset.rdtodos==='lemb',f=(lemb?rdFilaLemb(r):rdFilaEnvio(r))[0];if(!f)return;
    const txt=(lemb?'Oi! Passando para lembrar da cotação abaixo. 🙂\n\n':'')+rdTexto(r,f);window.open('https://wa.me/'+waNum(L.forn?.[f.fid])+'?text='+encodeURIComponent(txt),'_blank');
    await rdMuda(r=>{const x=r.forns.find(y=>y.fid===f.fid);if(x){if(lemb)x.lemb=Date.now();else x.env=Date.now()}});return renderCqRodada(true)}
  if(b.dataset.rdwa||b.dataset.rdcp){const fid=b.dataset.rdwa||b.dataset.rdcp,r=rdCur(),f=(r.forns||[]).find(x=>x.fid===fid);if(!f)return;if(!(r.itens||[]).length){toast('Inclua os produtos antes de enviar.');return}if(!CONN){toast('Aparelho não conectado à planilha.');return}
    const txt=rdTexto(r,f);if(b.dataset.rdwa){const n=waNum(L.forn?.[fid]);window.open('https://wa.me/'+n+'?text='+encodeURIComponent(txt),'_blank')}else{try{await navigator.clipboard.writeText(txt);toast('Mensagem com o link copiada.')}catch{toast('Não consegui copiar neste aparelho.')}}
    await rdMuda(r=>{const x=r.forns.find(y=>y.fid===fid);if(x)x.env=Date.now()});return renderCqRodada(true)}});
$('#cqRd').addEventListener('change',async ev=>{const t=ev.target;
  if(t.id==='caOn'){await caSalva(c=>{c.on=t.checked});return renderCqRodada(true)}
  if(t.id==='caDia'){await caSalva(c=>{c.dia=+t.value});return renderCqRodada(true)}
  if(t.dataset.caq){const q=num(t.value);await caSalva(c=>{const x=c.lista.find(y=>y.pid===t.dataset.caq);if(x)x.q=q>0?q:null});return}if(t.type!=='radio')CQ.rdEdit=Date.now();
  if(t.id==='rdPrazo'){const d=parseLocal(t.value+'T12:00');await rdMuda(r=>{r.prazo=d?rdFimDia(d):null});return}
  if(t.id==='rdObs'){await rdMuda(r=>{r.obsForn=t.value.trim().slice(0,200)});return}
  if(t.type==='radio'&&t.name.startsWith('rde_')){const pid=t.closest('[data-rg]').dataset.rg;await rdMuda(r=>{r.esc={...(r.esc||{}),[pid]:t.value}});return renderCqRodada(true)}
  if(t.classList.contains('rm')){const pid=t.closest('[data-rg]').dataset.rg,fid=t.dataset.f,v=preco(t.value);if(t.value.trim()&&v==null){toast('Preço inválido.');return}
    await rdMuda(r=>{r.man=r.man||{};const m={...(r.man[fid]||{})};const orig=rdResp(r,fid)?.precos?.[pid];if(v==null||v===orig)delete m[pid];else m[pid]=v;r.man[fid]=m});return}
  const tr=t.closest('[data-ri]');if(tr){const pid=tr.dataset.ri;await rdMuda(r=>{const it=(r.itens||[]).find(i=>i.pid===pid);if(!it)return;
    if(t.classList.contains('re'))it.emb=t.value.trim().slice(0,60)||S.prod[pid]?.un||'un';
    if(t.classList.contains('rf')){const f=num(t.value);it.f=f>0?f:1}
    if(t.classList.contains('rq')){const q=num(t.value);it.q=q>0?q:null}})}});

function cqGrupo(a){return a==='pedidos'?'pedido':['fornecedores','notas','lancar'].includes(a)?'cad':a}
function cqAbaClick(ev){const b=ev.target.closest('button[data-a]');if(!b)return;let a=b.dataset.a;if(a==='cad')a=lsGet('lapo-cq-cad','fornecedores');if(cqGrupo(a)==='cad')lsSet('lapo-cq-cad',a);CQ.aba=a;lsSet('lapo-cq-aba',CQ.aba);renderCot();if(CQ.aba==='lancar')renderCqLancarTopo();if(CQ.aba==='notas'){renderCqNotas();if(!CQ.nf)cqNBuscar(true)}}
$('#cqAbas').addEventListener('click',cqAbaClick);$('#cqCad').addEventListener('click',cqAbaClick);
/* --- preços das notas fiscais --- */
CQ.nf=null;CQ.nfFil='ligar';
const nfKey=(c,cod)=>c+'|'+cod;
function cqNGrupos(){const g={};for(const r of CQ.nf||[]){const [chave,item,emi,cnpj,forn,numNF,cod,nome,un,q,vUn]=r;if(!(vUn>0))continue;const k=nfKey(cnpj,cod);const o=g[k]??={k,cnpj,forn,cod,nome,un,occ:[]};o.occ.push({chave,item,emi,num:numNF,q,vUn});if(emi>=(o.ult||0)){o.ult=emi;o.nome=nome;o.un=un;o.forn=forn}}
  for(const o of Object.values(g))o.occ.sort((a,b)=>b.emi-a.emi);return Object.values(g)}
function fatorNome(nome,un,p){const f=fatorPadrao({un},p);if(f!=null)return f;if(!p)return null;const t=String(nome||'').toUpperCase().replace(/(\d),(\d)/g,'$1.$2');
  const m=t.match(/(?:(\d+)\s*X\s*)?(\d+(?:\.\d+)?)\s*(KG|G|GR|L|LT|ML)\b/);if(!m)return null;const u=UNF[m[3]];const b=BASEU[p.un];if(!u||!b||u[0]!==b[0])return null;
  return Math.round((m[1]?+m[1]:1)*+m[2]*u[1]/b[1]*1000)/1000}
function sugProd(nome){const tk=t=>semAc(t).replace(/[^a-z0-9 ]/g,' ').split(/\s+/).filter(w=>w.length>=3);const a=new Set(tk(nome));let best=null,bs=0;
  for(const p of prodList()){const b=tk(p.nome);if(!b.length)continue;const h=b.filter(w=>a.has(w)).length;const sc=h/b.length+(h?h*.01:0);if(sc>bs){bs=sc;best=p}}return bs>=.5?best:null}
function fidDe(cnpj,nome,ops){let f=fornList().find(x=>soDig(x.cnpj)===cnpj)||fornList().find(x=>semAc(x.nome)===semAc(nome));if(f)return f.id;const id='F'+cnpj;
  if(!L.forn[id]){const o={nome:nomeLimpo(nome)||('CNPJ '+cnpj),cnpj,contato:'',fone:'',email:'',obs:'Cadastrado pelas notas fiscais',criado:Date.now(),mov:Date.now()};aplica('fornecedores',id,o);ops.push({col:'fornecedores',id,obj:o})}return id}
/* cria/atualiza as cotações (preços pagos) dos itens já ligados a produtos */
function cqNSync(){if(!CQ.nf)return 0;const ops=[];
  for(const g of cqNGrupos()){const m=nfMapa(g.cnpj,g.cod);const p=m&&S.prod[m.pid];if(!p||!(m.f>0))continue;const fid=fidDe(g.cnpj,g.forn,ops);
    for(const o of g.occ){const id='N'+o.chave+'_'+o.item,pr=Math.round(o.vUn/m.f*10000)/10000,ex=L.cot[id];
      if(ex&&ex.pid===p.id&&ex.fid===fid&&Math.abs(ex.preco-pr)<1e-6)continue;
      const obj={pid:p.id,nome:p.nome,fid,fnome:fornNome(fid),preco:pr,un:p.un||'',data:o.emi,obs:'NF '+o.num,origem:'nf',q:Math.round(o.q*m.f*1000)/1000,por:'',criado:Date.now()};aplica('cotacoes',id,obj);ops.push({col:'cotacoes',id,obj})}}
  if(ops.length){for(const o of ops)fila.push(o);filaSave();lsSave();localDerive();envia()}return ops.filter(o=>o.col==='cotacoes').length}
async function cqNBuscar(silencioso){if(!CONN){toast('Aparelho não conectado.');return}$('#cqNMsg').textContent='Buscando as notas…';
  try{const j=await api({acao:'nfprecos'});if(!j.ok)throw new Error(j.erro);if(!Array.isArray(j.linhas)){$('#cqNMsg').textContent='O servidor ainda não tem essa função. Cole o Codigo.gs novo no Apps Script e publique uma nova versão.';return}
    CQ.nf=j.linhas;lsSet('lapo-nf-busca',Date.now());const n=cqNSync();const gs=cqNGrupos();
    $('#cqNMsg').textContent=j.linhas.length?`${new Set(j.linhas.map(r=>r[0])).size} notas, ${gs.length} itens diferentes.${n?` ${n} preço${n>1?'s':''} novo${n>1?'s':''} no histórico.`:''}`:'Nenhuma nota ainda. No Apps Script, execute "importarHistoricoNotas" uma vez.';renderCqNotas()}
  catch(e){$('#cqNMsg').textContent=silencioso?'':'Não consegui buscar agora. Confira a internet.'}}
function renderCqNotas(){if(!CQ.nf){$('#cqNL').innerHTML='<div class="empty">Toque em <b>Buscar preços das notas</b>.</div>';$('#cqNFil').innerHTML='';return}
  nomesIns();$('#insL').innerHTML=[...S.insNome.keys()].map(n=>`<option value="${esc(n)}">`).join('');
  const ign=new Set(S.cfg.cqIgn||[]),gs=cqNGrupos(),tipo=g=>ign.has(g.k)?'ign':nfMapa(g.cnpj,g.cod)?'ok':'ligar';
  const cnt={ligar:0,ok:0,ign:0};for(const g of gs)cnt[tipo(g)]++;
  $('#cqNFil').innerHTML=[['ligar','Para ligar'],['ok','Ligados'],['ign','Ignorados']].map(([k,t])=>`<button type="button" data-nf="${k}" class="${CQ.nfFil===k?'on':''}">${t} (${cnt[k]})</button>`).join('');
  const q=semAc($('#cqNQ').value.trim());const vis=gs.filter(g=>tipo(g)===CQ.nfFil&&(!q||semAc(g.nome+' '+nomeNF(g.cnpj,g.forn)+' '+g.forn).includes(q))).sort((a,b)=>b.occ.length-a.occ.length||a.nome.localeCompare(b.nome,'pt'));
  $('#cqNL').innerHTML=vis.length?vis.slice(0,80).map(g=>{const u=g.occ[0],m=nfMapa(g.cnpj,g.cod),p=m&&S.prod[m.pid];
    const cab=`<div class="h"><span><b>${esc(g.nome)}</b><br><span class="note" style="margin:0">${esc(nomeNF(g.cnpj,g.forn))} · cód. ${esc(g.cod)} · ${g.occ.length} compra${g.occ.length>1?'s':''}</span></span><span style="text-align:right">Último: <b>${reais(u.vUn)}</b>/${esc(g.un)}<br><span class="note" style="margin:0">${fd(u.emi)} · NF ${esc(u.num)}</span></span></div>`;
    if(p)return`<div class="cqn2 ok" data-k="${esc(g.k)}">${cab}<div class="acts" style="margin-top:8px;align-items:center">→ <b>${esc(p.nome)}</b> <span class="note" style="margin:0">1 ${esc(g.un)} = ${esc(fnum(m.f))} ${esc(p.un)} · ${reais(u.vUn/m.f)}/${esc(p.un)}</span><button type="button" class="sm" data-nfdes="1">Desligar</button></div></div>`;
    if(ign.has(g.k))return`<div class="cqn2 ig" data-k="${esc(g.k)}">${cab}<div class="acts" style="margin-top:8px"><button type="button" class="sm" data-nfvolta="1">Voltar para a lista</button></div></div>`;
    const sp=sugProd(g.nome),f=sp?fatorNome(g.nome,g.un,sp):null;
    return`<div class="cqn2" data-k="${esc(g.k)}">${cab}<div class="l"><div><label>Produto do app${sp?' (sugestão)':''}</label><input list="insL" class="np" value="${esc(sp?S.insRev.get(sp.id)||sp.nome:'')}" placeholder="Escolha o produto"></div><div><label class="nfl2">1 ${esc(g.un)} = quantos ${esc(sp?sp.un:'')}?</label><input class="nf" inputmode="decimal" value="${f!=null?esc(fnum(f)):''}"></div><button type="button" class="pri sm" data-nflig="1">Ligar</button><button type="button" class="sm" data-nfign="1">Ignorar</button></div></div>`}).join('')+(vis.length>80?`<p class="note">Mostrando 80 de ${vis.length}. Use a busca.</p>`:'')
    :`<div class="empty">${CQ.nfFil==='ligar'?'Tudo ligado! 🎉':'Nada aqui.'}</div>`}
async function cqNLigar(el){const g=cqNGrupos().find(x=>x.k===el.dataset.k);if(!g)return;const nm=el.querySelector('.np').value.trim(),pid=S.insNome&&S.insNome.get(nm),p=S.prod[pid];
  if(!p){toast('Escolha um produto da lista.');return}const f=num(el.querySelector('.nf').value);if(!(f>0)){toast(`Preencha quantos ${p.un} tem 1 ${g.un}.`);return}
  const ops=[];for(const q of Object.values(S.prod))if((q.nfMap||[]).some(x=>x.cnpj===g.cnpj&&x.cod===g.cod)&&q.id!==p.id){const o={...q,nfMap:q.nfMap.filter(x=>!(x.cnpj===g.cnpj&&x.cod===g.cod)),mov:Date.now()};ops.push({col:'produtos',id:q.id,obj:o})}
  ops.push({col:'produtos',id:p.id,obj:{...p,nfMap:[...(p.nfMap||[]).filter(x=>!(x.cnpj===g.cnpj&&x.cod===g.cod)),{cnpj:g.cnpj,cod:g.cod,f}],mov:Date.now()}});
  for(const o of ops){aplica(o.col,o.id,o.obj);fila.push(o)}filaSave();lsSave();localDerive();const n=cqNSync();envia();renderCqNotas();toast(`${g.nome} ligado a ${p.nome}. ${n} preço${n>1?'s':''} no histórico.`)}
async function cqNDesligar(k){const g=cqNGrupos().find(x=>x.k===k);if(!g)return;const ops=[];
  for(const q of Object.values(S.prod))if((q.nfMap||[]).some(x=>x.cnpj===g.cnpj&&x.cod===g.cod))ops.push({col:'produtos',id:q.id,obj:{...q,nfMap:q.nfMap.filter(x=>!(x.cnpj===g.cnpj&&x.cod===g.cod)),mov:Date.now()}});
  for(const o of g.occ){const id='N'+o.chave+'_'+o.item;if(L.cot[id])ops.push({col:'cotacoes',id,del:true})}
  for(const o of ops){aplica(o.col,o.id,o.del?null:o.obj);fila.push(o)}filaSave();lsSave();localDerive();envia();renderCqNotas();toast('Item desligado e preços dele retirados do histórico.')}
async function cqNIgnorar(k,sim){const s=new Set(S.cfg.cqIgn||[]);sim?s.add(k):s.delete(k);await put('config','geral',{...(L.cfg||{}),cqIgn:[...s]});renderCqNotas()}
$('#cqNBusca').addEventListener('click',()=>cqNBuscar());
$('#cqNQ').addEventListener('input',renderCqNotas);
$('#cqNFil').addEventListener('click',ev=>{const b=ev.target.closest('[data-nf]');if(b){CQ.nfFil=b.dataset.nf;renderCqNotas()}});
$('#cqNL').addEventListener('input',ev=>{if(!ev.target.classList.contains('np'))return;const el=ev.target.closest('.cqn2'),p=S.prod[S.insNome&&S.insNome.get(ev.target.value.trim())];if(!p)return;const g=cqNGrupos().find(x=>x.k===el.dataset.k);el.querySelector('.nfl2').textContent=`1 ${g.un} = quantos ${p.un}?`;const f=fatorNome(g.nome,g.un,p);el.querySelector('.nf').value=f!=null?fnum(f):''});
$('#cqNL').addEventListener('click',ev=>{const b=ev.target.closest('button');if(!b)return;const el=b.closest('.cqn2');if(b.dataset.nflig)cqNLigar(el);else if(b.dataset.nfign)cqNIgnorar(el.dataset.k,true);else if(b.dataset.nfvolta)cqNIgnorar(el.dataset.k,false);else if(b.dataset.nfdes)cqNDesligar(el.dataset.k)});

for(const id of['#cqBusca','#cqGrp','#cqRep'])$(id).addEventListener(id==='#cqBusca'?'input':'change',renderCqComparar);
$('#cqTab').addEventListener('click',async ev=>{const dc=ev.target.closest('[data-delc]');if(dc){const c=L.cot[dc.dataset.delc];if(!c)return;const i=await ask('Apagar este preço?',`${c.nome}: ${reais(c.preco)} de ${fornNome(c.fid)} em ${fd(c.data)}`,['Apagar','Cancelar']);if(i===0)await del('cotacoes',c.id);return}
  const pd=ev.target.closest('[data-pedir]');if(pd){const pid=pd.dataset.pedir;CQ.ped[pid]={...(CQ.ped[pid]||{}),q:CQ.ped[pid]?.q??null};pedSave();CQ.aba='pedido';lsSet('lapo-cq-aba',CQ.aba);renderCot();setTimeout(()=>{const i=document.querySelector(`#cqPedL tr[data-pp="${CSS.escape(pid)}"] .pq`);if(i){i.scrollIntoView({block:'center'});i.focus()}},50);return}
  const h=ev.target.closest('.cqh');if(h){CQ.abre=CQ.abre===h.dataset.pid?null:h.dataset.pid;renderCqComparar()}});
$('#cqLF').addEventListener('change',()=>{CQ.lanF=$('#cqLF').value;$('#cqLL').innerHTML='';renderCqLancar()});
$('#cqLNovo').addEventListener('click',()=>{CQ.aba='fornecedores';cqFFill(null);renderCot();$('#cqFNome').focus()});
for(const id of['#cqLBusca','#cqLGrp','#cqLSo'])$(id).addEventListener(id==='#cqLBusca'?'input':'change',renderCqLancar);
$('#cqLL').addEventListener('input',ev=>{const r=ev.target.closest('[data-lp]');if(r&&ev.target.classList.contains('lp')){cqLV(r);cqLConta()}});
$('#cqLL').addEventListener('keydown',ev=>{if(ev.key==='Enter'&&ev.target.classList.contains('lp')){ev.preventDefault();const is=[...$('#cqLL').querySelectorAll('.lp')];const n=is[is.indexOf(ev.target)+1];if(n)n.focus()}});
$('#cqLSalva').addEventListener('click',cqLSalvar);
$('#cqF').addEventListener('submit',async ev=>{ev.preventDefault();const nome=$('#cqFNome').value.trim();if(!nome){toast('Digite o nome do fornecedor.');return}
  const igual=fornList().find(f=>semAc(f.nome)===semAc(nome)&&f.id!==CQ.edF);if(igual){toast('Já existe um fornecedor com esse nome.');return}
  const id=CQ.edF||'F'+uid();const ant=L.forn?.[id]||{};await put('fornecedores',id,{...ant,nome,contato:$('#cqFCont').value.trim(),cnpj:soDig($('#cqFCnpj').value),fone:$('#cqFFone').value.trim(),email:$('#cqFMail').value.trim(),obs:$('#cqFObs').value.trim(),prazoEnt:num($('#cqFEnt').value),prazoPag:$('#cqFPag').value.trim(),pedMin:$('#cqFMin').value.trim()?preco($('#cqFMin').value):null,mov:Date.now(),criado:ant.criado||Date.now()});
  toast((CQ.edF?'Fornecedor atualizado: ':'Fornecedor cadastrado: ')+nome);const novo=!CQ.edF;cqFFill(null);renderCqForn();if(novo&&!CQ.lanF){CQ.lanF=id}});
$('#cqFLimpa').addEventListener('click',()=>cqFFill(null));
$('#cqFDel').addEventListener('click',async()=>{const f=L.forn?.[CQ.edF];if(!f)return;const i=await ask('Excluir '+f.nome+'?','Os preços dele deixam de aparecer na comparação. Os pedidos já feitos continuam no histórico.',['Excluir','Cancelar']);if(i!==0)return;await del('fornecedores',f.id);if(CQ.lanF===f.id)CQ.lanF='';cqFFill(null);toast('Fornecedor excluído.')});
$('#cqFTab').addEventListener('click',async ev=>{const t=ev.target.closest('[data-fora],[data-dentro]');if(t){const id=t.dataset.fora||t.dataset.dentro,f=L.forn?.[id];if(f){await put('fornecedores',id,{...f,fora:!!t.dataset.fora,mov:Date.now()});toast(t.dataset.fora?f.nome+' saiu da cotação.':f.nome+' voltou para a cotação.')}return}
  const b=ev.target.closest('[data-edf]');if(!b)return;cqFFill(L.forn?.[b.dataset.edf]);$('#cqF').scrollIntoView({block:'start',behavior:'smooth'});$('#cqFNome').focus()});
$('#cqPTodos').addEventListener('change',renderCqPedido);$('#cqPBusca').addEventListener('input',renderCqPedido);
function pedLinha(tr){const pid=tr.dataset.pp,q=num(tr.querySelector('.pq').value),f=tr.querySelector('.pf');const it={...(CQ.ped[pid]||{})};it.q=q!=null&&q>0?q:null;if(f)it.fid=f.value;if(it.q==null&&!f?.value)delete CQ.ped[pid];else CQ.ped[pid]=it;pedSave();
  const pa=precosAtuais()[pid]||[],pr=(pa.find(x=>x.fid===it.fid)||pa[0]||{}).preco;tr.cells[4].textContent=it.q&&pr!=null?reais(it.q*pr):'';renderCqResumo()}
$('#cqPedL').addEventListener('input',ev=>{const tr=ev.target.closest('tr[data-pp]');if(tr)pedLinha(tr)});
$('#cqPedL').addEventListener('change',ev=>{const tr=ev.target.closest('tr[data-pp]');if(tr)pedLinha(tr)});
$('#cqPedL').addEventListener('click',ev=>{const b=ev.target.closest('[data-sug]');if(!b)return;const tr=b.closest('tr');tr.querySelector('.pq').value=b.dataset.sug;b.remove();pedLinha(tr)});
$('#cqRes').addEventListener('click',async ev=>{if(ev.target.id==='cqLimpa'){const i=await ask('Limpar o pedido?','As quantidades digitadas serão apagadas.',['Limpar','Cancelar']);if(i===0){CQ.ped={};pedSave();renderCqPedido()}return}
  const b=ev.target.closest('[data-env]');if(b)pedEnviar(b.dataset.f,b.dataset.env)});
$('#cqPdTab').addEventListener('click',async ev=>{const b=ev.target.closest('button');if(!b)return;
  if(b.dataset.pdok){const p=L.ped[b.dataset.pdok];if(p)await put('pedidos',p.id,{...p,confVisto:b.dataset.ch,confPor:USER});return}
  if(b.dataset.pdr){const p=L.ped[b.dataset.pdr];if(p)await put('pedidos',p.id,{...p,status:'recebido',recebido:Date.now(),recebidoPor:USER});return}
  if(b.dataset.pdd){const p=L.ped[b.dataset.pdd];if(!p)return;const i=await ask('Excluir este pedido?',`${p.fnome} · ${fd(p.data)} · ${reais(p.total)}`,['Excluir','Cancelar']);if(i===0)await del('pedidos',p.id);return}
  if(b.dataset.pdx){const p=L.ped[b.dataset.pdx];if(!p)return;for(const i of p.itens||[])if(S.prod[i.pid])CQ.ped[i.pid]={q:i.q,fid:L.forn?.[p.fid]?p.fid:undefined};pedSave();CQ.aba='pedido';lsSet('lapo-cq-aba',CQ.aba);$('#cqPTodos').checked=true;renderCot();toast('Itens copiados para um novo pedido, com os preços de hoje.')}});

$('#alertaPreco').addEventListener('click',ev=>{const a=ev.target.closest('[data-alta]');if(!a)return;ev.preventDefault();lsSet('lapo-altas-visto',[...new Set([...lsGet('lapo-altas-visto',[]),...altasPreco().map(altaKey)])]);renderAltaAlerta();
  if(a.dataset.alta==='ver'){location.hash='#cotacoes';CQ.aba='painel';lsSet('lapo-cq-aba',CQ.aba);setTimeout(()=>{renderCot();$('#pnAltas')?.scrollIntoView({block:'start'})},300)}});
$('#alertaNF').addEventListener('click',ev=>{if(!ev.target.closest('[data-conf]'))return;CQ.aba='pedidos';lsSet('lapo-cq-aba',CQ.aba);setTimeout(()=>$('#cq-pedidos').scrollIntoView({block:'start'}),300)});
/* ---------- navegação ---------- */
const VIEWS=['etiquetar','validades','contagem','estoque','cotacoes','produtos','ajustes'];
function route(){
  if(/^#conectar=/.test(location.hash)){const h=location.hash;try{history.replaceState(null,'',location.pathname)}catch{}if(CONN)toast('Este aparelho já está conectado.');else{mostraConn();conectar(h)}return}
  const hm=location.hash.slice(1).toUpperCase().match(/^LP[A-Z0-9]{6}$/);let v=VIEWS.includes(location.hash.slice(1))?location.hash.slice(1):'etiquetar';if(GVIEWS.includes(v)&&!ehGestor()){v='etiquetar';try{history.replaceState(null,'','#etiquetar')}catch{}}
  if(hm){S.pend=hm[0];v=S.cont?'contagem':'validades';try{history.replaceState(null,'','#'+v)}catch{}setTimeout(checaPend,0)}
  for(const x of VIEWS)$('#v-'+x).classList.toggle('on',x===v);for(const a of document.querySelectorAll('nav a'))a.classList.toggle('on',a.getAttribute('href')==='#'+v&&(!a.dataset.cq||a.dataset.cq===cqGrupo(CQ.aba)));if(v!=='ajustes'&&S.aSujo){S.aSujo=false;$('#fA').requestSubmit()}if(v==='ajustes'&&!S.aSujo)fillA();if(v==='cotacoes'){renderCot();if(CQ.aba==='lancar')renderCqLancarTopo();if(CQ.aba==='notas')renderCqNotas();if(CONN&&Date.now()-lsGet('lapo-nf-busca',0)>6*36e5)cqNBuscar(true)}}
$('#nav').addEventListener('click',ev=>{const a=ev.target.closest('a[data-cq]');if(!a)return;let x=a.dataset.cq;if(x==='cad')x=lsGet('lapo-cq-cad','fornecedores');CQ.aba=x;lsSet('lapo-cq-aba',x);if(location.hash==='#cotacoes'){ev.preventDefault();route()}});
addEventListener('hashchange',route);
function render(){setTimeout(checaPend,0);aplicaPerfil();if(USER)$('#quem').innerHTML=avatar(pessoa(USER),'mini')+' '+esc(nomeCurto(USER));$('#emp').textContent=S.cfg.nome||'';renderEtq();renderVal();renderEst();renderCot();renderConfAlerta();renderAltaAlerta();renderProd();if(!document.activeElement||!document.activeElement.closest('#cBox'))renderCont();setSync();if(location.hash==='#ajustes'&&!S.aSujo&&!document.activeElement?.closest('#fA'))fillA()}

let iniciado=false;
function iniciar(){
  lsLoad();S.loaded=L.t>0;$('#banner').textContent=S.loaded?'':'Carregando dados…';localDerive();setUser(USER);
  busca().then(talvezPerguntar);envia();
  if(!iniciado){iniciado=true;setInterval(()=>{if(!document.hidden&&CONN){busca();envia()}},20000);setInterval(()=>{if(!document.hidden)renderVal()},60000);addEventListener('online',()=>{busca();envia()})}}

$('#eMan').value=dtLocal(Date.now());$('#eLote').value=fd(Date.now()).replace(/\//g,'');
$('#pPad').innerHTML=consUso().map(c=>`<option value="${c[0]}">${c[1]}</option>`).join('');
{const o=LOCAIS.map(l=>`<option value="${l[0]}">${locN(l[0])}</option>`).join('');$('#pLoc').innerHTML='<option value="">Automático</option>'+o;$('#vLoc').innerHTML='<option value="">Todos os locais</option>'+o}
fillP(null);setUser(USER);
if(CONN)iniciar();else if(!/^#conectar=/.test(location.hash))mostraConn();
route();render();
if('serviceWorker' in navigator)addEventListener('load',()=>navigator.serviceWorker.register('sw.js').catch(()=>{}));
}
