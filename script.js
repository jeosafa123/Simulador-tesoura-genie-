/* =====================================================================
   Simulador técnico Genie GS-2046 / GS-2646 / GS-3246 / GS-3232 (manuais de serviço 97385PB e de peças 1267431GT)
   script.js: scripts clássicos (sem módulos ES), funcionam abrindo index.html direto do disco.

   ÍNDICE
     00 Utilitários de escrita no DOM + módulos Store, A11y, Sound, Touch, Perf
     01 SCENE3D    primitivas CSS 3D (node, box, cyl, pin, setSeg)
     02 REGISTRY   registro de peças (REG)
     03 LINES      mangueiras e fios (LN)
     04 CAMERA     câmera, vistas, ponteiro, inércia, teclado
     05 STATE      estado da simulação (S, GEO)
     06 MACHINE    construção da máquina e do bloco de estabilizadores (GS-3232)
     07 MODELS     modelos e especificações por modelo
     08 FAULTS     tabela de falhas do manual
     09 INFO       seleção, painel da peça, lista, falhas
     10 SCHEM      esquemas do manual, nº de série, símbolos clicáveis
     11 LOGIC      ECM: saídas, tempos, velocidades, nivelamento
     12 RENDER     aplicação do estado na cena
     14 UI         abas ARIA, painéis, comandos, atalhos, persistência
     15 LOOP       animação   |   16 INIT   |   window.GS (depuração)
   ===================================================================== */
(()=>{
const D=Math.PI/180, $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
function el(tag,cls,parent,css){const e=document.createElement(tag);if(cls)e.className=cls;if(css)e.style.cssText=css;if(parent)parent.appendChild(e);return e}
const world=$('#world'), stage=$('#stage');

/* ===== 00 · UTILITÁRIOS DE ESCRITA NO DOM (evitam reflow/style recalc desnecessário) ===== */
const IMG_URL=k=>(window.GS_IMG_INLINE&&window.GS_IMG_INLINE[k])||'img/'+k+'.jpg';   /* build single-file injeta GS_IMG_INLINE */
const setTf=(e,v)=>{if(e._tf!==v){e._tf=v;e.style.transform=v}};      /* só escreve se mudou */
const setTx=(e,v)=>{if(e._tx!==v){e._tx=v;e.textContent=v}};
const setW=(e,v)=>{if(e._w!==v){e._w=v;e.style.width=v}};
const $c=(()=>{const c={};return id=>c[id]||(c[id]=document.querySelector(id))})();   /* cache de seletores */
let booted=false, outsH='', lampsH='';

/* ===== MÓDULO · Store: persistência em localStorage (sempre com try/catch) ===== */
const Store=(()=>{
  const KEY='gs-sim-v1';let timer=0;
  const api={quiet:false,collect:null,
    load(){try{const o=JSON.parse(localStorage.getItem(KEY)||'null');return o&&typeof o==='object'?o:{}}catch(e){return {}}},
    save(){if(api.quiet||!api.collect)return;clearTimeout(timer);timer=setTimeout(api.flush,200)},
    flush(){try{localStorage.setItem(KEY,JSON.stringify(Object.assign({v:1},api.collect())))}catch(e){}},
    reset(){try{localStorage.removeItem(KEY)}catch(e){}}};
  addEventListener('pagehide',()=>{if(api.collect&&!api.quiet)api.flush()});
  return api})();

/* ===== MÓDULO · A11y: anúncios para leitores de tela ===== */
const A11y=(()=>{const live=document.getElementById('sr');let t=0;
  return{say(m){if(!live)return;clearTimeout(t);live.textContent='';t=setTimeout(()=>{live.textContent=m},60)}}})();

/* ===== MÓDULO · Sound: Web Audio opcional (relés, solenoides, motor M5, fluxo hidráulico, alarme H5) ===== */
const Sound=(()=>{
  let ctx=null,master=null,nb=null,N={},want=false,prevPw=null,prevEs=null,prevQd=null;const prev={},last={};
  const EDGE=['Y8','Y7','Y9','Y6','Y5','Y3','Y4','Y1','Y39','Y40'];
  function make(){
    const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return false;
    ctx=new AC();master=ctx.createGain();master.gain.value=0;master.connect(ctx.destination);
    const len=ctx.sampleRate*2;nb=ctx.createBuffer(1,len,ctx.sampleRate);const d=nb.getChannelData(0);for(let i=0;i<len;i++)d[i]=Math.random()*2-1;
    /* motor elétrico M5: dois osciladores filtrados */
    const mg=ctx.createGain();mg.gain.value=0;const lp=ctx.createBiquadFilter();lp.type='lowpass';lp.frequency.value=700;
    const o1=ctx.createOscillator();o1.type='sawtooth';o1.frequency.value=45;const o2=ctx.createOscillator();o2.type='triangle';o2.frequency.value=90;
    o1.connect(lp);o2.connect(lp);lp.connect(mg);mg.connect(master);o1.start();o2.start();
    /* fluxo de óleo: ruído passa-faixa */
    const src=ctx.createBufferSource();src.buffer=nb;src.loop=true;const bp=ctx.createBiquadFilter();bp.type='bandpass';bp.frequency.value=650;bp.Q.value=.7;
    const hg=ctx.createGain();hg.gain.value=0;src.connect(bp);bp.connect(hg);hg.connect(master);src.start();
    /* alarme H5 */
    const al=ctx.createOscillator();al.type='square';al.frequency.value=2100;const ag=ctx.createGain();ag.gain.value=0;al.connect(ag);ag.connect(master);al.start();
    N={mg,o1,o2,lp,hg,bp,ag};return true}
  function tick(vol,f,dur){const t=ctx.currentTime,s=ctx.createBufferSource();s.buffer=nb;const bp=ctx.createBiquadFilter();bp.type='bandpass';bp.frequency.value=f;bp.Q.value=1.8;
    const g=ctx.createGain();g.gain.setValueAtTime(vol,t);g.gain.exponentialRampToValueAtTime(.001,t+dur);s.connect(bp);bp.connect(g);g.connect(master);s.start(t,Math.random()*1.5,dur+.02)}
  function thunk(vol){const t=ctx.currentTime,o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(150,t);o.frequency.exponentialRampToValueAtTime(55,t+.08);
    g.gain.setValueAtTime(vol,t);g.gain.exponentialRampToValueAtTime(.001,t+.11);o.connect(g);g.connect(master);o.start(t);o.stop(t+.13)}
  const to=(p,k,v,tc)=>{const q=Math.round(v*1000)/1000;if(last[k]===q)return;last[k]=q;p.setTargetAtTime(q,ctx.currentTime,tc)};
  const api={
    get enabled(){return want},
    set(v){want=!!v;if(want)api.unlock();else if(ctx)master.gain.setTargetAtTime(0,ctx.currentTime,.05)},
    /* o navegador só libera áudio depois de um gesto do usuário */
    unlock(){if(!want)return;if(!ctx&&!make()){want=false;return}if(ctx.state==='suspended')ctx.resume();master.gain.setTargetAtTime(.8,ctx.currentTime,.05)},
    update(S,o,pw,flashOn){
      if(!ctx||!want||ctx.state!=='running')return;
      if(pw!==prevPw){if(prevPw!==null){tick(.55,1500,.05);thunk(.35)}prevPw=pw}              /* contator / chave KS1 */
      if(S.estop!==prevEs){if(prevEs!==null){tick(.6,1200,.06);thunk(.4)}prevEs=S.estop}      /* botão de emergência */
      if(S.qd1!==prevQd){if(prevQd!==null)thunk(.45);prevQd=S.qd1}                            /* conector QD1 */
      for(const k of EDGE){const v=!!o[k];if(prev[k]!==v){if(prev[k]!==undefined){tick(.35,2400,.03);thunk(.18)}prev[k]=v}}   /* relés e bobinas */
      const f=58+Math.round(S.P)*.45;
      to(N.mg.gain,'mg',o.pump?.05:0,.12);to(N.o1.frequency,'o1',o.pump?f:45,.15);to(N.o2.frequency,'o2',o.pump?f*2.02:90,.15);to(N.lp.frequency,'lp',500+Math.round(S.P)*5,.2);
      to(N.hg.gain,'hg',o.pump?.012+S.P/255*.05:(o.Y7?.02:0),.12);
      to(N.ag.gain,'ag',(o.H5&&flashOn)?.03:0,.01)}};
  return api})();

/* ===== MÓDULO · Touch: Modo Câmera / Modo Operação ===== */
const Touch=(()=>{
  const mq=matchMedia('(pointer:coarse)'),api={enabled:false,mode:'camera'};
  api.cam=()=>!api.enabled||api.mode==='camera';
  const paint=()=>{stage.classList.toggle('op',api.enabled&&api.mode==='operation');$$('#tmodeSeg button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.tm===api.mode))};
  api.set=(m,quiet)=>{api.mode=m;paint();if(!quiet){A11y.say(m==='camera'?'Modo Câmera: arraste para girar a cena e use a pinça para aproximar.':'Modo Operação: a cena não gira com o toque. Use os botões na tela para operar a máquina.');Store.save()}};
  const sync=()=>{api.enabled=mq.matches;document.body.classList.toggle('touch',api.enabled);paint()};
  sync();if(mq.addEventListener)mq.addEventListener('change',sync);else if(mq.addListener)mq.addListener(sync);
  $$('#tmodeSeg button').forEach(b=>b.onclick=()=>api.set(b.dataset.tm));
  return api})();

/* ===== MÓDULO · Perf: modo econômico automático para dispositivos fracos ===== */
const Perf=(()=>{
  const KEY='gs-perf';
  const app=$('#app')||document.querySelector('.app');
  const isWeak=()=>{
    const cores=navigator.hardwareConcurrency||4;
    const mem=navigator.deviceMemory||4;
    const coarse=matchMedia('(pointer:coarse)').matches;
    const fine=matchMedia('(any-pointer:fine)').matches;
    return cores<=4||mem<=2||(coarse&&!fine);
  };
  const getPref=()=>{try{return localStorage.getItem(KEY)||'auto'}catch(e){return 'auto'}};
  const setPref=v=>{try{localStorage.setItem(KEY,v)}catch(e){}};
  const api={
    eco:false,
    set(on,quiet){
      api.eco=!!on;
      if(app)app.dataset.perf=api.eco?'eco':'';
      const btn=$('#perfBtn');
      if(btn){
        btn.setAttribute('aria-pressed',String(api.eco));
        btn.textContent=api.eco?'⚡ Eco':'⚡';
        btn.title=api.eco?'Modo econômico ativo':'Ativar modo econômico';
      }
      if(!quiet)A11y.say(api.eco?'Modo econômico ativado.':'Modo econômico desativado.');
      setPref(api.eco?'eco':'off');
    },
    auto(){
      const p=getPref();
      if(p==='eco')api.set(true,true);
      else if(p==='off')api.set(false,true);
      else api.set(isWeak(),true);
    },
    init(){
      api.auto();
      const btn=$('#perfBtn');
      if(btn)btn.onclick=()=>api.set(!api.eco);
    }
  };
  return api})();

/* ===== 01 · SCENE3D · primitivas 3D (y para cima) ===== */
function node(parent,x,y,z,id,layer,cls){const n=el('div','n'+(layer?' '+layer:'')+(cls?' '+cls:''),parent);n.style.transform=`translate3d(${x}px,${-y}px,${z}px)`;if(id)n.dataset.id=id;return n}
function box(parent,w,h,d,color,opt={}){
  const b=el('div','cb'+(opt.cls?' '+opt.cls:''),parent);
  b.style.cssText=`width:${w}px;height:${h}px;margin:${-h/2}px 0 0 ${-w/2}px;--c:${color}`;
  const F=[['fr',`translateZ(${d/2}px)`,w,h,0,0],['bk',`rotateY(180deg) translateZ(${d/2}px)`,w,h,0,0],['rt',`rotateY(90deg) translateZ(${w/2}px)`,d,h,(w-d)/2,0],['lf',`rotateY(-90deg) translateZ(${w/2}px)`,d,h,(w-d)/2,0],['tp',`rotateX(90deg) translateZ(${h/2}px)`,w,d,0,(h-d)/2],['bt',`rotateX(-90deg) translateZ(${h/2}px)`,w,d,0,(h-d)/2]];
  for(const [c,t,fw,fh,l,tp] of F){el('div','f '+c,b,`left:${l}px;top:${tp}px;width:${fw}px;height:${fh}px;transform:${t}`)}
  if(opt.at){b.style.transform=`translate3d(${opt.at[0]}px,${-opt.at[1]}px,${opt.at[2]}px)`}
  return b}
function cyl(parent,r,h,color,axis='y',opt={}){
  const w=el('div','cy',parent);w.style.cssText=`width:${2*r}px;height:${h}px;margin:${-h/2}px 0 0 ${-r}px;--c:${color}`;
  const N=opt.n||12, tw=2*r*Math.tan(Math.PI/N)*1.03;
  for(let i=0;i<N;i++){const f=el('div','f',w,`left:${r-tw/2}px;top:0;width:${tw}px;height:${h}px;transform:rotateY(${i*360/N}deg) translateZ(${r}px)`);f.style.setProperty('--sd',`rgba(0,0,0,${(.42*(1-Math.cos((i*360/N)*D))/2).toFixed(2)})`);f.style.background=`linear-gradient(var(--sd),var(--sd)),var(--c)`}
  for(const s of [1,-1])el('div','f cap',w,`left:0;top:${h/2-r}px;width:${2*r}px;height:${2*r}px;transform:rotateX(${90*s}deg) translateZ(${h/2}px);--sd:rgba(255,255,255,${s>0?.12:0})`).style.background='linear-gradient(var(--sd),var(--sd)),var(--c)';
  if(axis==='x')w.style.transform='rotateZ(90deg)';else if(axis==='z')w.style.transform='rotateX(90deg)';
  if(opt.at)w.style.transform=`translate3d(${opt.at[0]}px,${-opt.at[1]}px,${opt.at[2]}px) `+(w.style.transform||'');
  return w}
function pin(n,text,dy,color){const p=el('div','pin',n,`--dy:${dy||8}px`);p.textContent=text;if(color)p.style.setProperty('--pc',color);return p}
function setSeg(sg,a,b){const dx=b[0]-a[0],dy=-(b[1]-a[1]),dz=b[2]-a[2],L=Math.hypot(dx,dy,dz)||.01,h=Math.hypot(dx,dz);
  sg.style.width=L+'px';sg.style.marginLeft=(-L/2)+'px';sg.style.transform=`translate3d(${(a[0]+b[0])/2}px,${-(a[1]+b[1])/2}px,${(a[2]+b[2])/2}px) rotateY(${Math.atan2(-dz,dx)/D}deg) rotateZ(${Math.atan2(dy,h)/D}deg)`}
function barTf(e,a,b){const dx=b[0]-a[0],dy=-(b[1]-a[1]),dz=b[2]-a[2],L=Math.hypot(dx,dy,dz)||.01,h=Math.hypot(dx,dz);
  e.style.transform=`translate3d(${(a[0]+b[0])/2}px,${-(a[1]+b[1])/2}px,${(a[2]+b[2])/2}px) rotateY(${Math.atan2(-dz,dx)/D}deg) rotateZ(${Math.atan2(dy,h)/D}deg) scaleX(${L})`}
const lerp=(a,b,t)=>a+(b-a)*t, clamp=(v,a,b)=>Math.max(a,Math.min(b,v));

/* ===== 02 · REGISTRY · registro de peças ===== */
const REG={}, wroot=node(world,0,0,0,null,''), root=node(wroot,0,0,0,null,'');
function reg(id,o){o.id=id;o.lines=o.lines||[];REG[id]=o;return o}
function comp(id,layer,x,y,z,o){const n=node(root,x,y,z,id,layer);if(o.cls)n.classList.add(...o.cls.split(' '));const r=reg(id,Object.assign({layer,pos:[x,y,z],node:n},o));if(o.code&&!o.nopin)pin(n,o.code,o.pdy||10,layer==='hyd'?'var(--hyd)':layer==='ele'?'var(--pos)':'var(--acc)');return n}
const STEEL='#5d7482', DARK='#2a363e', RUB='#1b1f22', ALU='#8fa2ad';

/* ===== 03 · LINES · mangueiras e fios ===== */
const LN={};
/* Linhas cujo ptsFn é função (dependem da geometria da tesoura) */
const DYN_LINES=new Set(['h_upper','e_Y9','e_cab']);
const LT={p:['--lc','#ff7a3d',5],t:['--lc','#4aa3ff',5],c:['--lc','#5be0a0',3],pos:['--lc','#ffd43b',2.4],sig:['--lc','#7ee081',2.2],dat:['--lc','#66e0ff',2.2],gnd:['--lc','#8a98a3',2.4]};
function line(id,type,ptsFn,layer,comps,cls){
  const g=el('div','n ln '+layer+(cls?' '+cls:''),root);g.style.setProperty('--lc',LT[type][1]);
  const pts=typeof ptsFn==='function'?ptsFn():ptsFn, th=LT[type][2], segs=[];
  for(let i=0;i<pts.length-1;i++){const s=el('div','sg',g,`height:${th}px;margin-top:${-th/2}px;margin-left:0`);el('div','fl',s);el('div','fl b',s);segs.push(s)}
  const o=LN[id]={id,type,g,segs,fn:typeof ptsFn==='function'?ptsFn:null,layer,comps:comps||[],state:'',dyn:DYN_LINES.has(id),_pts:pts};
  upd(o,pts);(comps||[]).forEach(c=>REG[c]&&REG[c].lines.push(id));return o}
function upd(o,pts){
  if(!pts&&!o.dyn&&o._pts)return;
  pts=pts||o._pts||o.fn();
  o._pts=pts;
  o.segs.forEach((s,i)=>setSeg(s,pts[i],pts[i+1]));
}
function lineSt(id,st){const o=LN[id];if(!o||o.state===st)return;o.state=st;const c=o.g.classList;c.toggle('on',st==='f'||st==='r');c.toggle('rev',st==='r');c.toggle('live',st==='live')}

/* ===== 04 · CAMERA · câmera, vistas e entrada de ponteiro ===== */
const cam={rx:-24,ry:-38,zoom:.82,tx:0,ty:60,tz:0,panx:0,pany:0};
const tgt={...cam};
const VIEWS={iso:{rx:-24,ry:-38,z:1.3},side:{rx:-4,ry:0,z:1.1},top:{rx:-88,ry:0,z:1.5},front:{rx:-6,ry:-90,z:1.9}};
let stageW=stage.clientWidth||820;
if('ResizeObserver' in window)new ResizeObserver(es=>{stageW=es[0].contentRect.width||stageW}).observe(stage);
const bz=()=>Math.min(1,stageW/820);
const camLast={};let zsLast='';
function applyCam(){
  const c=cam;let rot=c.rx!==camLast.rx||c.ry!==camLast.ry;
  if(!rot&&c.panx===camLast.panx&&c.pany===camLast.pany&&c.zoom===camLast.zoom&&c.tx===camLast.tx&&c.ty===camLast.ty&&c.tz===camLast.tz)return;
  for(const k of CAMK)camLast[k]=c[k];
  world.style.transform=`translate(${c.panx}px,${c.pany}px) scale(${c.zoom}) rotateX(${c.rx}deg) rotateY(${c.ry}deg) translate3d(${-c.tx}px,${c.ty}px,${-c.tz}px)`;
  if(rot){stage.style.setProperty('--rx',c.rx+'deg');stage.style.setProperty('--ry',c.ry+'deg')}
  const zs=clamp(1.05/c.zoom,.42,1.3).toFixed(3);if(zs!==zsLast){zsLast=zs;stage.style.setProperty('--zs',zs)}}

function focusOn(p,zoom){tgt.tx=p[0];tgt.ty=p[1];tgt.tz=p[2];if(zoom)tgt.zoom=zoom}
let autoZ=true,lastAutoZ=0,curView='iso',stageH=stage.clientHeight||700;
if('ResizeObserver' in window)new ResizeObserver(es=>{stageH=es[0].contentRect.height||stageH}).observe(stage);
const fitZ=()=>{const h=(typeof platTop==='function'?platTop():300)+170;return clamp(.8*stageH/h,.3,1.45)/1.45};
function view(v){const V=VIEWS[v];curView=v;autoZ=true;tgt.rx=V.rx;tgt.ry=V.ry;tgt.zoom=lastAutoZ=V.z*bz()*fitZ();tgt.panx=0;tgt.pany=0;tgt.tx=0;tgt.ty=autoTy();tgt.tz=0}
const autoTy=()=>(typeof platTop==='function'?platTop():300)*.46+60;
let ptrs=new Map(), moved=0, pinch=0, lastT=0, tap=null;
const vel={x:0,y:0};
const CAMK=['rx','ry','zoom','tx','ty','tz','panx','pany'];
const UI_HIT='.tools,.diag,.tmode,.opad';
const camGesture=e=>Touch.cam()||e.pointerType!=='touch';
const pickAt=(x,y)=>{const t=document.elementFromPoint(x,y);const n=t&&t.closest('[data-id]');if(n)select(n.dataset.id,true)};
stage.addEventListener('pointerdown',e=>{
  if(e.target.closest(UI_HIT))return;
  if(!camGesture(e)){tap={id:e.pointerId,x:e.clientX,y:e.clientY,t:e.timeStamp};return}
  try{stage.setPointerCapture(e.pointerId)}catch(_){}
  ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY});moved=0;vel.x=vel.y=0;lastT=e.timeStamp;stage.classList.add('drag');
  if(ptrs.size===2){const [a,b]=[...ptrs.values()];pinch=Math.hypot(a.x-b.x,a.y-b.y)}});
stage.addEventListener('pointermove',e=>{if(!ptrs.has(e.pointerId))return;const p=ptrs.get(e.pointerId);
  if(ptrs.size===2){p.x=e.clientX;p.y=e.clientY;const [a,b]=[...ptrs.values()],d=Math.hypot(a.x-b.x,a.y-b.y);if(pinch){tgt.zoom=clamp(tgt.zoom*d/pinch,.2,4);cam.zoom=tgt.zoom}pinch=d;moved=99;vel.x=vel.y=0;applyCam();return}
  const dx=e.clientX-p.x,dy=e.clientY-p.y;p.x=e.clientX;p.y=e.clientY;moved+=Math.abs(dx)+Math.abs(dy);
  const dtm=Math.max(1,e.timeStamp-lastT);lastT=e.timeStamp;
  if(e.shiftKey||e.buttons===2){tgt.panx+=dx;tgt.pany+=dy;cam.panx=tgt.panx;cam.pany=tgt.pany;vel.x=vel.y=0}
  else{tgt.ry+=dx*.45;tgt.rx=clamp(tgt.rx-dy*.35,-90,8);cam.ry=tgt.ry;cam.rx=tgt.rx;
    vel.x=lerp(vel.x,dx*.45/dtm*1000,.5);vel.y=lerp(vel.y,-dy*.35/dtm*1000,.5)}
  applyCam()});
const endP=e=>{ptrs.delete(e.pointerId);pinch=0;if(!ptrs.size)stage.classList.remove('drag')};
stage.addEventListener('pointerup',e=>{
  if(tap&&tap.id===e.pointerId){const ok=Math.hypot(e.clientX-tap.x,e.clientY-tap.y)<10&&e.timeStamp-tap.t<500;tap=null;if(ok&&!e.target.closest(UI_HIT))pickAt(e.clientX,e.clientY);return}
  const was=moved<5&&ptrs.size===1;if(e.timeStamp-lastT>80)vel.x=vel.y=0;endP(e);if(was){vel.x=vel.y=0;pickAt(e.clientX,e.clientY)}});
stage.addEventListener('pointercancel',e=>{tap=null;vel.x=vel.y=0;endP(e)});
stage.addEventListener('contextmenu',e=>e.preventDefault());
stage.addEventListener('wheel',e=>{e.preventDefault();tgt.zoom=clamp(tgt.zoom*Math.exp(-e.deltaY*.0012),.2,4)},{passive:false});
stage.addEventListener('keydown',e=>{
  if(e.shiftKey&&e.key.startsWith('Arrow')){e.preventDefault();tgt.ry+=(e.key==='ArrowRight'?8:e.key==='ArrowLeft'?-8:0);tgt.rx=clamp(tgt.rx+(e.key==='ArrowUp'?6:e.key==='ArrowDown'?-6:0),-90,8)}
  else if(e.key==='+'||e.key==='=')tgt.zoom=clamp(tgt.zoom*1.2,.2,4);
  else if(e.key==='-'||e.key==='_')tgt.zoom=clamp(tgt.zoom/1.2,.2,4);
  else if(e.key==='0')view('iso')});
$('#zIn').onclick=()=>tgt.zoom=clamp(tgt.zoom*1.25,.2,4);$('#zOut').onclick=()=>tgt.zoom=clamp(tgt.zoom/1.25,.2,4);
$('#zReset').onclick=()=>{if(S.sel&&REG[S.sel])REG[S.sel].node.classList.remove('sel');S.sel=null;renderInfo();view('iso');A11y.say('Vista recentralizada')};

/* ===== 05 · STATE · estado da simulação ===== */
const S={model:'3246',oext:0,lev:0,eos:false,roll:0,pitch:0,key:'off',estop:false,qd1:true,mode:'lift',torque:false,u:0,steer:0,speedx:5,fault:null,tilt:false,held:{up:0,down:0,left:0,right:0,oen:0,oex:0,ore:0},
  v:0,wheel:0,psi:0,px:0,pz:0,P:0,V:25.4,out:{},pump:false,mspin:0,flash:0,sel:null};
const GEO={Ln:315,n:5,x0:-170,y0:78,th0:3.5,th1:60};

/* ===== 06 · MACHINE · construção da máquina ===== */
const ground=el('div','ground',wroot);const gw=el('div','n',ground);const gp=el('div','gp',gw);
/* chassi */
const chassis=node(root,0,0,0,'CHASSI','mec shell');
box(chassis,380,6,150,'#3b4d58',{cls:'dbl',at:[0,21,0]});
box(chassis,6,44,150,'#4a6070',{cls:'dbl',at:[-187,46,0]});box(chassis,6,44,150,'#4a6070',{cls:'dbl',at:[187,46,0]});
box(chassis,380,44,6,'#4a6070',{cls:'dbl',at:[0,46,72]});box(chassis,380,44,6,'#4a6070',{cls:'dbl',at:[0,46,-72]});
box(chassis,380,4,150,'#566b78',{cls:'dbl',at:[0,70,0]});
/* para-lamas sobre as rodas */
for(const x of [-150,150])for(const z of [91,-91]){box(chassis,76,4,30,'#4a6070',{cls:'dbl',at:[x,64,z]});box(chassis,76,22,3,'#3f5360',{cls:'dbl',at:[x,52,z+(z>0?15:-15)]})}
/* portas de acesso nas laterais */
for(const [z,sg] of [[75.5,1],[-75.5,-1]]){box(chassis,150,36,2,'#566b78',{cls:'dbl',at:[-5,46,z]});box(chassis,150,2.5,3,'#2a363e',{cls:'dbl',at:[-5,29,z+sg*.5]});cyl(chassis,3.5,6,'#c9d3d8','z',{at:[56,46,z+sg*3],n:8});box(chassis,48,14,3,'#232d33',{cls:'dbl',at:[-165+30,42,z+sg*.3]})}
/* nariz */
{const nz=node(chassis,196,48,0,null,'');nz.style.transform+=' rotateZ(-14deg)';box(nz,8,44,150,'#566b78',{cls:'dbl'})}
box(chassis,8,38,150,'#4a6070',{cls:'dbl',at:[-196,46,0]});
for(const z of [60,-60]){box(chassis,14,6,18,'#c9a227',{cls:'dbl',at:[-203,56,z]})}
reg('CHASSI',{layer:'mec',name:'Chassi e carcaça',code:'CHASSI',pos:[0,40,0],node:chassis,lines:[],
  desc:'Estrutura que suporta a tesoura, o conjunto hidráulico, as baterias e os eixos. A porta de inspeção do lado dos controles de solo dá acesso ao distribuidor de funções. Use "Raio-X" para ver tudo por dentro.',
  specs:[['Pneus (GS-3246)','38,1 x 12,7 cm, borracha maciça'],['Área de contato do pneu','96,7 cm²'],['Torque da porca castelo, seca','406,7 Nm'],['Torque da porca castelo, lubrificada','305 Nm'],['Capacidade de subida','25%'],['Ruído no ar','< 70 dB'],['Carga nominal na altura máxima','317 kg']]});
/* rodas */
function wheel(parent,R,W){const sp=el('div','n',parent);const N=14,tw=2*Math.PI*R/N*1.05;
  for(let i=0;i<N;i++){const s=el('div','cb nb',sp,`width:${tw}px;height:${W}px;margin:${-W/2}px 0 0 ${-tw/2}px;transform:rotateZ(${i*360/N}deg) translateY(${-R}px) rotateX(90deg)`);const f=el('div','f fr',s,`left:0;top:0;width:${tw}px;height:${W}px`);f.style.setProperty('--c',i%2?'#242a2e':'#1b2023');f.style.setProperty('backface-visibility','visible')}
  for(const z of [W/2,-W/2]){const c=el('div','f cap',sp,`left:${-(R-3)}px;top:${-(R-3)}px;width:${2*(R-3)}px;height:${2*(R-3)}px;transform:translateZ(${z}px);--c:#3a454c;backface-visibility:visible`);c.style.background='radial-gradient(circle,#8fa2ad 0 22%,#3a454c 24% 100%)';const m=el('div','f',sp,`left:${-R*.7}px;top:-2.5px;width:${R*1.4}px;height:5px;transform:translateZ(${z*1.02}px);--c:#ffd43b;background:#ffd43b;backface-visibility:visible`)}
  for(const z of [W/2+1,-W/2-1]){const sg=z>0?1:-1;
    cyl(sp,7,5,'#8a969d','z',{at:[0,0,sg*(W/2+3)],n:8});
    box(sp,2,2,8,'#ffd43b',{at:[0,0,sg*(W/2+4)]});
    for(let i=0;i<6;i++){const a=i*60*D;box(sp,3.5,3.5,3,'#59666d',{at:[Math.cos(a)*14,Math.sin(a)*14,sg*(W/2+2)]})}}
  return sp}
const wheels={};
for(const [nm,x,steer] of [['R',-150,0],['F',150,1]])for(const z of [91,-91]){
  const g=node(root,x,30,z,steer?'EIXO_DIR':'EIXO_TRAS','mec');const st=el('div','n',g);wheels[nm+z]={st,sp:wheel(st,30,24),steer}}
reg('EIXO_DIR',{layer:'mec',name:'Eixo de direção (dianteiro)',code:'EIXO',pos:[150,30,0],lines:[],node:wheels.F91.st.parentNode,
  desc:'Eixo comandado pela direção. O cilindro de direção move a barra de acoplamento, que gira as duas rodas. As barras de acoplamento são engraxadas na inspeção A-5.',specs:[['Procedimentos no manual','8-1 barra de acoplamento, 8-2 coluna, 8-3 caixa de direção'],['Engraxe','Lista de verificação A-5']]});
reg('EIXO_TRAS',{layer:'mec',name:'Eixo traseiro de tração (não comandado)',code:'EIXO',pos:[-150,30,0],lines:[],node:wheels.R91.st.parentNode,
  desc:'Eixo não comandado pela direção. Cada roda é acionada por um motor hidráulico e tem freio de mola liberado por pressão.',specs:[['Procedimento no manual','9-1 Freio da máquina'],['Teste de frenagem','Lista de verificação B-7'],['Distância de frenagem','61 cm ± 30 cm (pavimento)']]});
const axleF=node(root,0,0,0,'EIXO_DIR','mec');box(axleF,12,12,170,'#445661',{at:[158,30,0]});
const tie=box(axleF,6,6,120,'#9fb0b9',{at:[143,30,0]});
const axleR=node(root,0,0,0,'EIXO_TRAS','mec');box(axleR,12,12,170,'#445661',{at:[-166,30,0]});

/* reservatório e componentes hidráulicos */
let n;
n=comp('TANK','hyd',-100,42,40,{name:'Tanque de óleo hidráulico',code:'TANQUE',desc:'Armazena o óleo. A bomba aspira por ele e todo o retorno passa pelo filtro antes de voltar. A tampa tem respiro que deve ser inspecionado.',
  specs:[['Capacidade do tanque','14,2 litros'],['Sistema completo','19 litros (GS-3246)'],['Óleo','Equivalente a Chevron Rando HD, multiviscosidade'],['Índice de viscosidade','200'],['Limpeza mínima','15/13'],['Água máx.','200 ppm'],['Inspeções','B-11 análise do óleo, B-12 respiro, E-1 troca']]});
box(n,64,34,42,'#2f6f8f',{cls:''});box(n,12,5,12,'#cfd8dc',{at:[18,19,0]});
n=comp('FILTER','hyd',-52,37,26,{name:'Filtro de retorno',code:'FILTRO',desc:'Filtra todo o óleo que volta ao tanque. Possui derivação (bypass) caso o elemento fique saturado.',
  specs:[['Filtragem','10 mícrons'],['Derivação (bypass)','1,7 bar (25 psi)'],['Troca do elemento','Lista de verificação D-2']]});cyl(n,9,26,'#c9a227','y');
n=comp('M5','hyd',-5,42,42,{name:'Unidade de propulsão (motor M5 + bomba)',code:'M5',desc:'Motor elétrico de 24 V CC que aciona a bomba de controle. O controlador U6 liga o motor sempre que uma função precisa de óleo: subir, andar ou esterçar. Para descer, o motor não gira.',
  specs:[['Alimentação','Controlador U6 (terminais B+ e B-)'],['Bomba','Engrenagem, 4 cm³ por rotação'],['Vazão','15 L/min a 172 bar'],['Relé de corte','Fios preto e branco cortam a alimentação do controlador quando o carregador está conectado']]});
cyl(n,14,50,'#3a4a55','x');const mrot=el('div','n',n);box(mrot,4,6,22,'#ffd43b',{at:[0,15,0]});
n=comp('PUMP','hyd',34,42,42,{name:'Bomba de controle',code:'BOMBA',desc:'Bomba de engrenagens acoplada ao motor M5. Entrega óleo ao distribuidor de funções (porta P).',
  specs:[['Tipo','Engrenagem'],['Deslocamento','4 cm³ por revolução'],['Vazão','15 L/min a 172 bar'],['Procedimento no manual','5-1 Bomba de controle']]});cyl(n,9,22,'#7a8c97','x');
n=comp('MANIFOLD','hyd',100,40,40,{name:'Distribuidor de funções',code:'DIST',desc:'Bloco de válvulas atrás da porta de inspeção, no lado dos controles de solo. Concentra segurança do sistema, elevação, direção, tração e controle do freio. As letras são os itens do esquema hidráulico.',
  specs:[['AA','Conexão para diagnóstico (testes)'],['AB','Válvula de segurança do sistema, 255 bar máx. (27 Nm)'],['AC','3 posições, 4 vias: virar esq./dir. (Y3, Y4) (34 Nm)'],['AD','Disco de verificação: circuito da direção (24 Nm)'],['AE','2 posições, 4 vias: seleção de velocidade (Y1) (34 Nm)'],['AF','Válvula de segurança do freio, 3,4 bar (27 Nm)'],['AG','3 posições, 5 vias: avanço/ré (Y6, Y5) (34 Nm)'],['AH','Reguladora de vazão e segurança, 2,8 L/min, 103 bar (35 Nm)'],['AI','2 posições, 4 vias: elevação da plataforma (Y8) (34 Nm)'],['AJ','Válvula de segurança de elevação, 124 a 255 bar (27 Nm)'],['Porca da bobina AC','5 a 7 Nm'],['Porcas da bobina AE, AG, AI','7 a 9 Nm']],
  src:'Manual, seção 4-6.2 (pág. 4-90) e esquema 6-92'});box(n,70,30,40,'#4c7a48');
n=comp('ACC','hyd',156,41,50,{name:'Acumulador',code:'P',desc:'Acumulador de 78 cm³ (4,75 pol³) ligado à linha de pressão da direção e do freio. Amortece picos e mantém pressão disponível.',specs:[['Volume','78 cm³ (4,75 pol³)']]});cyl(n,9,34,'#b44d2a','y');
n=comp('BRK_MAN','hyd',-140,36,0,{name:'Distribuidor de liberação do freio e bomba manual',code:'FREIO',desc:'Permite soltar os freios das rodas de tração com uma bomba manual, para rebocar a máquina sem energia. O freio é de mola e só solta com pressão.',
  specs:[['Pressão de liberação (esquema)','26 a 31 bar (370 a 450 psi)'],['Procedimento no manual','10-1 Bomba manual de comando do freio']]});box(n,36,22,30,'#6b5a8e');cyl(n,5,16,'#d6d6d6','y',{at:[0,19,0]});
n=comp('BRK_L','hyd',-150,30,45,{name:'Freio da roda esquerda',code:'FREIO E',desc:'Freio de mola, aplicado por padrão. Quando a máquina anda, a pressão controlada pela válvula AF (3,4 bar) solta o freio.',specs:[['Teste','Lista de verificação B-7'],['Procedimento no manual','9-1 Freio da máquina']]});cyl(n,19,7,'#a3472f','z');
n=comp('BRK_R','hyd',-150,30,-45,{name:'Freio da roda direita',code:'FREIO D',desc:'Freio de mola, aplicado por padrão. Solta com pressão quando a máquina anda.',specs:[['Teste','Lista de verificação B-7']]});cyl(n,19,7,'#a3472f','z');
n=comp('DRV_L','hyd',-150,30,62,{name:'Motor de acionamento esquerdo',code:'MOTOR E',desc:'Motor hidráulico bidirecional. Gira para frente ou para trás conforme o lado do distribuidor que recebe pressão (Y6 avanço, Y5 ré).',specs:[['Tipo','Bidirecional'],['Seleção de velocidade','Válvula AE com bobina Y1 (paralelo)'],['Procedimento no manual','8-1 Barra de acoplamento e motor de acionamento']]});cyl(n,14,30,'#3c4d58','z');
n=comp('DRV_R','hyd',-150,30,-62,{name:'Motor de acionamento direito',code:'MOTOR D',desc:'Motor hidráulico bidirecional da roda direita. Recebe o mesmo comando de avanço e ré.',specs:[['Tipo','Bidirecional']]});cyl(n,14,30,'#3c4d58','z');
n=comp('STEER_CYL','hyd',138,30,0,{name:'Cilindro de direção',code:'DIREÇÃO',desc:'Move a barra de acoplamento para esterçar as rodas dianteiras. É alimentado pela válvula AC (Y3 direita, Y4 esquerda) através do regulador AH.',
  specs:[['Regulador AH','2,8 L/min, 103 bar'],['Válvula de segurança da direção','103 bar'],['Bobina Y3','Giro à direita'],['Bobina Y4','Giro à esquerda']]});cyl(n,7,60,'#8c9ba5','z');
/* bobinas */
const coils={Y8:[74,30,'AI Elevação da plataforma','A6','2 posições, 4 vias (AI)','19 Ω'],Y4:[87,30,'AC Giro à esquerda','B7','3 posições, 4 vias (AC)','27,2 Ω'],Y3:[99,30,'AC Giro à direita','C7','3 posições, 4 vias (AC)','27,2 Ω'],Y1:[111,30,'AE Paralelo (torque alto)','C8','2 posições, 4 vias (AE)','19 Ω'],Y6:[123,30,'AG Avanço','C6','3 posições, 5 vias (AG)','19 Ω'],Y5:[123,48,'AG Marcha a ré','A7','3 posições, 5 vias (AG)','19 Ω']};
const COILN={Y8:'Bobina de subida da plataforma',Y4:'Bobina de giro à esquerda',Y3:'Bobina de giro à direita',Y1:'Bobina paralela (série/paralelo)',Y6:'Bobina de avanço',Y5:'Bobina de marcha à ré'};
for(const k in coils){const c=coils[k];n=comp(k,'ele',c[0],62,c[1],{name:COILN[k],code:k,pdy:6,desc:`Bobina solenoide de 20 V CC com diodo, montada sobre a válvula ${c[2].split(' ')[0]} do distribuidor. O ECM energiza pelo pino ${c[3]}. Quando energizada, desloca o carretel e libera o caminho do óleo.`,
  specs:[['Válvula','AC'===c[2].split(' ')[0]?'AC, '+c[4]:c[2].split(' ')[0]+', '+c[4]],['Função',c[2].slice(c[2].indexOf(' ')+1)],['Pino do ECM',c[3]],['Resistência a 20 °C',c[5]],['Defeito',{Y6:'Código 52',Y5:'Código 53',Y8:'Código 54',Y3:'Código 56',Y4:'Código 57',Y1:'Código 59'}[k]]]});
  box(n,9,14,9,'#2d2d2d');box(n,11,3,11,'#ffd43b',{at:[0,8,0]})}
/* cilindros de elevação (dinâmicos) */
const LIFT={B:[-110,72,0]};
const liftBody=node(root,0,0,0,'LIFT_CYL','hyd');const lb=box(liftBody,1,15,15,'#7d8f9a',{cls:'nb'});const lr=box(liftBody,1,7,7,'#cfd8dc',{cls:'nb'});
const liftTube=node(root,0,0,0,'LIFT_CYL','mec');box(liftTube,10,9,126,'#6a7c87');
const upBody=node(root,0,0,0,'UP_CYL','hyd');const ub=box(upBody,1,13,13,'#7d8f9a',{cls:'nb'});const ur=box(upBody,1,6,6,'#cfd8dc',{cls:'nb'});
const upT1=node(root,0,0,0,'UP_CYL','mec'),upT2=node(root,0,0,0,'UP_CYL','mec');[upBody,upT1,upT2].forEach(n=>n.classList.add('oup'));box(upT1,8,8,126,'#6a7c87');box(upT2,8,8,126,'#6a7c87');
reg('LIFT_CYL',{layer:'hyd',name:'Cilindro de elevação',code:'ELEV',pos:[-90,100,0],node:liftBody,lines:[],desc:'Empurra a tesoura para cima. A válvula Y7 (2 posições, 2 vias, normalmente fechada) fica no cilindro e mantém a carga quando não há comando. Para descer, a Y7 abre e o óleo sai pelo orifício calibrado.',
  specs:[['Presente em','Todos os modelos'],['Bobina','Y7, descida da plataforma (25 Ω)'],['Orifício na válvula','0,94 mm (0,037 pol)'],['Orifício na mangueira','1,5 mm (0,059 pol)'],['Procedimento no manual','3-6 Cilindro de elevação']]});
reg('UP_CYL',{cls:'oup',layer:'hyd',name:'Cilindro de elevação superior (GS-3246)',code:'ELEV 2',pos:[-30,150,0],node:upBody,lines:[],desc:'Segundo cilindro de elevação, presente nos modelos GS-3232 e GS-3246. Tem válvula própria (Y9) e válvula de segurança.',
  specs:[['Bobina','Y9, descida da plataforma (GS-3246)'],['Válvula de segurança (Q)','172 bar máx. (2500 psi)'],['Orifício','0,94 mm (0,037 pol)']]});
const Y7n=comp('Y7','ele',-110,86,6,{name:'Bobina de descida da plataforma',code:'Y7',pdy:6,desc:'Abre a válvula normalmente fechada do cilindro de elevação para a plataforma descer. O ECM energiza pelo pino B6.',specs:[['Válvula','2 posições, 2 vias, NF (item N)'],['Pino do ECM','B6'],['Resistência a 20 °C','25 Ω'],['Defeito','Código 55']]});box(Y7n,9,14,9,'#2d2d2d');box(Y7n,11,3,11,'#ffd43b',{at:[0,8,0]});
const Y9n=comp('Y9','ele',0,0,0,{cls:'oup',name:'Bobina de descida do cilindro superior (Y9)',code:'Y9',pdy:6,desc:'Faz o mesmo papel da Y7 no cilindro superior. Existe nos modelos GS-3232 e GS-3246.',specs:[['Válvula','2 posições, 2 vias, NF (item N)'],['Resistência a 20 °C','25 Ω']]});box(Y9n,9,14,9,'#2d2d2d');box(Y9n,11,3,11,'#ffd43b',{at:[0,8,0]});

/* ---------- elétrico ---------- */
const bat=comp('B5','ele',-72,39,-45,{name:'Baterias (4 × 6 V)',code:'B5',desc:'Quatro baterias de 6 V ligadas em série dão os 24 V CC da máquina. A bateria alimenta o controlador do motor, o ECM e as bobinas.',
  specs:[['Tensão','6 V CC cada, 24 V CC em série'],['Grupo / tipo','GC2 / T-105'],['Capacidade máx.','225 AH'],['Reserva a 25 A','447 minutos'],['Peso','28 kg cada'],['Opcional AGM','6 V, 200 AH, 380 min'],['Inspeção','Lista de verificação B-1']]});
const batBoxes=[-63,-21,21,63].map(x=>{const b=box(bat,38,30,30,'#2a5d3a',{at:[x,0,0]});box(bat,8,5,8,'#d0d0d0',{at:[x+10,17,0]});box(bat,8,5,8,'#d0d0d0',{at:[x-10,17,0]});return b});
box(comp('QD1','ele',-170,40,-45,{name:'Desconexão rápida da bateria',code:'QD1',desc:'Conector que interrompe a alimentação geral. Desconectar antes de qualquer manutenção elétrica.',specs:[['Polos','QD1 (+) e QD1 (-)']]}),14,14,18,'#c0392b');
n=comp('F6','ele',6,62,-38,{name:'Fusível de 275 A',code:'F6',desc:'Protege o circuito de potência entre bateria e controlador do motor.',specs:[['Corrente','275 A']]});box(n,18,10,10,'#e67e22');
n=comp('U6','ele',30,39,-45,{name:'Controlador do motor',code:'U6',desc:'Recebe 24 V pelos terminais B+ e B-, e alimenta o motor M5 quando o ECM pede. Os terminais 1 e 3 recebem os sinais do ECM (A8 e A9). Fios preto e branco cortam a alimentação quando o carregador está ligado.',
  specs:[['Entradas do ECM','Pino A8 (terminal 1), pino A9 (terminal 3)'],['Saída','Motor M5'],['Opcional','Inversor de tensão U13 (não mostrado)']]});box(n,40,30,30,'#2c3f6d');box(n,30,6,3,'#9fb3d9',{at:[0,6,16]});
n=comp('U9','ele',85,39,-45,{name:'Carregador de bateria',code:'U9',desc:'Carrega o banco de baterias a partir da tomada CA. Enquanto está conectado, o controlador do motor fica sem alimentação.',specs:[['Entrada','CA externa'],['Saída','24 V CC']]});box(n,50,30,34,'#3f5a4a');
n=comp('CR_BLOCK','ele',135,38,-40,{name:'Relés de sobrecarga e corte (modelos CE)',code:'CR',desc:'Nos modelos CE: CR28 (corte do motor), CR27A a CR27D (sobrecarga), CR48 (relé de potência do U5 para parada de emergência), resistor R24 de 25 Ω e capacitor C5 de 4700 µF.',specs:[['CR28','Corte do motor'],['CR27A','Sobrecarga, controlador do motor'],['CR27B','Sobrecarga, detector de carga'],['CR27C','Sobrecarga, bobina de descida'],['CR27D','Sobrecarga, atraso na descida'],['CR48','Relé de potência para U5 (parada de emergência)'],['R24','25 Ω'],['C5','4700 µF'],['PS2 (opcional)','Pressostato de sobrecarga da plataforma']]});box(n,40,24,30,'#6d5c2c');
n=comp('CB2','ele',62,60,-20,{name:'Disjuntor de 7 A',code:'CB2',desc:'Protege o circuito de comando (ECM, chave e botões).',specs:[['Corrente','7 A']]});box(n,12,14,10,'#b8860b');
/* caixa de controles de solo */
const gb=comp('GRD_BOX','mec',35,48,86,{name:'Caixa de controles de solo',code:'SOLO',desc:'Fica do lado externo do chassi. Reúne a chave de comando, a parada de emergência, a chave de subida/descida, o horímetro e o ECM.',specs:[['Itens','KS1, P1, TS66, G6, U5']]});box(gb,100,56,22,'#2c3a44',{cls:'dbl',at:[0,0,0]}).querySelectorAll('.f').forEach(f=>f.style.opacity=.3);
n=comp('U5','ele',35,40,84,{name:'Módulo eletrônico de controle (ECM)',code:'U5',desc:'Cérebro da máquina. Lê chave, botões, joystick, sensor de nível e chaves limitadoras, e comanda as bobinas, o alarme e o controlador do motor. Fala com a plataforma por link de dados (B1 e C1).',
  specs:[['A1','Sinalizador pisca-pisca FB'],['A5 / C11','Alimentação e sinal do sensor de nível S7'],['A6','Bobina de subida Y8'],['A7','Bobina de ré Y5'],['A8 / A9','Controlador do motor U6'],['A10','Pressostato PS2 (opcional)'],['A11','Chave de comando KS1'],['A12 / B12','Descida / subida TS66'],['B1 / C1','Link de dados da plataforma'],['B6','Bobina de descida Y7'],['B7','Bobina de giro à esquerda Y4'],['B8','Buzina H2 (opcional)'],['B9','Alarme multifunção H5'],['B10','Chave limitadora da patola de proteção'],['B11','Habilitação do movimento / chave limitadora de subida'],['C6','Bobina de avanço Y6'],['C7','Bobina de giro à direita Y3'],['C8','Bobina paralela Y1'],['C9','Lâmpada de trabalho L30 (opcional)'],['C12','Chave limitadora de descida LS6']],src:'Manual, legenda de pinagem do ECM (pág. 6-4)'});box(n,40,28,8,'#1f6a4f');
n=comp('KS1','ele',12,50,99,{name:'Chave de comando',code:'KS1',desc:'Seleciona entre desligado, controles de solo e controles da plataforma.',specs:[['Posições','Desligado / Solo / Plataforma']]});cyl(n,6,8,'#e0e0e0','z');box(n,3,10,3,'#222',{at:[0,0,5]});
n=comp('P1','ele',35,50,99,{name:'Botão de parada de emergência',code:'P1',desc:'Corta a alimentação de comando. Há um botão nos controles de solo (P1) e outro na plataforma (P2). Teste na inspeção B-4.',specs:[['P1','Controles de solo'],['P2','Controles da plataforma'],['Inspeção','Lista de verificação B-4']]});cyl(n,9,8,'#d63031','z');
n=comp('TS66','ele',58,50,99,{name:'Chave de subida/descida do chassi',code:'TS66',desc:'Sobe ou desce a plataforma pelos controles de solo. O ECM lê subida no pino B12 e descida no pino A12.',specs:[['Subida','Pino B12'],['Descida','Pino A12'],['Defeito','Código 12']]});box(n,18,8,8,'#555');box(n,5,12,5,'#ddd',{at:[0,0,6]});
n=comp('G6','ele',78,40,99,{name:'Horímetro',code:'G6',desc:'Conta as horas de funcionamento da máquina.',specs:[['Tipo','Horímetro']]});box(n,18,12,6,'#101515');
/* sensores e alarmes */
n=comp('S7','ele',-20,29,0,{name:'Sensor de nível (inclinação)',code:'S7',desc:'Detecta inclinação do chassi. Se passar do limite, o ECM mostra o código LL e soa o alarme. O ECM alimenta o sensor pelo pino A5 e lê o sinal no pino C11.',specs:[['Alimentação','Pino A5'],['Sinal','Pino C11'],['Código','LL'],['Procedimento no manual','4-2 Sensores de nível']]});box(n,20,8,20,'#c24c2f');
n=comp('LS6','ele',-130,73,-45,{name:'Chave limitadora de descida',code:'LS6',desc:'Informa ao ECM que a tesoura está totalmente abaixada. O ECM lê no pino C12.',specs:[['Pino do ECM','C12'],['Teste','Lista de verificação B-15'],['Defeito','Código 19']]});box(n,12,8,12,'#2f9e44');
const guard=[];
for(const [x,dir] of [[-50,1],[50,-1]]){const g=node(root,x,17,0,'PATOLA','mec');const arm=el('div','n',g);box(arm,16,5,110,'#d9a21b',{at:[dir*9,0,0]});guard.push({arm,dir});
  const s=comp(dir>0?'LS7':'LS8','ele',x,22,0,{name:'Chave da patola de proteção '+(dir>0?'(LS7)':'(LS8)'),code:dir>0?'LS7':'LS8',desc:'As patolas de proteção descem quando a plataforma sobe, para evitar queda em buracos. Estas chaves normalmente fechadas informam ao ECM que a patola está no lugar. O ECM lê no pino B10.',specs:[['Tipo','Normalmente fechada, mantida aberta (NCHO)'],['Pino do ECM','B10'],['Teste','Lista de verificação B-15'],['Defeito','Código 18']]});box(s,12,8,12,'#d63031')}
reg('PATOLA',{layer:'mec',name:'Patolas de proteção contra buracos',code:'PATOLA',pos:[0,17,0],node:guard[0].arm,lines:[],desc:'Barras sob o chassi que descem quando a tesoura sobe. Se algo impede a patola de descer ou subir, o ECM acusa o código 18.',specs:[['Chaves','LS7 e LS8'],['Teste','Lista de verificação B-15']]});
n=comp('H5','ele',172,40,-12,{name:'Alarme multifunção',code:'H5',desc:'Soa na descida, em inclinação e em falhas. Ligado ao pino B9 do ECM.',specs:[['Pino do ECM','B9']]});box(n,16,12,16,'#c27c2f');
n=comp('FB','ele',-180,80,0,{name:'Sinalizadores pisca-pisca (opcional)',code:'FB',desc:'Luzes de advertência no chassi, comandadas pelo pino A1 do ECM.',specs:[['Pino do ECM','A1']]});box(n,12,12,12,'#ff9f1c',{at:[0,0,40]});box(n,12,12,12,'#ff9f1c',{at:[0,0,-40]});
const platFx={ext:null,extR:null,gate:null,e:0,g:0,eT:0,gT:0};
/* tesoura */
const arms=[];
const MAXN=5;
for(let i=0;i<MAXN;i++)for(const s of [1,-1]){for(const k of ['A','B']){const nd=node(root,0,0,0,'TESOURA','mec');const col=k==='A'?'#c9a227':'#d4b13a';
  box(nd,GEO.Ln-16,11,7,col);
  box(nd,GEO.Ln-16,2.5,11,'#b08f1c',{at:[0,6.2,0]});box(nd,GEO.Ln-16,2.5,11,'#b08f1c',{at:[0,-6.2,0]});
  for(const e of [1,-1]){const b=cyl(nd,8.5,11,'#7d8b93','z',{at:[e*(GEO.Ln/2-8),0,0],n:10});b.classList.add('bush')}
  box(nd,10,9,6,'#2a2f33',{at:[(k==='A'?1:-1)*GEO.Ln*.2,0,s>0?-8:8]});
  arms.push({nd,i,s,k})}}
const pins=[];for(let i=0;i<MAXN;i++)for(const s of [1,-1]){const nd=node(root,0,0,0,'TESOURA','mec');cyl(nd,6.5,30,'#9fb0b9','z');cyl(nd,3,2,'#555e64','z',{at:[0,0,s*16]});pins.push({nd,i,s})}
const xtubes=[];for(let i=0;i<MAXN;i++){const nd=node(root,0,0,0,'TESOURA','mec');cyl(nd,4.5,128,'#6f7f89','z');xtubes.push({nd,i})}
const safeArm=node(root,0,0,0,'TESOURA','mec');box(safeArm,GEO.Ln*.55,6,5,'#d63f2e');cyl(safeArm,4.5,8,'#222','z',{at:[-GEO.Ln*.27,0,0]});
const trackB=[];for(const z of [60,74])for(const sg of [1,-1])trackB.push(box(root,GEO.Ln+90,6,7,'#3b4852',{at:[GEO.x0+(GEO.Ln+90)/2-20,GEO.y0-8,sg*z]}));
reg('TESOURA',{layer:'mec',name:'Conjunto da tesoura',code:'TESOURA',pos:[-30,120,0],node:arms[0].nd,lines:[],desc:'Braços cruzados que sobem e descem. Cada nível tem dois pares de braços (esquerdo e direito) ligados por pinos longos e tubos transversais, com buchas (rolamento 66055GT), para-choques de braço e o braço de segurança de manutenção. Níveis no manual de peças: 3 no GS-2046, 4 no GS-2646 e 5 no GS-3246. Os coxins dos braços são verificados na inspeção D-1.',
  specs:[['Procedimento no manual','3-5 Conjunto da tesoura, GS-3232 e GS-3246'],['Tempo para subir','55 a 59 s'],['Tempo para descer','38 a 42 s'],['Verificar coxins','Lista de verificação D-1']]});
/* plataforma */
const plat=node(root,0,0,0,'PLATAFORMA','mec');
const RAIL='#c9d3d8',RH=156;
box(plat,330,8,170,'#6b7d88',{at:[0,4,0]});
for(const z of [-52,0,52])box(plat,300,.8,26,'#46555e',{at:[-5,8.3,z]});
for(const z of [83,-83])box(plat,330,12,3,'#9aa8b0',{at:[0,14,z]});box(plat,3,12,170,'#9aa8b0',{at:[-164,14,0]});
for(const z of [60,74])for(const sg of [1,-1])box(plat,250,6,7,'#3b4852',{at:[0,-6,sg*z]});
box(plat,330,4,6,'#55656f',{at:[0,-1,0]});
for(const x of [-163,-60,60,163])for(const z of [-83,83])box(plat,5,RH-8,5,RAIL,{at:[x,8+(RH-8)/2,z]});
for(const y of [RH,106,58]){box(plat,330,4.5,4.5,RAIL,{at:[0,y,83]});box(plat,330,4.5,4.5,RAIL,{at:[0,y,-83]})}
for(const y of [RH,106,58])box(plat,4.5,4.5,170,RAIL,{at:[163,y,0]});
for(const x of [163,-163])for(const z of [83,-83])cyl(plat,4,6,'#aab6bd','y',{at:[x,RH+1,z],n:8});
const gate=node(plat,-166,8,-83,'PLATAFORMA','mec');
for(const y of [RH,106,58])box(gate,4.5,4.5,160,RAIL,{at:[0,y-8,83]});
for(const z of [3,163])box(gate,5,RH-8,5,RAIL,{at:[0,(RH-8)/2,z]});
box(gate,3,12,160,'#9aa8b0',{at:[0,6,83]});box(gate,6,10,6,'#d63f2e',{at:[0,RH-46,160]});box(gate,7,5,7,'#2a2f33',{at:[0,RH-18,163]});
const pext=node(plat,0,0,0,'PLATAFORMA','mec');
box(pext,134,8,160,'#7a8c97',{at:[98,4.9,0]});box(pext,134,.8,150,'#46555e',{at:[98,9.4,0]});
for(const x of [48,98,148])cyl(pext,5,150,'#a1aeb5','z',{at:[x,-4,0],n:8});
const pextR=node(pext,0,8,0,'PLATAFORMA','mec');
for(const z of [-80,80]){for(const y of [RH,106,58])box(pextR,134,4.5,4.5,RAIL,{at:[98,y-8,z]});for(const x of [34,162])box(pextR,5,RH-8,5,RAIL,{at:[x,(RH-8)/2,z]});box(pextR,134,12,3,'#9aa8b0',{at:[98,6,z]})}
for(const y of [RH,106,58])box(pextR,4.5,4.5,160,RAIL,{at:[162,y-8,0]});box(pextR,3,12,160,'#9aa8b0',{at:[162,6,0]});
platFx.ext=pext;platFx.extR=pextR;platFx.gate=gate;
reg('PLATAFORMA',{layer:'mec',name:'Plataforma de trabalho',code:'PLAT',pos:[0,200,0],node:plat,lines:[],desc:'Local do operador. Piso com extensão deslizante de 0,91 m sobre rolos (47163GT), portinhola traseira (conjunto 96760GT), guarda-corpo de três corrimões e rodapé. Na frente fica a caixa de controle com joystick, chave de movimento e elevação, botão de emergência e a placa de circuito dos controles.',
  specs:[['Carga nominal na altura máxima','317 kg'],['Procedimentos no manual','2-1 Plataforma, 2-2 Extensão da plataforma'],['Sobrecarga (opcional)','3-7 Sistema de sobrecarga da plataforma']]});
const U3=node(plat,148,118,0,'U3','ele');REG.U3=reg('U3',{layer:'ele',name:'Caixa de controle da plataforma (placa U3)',code:'U3',pos:[0,0,0],node:U3,lines:[],desc:'A placa U3 lê joystick, botões e chaves da plataforma e envia ao ECM pelo link de dados. Os LEDs L16 (elevação) e L17 (movimento) mostram o modo escolhido.',
  specs:[['Link de dados','Pinos B1 e C1 do ECM'],['Botões','BN5 buzina, BN6 torque alto, BN8 movimento, BN9 elevação'],['Chaves','SW5 habilitação, SW6 giro esq./dir.'],['Regulador','D7 na placa'],['Defeitos','Códigos 02, 03, 42, 43, 46'],['Procedimentos','1-1 Placas de circuitos, 1-2 Regulagens, 1-3 Software']]});
box(U3,44,34,26,'#2d3b45');pin(U3,'U3',24,'var(--pos)');
const JC=node(U3,0,0,0,'JC1','ele');REG.JC1=reg('JC1',{layer:'ele',name:'Joystick',code:'JC1',pos:[0,0,0],node:JC,lines:[],desc:'Controla subida/descida ou avanço/ré conforme o modo escolhido. O potenciômetro precisa estar centrado em repouso (código 47).',specs:[['Defeito','Código 47, falha no joystick']]});
const jstick=el('div','n',JC);jstick.style.transform='translate3d(0,-22px,0)';cyl(jstick,3,22,'#111','y');cyl(jstick,6,6,'#d63031','y',{at:[0,-14,0]});
const L16=node(U3,-14,-12,14,null,'ele');box(L16,6,4,3,'#555');const L17=node(U3,14,-12,14,null,'ele');box(L17,6,4,3,'#555');
const L21=node(U3,0,-12,14,null,'ele');box(L21,6,4,3,'#555');
/* ---------- mangueiras ---------- */
const H=(id,t,pts,c,k)=>line(id,t,pts,'hyd',c,k);
H('h_suct','t',[[-68,32,50],[-62,26.5,50],[34,26.5,50],[34,26.5,42],[34,33,42]],['TANK','PUMP']);
H('h_press','p',[[34,51,42],[34,60,42],[80,60,42],[80,55,42]],['PUMP','MANIFOLD'],'o32n');
H('h_ret','t',[[95,30,20],[95,28,12],[-52,28,12],[-52,28,26],[-52,31,26]],['MANIFOLD','FILTER']);
H('h_retf','t',[[-52,50,26],[-52,64,26],[-84,64,26],[-84,59,26]],['FILTER','TANK']);
H('h_lift','p',[[115,30,20],[115,30,0],[-110,30,0],[-110,72,0]],['MANIFOLD','LIFT_CYL']);
H('h_upper','p',()=>{const a=upAnchor();return [[-110,72,6],[-95,(72+a[1])/2+30,14],[a[0]-8,a[1]+8,10],[a[0],a[1],6]]},['LIFT_CYL','UP_CYL'],'oup');
H('h_steerL','p',[[125,30,58],[125,26,44],[138,26,44],[138,30,30]],['MANIFOLD','STEER_CYL']);
H('h_steerR','p',[[130,30,58],[130,26,48],[148,26,48],[148,26,-40],[138,30,-30]],['MANIFOLD','STEER_CYL']);
H('h_dLf','p',[[75,30,60],[75,27,68],[-150,27,68],[-150,30,62]],['MANIFOLD','DRV_L']);
H('h_dLr','p',[[85,30,60],[85,28,66],[-143,28,66],[-143,30,62]],['MANIFOLD','DRV_L']);
H('h_dRf','p',[[70,30,22],[70,34,-8],[-150,34,-8],[-150,32,-14],[-150,30,-60]],['MANIFOLD','DRV_R']);
H('h_dRr','p',[[78,30,22],[78,38,-12],[-143,38,-12],[-143,32,-18],[-143,30,-60]],['MANIFOLD','DRV_R']);
H('h_brk','c',[[88,30,22],[88,31,-16],[-140,31,-16],[-140,34,-14]],['MANIFOLD','BRK_MAN']);
H('h_brkL','c',[[-140,40,10],[-140,40,44],[-150,32,44]],['BRK_MAN','BRK_L']);
H('h_brkR','c',[[-148,40,-12],[-148,40,-44],[-152,32,-44]],['BRK_MAN','BRK_R']);
H('h_acc','p',[[135,36,48],[146,36,48],[156,40,50]],['MANIFOLD','ACC']);
/* ---------- fios ---------- */
const E=(id,t,pts,c,k)=>line(id,t,pts,'ele',c,k);
E('e_bat','pos',[[-145,54,-45],[-145,60,-45],[-124,60,-45],[-124,54,-45],[-113,54,-45],[-113,60,-45],[-82,60,-45],[-82,54,-45],[-71,54,-45],[-71,60,-45],[-40,60,-45],[-40,54,-45],[-29,54,-45],[-29,60,-45],[-8,60,-45],[-8,54,-45]],['B5']);
E('e_main','pos',[[1,54,-45],[1,62,-45],[6,62,-40]],['B5','F6']);
E('e_main2','pos',[[6,62,-32],[20,62,-32],[20,54,-36]],['F6','U6']);
E('e_neg','gnd',[[-145,54,-45],[-150,50,-52],[-150,27,-66],[-170,27,-66],[-170,33,-50],[-170,27,-66],[40,27,-66],[40,36,-60]],['B5','QD1','U6']);
E('e_motor','pos',[[50,50,-45],[58,50,-45],[58,60,-45],[58,60,42],[-5,60,42],[-5,56,42]],['U6','M5']);
E('e_chg','pos',[[62,56,-60],[62,64,-60],[1,64,-60],[1,56,-52]],['U9','B5']);
E('e_ctl','sig',[[14,62,-32],[40,64,-26],[62,64,-20],[62,64,20],[50,60,70],[35,50,84]],['F6','CB2','U5']);
E('e_ctl2','sig',[[62,64,-20],[110,66,-20],[135,50,-40]],['CB2','CR_BLOCK']);
E('e_bus','sig',[[35,52,84],[35,62,72],[100,66,66],[100,66,52]],['U5','MANIFOLD']);
const COILPOS={Y8:coils.Y8,Y4:coils.Y4,Y3:coils.Y3,Y1:coils.Y1,Y6:coils.Y6,Y5:coils.Y5};
for(const k in coils){const c=coils[k];E('e_'+k,'sig',[[100,66,52],[c[0],66,c[1]-6],[c[0],62,c[1]]],['U5',k])}
E('e_Y7','sig',[[100,66,52],[100,66,10],[-110,68,10],[-110,86,6]],['U5','Y7']);
E('e_Y9','sig',()=>{const a=upAnchor();return [[-110,86,6],[-100,100,10],[a[0],a[1]+14,8]]},['Y7','Y9'],'oup');
E('e_cab','dat',()=>{const pt=platTop();return [[35,50,98],[35,40,104],[-176,40,104],[-176,pt-6,96],[pt_x()-170,pt+8,90],[pt_x()+120,pt+30,40],[pt_x()+148,pt+102,8]]},['U5','U3']);
E('e_S7','sig',[[-20,30,8],[-20,30,78],[20,40,86],[35,44,86]],['S7','U5']);
E('e_LS6','sig',[[-130,73,-45],[-130,66,-30],[-60,66,60],[20,60,80],[35,52,86]],['LS6','U5']);
E('e_LS7','sig',[[-50,22,0],[-50,28,40],[-20,40,78],[28,46,86]],['LS7','U5']);
E('e_LS8','sig',[[50,22,0],[50,28,40],[40,40,78],[42,46,86]],['LS8','U5']);
E('e_H5','sig',[[35,36,86],[60,30,60],[172,34,20],[172,36,-12]],['U5','H5']);
E('e_FB','sig',[[22,54,86],[-60,66,40],[-180,70,0],[-180,76,0]],['U5','FB']);
E('e_G6','sig',[[35,44,86],[60,44,92],[78,40,96]],['U5','G6']);

/* ===== GS-3232: estabilizadores ===== */
const OUTP={LF:[176,62],RF:[176,-62],LR:[-176,62],RR:[-176,-62]};
const OUTN={LF:'dianteiro esquerdo',RF:'dianteiro direito',LR:'traseiro esquerdo',RR:'traseiro direito'};
const OUTV={LF:['Y35','CB'],RF:['Y36','CA'],LR:['Y33','CD'],RR:['Y34','CC']},OUTT={LF:['PT1','A6'],RF:['PT2','A4'],RR:['PT3','A3'],LR:['PT4','A5']},OUTL={LF:'L51',RF:'L52',LR:'L53',RR:'L54'};
const feet={};
for(const k in OUTP){const [x,z]=OUTP[k],sx=x>0?1:-1,sz=z>0?1:-1;
  n=comp('OUT_'+k,'hyd',x,44,z,{cls:'o32',name:'Cilindro do estabilizador '+OUTN[k],code:'EST '+k,
   desc:'Estende para apoiar a máquina no solo e nivelá-la. Cada cilindro tem um bloco de válvulas: '+OUTV[k][1]+' (2 posições, 2 vias, bobina '+OUTV[k][0]+'), orifício CE de 0,94 mm na retração, retenção pilotada CF e o transdutor de pressão CG ('+OUTT[k][0]+'), que mede a carga para o autonivelamento.',
   specs:[['Bobina da válvula',OUTV[k][0]+' ('+OUTV[k][1]+')'],['Transdutor de pressão',OUTT[k][0]+' (item CG, 21,7 Nm)'],['Retenção pilotada CF','27,1 Nm'],['Orifício CE','0,94 mm, retração'],['Posição',(x>0?'Dianteiro':'Traseiro')+(x>0?', atrás das portas de inspeção dos lados das baterias e dos controles de solo':', na carcaça dos estabilizadores, na traseira')],['Procedimento no manual','11-1 Cilindro dos estabilizadores'],['Após trocar cilindro ou transdutor','Calibrar os transdutores de pressão (seção 1-4)']]});
  box(n,14,40,14,'#6f8591');const ft=el('div','n',n);box(ft,8,34,8,'#cfd8dc',{at:[0,-3,0]});box(ft,28,4,28,'#2b343a',{at:[0,-20,0]});feet[k]=ft;
  const cv=comp(OUTV[k][0],'ele',x+sx*12,44,z,{cls:'o32',name:'Bobina do estabilizador '+OUTN[k],code:OUTV[k][0],pdy:6,desc:'Abre a válvula do cilindro do estabilizador '+OUTN[k]+' durante extensão, nivelamento e retração. O ECM dos estabilizadores (U42) energiza a bobina.',specs:[['Válvula',OUTV[k][1]+', 2 posições, 2 vias'],['Resistência a 20 °C','27,2 Ω'],['Pino do U42',{LF:'C5',RF:'C6',LR:'C7',RR:'C8'}[k]],['Defeito','Lâmpada do estabilizador pisca 2 vezes em vermelho']]});box(cv,9,14,9,'#2d2d2d');box(cv,11,3,11,'#ffd43b',{at:[0,8,0]});
  const pt=comp(OUTT[k][0],'ele',x,66,z+sz*0,{cls:'o32',name:'Transdutor de pressão do estabilizador '+OUTN[k],code:OUTT[k][0],pdy:6,desc:'Mede a pressão no cilindro. O ECM usa os quatro transdutores para saber quando cada estabilizador carregou e para nivelar a máquina.',specs:[['Pino do U42',OUTT[k][1]],['Alimentação','Pino C10 do U42'],['Calibragem','Seção 1-4, após trocar transdutor ou cilindro'],['Defeito: curto ao terra ou fio solto','Lâmpada pisca 3 vezes'],['Defeito: curto na alimentação','Lâmpada pisca 4 vezes']]});box(pt,8,10,8,'#2f6fb5');}
n=comp('OUT_MAN','hyd',120,36,-8,{cls:'o32',name:'Distribuidor dos estabilizadores',code:'DIST EST',desc:'Fica atrás da porta de inspeção do lado das baterias. Recebe o óleo da bomba, estende ou retrai os quatro cilindros pela válvula BA (Y40 estende, Y39 retrai) e entrega o restante ao distribuidor de funções.',
  specs:[['BA','3 posições, 4 vias: extensão/retração (34 Nm)'],['Bobinas','Y39 retração, Y40 extensão (porcas de 5 a 7 Nm)'],['BB','Válvula de segurança, 241 bar máx. (27 Nm)'],['Entrada IN','Bomba, 0,95 L/min a 255 bar (esquema)'],['Saída OUT','Porta P do distribuidor de funções']],src:'Manual, seção 4-6.3 (pág. 4-92) e esquema 6-93'});box(n,36,22,26,'#7a5c9a');
for(const [id,x,nm,ds] of [['Y40',112,'Bobina de extensão dos estabilizadores','Estende os quatro estabilizadores. Pino C4 do U42.'],['Y39',128,'Bobina de retração dos estabilizadores','Retrai os quatro estabilizadores. Pino C3 do U42.']]){
  const c=comp(id,'ele',x,54,-8,{cls:'o32',name:nm,code:id,pdy:6,desc:ds,specs:[['Válvula','BA, 3 posições, 4 vias'],['Resistência a 20 °C','19 Ω'],['Defeito',id==='Y40'?'Lâmpadas piscam em vermelho no sentido horário':'Lâmpadas piscam em vermelho no sentido anti-horário']]});box(c,9,14,9,'#2d2d2d');box(c,11,3,11,'#ffd43b',{at:[0,8,0]})}
n=comp('U42','ele',120,45,-66,{cls:'o32',name:'ECM dos estabilizadores (U42)',code:'U42',desc:'Módulo eletrônico dos estabilizadores. Desativa movimento e direção com os estabilizadores acionados, liga o alarme quando o sensor de nível indica que não estão apoiados ou que a máquina não está nivelada, e faz o nivelamento automático.',
  specs:[['A3 a A6','Transdutores de pressão (TD, DD, TE, DE)'],['A7 / A8','Sensor de inclinação S8 (passo e rolagem)'],['A9 / A10','Link de dados do estabilizador'],['A11 / A12','Alimentação e terra dos controles da plataforma'],['B6','Sinal de limite de altura'],['B7','Chave limitadora de descida LS66'],['B8','Chave de comando KS1'],['B10 / B11','Ré Y5 / Avanço Y6'],['C3','Bobina de retração Y39'],['C4','Bobina de extensão Y40'],['C5 / C6','Y35 dianteiro esq. / Y36 dianteiro dir.'],['C7 / C8','Y33 traseiro esq. / Y34 traseiro dir.'],['C9 / B5','Habilitação do controlador do motor'],['C10','Alimentação dos transdutores, S8 e LS5A'],['C11','Bobina de subida Y8'],['C12','Habilitação do movimento']],src:'Manual, legenda de pinagem do ECM dos estabilizadores (pág. 6-5)'});box(n,50,30,6,'#1f6a4f');
n=comp('U36','ele',-40,50,-80,{cls:'o32',name:'Teclado de controle dos estabilizadores',code:'U36',desc:'Placa U36 com botões de habilitação de função, extensão e retração, seis lâmpadas e o alarme H8. Dentro dela ficam a CPU U39, o chip de alimentação U40 e o chip de transmissão e recepção U41.',
  specs:[['BN105','Extensão do estabilizador'],['BN106','Habilitação de função'],['BN107','Retração do estabilizador'],['L51 a L54','Lâmpadas dos estabilizadores DE, DD, TE, TD'],['L69','Habilitação de elevação'],['L70','Erro de elevação'],['H8','Alarme multifunção do teclado'],['Cabo','QD20 ao ECM U42']]});box(n,64,44,6,'#2d3b45');
const KLAMP={};
for(const [k,x,y] of [['EN',-14,16],['ER',14,16],['LF',-22,2],['RF',22,2],['LR',-22,-12],['RR',22,-12]]){const ln=node(n,x,y,-4,null,'ele');box(ln,8,8,3,'#444');KLAMP[k]=ln}
const H8n=node(n,0,-10,-4,null,'ele');box(H8n,10,8,3,'#444');
for(const x of [-14,0,14]){const b=node(n,x,-18,-4,null,'ele');box(b,8,5,3,'#777')}
n=comp('S8','ele',0,29,-20,{cls:'o32',name:'Sensor de nível de 2 eixos',code:'S8',desc:'Mede inclinação nos dois eixos (passo e rolagem). Calibrado para 0° ± 0,5° com os estabilizadores acionados. Precisa de nova calibragem depois de ser trocado.',specs:[['Pinos do U42','A7 (passo) e A8 (rolagem)'],['Calibragem','Seção 1-4, nivelamento de 0° ± 0,5°'],['Defeito','Lâmpadas piscam alternando dianteiras/traseiras ou esquerda/direita']]});box(n,20,8,20,'#c24c2f');
n=comp('LS5A','ele',-140,73,45,{cls:'o32',name:'Chaves limitadoras de subida (LS5A, LS5B)',code:'LS5A',desc:'Informam ao ECM dos estabilizadores o limite de altura da tesoura. O U42 alimenta a LS5A pelo pino C10 e recebe o sinal de limite de altura no pino B6.',specs:[['Tipo','Normalmente fechada'],['Pino do U42','B6 (sinal), C10 (alimentação)']]});box(n,12,8,12,'#2f9e44');box(n,12,8,12,'#2f9e44',{at:[16,0,0]});
H('h_pA','p',[[34,51,42],[34,62,42],[60,62,10],[104,62,-8],[104,47,-8]],['PUMP','OUT_MAN'],'o32');
H('h_pB','p',[[138,36,-8],[145,36,30],[145,64,40],[80,64,42],[80,55,42]],['OUT_MAN','MANIFOLD'],'o32');
H('h_oLF','p',[[132,32,-8],[160,28,-30],[176,28,40],[176,40,56]],['OUT_MAN','OUT_LF'],'o32');
H('h_oRF','p',[[130,32,-14],[170,28,-30],[176,40,-56]],['OUT_MAN','OUT_RF'],'o32');
H('h_oLR','p',[[108,30,-10],[-100,24,-6],[-176,28,30],[-176,40,56]],['OUT_MAN','OUT_LR'],'o32');
H('h_oRR','p',[[106,30,-14],[-100,24,-16],[-176,28,-30],[-176,40,-56]],['OUT_MAN','OUT_RR'],'o32');
E('e_o_Y40','sig',[[122,52,-66],[122,60,-30],[112,60,-12],[112,56,-9]],['U42','Y40'],'o32');
E('e_o_Y39','sig',[[118,52,-66],[132,60,-30],[128,60,-12],[128,56,-9]],['U42','Y39'],'o32');
E('e_o_LF','sig',[[125,66,-64],[150,66,0],[170,66,62],[188,48,62]],['U42','Y35'],'o32');
E('e_o_RF','sig',[[130,48,-66],[160,50,-66],[188,48,-62]],['U42','Y36'],'o32');
E('e_o_LR','sig',[[105,66,-64],[-60,66,0],[-176,66,62],[-188,48,62]],['U42','Y33'],'o32');
E('e_o_RR','sig',[[108,50,-66],[-60,50,-68],[-188,48,-62]],['U42','Y34'],'o32');
E('e_o_PT1','sig',[[176,68,62],[160,70,20],[130,60,-40],[126,56,-62]],['U42','PT1'],'o32');
E('e_o_PT2','sig',[[176,68,-62],[150,60,-64],[128,52,-66]],['U42','PT2'],'o32');
E('e_o_PT4','sig',[[-176,68,62],[-60,70,10],[100,70,-40],[116,56,-62]],['U42','PT4'],'o32');
E('e_o_PT3','sig',[[-176,68,-62],[-60,60,-66],[110,50,-66]],['U42','PT3'],'o32');
E('e_o_S8','sig',[[0,31,-20],[40,40,-66],[104,48,-66]],['S8','U42'],'o32');
E('e_o_kp','dat',[[-40,46,-78],[0,42,-70],[96,44,-66]],['U36','U42'],'o32');
E('e_o_mc','dat',[[35,50,84],[35,62,70],[35,66,-60],[110,56,-62]],['U5','U42'],'o32');
E('e_o_LS5','sig',[[-140,73,45],[-100,66,0],[100,66,-50],[108,56,-62]],['LS5A','U42'],'o32');

/* ---------- geometria dinâmica ---------- */
let _geomCache=null,_geomKey='';
function geom(){
  const key=S.u.toFixed(4);
  if(key===_geomKey&&_geomCache)return _geomCache;
  _geomKey=key;
  const th=(GEO.th0+S.u*(GEO.th1-GEO.th0))*D,c=Math.cos(th),s=Math.sin(th);
  return _geomCache={th,c,s,cx:GEO.x0+GEO.Ln*c/2,Lc:GEO.Ln*c,Ls:GEO.Ln*s};
}
function platTop(){const g=geom();return GEO.y0+GEO.n*g.Ls}
function pt_x(){return geom().cx}
function upAnchor(){const g=geom(),i=2,yb=GEO.y0+i*g.Ls,f=.3;return [g.cx-g.Lc/2+f*g.Lc, yb+f*g.Ls, 0]}
function upAnchor2(){const g=geom(),i=2,yb=GEO.y0+i*g.Ls,f=.3;return [g.cx+g.Lc/2-f*g.Lc, yb+f*g.Ls, 0]}
function scissor(){
  const g=geom();
  for(const a of arms){const yc=GEO.y0+(a.i+.5)*g.Ls,z=a.s*(a.k==='A'?60:74);a.nd.style.transform=`translate3d(${g.cx}px,${-yc}px,${z}px) rotateZ(${a.k==='A'?-g.th:g.th}rad)`}
  for(const p of pins){const yc=GEO.y0+(p.i+.5)*g.Ls;p.nd.style.transform=`translate3d(${g.cx}px,${-yc}px,${p.s*67}px)`}
  for(const t of xtubes){const yc=GEO.y0+(t.i+.5)*g.Ls;t.nd.style.transform=`translate3d(${g.cx}px,${-yc}px,0)`}
  {const yc=GEO.y0+.5*g.Ls;safeArm.style.transform=`translate3d(${g.cx+GEO.Ln*.15*g.c}px,${-(yc+GEO.Ln*.15*g.s*0)}px,${-45}px) rotateZ(${g.th}rad)`}
  plat.style.transform=`translate3d(${g.cx}px,${-(GEO.y0+GEO.n*g.Ls)}px,0)`;
  REG.PLATAFORMA.pos=[g.cx,GEO.y0+GEO.n*g.Ls+90,0];REG.TESOURA.pos=[g.cx,GEO.y0+g.Ls*2,0];
  /* cilindro principal */
  const f=.42,P=[GEO.x0+f*g.Lc,GEO.y0+f*g.Ls,0],B=LIFT.B,m=[lerp(B[0],P[0],.55),lerp(B[1],P[1],.55),0];
  barTf(lb,B,m);barTf(lr,m,P);liftTube.style.transform=`translate3d(${P[0]}px,${-P[1]}px,0)`;
  REG.LIFT_CYL.pos=[(B[0]+P[0])/2,(B[1]+P[1])/2,0];
  /* cilindro superior */
  const a=upAnchor(),b=upAnchor2(),m2=[lerp(a[0],b[0],.55),lerp(a[1],b[1],.55),0];
  barTf(ub,a,m2);barTf(ur,m2,b);
  upT1.style.transform=`translate3d(${a[0]}px,${-a[1]}px,0)`;
  upT2.style.transform=`translate3d(${b[0]}px,${-b[1]}px,0)`;
  Y9n.style.transform=`translate3d(${(a[0]+m2[0])/2}px,${-((a[1]+m2[1])/2)}px,0)`;
}

/* ═══════════════════════════════════════════════════════════════════
   BLOCO B — Seções 07 a 16 (MODELS, FAULTS, INFO, SCHEM, LOGIC,
   RENDER, UI, LOOP, INIT)

   ⚠️ NÃO ESTÃO NO ARQUIVO COMPARTILHADO (truncado no meio de scissor).

   MANTENHA O CÓDIGO ORIGINAL DO GITHUB PARA ESTAS SEÇÕES E
   APLIQUE APENAS OS 2 INSERTS ABAIXO:
   ═══════════════════════════════════════════════════════════════════ */

/* ─────────────────────────────────────────────────────────────────
   INSERT 1 (S5) — Chamar Perf.init() no boot

   PROCURE no bloco INIT (seção 16) a linha:
       booted=true;
   (ou, se não existir, a primeira chamada requestAnimationFrame
   do loop principal)

   INSIRA IMEDIATAMENTE ANTES:
       Perf.init();

   Exemplo:
       ...código de init original...
       Perf.init();              ← ADICIONAR ESTA LINHA
       booted=true;
       ...resto do init...
   ───────────────────────────────────────────────────────────────── */

/* ─────────────────────────────────────────────────────────────────
   INSERT 2 (S7) — Expor Perf em window.GS (debug)

   PROCURE no final do arquivo a linha:
       window.GS = { ... };
   (provavelmente perto do fechamento do IIFE)

   ADICIONE como propriedade do objeto GS:
       perf: Perf,

   Exemplo:
       window.GS = { S, REG, LN, cam, view, select, Perf, /* ...outros... */ };
   ───────────────────────────────────────────────────────────────── */

})();