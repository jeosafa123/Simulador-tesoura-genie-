/* =====================================================================
   Simulador técnico Genie GS-2046 / GS-2646 / GS-3246 / GS-3232 (manuais de serviço 97385PB e de peças 1267431GT)
   script.js: scripts clássicos (sem módulos ES), funcionam abrindo index.html direto do disco.

   ÍNDICE
     00 Utilitários de escrita no DOM + módulos Store, A11y, Sound, Touch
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
const stage=$('#stage');
/* ===== 00b · RENDERER WEBGL (próprio, sem bibliotecas) =====
   Mantém a mesma API de cena que o motor CSS 3D tinha: nós com style.transform (string CSS), classList,
   dataset e style.display. As matrizes são calculadas no espaço CSS (y para baixo, z para o observador),
   então todo o código da máquina continua igual. Só o desenho mudou: ~800 malhas em vez de ~3.000 faces DOM. */
const GLR=(()=>{
  const canvas=document.createElement('canvas');canvas.id='gl';canvas.setAttribute('aria-hidden','true');
  const pinsEl=document.createElement('div');pinsEl.id='pins';
  stage.insertBefore(pinsEl,stage.firstChild);stage.insertBefore(canvas,stage.firstChild);
  const gl=canvas.getContext('webgl',{antialias:true,alpha:true,premultipliedAlpha:true,powerPreference:'high-performance'})||canvas.getContext('experimental-webgl');
  if(!gl){const m=document.createElement('div');m.className='glfail';m.setAttribute('role','alert');m.textContent='Este navegador ou dispositivo não ofereceu WebGL, necessário para o modelo 3D. Tente atualizar o navegador ou ativar a aceleração por hardware.';stage.appendChild(m)}
  const R={ok:!!gl,so:.16,model:'',lite:false,gOff:[0,0],gOn:true};
  const WH=[0,0];                                    /* tamanho do palco em px CSS */
  /* ---------- matrizes (4x4, coluna-maior) ---------- */
  const ident=()=>{const m=new Float32Array(16);m[0]=m[5]=m[10]=m[15]=1;return m};
  const mul=(o,a,b)=>{for(let c=0;c<4;c++){const b0=b[c*4],b1=b[c*4+1],b2=b[c*4+2],b3=b[c*4+3];
    o[c*4]=a[0]*b0+a[4]*b1+a[8]*b2+a[12]*b3;o[c*4+1]=a[1]*b0+a[5]*b1+a[9]*b2+a[13]*b3;o[c*4+2]=a[2]*b0+a[6]*b1+a[10]*b2+a[14]*b3;o[c*4+3]=a[3]*b0+a[7]*b1+a[11]*b2+a[15]*b3}return o};
  const mulT=(o,a,b)=>{const t=new Float32Array(16);mul(t,a,b);o.set(t);return o};
  function inv(m){const o=new Float32Array(16),a=m;
    const b00=a[0]*a[5]-a[1]*a[4],b01=a[0]*a[6]-a[2]*a[4],b02=a[0]*a[7]-a[3]*a[4],b03=a[1]*a[6]-a[2]*a[5],b04=a[1]*a[7]-a[3]*a[5],b05=a[2]*a[7]-a[3]*a[6],
    b06=a[8]*a[13]-a[9]*a[12],b07=a[8]*a[14]-a[10]*a[12],b08=a[8]*a[15]-a[11]*a[12],b09=a[9]*a[14]-a[10]*a[13],b10=a[9]*a[15]-a[11]*a[13],b11=a[10]*a[15]-a[11]*a[14];
    let d=b00*b11-b01*b10+b02*b09+b03*b08-b04*b07+b05*b06;if(!d)return null;d=1/d;
    o[0]=(a[5]*b11-a[6]*b10+a[7]*b09)*d;o[1]=(a[2]*b10-a[1]*b11-a[3]*b09)*d;o[2]=(a[13]*b05-a[14]*b04+a[15]*b03)*d;o[3]=(a[10]*b04-a[9]*b05-a[11]*b03)*d;
    o[4]=(a[6]*b08-a[4]*b11-a[7]*b07)*d;o[5]=(a[0]*b11-a[2]*b08+a[3]*b07)*d;o[6]=(a[14]*b02-a[12]*b05-a[15]*b01)*d;o[7]=(a[8]*b05-a[10]*b02+a[11]*b01)*d;
    o[8]=(a[4]*b10-a[5]*b08+a[7]*b06)*d;o[9]=(a[1]*b08-a[0]*b10-a[3]*b06)*d;o[10]=(a[12]*b04-a[13]*b02+a[15]*b00)*d;o[11]=(a[9]*b02-a[8]*b04-a[11]*b00)*d;
    o[12]=(a[5]*b07-a[4]*b09-a[6]*b06)*d;o[13]=(a[0]*b09-a[1]*b07+a[2]*b06)*d;o[14]=(a[13]*b01-a[12]*b03-a[14]*b00)*d;o[15]=(a[8]*b03-a[9]*b01+a[10]*b00)*d;return o}
  const F=new Float32Array(16),T=new Float32Array(16);
    const ang=s=>/rad/.test(s)?parseFloat(s):parseFloat(s)*Math.PI/180;
  /* interpreta transform CSS (translate3d, translate, translateX/Y/Z, rotateX/Y/Z, rotate, scale, scale3d, scaleX/Y/Z) */
  function parseTf(str,out){out.fill(0);out[0]=out[5]=out[10]=out[15]=1;if(!str)return out;
    const re=/([a-zA-Z0-9]+)\(([^)]*)\)/g;let m;
    while((m=re.exec(str))){const fn=m[1],a=m[2].split(',').map(s=>s.trim());F.fill(0);F[0]=F[5]=F[10]=F[15]=1;
      switch(fn){
        case 'translate3d':F[12]=parseFloat(a[0])||0;F[13]=parseFloat(a[1])||0;F[14]=parseFloat(a[2])||0;break;
        case 'translate':F[12]=parseFloat(a[0])||0;F[13]=parseFloat(a[1])||0;break;
        case 'translateX':F[12]=parseFloat(a[0])||0;break;case 'translateY':F[13]=parseFloat(a[0])||0;break;case 'translateZ':F[14]=parseFloat(a[0])||0;break;
        case 'rotateX':{const t=ang(a[0]),c=Math.cos(t),s=Math.sin(t);F[5]=c;F[6]=s;F[9]=-s;F[10]=c;break}
        case 'rotateY':{const t=ang(a[0]),c=Math.cos(t),s=Math.sin(t);F[0]=c;F[2]=-s;F[8]=s;F[10]=c;break}
        case 'rotateZ':case 'rotate':{const t=ang(a[0]),c=Math.cos(t),s=Math.sin(t);F[0]=c;F[1]=s;F[4]=-s;F[5]=c;break}
        case 'scale':F[0]=parseFloat(a[0]);F[5]=a.length>1?parseFloat(a[1]):F[0];break;
        case 'scale3d':F[0]=parseFloat(a[0]);F[5]=parseFloat(a[1]);F[10]=parseFloat(a[2]);break;
        case 'scaleX':F[0]=parseFloat(a[0]);break;case 'scaleY':F[5]=parseFloat(a[0]);break;case 'scaleZ':F[10]=parseFloat(a[0]);break;
        default:continue}
      mulT(out,out,F)}
    return out}
  const scaleM=(x,y,z)=>{const m=ident();m[0]=x;m[5]=y;m[10]=z;return m};
  const parseColor=c=>{if(typeof c!=='string')return[.5,.5,.5];c=c.trim();let h=c[0]==='#'?c.slice(1):null;
    if(h){if(h.length===3)h=h[0]+h[0]+h[1]+h[1]+h[2]+h[2];const v=parseInt(h,16);return[(v>>16&255)/255,(v>>8&255)/255,(v&255)/255]}
    const m=c.match(/rgba?\(([^)]+)\)/);if(m){const p=m[1].split(',').map(parseFloat);return[p[0]/255,p[1]/255,p[2]/255]}return[.5,.5,.5]};
  /* ---------- grafo de cena ---------- */
  const MESHES=[],PINS=[];let matDirty=true,tfDirty=true,need=true;
  const hiddenBy={o32:['3246','2646','2046'],o32w:['3246','2646','2046'],o32n:['3232'],oup:['2646','2046']};
  class GNode{
    constructor(parent,cls){this.p=parent||null;this.k=[];this.m=ident();this.w=ident();this.d=true;this.cls=new Set((cls||'').split(/\s+/).filter(Boolean));
      this.dataset={};this.hid=false;this.mesh=null;this.pins=null;this._tfs='';this.litC=null;this.lc=null;
      if(parent)parent.k.push(this);const self=this;
      this.style={get transform(){return self._tfs},set transform(v){self._tfs=v;parseTf(v,self.m);self.d=true;tfDirty=need=true},
        get display(){return self.hid?'none':''},set display(v){const h=v==='none';if(self.hid!==h){self.hid=h;matDirty=need=true}},
        setProperty(k,v){if(k==='--lit'){self.litC=parseColor(v);matDirty=need=true}else if(k==='--lc'){self.lc=parseColor(v);matDirty=need=true}else if(k==='--so'){R.so=parseFloat(v)||0;matDirty=need=true}},
        set cssText(v){},set width(v){},set marginLeft(v){}};
      const touch=()=>{matDirty=need=true;if(this.pins)for(const p of this.pins)p.classList.toggle('psel',this.cls.has('sel'))};
      this.classList={add:(...a)=>{for(const c of a)this.cls.add(c);touch()},remove:(...a)=>{for(const c of a)this.cls.delete(c);touch()},
        toggle:(c,f)=>{const on=f===undefined?!this.cls.has(c):!!f;on?this.cls.add(c):this.cls.delete(c);touch();return on},contains:c=>this.cls.has(c)}}
    get parentNode(){return this.p}
    appendChild(c){if(c.p){const i=c.p.k.indexOf(c);if(i>=0)c.p.k.splice(i,1)}c.p=this;this.k.push(c);c.d=true;matDirty=tfDirty=need=true;return c}
  }
  /* ---------- geometrias ---------- */
  const GEOS={};
  function mkGeo(pos,nor,idx){const g={n:idx.length};if(!gl)return g;g.vb=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,g.vb);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(pos.map((p,i)=>[p,nor[i]]).flat(2)),gl.STATIC_DRAW);
    g.ib=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,g.ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(idx),gl.STATIC_DRAW);return g}
  function boxGeo(){if(GEOS.box)return GEOS.box;const P=[],N=[],I=[];
    const faces=[[[0,0,1],[1,0,0],[0,1,0]],[[0,0,-1],[-1,0,0],[0,1,0]],[[1,0,0],[0,0,-1],[0,1,0]],[[-1,0,0],[0,0,1],[0,1,0]],[[0,1,0],[1,0,0],[0,0,-1]],[[0,-1,0],[1,0,0],[0,0,1]]];
    for(const [n,u,v] of faces){const b=P.length;for(const [a,c] of [[-1,-1],[1,-1],[1,1],[-1,1]])P.push([(n[0]+u[0]*a+v[0]*c)/2,(n[1]+u[1]*a+v[1]*c)/2,(n[2]+u[2]*a+v[2]*c)/2]),N.push(n);I.push(b,b+1,b+2,b,b+2,b+3)}
    return GEOS.box=mkGeo(P,N,I)}
  function cylGeo(n){const k='c'+n;if(GEOS[k])return GEOS[k];const P=[],N=[],I=[];
    for(let i=0;i<=n;i++){const a=i/n*Math.PI*2,x=Math.cos(a),z=Math.sin(a);P.push([x,-.5,z],[x,.5,z]);N.push([x,0,z],[x,0,z])}
    for(let i=0;i<n;i++){const b=i*2;I.push(b,b+1,b+2,b+1,b+3,b+2)}
    for(const s of [1,-1]){const c=P.length;P.push([0,.5*s,0]);N.push([0,s,0]);for(let i=0;i<=n;i++){const a=i/n*Math.PI*2;P.push([Math.cos(a),.5*s,Math.sin(a)]);N.push([0,s,0])}
      for(let i=0;i<n;i++)s>0?I.push(c,c+i+2,c+i+1):I.push(c,c+i+1,c+i+2)}
    return GEOS[k]=mkGeo(P,N,I)}
  function quadGeo(){if(GEOS.q)return GEOS.q;return GEOS.q=mkGeo([[-.5,0,-.5],[.5,0,-.5],[.5,0,.5],[-.5,0,.5]],[[0,-1,0],[0,-1,0],[0,-1,0],[0,-1,0]],[0,1,2,0,2,3])}
  /* ---------- shaders ---------- */
  const VS=`attribute vec3 aP;attribute vec3 aN;uniform mat4 uVP;uniform mat4 uM;varying vec3 vN;varying vec3 vL;varying vec3 vW;
    void main(){vec4 w=uM*vec4(aP,1.);vW=w.xyz;vL=aP;vN=mat3(uM)*aN;gl_Position=uVP*w;}`;
  const FS=`#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec3 vN;varying vec3 vL;varying vec3 vW;uniform vec3 uCol;uniform vec3 uEm;uniform float uA;uniform float uFlat;uniform vec3 uSz;uniform float uDash;uniform float uLen;uniform float uPh;
    void main(){vec3 n=normalize(vN);float b=1.;
      float sp=0.;
      if(uFlat<.5){vec3 L=normalize(vec3(.35,-.8,.5));float dif=max(dot(n,L),0.);float sky=.5-.5*n.y;
        b=mix(.48,.72,sky)+.46*dif;sp=pow(max(dot(n,normalize(L+vec3(0.,-.25,1.))),0.),26.)*.2;}
      vec3 c=uCol*b+vec3(sp);
      if(uSz.x>0.){vec3 pa=abs(vL);vec3 s=uSz;float e=1e9;
        /* borda de 1px nas faces da caixa */
        vec3 ln=abs(vL*2.);if(ln.x>.999)e=min(min((.5-pa.y)*s.y,(.5-pa.z)*s.z),e);else if(ln.y>.999)e=min(min((.5-pa.x)*s.x,(.5-pa.z)*s.z),e);else e=min(min((.5-pa.x)*s.x,(.5-pa.y)*s.y),e);
        if(e<1.)c=mix(c,vec3(1.),.14);}
      float a=uA;
      if(uDash!=0.){float x=vL.y*uLen+uLen*.5;float p=fract((x+uDash*uPh)/14.);if(p>.5714)discard;}
      gl_FragColor=vec4((c+uEm)*a,a);}`;
  const GVS=`attribute vec3 aP;attribute vec3 aN;uniform mat4 uVP;uniform mat4 uM;varying vec2 vXZ;varying vec2 vWp;
    void main(){vXZ=aP.xz*2600.;vec4 w=uM*vec4(aP,1.);vWp=w.xz;gl_Position=uVP*w;}`;
  const GFS=`precision highp float;varying vec2 vXZ;varying vec2 vWp;uniform vec2 uOff;
    void main(){vec2 g=mod(vXZ+uOff,60.);float l=(g.x<1.2||g.y<1.2)?1.:0.;float r=length(vXZ)/1838.;float m=1.-smoothstep(.08,.62,r);float a=l*.18*.55*m;
      vec2 q=max(abs(vWp)-vec2(165.,70.),0.);float sh=.6*(1.-smoothstep(0.,75.,length(q)));
      gl_FragColor=vec4(vec3(.31,.82,.77)*a,a+sh*(1.-a));}`;
  function prog(vs,fs){const mk=(t,s)=>{const o=gl.createShader(t);gl.shaderSource(o,s);gl.compileShader(o);if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))console.error(gl.getShaderInfoLog(o));return o};
    const p=gl.createProgram();gl.attachShader(p,mk(gl.VERTEX_SHADER,vs));gl.attachShader(p,mk(gl.FRAGMENT_SHADER,fs));gl.bindAttribLocation(p,0,'aP');gl.bindAttribLocation(p,1,'aN');gl.linkProgram(p);
    if(!gl.getProgramParameter(p,gl.LINK_STATUS))console.error(gl.getProgramInfoLog(p));
    const u={};for(const n of ['uVP','uM','uCol','uEm','uA','uFlat','uSz','uDash','uLen','uPh','uOff']){const l=gl.getUniformLocation(p,n);if(l)u[n]=l}return{p,u}}
  let PR,PG;
  if(gl){PR=prog(VS,FS);PG=prog(GVS,GFS)}
  /* ---------- primitivas ---------- */
  function addMesh(node,geo,lm,color,o){const mh=Object.assign({n:node,geo,lm,m:new Float32Array(16),col:parseColor(color),vis:true,pick:true,a:1,c:[.5,.5,.5],em:[0,0,0],flat:0,blink:0,dash:0,cull:true,sz:null,small:false,z:0},o||{});
    node.mesh=mh;MESHES.push(mh);matDirty=tfDirty=need=true;return mh}
  R.GNode=GNode;
  R.node=(p,cls)=>new GNode(p,cls);
  R.box=(node,w,h,d,color,dbl)=>addMesh(node,boxGeo(),scaleM(w,h,d),color,{cull:!dbl,sz:[w,h,d],small:Math.max(w,h,d)<9});
  R.cyl=(node,r,h,color,n)=>addMesh(node,cylGeo(n),scaleM(r,h,r),color,{small:Math.max(2*r,h)<9});
  const RZ90=parseTf('rotateZ(90deg)',new Float32Array(16));
  R.seg=(node,th)=>addMesh(node,cylGeo(6),ident(),'#fff',{seg:1,th,flat:1,np:1});
  R.segLen=(mh,L)=>{mulT(mh.lm,RZ90,scaleM(mh.th/2,L,mh.th/2));mh.len=L;tfDirty=need=true};
  R.ground=node=>{const mh=addMesh(node,quadGeo(),scaleM(2600,1,2600),'#fff',{ground:1,np:1});return mh};
  R.pin=(node,el,dy)=>{(node.pins||(node.pins=[])).push(el);PINS.push({n:node,el,dy:dy||8,x:-1,y:-1,s:-1,vis:true});pinsEl.appendChild(el)};
  R.need=()=>{need=true};
  /* ---------- aparência por malha (cores, opacidade, camadas, destaque) ---------- */
  const T0=performance.now();
  function appearance(){
    const gm=GW.cls;const mode=gm.has('mode-hyd')?'hyd':gm.has('mode-ele')?'ele':gm.has('mode-mec')?'mec':'all';
    const dimEle=mode==='hyd'||mode==='mec',dimHyd=mode==='ele'||mode==='mec';
    for(const mh of MESHES){
      let hid=false,o=null,ptr=true,lit=null,flt=false,sel=false,shell=1,hl=false;
      for(let n=mh.n;n;n=n.p){
        if(n.hid)hid=true;
        const c=n.cls;
        if(c.size){
          for(const k in hiddenBy)if(c.has(k)&&hiddenBy[k].includes(R.model))hid=true;
          if(o===null){if((dimEle&&c.has('ele'))||(dimHyd&&c.has('hyd'))){o=.07;ptr=false}else if((mode==='hyd'||mode==='ele')&&c.has('mec')&&!c.has('shell'))o=.16}
          if(c.has('shell'))shell*=R.so;
          if(!lit&&c.has('lit')&&n.litC)lit=n.litC;
          if(c.has('flt'))flt=true;if(c.has('sel'))sel=true;if(c.has('hl'))hl=true;
        }}
      mh.vis=!hid&&!(R.lite&&mh.small)&&!(shell<.004);
      mh.pick=ptr&&!mh.np;
      if(mh.seg){
        const g=mh.n.p,gc=g&&g.cls;const dim=!!gc&&((mode==='mec')||(mode==='hyd'&&gc.has('ele'))||(mode==='ele'&&gc.has('hyd')));
        const on=!dim&&gc.has('on'),live=!dim&&gc.has('live');
        mh.c=(g&&g.lc)||[.5,.5,.5];if(gc&&gc.has('hl')&&!dim)mh.c=mh.c.map(v=>Math.min(1,v*1.4));
        mh.a=dim?.08:(on||live)?1:.5;mh.dash=on&&!R.lite?(gc.has('rev')?-1:1):0;mh.vis=mh.vis&&!(hid);mh.em=[0,0,0];continue}
      if(mh.ground){mh.vis=R.gOn&&!hid;continue}
      let col=mh.col;mh.flat=0;mh.em=[0,0,0];
      if(lit){col=lit;mh.flat=1;mh.em=[.1,.1,.1]}
      if(flt){col=[1,.36,.36];mh.flat=1}
      if(sel){col=col.map((v,i)=>v*.55+[.31,.82,.77][i]*.45);mh.em=[.04,.14,.13]}
      mh.c=col;mh.blink=flt?1:0;mh.a=(o===null?1:o)*shell*(mh.ma||1)}
    matDirty=false}
  /* ---------- câmera ---------- */
  const V=ident(),P=ident(),VP=ident(),IVP=ident();let camStr='';
  R.setCam=s=>{camStr=s;need=true;camDirty=true};let camDirty=true;
  function buildCam(){
    parseTf(camStr,V);const W=WH[0]||1,H=WH[1]||1,Pd=2200,n=100,f=14000;
    P.fill(0);P[0]=2*Pd/W;P[5]=-2*Pd/H;P[9]=-.16;
    /* linha 1: -(2P/H)*(y+oy)  => coluna y: -2P/H ; coluna w: -(2P/H)*oy */
    P[13]=-(2*Pd/H)*(.18*H)+.16*Pd;P[10]=-(f+n)/(f-n);P[14]=((f+n)*Pd-2*f*n)/(f-n);P[11]=-1;P[15]=Pd;
    mul(VP,P,V);const i=inv(VP);if(i)IVP.set(i);camDirty=false}
  /* ---------- desenho ---------- */
  let cw=0,ch=0,drawn=0;
  function resize(){const W=stage.clientWidth,H=stage.clientHeight;const dpr=Math.min(window.devicePixelRatio||1,R.lite?1:2);
    if(W!==WH[0]||H!==WH[1]||canvas._dpr!==dpr){WH[0]=W;WH[1]=H;canvas._dpr=dpr;canvas.width=Math.max(1,Math.round(W*dpr));canvas.height=Math.max(1,Math.round(H*dpr));camDirty=need=true}}
  function setState(mh){const U=PR.u;gl.uniformMatrix4fv(U.uM,false,mh.m);
    if(mh.sz){gl.uniform3fv(U.uSz,mh.sz)}else gl.uniform3f(U.uSz,0,0,0);
    gl.uniform3fv(U.uCol,mh.c);gl.uniform3fv(U.uEm,mh.em);gl.uniform1f(U.uFlat,mh.flat);
    if(mh.seg){gl.uniform1f(U.uDash,mh.dash);gl.uniform1f(U.uLen,mh.len||1);}else gl.uniform1f(U.uDash,0);
    if(mh.cull){gl.enable(gl.CULL_FACE)}else gl.disable(gl.CULL_FACE)}
  const dl=[],op=[],tr=[];
  R.draw=function(time){
    if(!gl)return false;
    resize();
    const blinkPh=((time||0)%700)<350;
    let anim=false;for(const mh of MESHES)if(mh.vis&&(mh.dash||mh.blink)){anim=true;break}
    if(!need&&!anim&&!camDirty)return false;
    need=false;
    if(tfDirty){const upd=(n,pw,force)=>{const f=force||n.d;if(f){mul(n.w,pw,n.m);n.d=false;if(n.mesh)mul(n.mesh.m,n.w,n.mesh.lm)}for(let i=0;i<n.k.length;i++)upd(n.k[i],n.w,f)};upd(GW,ident(),false);tfDirty=false}
    if(matDirty)appearance();
    if(camDirty)buildCam();
    gl.viewport(0,0,canvas.width,canvas.height);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);gl.frontFace(R.ccw?gl.CCW:gl.CW);gl.cullFace(gl.BACK);
    op.length=0;tr.length=0;let gr=null;
    for(const mh of MESHES){if(!mh.vis)continue;if(mh.ground){gr=mh;continue}
      const a=mh.blink&&!blinkPh?mh.a*.35:mh.a;mh.ea=a;
      if(a>=.995)op.push(mh);else{mh.z=V[2]*mh.m[12]+V[6]*mh.m[13]+V[10]*mh.m[14]+V[14];tr.push(mh)}}
    tr.sort((a,b)=>a.z-b.z);
    /* chão (sem escrever profundidade) */
    if(gr){gl.useProgram(PG.p);gl.uniformMatrix4fv(PG.u.uVP,false,VP);gl.uniformMatrix4fv(PG.u.uM,false,gr.m);gl.uniform2f(PG.u.uOff,R.gOff[0],R.gOff[1]);
      gl.disable(gl.CULL_FACE);gl.depthMask(false);bind(gr.geo);gl.drawElements(gl.TRIANGLES,gr.geo.n,gl.UNSIGNED_SHORT,0)}
    gl.useProgram(PR.p);gl.uniformMatrix4fv(PR.u.uVP,false,VP);gl.uniform1f(PR.u.uPh,((time||0)/1000)*25.45);
    gl.depthMask(true);let last=null;
    for(const mh of op){if(mh.geo!==last){bind(mh.geo);last=mh.geo}gl.uniform1f(PR.u.uA,1);setState(mh);gl.drawElements(gl.TRIANGLES,mh.geo.n,gl.UNSIGNED_SHORT,0)}
    gl.depthMask(false);
    for(const mh of tr){if(mh.geo!==last){bind(mh.geo);last=mh.geo}gl.uniform1f(PR.u.uA,mh.ea);setState(mh);gl.drawElements(gl.TRIANGLES,mh.geo.n,gl.UNSIGNED_SHORT,0)}
    gl.depthMask(true);
    placePins();drawn++;return true};
  function bind(g){gl.bindBuffer(gl.ARRAY_BUFFER,g.vb);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,g.ib);gl.enableVertexAttribArray(0);gl.enableVertexAttribArray(1);gl.vertexAttribPointer(0,3,gl.FLOAT,false,24,0);gl.vertexAttribPointer(1,3,gl.FLOAT,false,24,12)}
  /* ---------- rótulos (HTML sobre o canvas) ---------- */
  function placePins(){
    const W=WH[0],H=WH[1],Pd=2200,zoom=R.zoom||1,zs=Math.max(.42,Math.min(1.3,1.05/zoom));
    const nop=stage.classList.contains('nopins');const gm=GW.cls;const mode=gm.has('mode-hyd')?'hyd':gm.has('mode-ele')?'ele':gm.has('mode-mec')?'mec':'all';
    for(const p of PINS){
      let show=!nop;
      if(show)for(let n=p.n;n;n=n.p){if(n.hid){show=false;break}const c=n.cls;if(c.size){
        for(const k in hiddenBy)if(c.has(k)&&hiddenBy[k].includes(R.model))show=false;
        if(((mode==='hyd'||mode==='mec')&&c.has('ele'))||((mode==='ele'||mode==='mec')&&c.has('hyd')))show=false;if(!show)break}}
      if(!show){if(p.vis){p.el.style.display='none';p.vis=false}continue}
      const w=p.n.w,cx=VP[0]*w[12]+VP[4]*w[13]+VP[8]*w[14]+VP[12],cy=VP[1]*w[12]+VP[5]*w[13]+VP[9]*w[14]+VP[13],wc=VP[3]*w[12]+VP[7]*w[13]+VP[11]*w[14]+VP[15];
      if(wc<80){if(p.vis){p.el.style.display='none';p.vis=false}continue}
      const k=Pd/wc,sx=(cx/wc*.5+.5)*W,sy=(.5-cy/wc*.5)*H,s=zoom*zs*k;
      if(!p.vis){p.el.style.display='';p.vis=true;p.x=-1}
      if(Math.abs(sx-p.x)>.2||Math.abs(sy-p.y)>.2||Math.abs(s-p.s)>.002){p.x=sx;p.y=sy;p.s=s;
        p.el.style.transform=`translate(${sx.toFixed(1)}px,${(sy-p.dy*s).toFixed(1)}px) scale(${s.toFixed(3)}) translate(-50%,-100%)`}
      p.depth=wc}
    declutter()}
  /* quando dois rótulos se sobrepõem, fica o da peça selecionada/em falha e depois o mais próximo da câmera */
  function declutter(){
    const list=PINS.filter(p=>p.vis);
    for(const p of list){p.pri=0;for(let n=p.n;n;n=n.p)if(n.cls.has('flt')||n.cls.has('sel'))p.pri=1}
    list.sort((a,b)=>b.pri-a.pri||a.depth-b.depth);
    const used=[];
    for(const p of list){
      const w=(p.el.textContent.length*6+12)*p.s,h=17*p.s,x=p.x-w/2,y=p.y-p.dy*p.s-h;
      const hit=!p.pri&&used.some(r=>x<r[0]+r[2]&&x+w>r[0]&&y<r[1]+r[3]&&y+h>r[1]);
      if(!hit)used.push([x,y,w,h]);
      if(p.hit!==hit){p.hit=hit;p.el.style.visibility=hit?'hidden':''}}}
  /* ---------- seleção por raio ---------- */
  function rayLocal(o,d,Mi){const a=[Mi[0]*o[0]+Mi[4]*o[1]+Mi[8]*o[2]+Mi[12],Mi[1]*o[0]+Mi[5]*o[1]+Mi[9]*o[2]+Mi[13],Mi[2]*o[0]+Mi[6]*o[1]+Mi[10]*o[2]+Mi[14]];
    const b=[Mi[0]*d[0]+Mi[4]*d[1]+Mi[8]*d[2],Mi[1]*d[0]+Mi[5]*d[1]+Mi[9]*d[2],Mi[2]*d[0]+Mi[6]*d[1]+Mi[10]*d[2]];return[a,b]}
  function hitBox(o,d,hx,hy,hz){let t0=-1e9,t1=1e9;for(let i=0;i<3;i++){const h=[hx,hy,hz][i];if(Math.abs(d[i])<1e-9){if(o[i]<-h||o[i]>h)return-1}else{let a=(-h-o[i])/d[i],b=(h-o[i])/d[i];if(a>b)[a,b]=[b,a];t0=Math.max(t0,a);t1=Math.min(t1,b);if(t0>t1)return-1}}return t0>0?t0:(t1>0?t1:-1)}
  function hitCyl(o,d){let best=-1;const A=d[0]*d[0]+d[2]*d[2],B=2*(o[0]*d[0]+o[2]*d[2]),C=o[0]*o[0]+o[2]*o[2]-1;
    if(A>1e-12){const D=B*B-4*A*C;if(D>=0){const sq=Math.sqrt(D);for(const t of [(-B-sq)/(2*A),(-B+sq)/(2*A)]){if(t>0){const y=o[1]+t*d[1];if(y>=-.5&&y<=.5){best=best<0?t:Math.min(best,t)}}}}}
    if(Math.abs(d[1])>1e-9)for(const yy of [-.5,.5]){const t=(yy-o[1])/d[1];if(t>0){const x=o[0]+t*d[0],z=o[2]+t*d[2];if(x*x+z*z<=1)best=best<0?t:Math.min(best,t)}}return best}
  R.pick=(cx,cy)=>{
    const r=stage.getBoundingClientRect(),x=(cx-r.left)/r.width*2-1,y=1-(cy-r.top)/r.height*2;
    if(camDirty)buildCam();
    const un=(zz)=>{const q=[IVP[0]*x+IVP[4]*y+IVP[8]*zz+IVP[12],IVP[1]*x+IVP[5]*y+IVP[9]*zz+IVP[13],IVP[2]*x+IVP[6]*y+IVP[10]*zz+IVP[14],IVP[3]*x+IVP[7]*y+IVP[11]*zz+IVP[15]];return[q[0]/q[3],q[1]/q[3],q[2]/q[3]]};
    const a=un(-1),b=un(1),d=[b[0]-a[0],b[1]-a[1],b[2]-a[2]];
    let best=1e18,bestId=null,bestSh=1e18,shId=null;
    for(const mh of MESHES){if(!mh.vis||!mh.pick)continue;const Mi=inv(mh.m);if(!Mi)continue;const [lo,ld]=rayLocal(a,d,Mi);
      const t=mh.geo===GEOS.box?hitBox(lo,ld,.5,.5,.5):hitCyl(lo,ld);if(t<0)continue;
      let id=null;for(let n=mh.n;n;n=n.p)if(n.dataset.id){id=n.dataset.id;break}if(!id)continue;
      const shell=mh.a<.35;if(shell){if(t<bestSh){bestSh=t;shId=id}}else if(t<best){best=t;bestId=id}}
    return bestId||shId};
  R.project=n=>{if(camDirty)buildCam();const w=n.w,x=VP[0]*w[12]+VP[4]*w[13]+VP[8]*w[14]+VP[12],y=VP[1]*w[12]+VP[5]*w[13]+VP[9]*w[14]+VP[13],ww=VP[3]*w[12]+VP[7]*w[13]+VP[11]*w[14]+VP[15];return[(x/ww*.5+.5)*WH[0],(.5-y/ww*.5)*WH[1]]};
  R.setOff=(x,z)=>{if(x!==R.gOff[0]||z!==R.gOff[1]){R.gOff=[x,z];need=true}};R.zoom=1;R.setLite=v=>{R.lite=v;matDirty=need=true;camDirty=true;WH[0]=0};
  R.invalidate=()=>{need=true;matDirty=true;tfDirty=true};R.stats=()=>({meshes:MESHES.length,pins:PINS.length,drawn});
  R.ready=()=>!!gl;R.canvas=canvas;R.meshes=MESHES;
  return R})();
const GW=new GLR.GNode(null,'');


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

/* ===== MÓDULO · Touch: Modo Câmera / Modo Operação (evita conflito entre arrastar a cena e os botões) ===== */
const Touch=(()=>{
  const mq=matchMedia('(pointer:coarse)'),api={enabled:false,mode:'camera'};
  api.cam=()=>!api.enabled||api.mode==='camera';
  const paint=()=>{stage.classList.toggle('op',api.enabled&&api.mode==='operation');$$('#tmodeSeg button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.tm===api.mode))};
  api.set=(m,quiet)=>{api.mode=m;paint();if(!quiet){A11y.say(m==='camera'?'Modo Câmera: arraste para girar a cena e use a pinça para aproximar.':'Modo Operação: a cena não gira com o toque. Use os botões na tela para operar a máquina.');Store.save()}};
  const sync=()=>{api.enabled=mq.matches;document.body.classList.toggle('touch',api.enabled);paint()};
  sync();if(mq.addEventListener)mq.addEventListener('change',sync);else if(mq.addListener)mq.addListener(sync);
  $$('#tmodeSeg button').forEach(b=>b.onclick=()=>api.set(b.dataset.tm));
  return api})();


/* ===== 01 · SCENE3D · primitivas 3D (y para cima) ===== */
function node(parent,x,y,z,id,layer,cls){const n=GLR.node(parent,'n'+(layer?' '+layer:'')+(cls?' '+cls:''));n.style.transform=`translate3d(${x}px,${-y}px,${z}px)`;if(id)n.dataset.id=id;return n}
const gn=(parent,cls)=>GLR.node(parent,cls||'n');
function box(parent,w,h,d,color,opt={}){
  const b=GLR.node(parent,opt.cls||'');GLR.box(b,w,h,d,color,!!(opt.cls&&opt.cls.includes('dbl')));
  if(opt.at)b.style.transform=`translate3d(${opt.at[0]}px,${-opt.at[1]}px,${opt.at[2]}px)`;
  return b}
function cyl(parent,r,h,color,axis='y',opt={}){
  const w=GLR.node(parent,'');GLR.cyl(w,r,h,color,opt.n||12);
  const rot=axis==='x'?'rotateZ(90deg)':axis==='z'?'rotateX(90deg)':'';
  if(opt.at)w.style.transform=`translate3d(${opt.at[0]}px,${-opt.at[1]}px,${opt.at[2]}px) `+rot;else if(rot)w.style.transform=rot;
  return w}
/* rótulos: HTML sobre o canvas, posicionados por projeção a cada quadro */
function pin(n,text,dy,color){const p=document.createElement('div');p.className='pin';p.textContent=text;if(color)p.style.setProperty('--pc',color);
  for(let a=n;a;a=a.p)if(a.dataset.id){p.dataset.id=a.dataset.id;break}
  GLR.pin(n,p,dy||8);return p}
function setSeg(sg,a,b){const dx=b[0]-a[0],dy=-(b[1]-a[1]),dz=b[2]-a[2],L=Math.hypot(dx,dy,dz)||.01,h=Math.hypot(dx,dz);
  sg.style.transform=`translate3d(${(a[0]+b[0])/2}px,${-(a[1]+b[1])/2}px,${(a[2]+b[2])/2}px) rotateY(${Math.atan2(-dz,dx)/D}deg) rotateZ(${Math.atan2(dy,h)/D}deg)`;GLR.segLen(sg.mesh,L)}
function barTf(e,a,b){const dx=b[0]-a[0],dy=-(b[1]-a[1]),dz=b[2]-a[2],L=Math.hypot(dx,dy,dz)||.01,h=Math.hypot(dx,dz);
  e.style.transform=`translate3d(${(a[0]+b[0])/2}px,${-(a[1]+b[1])/2}px,${(a[2]+b[2])/2}px) rotateY(${Math.atan2(-dz,dx)/D}deg) rotateZ(${Math.atan2(dy,h)/D}deg) scaleX(${L})`}
const lerp=(a,b,t)=>a+(b-a)*t, clamp=(v,a,b)=>Math.max(a,Math.min(b,v));

/* ===== 02 · REGISTRY · registro de peças ===== */
const REG={}, wroot=node(GW,0,0,0,null,''), root=node(wroot,0,0,0,null,'');
function reg(id,o){o.id=id;o.lines=o.lines||[];REG[id]=o;return o}
function comp(id,layer,x,y,z,o){const n=node(root,x,y,z,id,layer);if(o.cls)n.classList.add(...o.cls.split(' '));const r=reg(id,Object.assign({layer,pos:[x,y,z],node:n},o));if(o.code&&!o.nopin)pin(n,o.code,o.pdy||10,layer==='hyd'?'var(--hyd)':layer==='ele'?'var(--pos)':'var(--acc)');return n}
const STEEL='#5d7482', DARK='#2a363e', RUB='#1b1f22', ALU='#8fa2ad';

/* ===== 03 · LINES · mangueiras e fios ===== */
const LN={};
const LT={p:['--lc','#ff7a3d',5],t:['--lc','#4aa3ff',5],c:['--lc','#5be0a0',3],pos:['--lc','#ffd43b',2.4],sig:['--lc','#7ee081',2.2],dat:['--lc','#66e0ff',2.2],gnd:['--lc','#8a98a3',2.4]};
function line(id,type,ptsFn,layer,comps,cls){
  const g=GLR.node(root,'n ln '+layer+(cls?' '+cls:''));g.style.setProperty('--lc',LT[type][1]);
  const pts=typeof ptsFn==='function'?ptsFn():ptsFn, th=LT[type][2], segs=[];
  for(let i=0;i<pts.length-1;i++){const s=GLR.node(g,'sg');GLR.seg(s,th);segs.push(s)}
  const o=LN[id]={id,type,g,segs,fn:typeof ptsFn==='function'?ptsFn:null,layer,comps:comps||[],state:''};
  upd(o,pts);(comps||[]).forEach(c=>REG[c]&&REG[c].lines.push(id));return o}
function upd(o,pts){pts=pts||o.fn();o.segs.forEach((s,i)=>setSeg(s,pts[i],pts[i+1]))}
function lineSt(id,st){const o=LN[id];if(!o||o.state===st)return;o.state=st;const c=o.g.classList;c.toggle('on',st==='f'||st==='r');c.toggle('rev',st==='r');c.toggle('live',st==='live')}

/* ===== 04 · CAMERA · câmera, vistas e entrada de ponteiro ===== */
const cam={rx:-24,ry:-38,zoom:.82,tx:0,ty:60,tz:0,panx:0,pany:0};
const tgt={...cam};
const VIEWS={iso:{rx:-24,ry:-38,z:1.3},side:{rx:-4,ry:0,z:1.1},top:{rx:-88,ry:0,z:1.5},front:{rx:-6,ry:-90,z:1.9}};
let stageW=stage.clientWidth||820;                       /* largura em cache (sem ler layout no loop) */
if('ResizeObserver' in window)new ResizeObserver(es=>{stageW=es[0].contentRect.width||stageW}).observe(stage);
const bz=()=>Math.min(1,stageW/820);
const camLast={};let zsLast='';
function applyCam(){                                      /* só escreve no DOM se a câmera mudou */
  const c=cam;let rot=c.rx!==camLast.rx||c.ry!==camLast.ry;
  if(!rot&&c.panx===camLast.panx&&c.pany===camLast.pany&&c.zoom===camLast.zoom&&c.tx===camLast.tx&&c.ty===camLast.ty&&c.tz===camLast.tz)return;
  for(const k of CAMK)camLast[k]=c[k];
  GLR.zoom=c.zoom;GLR.setCam(`translate(${c.panx}px,${c.pany}px) scale(${c.zoom}) rotateX(${c.rx}deg) rotateY(${c.ry}deg) translate3d(${-c.tx}px,${c.ty}px,${-c.tz}px)`)}

function focusOn(p,zoom){tgt.tx=p[0];tgt.ty=p[1];tgt.tz=p[2];if(zoom)tgt.zoom=zoom}
let autoZ=true,lastAutoZ=0,curView='iso',stageH=stage.clientHeight||700;
if('ResizeObserver' in window)new ResizeObserver(es=>{stageH=es[0].contentRect.height||stageH}).observe(stage);
const fitZ=()=>{const h=(typeof platTop==='function'?platTop():300)+170;return clamp(.8*stageH/h,.3,1.45)/1.45};   /* enquadra a máquina inteira, de 3 a 5 níveis */
function view(v){const V=VIEWS[v];curView=v;autoZ=true;tgt.rx=V.rx;tgt.ry=V.ry;tgt.zoom=lastAutoZ=V.z*bz()*fitZ();tgt.panx=0;tgt.pany=0;tgt.tx=0;tgt.ty=autoTy();tgt.tz=0}
const autoTy=()=>(typeof platTop==='function'?platTop():300)*.46+60;
/* entrada de ponteiro. Em toque + Modo Operação a cena não gira (só toque simples seleciona), então o dedo
   pode rolar a página e usar o joystick sem disputar o gesto. Inércia suave ao soltar. */
let ptrs=new Map(), moved=0, pinch=0, lastT=0, tap=null;
const vel={x:0,y:0};
const CAMK=['rx','ry','zoom','tx','ty','tz','panx','pany'];
const UI_HIT='.tools,.diag,.tmode,.opad,.quiz,.quizbtn';
const camGesture=e=>Touch.cam()||e.pointerType!=='touch';
const pickAt=(x,y)=>{const t=document.elementFromPoint(x,y);const n=t&&t.closest('#pins [data-id]');if(n){select(n.dataset.id,true);return}const id=GLR.pick(x,y);if(id)select(id,true)};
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
  else{tgt.ry+=dx*.45;tgt.rx=clamp(tgt.rx-dy*.35,-90,0);cam.ry=tgt.ry;cam.rx=tgt.rx;
    vel.x=lerp(vel.x,dx*.45/dtm*1000,.5);vel.y=lerp(vel.y,-dy*.35/dtm*1000,.5)}
  applyCam()});
const endP=e=>{ptrs.delete(e.pointerId);pinch=0;if(!ptrs.size)stage.classList.remove('drag')};
stage.addEventListener('pointerup',e=>{
  if(tap&&tap.id===e.pointerId){const ok=Math.hypot(e.clientX-tap.x,e.clientY-tap.y)<10&&e.timeStamp-tap.t<500;tap=null;if(ok&&!e.target.closest(UI_HIT))pickAt(e.clientX,e.clientY);return}
  const was=moved<5&&ptrs.size===1;if(e.timeStamp-lastT>80)vel.x=vel.y=0;endP(e);if(was){vel.x=vel.y=0;pickAt(e.clientX,e.clientY)}});
stage.addEventListener('pointercancel',e=>{tap=null;vel.x=vel.y=0;endP(e)});
stage.addEventListener('contextmenu',e=>e.preventDefault());
stage.addEventListener('wheel',e=>{if(e.target.closest('.quiz'))return;e.preventDefault();tgt.zoom=clamp(tgt.zoom*Math.exp(-e.deltaY*.0012),.2,4)},{passive:false});
/* câmera pelo teclado (palco com foco): Shift+setas gira, + e − aproximam, 0 recentraliza */
stage.addEventListener('keydown',e=>{
  if(e.shiftKey&&e.key.startsWith('Arrow')){e.preventDefault();tgt.ry+=(e.key==='ArrowRight'?8:e.key==='ArrowLeft'?-8:0);tgt.rx=clamp(tgt.rx+(e.key==='ArrowUp'?6:e.key==='ArrowDown'?-6:0),-90,0)}
  else if(e.key==='+'||e.key==='=')tgt.zoom=clamp(tgt.zoom*1.2,.2,4);
  else if(e.key==='-'||e.key==='_')tgt.zoom=clamp(tgt.zoom/1.2,.2,4);
  else if(e.key==='0')view('iso')});
$('#zIn').onclick=()=>tgt.zoom=clamp(tgt.zoom*1.25,.2,4);$('#zOut').onclick=()=>tgt.zoom=clamp(tgt.zoom/1.25,.2,4);
$('#zReset').onclick=()=>{if(S.sel&&REG[S.sel])REG[S.sel].node.classList.remove('sel');S.sel=null;renderInfo();view('iso');A11y.say('Vista recentralizada')};


/* ===== 05 · STATE · estado da simulação ===== */
const S={model:'3246',oext:0,lev:0,eos:false,roll:0,pitch:0,key:'off',estop:false,qd1:true,mode:'lift',torque:false,u:0,steer:0,speedx:5,fault:null,tilt:false,held:{up:0,down:0,left:0,right:0,oen:0,oex:0,ore:0},
  v:0,wheel:0,psi:0,px:0,pz:0,P:0,V:25.4,out:{},pump:false,mspin:0,flash:0,sel:null};
const GEO={Ln:315,n:5,x0:-170,y0:78,th0:3.5,th1:60};   /* 147 px ≈ 1 m; Ln e n por modelo vêm do manual de peças (3, 4 e 5 níveis) */

/* ===== 06 · MACHINE · construção da máquina (chassi, hidráulica, elétrica, tesoura, estabilizadores) ===== */
const ground=gn(wroot,'ground');const gw=gn(ground);const gp=gn(gw);GLR.ground(gp);
/* chassi */
const chassis=node(root,0,0,0,'CHASSI','mec shell');
box(chassis,380,6,150,'#3b4d58',{cls:'dbl',at:[0,21,0]});
box(chassis,6,44,150,'#4a6070',{cls:'dbl',at:[-187,46,0]});box(chassis,6,44,150,'#4a6070',{cls:'dbl',at:[187,46,0]});
box(chassis,380,44,6,'#4a6070',{cls:'dbl',at:[0,46,72]});box(chassis,380,44,6,'#4a6070',{cls:'dbl',at:[0,46,-72]});
box(chassis,380,4,150,'#566b78',{cls:'dbl',at:[0,70,0]});
/* para-lamas sobre as rodas */
for(const x of [-150,150])for(const z of [91,-91]){box(chassis,76,4,30,'#4a6070',{cls:'dbl',at:[x,64,z]});box(chassis,76,22,3,'#3f5360',{cls:'dbl',at:[x,52,z+(z>0?15:-15)]})}
/* portas de acesso nas laterais (lado das baterias e lado da hidráulica) com trinco */
for(const [z,sg] of [[75.5,1],[-75.5,-1]]){box(chassis,150,36,2,'#566b78',{cls:'dbl',at:[-5,46,z]});box(chassis,150,2.5,3,'#2a363e',{cls:'dbl',at:[-5,29,z+sg*.5]});cyl(chassis,3.5,6,'#c9d3d8','z',{at:[56,46,z+sg*3],n:8});box(chassis,48,14,3,'#232d33',{cls:'dbl',at:[-165+30,42,z+sg*.3]})}
/* nariz: painel inclinado na frente (lado da direção) e para-choque traseiro com olhais de amarração */
{const nz=node(chassis,196,48,0,null,'');nz.style.transform+=' rotateZ(-14deg)';box(nz,8,44,150,'#566b78',{cls:'dbl'})}
box(chassis,8,38,150,'#4a6070',{cls:'dbl',at:[-196,46,0]});
for(const z of [60,-60]){box(chassis,14,6,18,'#c9a227',{cls:'dbl',at:[-203,56,z]})}
reg('CHASSI',{layer:'mec',name:'Chassi e carcaça',code:'CHASSI',pos:[0,40,0],node:chassis,lines:[],
  desc:'Estrutura que suporta a tesoura, o conjunto hidráulico, as baterias e os eixos. A porta de inspeção do lado dos controles de solo dá acesso ao distribuidor de funções. Use "Raio-X" para ver tudo por dentro.',
  specs:[['Pneus (GS-3246)','38,1 x 12,7 cm, borracha maciça'],['Área de contato do pneu','96,7 cm²'],['Torque da porca castelo, seca','406,7 Nm'],['Torque da porca castelo, lubrificada','305 Nm'],['Capacidade de subida','25%'],['Ruído no ar','< 70 dB'],['Carga nominal na altura máxima','317 kg']]});
/* rodas */
function wheel(parent,R,W){const sp=gn(parent);
  cyl(sp,R,W,'#1b2023','z',{n:16});                                    /* banda de rodagem */
  cyl(sp,R-3,W+1,'#3a454c','z',{n:20});cyl(sp,(R-3)*.23,W+1.8,'#8fa2ad','z',{n:12});   /* disco e cubo */
  box(sp,R*1.4,5,W+2.4,'#ffd43b');                                     /* marca amarela */
  for(let i=0;i<14;i++){const a=(i+.5)*Math.PI*2/14,t=box(sp,3,6,W-3,'#101416',{at:[Math.cos(a)*(R-.6),Math.sin(a)*(R-.6),0]});t.style.transform+=` rotateZ(${-a/D}deg)`}
  for(const z of [W/2+1,-W/2-1]){const sg=z>0?1:-1;
    cyl(sp,7,5,'#8a969d','z',{at:[0,0,sg*(W/2+3)],n:8});                               /* porca castelo */
    box(sp,2,2,8,'#ffd43b',{at:[0,0,sg*(W/2+4)]});                                    /* contrapino */
    for(let i=0;i<6;i++){const a=i*60*D;box(sp,3.5,3.5,3,'#59666d',{at:[Math.cos(a)*14,Math.sin(a)*14,sg*(W/2+2)]})}}   /* parafusos do cubo */
  return sp}
const wheels={};
for(const [nm,x,steer] of [['R',-150,0],['F',150,1]])for(const z of [91,-91]){
  const g=node(root,x,30,z,steer?'EIXO_DIR':'EIXO_TRAS','mec');const st=gn(g);wheels[nm+z]={st,sp:wheel(st,30,24),steer}}
reg('EIXO_DIR',{layer:'mec',name:'Eixo de direção (dianteiro)',code:'EIXO',pos:[150,30,0],lines:[],node:wheels.F91.st.parentNode,
  desc:'Eixo comandado pela direção. O cilindro de direção move a barra de acoplamento, que gira as duas rodas. As barras de acoplamento são engraxadas na inspeção A-5.',specs:[['Procedimentos no manual','8-1 barra de acoplamento, 8-2 coluna, 8-3 caixa de direção'],['Engraxe','Lista de verificação A-5']]});
reg('EIXO_TRAS',{layer:'mec',name:'Eixo traseiro de tração (não comandado)',code:'EIXO',pos:[-150,30,0],lines:[],node:wheels.R91.st.parentNode,
  desc:'Eixo não comandado pela direção. Cada roda é acionada por um motor hidráulico e tem freio de mola liberado por pressão.',specs:[['Procedimento no manual','9-1 Freio da máquina'],['Teste de frenagem','Lista de verificação B-7'],['Distância de frenagem','61 cm ± 30 cm (pavimento)']]});
/* vigas do eixo dianteiro e barra de direção */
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
cyl(n,14,50,'#3a4a55','x');const mrot=gn(n);box(mrot,4,6,22,'#ffd43b',{at:[0,15,0]});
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
const gb=comp('GRD_BOX','mec',35,48,86,{name:'Caixa de controles de solo',code:'SOLO',desc:'Fica do lado externo do chassi. Reúne a chave de comando, a parada de emergência, a chave de subida/descida, o horímetro e o ECM.',specs:[['Itens','KS1, P1, TS66, G6, U5']]});box(gb,100,56,22,'#2c3a44',{cls:'dbl',at:[0,0,0]}).mesh.ma=.3;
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
for(const [x,dir] of [[-50,1],[50,-1]]){const g=node(root,x,17,0,'PATOLA','mec');const arm=gn(g);box(arm,16,5,110,'#d9a21b',{at:[dir*9,0,0]});guard.push({arm,dir});
  const s=comp(dir>0?'LS7':'LS8','ele',x,22,0,{name:'Chave da patola de proteção '+(dir>0?'(LS7)':'(LS8)'),code:dir>0?'LS7':'LS8',desc:'As patolas de proteção descem quando a plataforma sobe, para evitar queda em buracos. Estas chaves normalmente fechadas informam ao ECM que a patola está no lugar. O ECM lê no pino B10.',specs:[['Tipo','Normalmente fechada, mantida aberta (NCHO)'],['Pino do ECM','B10'],['Teste','Lista de verificação B-15'],['Defeito','Código 18']]});box(s,12,8,12,'#d63031')}
reg('PATOLA',{layer:'mec',name:'Patolas de proteção contra buracos',code:'PATOLA',pos:[0,17,0],node:guard[0].arm,lines:[],desc:'Barras sob o chassi que descem quando a tesoura sobe. Se algo impede a patola de descer ou subir, o ECM acusa o código 18.',specs:[['Chaves','LS7 e LS8'],['Teste','Lista de verificação B-15']]});
n=comp('H5','ele',172,40,-12,{name:'Alarme multifunção',code:'H5',desc:'Soa na descida, em inclinação e em falhas. Ligado ao pino B9 do ECM.',specs:[['Pino do ECM','B9']]});box(n,16,12,16,'#c27c2f');
n=comp('FB','ele',-180,80,0,{name:'Sinalizadores pisca-pisca (opcional)',code:'FB',desc:'Luzes de advertência no chassi, comandadas pelo pino A1 do ECM.',specs:[['Pino do ECM','A1']]});box(n,12,12,12,'#ff9f1c',{at:[0,0,40]});box(n,12,12,12,'#ff9f1c',{at:[0,0,-40]});
const platFx={ext:null,extR:null,gate:null,e:0,g:0,eT:0,gT:0};
/* ---------- válvula de alívio e plataforma extensível motorizada (PED) ---------- */
n=comp('RELIEF','hyd',86,36,66,{name:'Válvula de alívio do distribuidor',code:'ALÍVIO',pdy:12,desc:'Limita a pressão máxima do sistema: quando o limite é atingido, desvia o óleo de volta ao tanque. Fica no distribuidor de funções (item AB). Não regule sem um manômetro instalado na porta de diagnóstico.',
  specs:[['Ajuste no GS-3246 E-Drive','200 bar (2900 psi)'],['Item AB, esquema hidráulico','255 bar máx.'],['Torque','27 Nm (20 ft-lbs)'],['Códigos H102 a H104','No manual de reparos, só GS-4047']]});
cyl(n,7,7,'#c9a227','z',{n:6,at:[0,0,-2]});cyl(n,4.5,9,'#b9c4ca','z',{at:[0,0,5]});cyl(n,6,3,'#d63f2e','z',{n:6,at:[0,0,8]});cyl(n,1.8,5,'#e8eef1','z',{n:8,at:[0,0,11]});
const pedV=comp('PED_VALVE','hyd',0,0,0,{cls:'oup',name:'Válvulas da plataforma extensível (PED, opcional)',code:'PED',pdy:6,desc:'Bloco com as válvulas solenoides que habilitam, estendem e retraem a extensão motorizada da plataforma. Fica sob o piso.',
  specs:[['Bobinas','Habilitação, extensão e retração'],['Códigos H106 a H115','No manual de reparos, só GS-2646AV']]});
box(pedV,40,13,12,'#4c7a48');for(const x of [-13,0,13]){box(pedV,9,10,9,'#2d2d2d',{at:[x,-11,0]});box(pedV,11,2.5,11,'#ffd43b',{at:[x,-17,0]})}
const pedC=comp('PED_CYL','hyd',0,0,0,{cls:'oup',name:'Cilindro da plataforma extensível (PED, opcional)',code:'CIL PED',pdy:6,desc:'Empurra e recolhe a extensão do piso. Use o botão "Extensão do piso" para ver o movimento.',
  specs:[['Curso no simulador','0,91 m'],['Comando','Válvulas PED']]});
cyl(pedC,7,150,'#7d8f9a','x',{at:[-15,0,0]});cyl(pedC,8.5,6,'#4a5a64','x',{at:[-90,0,0]});cyl(pedC,8.5,6,'#4a5a64','x',{at:[60,0,0]});
const pedRod=gn(pedC);cyl(pedRod,3.5,165,'#e3eaee','x',{at:[-2.5,0,0]});box(pedRod,8,12,10,'#c9a227',{at:[82,3,0]});
const pedL=comp('PED_LS','ele',0,0,0,{cls:'oup',name:'Chave limite da extensão da plataforma',code:'LS PED',pdy:6,desc:'Informa ao controlador a posição da extensão do piso. Uma falha neste circuito inibe as funções da máquina.',
  specs:[['Códigos F072 e F073','No manual de reparos, só GS-2646AV']]});
box(pedL,14,10,9,'#2f9e44');cyl(pedL,3,4,'#d0d0d0','z',{at:[0,8,0],n:8});
/* tesoura */
const arms=[];
const MAXN=5;   /* constrói 5 níveis; o modelo escolhe quantos aparecem */
for(let i=0;i<MAXN;i++)for(const s of [1,-1]){for(const k of ['A','B']){const nd=node(root,0,0,0,'TESOURA','mec');const col=k==='A'?'#c9a227':'#d4b13a';
  box(nd,GEO.Ln-16,11,7,col);                                                       /* alma */
  box(nd,GEO.Ln-16,2.5,11,'#b08f1c',{at:[0,6.2,0]});box(nd,GEO.Ln-16,2.5,11,'#b08f1c',{at:[0,-6.2,0]});   /* flanges superior e inferior */
  for(const e of [1,-1]){const b=cyl(nd,8.5,11,'#7d8b93','z',{at:[e*(GEO.Ln/2-8),0,0],n:10});b.classList.add('bush')}   /* buchas das pontas */
  box(nd,10,9,6,'#2a2f33',{at:[(k==='A'?1:-1)*GEO.Ln*.2,0,s>0?-8:8]});            /* para-choque do braço */
  arms.push({nd,i,s,k})}}
const pins=[];for(let i=0;i<MAXN;i++)for(const s of [1,-1]){const nd=node(root,0,0,0,'TESOURA','mec');cyl(nd,6.5,30,'#9fb0b9','z');cyl(nd,3,2,'#555e64','z',{at:[0,0,s*16]});pins.push({nd,i,s})}
/* tubos transversais entre os lados esquerdo e direito de cada nível */
const xtubes=[];for(let i=0;i<MAXN;i++){const nd=node(root,0,0,0,'TESOURA','mec');cyl(nd,4.5,128,'#6f7f89','z');xtubes.push({nd,i})}
/* braço de segurança (manutenção), dobrado junto ao nível 1 */
const safeArm=node(root,0,0,0,'TESOURA','mec');box(safeArm,GEO.Ln*.55,6,5,'#d63f2e');cyl(safeArm,4.5,8,'#222','z',{at:[-GEO.Ln*.27,0,0]});
/* guias de deslizamento: no chassi (base) e sob a plataforma (rolete de topo) */
const trackB=[];for(const z of [60,74])for(const sg of [1,-1])trackB.push(box(root,GEO.Ln+90,6,7,'#3b4852',{at:[GEO.x0+(GEO.Ln+90)/2-20,GEO.y0-8,sg*z]}));
reg('TESOURA',{layer:'mec',name:'Conjunto da tesoura',code:'TESOURA',pos:[-30,120,0],node:arms[0].nd,lines:[],desc:'Braços cruzados que sobem e descem. Cada nível tem dois pares de braços (esquerdo e direito) ligados por pinos longos e tubos transversais, com buchas (rolamento 66055GT), para-choques de braço e o braço de segurança de manutenção. Níveis no manual de peças: 3 no GS-2046, 4 no GS-2646 e 5 no GS-3246. Os coxins dos braços são verificados na inspeção D-1.',
  specs:[['Procedimento no manual','3-5 Conjunto da tesoura, GS-3232 e GS-3246'],['Tempo para subir','55 a 59 s'],['Tempo para descer','38 a 42 s'],['Verificar coxins','Lista de verificação D-1']]});
/* plataforma */
const plat=node(root,0,0,0,'PLATAFORMA','mec');
const RAIL='#c9d3d8',RH=156;   /* guarda-corpo a 1,06 m (156 px) */
/* piso, rodapés, faixas antiderrapantes e guias inferiores */
box(plat,330,8,170,'#6b7d88',{at:[0,4,0]});
for(const z of [-52,0,52])box(plat,300,.8,26,'#46555e',{at:[-5,8.3,z]});
for(const z of [83,-83])box(plat,330,12,3,'#9aa8b0',{at:[0,14,z]});box(plat,3,12,170,'#9aa8b0',{at:[-164,14,0]});
for(const z of [60,74])for(const sg of [1,-1])box(plat,250,6,7,'#3b4852',{at:[0,-6,sg*z]});   /* guias do deslizador */
box(plat,330,4,6,'#55656f',{at:[0,-1,0]});
/* guarda-corpo: 3 corrimões e mourões; as pontas têm cantos arredondados (cilindros) */
for(const x of [-163,-60,60,163])for(const z of [-83,83])box(plat,5,RH-8,5,RAIL,{at:[x,8+(RH-8)/2,z]});
for(const y of [RH,106,58]){box(plat,330,4.5,4.5,RAIL,{at:[0,y,83]});box(plat,330,4.5,4.5,RAIL,{at:[0,y,-83]})}
for(const y of [RH,106,58])box(plat,4.5,4.5,170,RAIL,{at:[163,y,0]});
for(const x of [163,-163])for(const z of [83,-83])cyl(plat,4,6,'#aab6bd','y',{at:[x,RH+1,z],n:8});
/* portinhola de entrada na traseira (articulada, abre para fora) */
const gate=node(plat,-166,8,-83,'PLATAFORMA','mec');
for(const y of [RH,106,58])box(gate,4.5,4.5,160,RAIL,{at:[0,y-8,83]});
for(const z of [3,163])box(gate,5,RH-8,5,RAIL,{at:[0,(RH-8)/2,z]});
box(gate,3,12,160,'#9aa8b0',{at:[0,6,83]});box(gate,6,10,6,'#d63f2e',{at:[0,RH-46,160]});box(gate,7,5,7,'#2a2f33',{at:[0,RH-18,163]});
/* extensão do piso (0,91 m): desliza sob o piso a partir da frente; os corrimões da extensão sobem quando ela sai */
const pext=node(plat,0,0,0,'PLATAFORMA','mec');
box(pext,134,8,160,'#7a8c97',{at:[98,4.9,0]});box(pext,134,.8,150,'#46555e',{at:[98,9.4,0]});
for(const x of [48,98,148])cyl(pext,5,150,'#a1aeb5','z',{at:[x,-4,0],n:8});   /* rolos de extensão */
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
const jstick=gn(JC);jstick.style.transform='translate3d(0,-22px,0)';cyl(jstick,3,22,'#111','y');cyl(jstick,6,6,'#d63031','y',{at:[0,-14,0]});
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
H('h_ped','p',()=>{const t=platTop(),x=pt_x();return [[118,48,58],[118,t-34,92],[x-105,t-24,92],[x-105,t-14,88]]},['MANIFOLD','PED_VALVE'],'oup');
H('h_pedC','p',()=>{const t=platTop(),x=pt_x();return [[x-105,t-16,80],[x-105,t-20,40],[x-88,t-15,24]]},['PED_VALVE','PED_CYL'],'oup');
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
E('e_ped','sig',()=>{const t=platTop(),x=pt_x();return [[35,52,98],[35,46,104],[-166,46,104],[-166,t-22,96],[x-92,t-22,92],[x-92,t-14,86]]},['U5','PED_VALVE'],'oup');
E('e_pedLS','sig',()=>{const t=platTop(),x=pt_x();return [[x-92,t-6,92],[x+118,t-6,92],[x+118,t-9,88]]},['PED_VALVE','PED_LS'],'oup');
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
  box(n,14,40,14,'#6f8591');const ft=gn(n);box(ft,8,34,8,'#cfd8dc',{at:[0,-3,0]});box(ft,28,4,28,'#2b343a',{at:[0,-20,0]});feet[k]=ft;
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
function geom(){const th=(GEO.th0+S.u*(GEO.th1-GEO.th0))*D,c=Math.cos(th),s=Math.sin(th);return {th,c,s,cx:GEO.x0+GEO.Ln*c/2,Lc:GEO.Ln*c,Ls:GEO.Ln*s}}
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
  REG.PLATAFORMA.pos=[g.cx,GEO.y0+GEO.n*g.Ls+90,0];
  {const top=GEO.y0+GEO.n*g.Ls,put=(nd,id,x,y,z)=>{nd.style.transform=`translate3d(${g.cx+x}px,${-(top+y)}px,${z}px)`;REG[id].pos=[g.cx+x,top+y,z]};
    put(pedV,'PED_VALVE',-105,-12,84);put(pedC,'PED_CYL',0,-13,22);put(pedL,'PED_LS',118,-9,86);
    REG.U3.pos=[g.cx+148,top+118,0];REG.JC1.pos=[g.cx+148,top+135,0];}REG.TESOURA.pos=[g.cx,GEO.y0+g.Ls*2,0];
  /* cilindro principal */
  const f=.42,P=[GEO.x0+f*g.Lc,GEO.y0+f*g.Ls,0],B=LIFT.B,m=[lerp(B[0],P[0],.55),lerp(B[1],P[1],.55),0];
  barTf(lb,B,m);barTf(lr,m,P);liftTube.style.transform=`translate3d(${P[0]}px,${-P[1]}px,0)`;
  REG.LIFT_CYL.pos=[(B[0]+P[0])/2,(B[1]+P[1])/2,0];
  /* cilindro superior */
  const a=upAnchor(),b=upAnchor2(),m2=[lerp(a[0],b[0],.55),lerp(a[1],b[1],.55),0];
  barTf(ub,a,m2);barTf(ur,m2,b);upT1.style.transform=`translate3d(${a[0]}px,${-a[1]}px,0)`;upT2.style.transform=`translate3d(${b[0]}px,${-b[1]}px,0)`;
  Y9n.style.transform=`translate3d(${(a[0]+m2[0])/2}px,${-(a[1]+16)}px,0)`;REG.Y9.pos=[(a[0]+m2[0])/2,a[1]+16,0];REG.UP_CYL.pos=[(a[0]+b[0])/2,a[1],0];
  for(const id of ['h_upper','e_Y9','e_cab','h_ped','h_pedC','e_ped','e_pedLS'])upd(LN[id]);
  /* patolas */
  guard.forEach(gd=>gd.arm.style.transform=`rotateZ(${gd.dir*S.u*38}deg)`);
}

/* ---------- modelos ---------- */
/* ===== 07 · MODELS · GS-3246, GS-2646, GS-3232 ===== */
const MODELS={
 '2046':{name:'GS-2046',n:3,tUp:32,tDown:26,load:'544 kg',climb:'25%',raise:'32 s (ficha técnica)',lower:'26 s (ficha técnica)',sys:'15 litros',sec:'Manual de peças 302.1 Conjunto da tesoura, GS-2046',ser:'46',hmax:'6,13 m'},
 '3246':{name:'GS-3246',n:5,hmax:'9,75 m',tUp:57,tDown:40,load:'317 kg',climb:'25%',raise:'55 a 59 s',lower:'38 a 42 s',sys:'19 litros',sec:'3-5 Conjunto da tesoura, GS-3232 e GS-3246',ser:'46'},
 '2646':{name:'GS-2646',n:4,hmax:'7,9 m',tUp:30,tDown:24,load:'454 kg',climb:'30%',raise:'28 a 32 s',lower:'22 a 26 s',sys:'18 litros',sec:'3-4 Conjunto da tesoura, GS-2632 e GS-2646',ser:'46'},
 '3232':{name:'GS-3232',n:5,hmax:'9,75 m',tUp:57,tDown:40,load:'227 kg',climb:'25%',raise:'55 a 59 s',lower:'38 a 42 s',sys:'19 litros',sec:'3-5 Conjunto da tesoura, GS-3232 e GS-3246',ser:'32',out:true}};
Object.values(REG).forEach(r=>{r.desc0=r.desc});
function inModel(r){const c=r.cls||'';if(c.includes('o32'))return S.model==='3232';if(c.includes('oup'))return S.model!=='2646'&&S.model!=='2046';return true}
function applySpecs(){const M=MODELS[S.model];
  REG.CHASSI.specs=[['Modelo',M.name],['Pneus','38,1 x 12,7 cm, borracha maciça'],['Área de contato do pneu','96,7 cm²'],['Torque da porca castelo, seca','406,7 Nm'],['Torque da porca castelo, lubrificada','305 Nm'],['Capacidade de subida',M.climb],['Ruído no ar','< 70 dB'],['Carga nominal na altura máxima',M.load]].concat(M.out?[['Nivelamento máx. dos estabilizadores','5° lateral, 3° dianteira-traseira']]:[]);
  REG.TANK.specs[1]=['Sistema completo',M.sys+' ('+M.name+')'];
  REG.TESOURA.specs=[['Procedimento no manual',M.sec],['Tempo para subir',M.raise],['Tempo para descer',M.lower],['Verificar coxins','Lista de verificação D-1']];
  REG.PLATAFORMA.specs=[['Carga nominal na altura máxima',M.load],['Altura máxima do piso',M.hmax],['Extensão do piso','0,91 m, sobre 4 rolos 47163GT'],['Portinhola','Conjunto 96760GT'],['Procedimentos no manual','2-1 Plataforma, 2-2 Extensão da plataforma'],['Sobrecarga (opcional)','3-7 Sistema de sobrecarga da plataforma']];
  REG.PUMP.desc=REG.PUMP.desc0+(M.out?' No GS-3232 o óleo passa primeiro pelo distribuidor dos estabilizadores (entrada IN) e segue pela saída OUT até a porta P do distribuidor de funções.':'');
  REG.LIFT_CYL.desc=REG.LIFT_CYL.desc0;
  $('#timeNote').textContent='No manual ('+M.name+'), subir leva '+M.raise+' e descer '+M.lower+' (×1).';$('#brandN').textContent='Genie '+M.name}
function setModel(k){Quiz.stop();Diag.stop();GLR.model=k;GLR.invalidate();
  S.model=k;$('#app').dataset.model=k;GEO.n=MODELS[k].n;
  if(S.sel&&REG[S.sel]&&!inModel(REG[S.sel])){REG[S.sel].node.classList.remove('sel');S.sel=null}
  if(S.fault&&FB[S.fault]&&REG[FB[S.fault][4]])REG[FB[S.fault][4]].node.classList.remove('flt');
  S.fault=null;S.tilt=false;S.u=0;S._u=-1;S.oext=0;S.lev=0;S.eos=false;S.roll=0;S.pitch=0;
  $('#roll').value=0;$('#pitch').value=0;$('#rollV').textContent='0°';$('#pitchV').textContent='0°';
  arms.forEach(a=>a.nd.style.display=a.i>=GEO.n?'none':'');pins.forEach(p=>p.nd.style.display=p.i>=GEO.n?'none':'');xtubes.forEach(p=>p.nd.style.display=p.i>=GEO.n?'none':'');
  $$('.chip[data-model]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.model===k));
  applySpecs();buildFaults();buildList($('#srch').value);buildSchem();renderInfo();view('iso');scissor();Store.save();if(booted)A11y.say('Modelo '+MODELS[k].name)}
$$('.chip[data-model]').forEach(b=>b.onclick=()=>setModel(b.dataset.model));

/* ===== 08 · FAULTS · tabela de falhas do manual e lista acessível ===== */
const FAULTS=[
 ['01','Erro interno do ECM.','EPROM não programada.','Substitua o ECM.','U5',null],
 ['02','Erro de comunicação no ECM/plataforma.','Cabo de controle OU controles da plataforma com defeito.','Realize um diagnóstico de falha no cabo de controle OU nos controles da plataforma.','U3',null],
 ['03','Configuração indefinida da chave DIP da plataforma.','Configuração incorreta da chave DIP.','Corrija a configuração da chave DIP.','U3',null],
 ['12','Chave seletora de subida/descida do chassi fechada na partida.','Chave de subida/descida com defeito.','Realize um diagnóstico de falha na chave de subida/descida.','TS66',null],
 ['18','Falha na patola de proteção.','Defeito na chave da patola de proteção OU obstrução na articulação da patola.','Realize um diagnóstico de falha na patola de proteção OU remova a obstrução.','LS7',null],
 ['19','Falha na chave limitadora.','Chave limitadora com defeito OU fio desconectado da chave limitadora.','Realize um diagnóstico de falha na chave limitadora OU inspecione a conexão do fio.','LS6',null],
 ['42','Falha na chave de giro à esquerda da plataforma.','Defeito na microchave de giro à esquerda.','Realize um diagnóstico de falha na microchave de giro à esquerda.','U3','left'],
 ['43','Falha na chave de giro à direita da plataforma.','Defeito na microchave de giro à direita.','Realize um diagnóstico de falha na microchave de giro à direita.','U3','right'],
 ['46','Falha na chave de habilitação de movimento da plataforma.','Defeito na chave de habilitação de movimento.','Realize um diagnóstico de falha na chave de habilitação de movimento.','U3',null],
 ['47','Falha no joystick da plataforma.','Potenciômetro do joystick não está centrado.','Verifique o ajuste do potenciômetro.','JC1',null],
 ['52','Falha na bobina de avanço.','Defeito na bobina OU fio desconectado da bobina.','Realize um diagnóstico de falha na bobina OU inspecione a conexão do fio.','Y6','fwd'],
 ['53','Falha na bobina de marcha a ré.','Defeito na bobina OU fio desconectado da bobina.','Realize um diagnóstico de falha na bobina OU inspecione a conexão do fio.','Y5','rev'],
 ['54','Falha na bobina de subida.','Defeito na bobina OU fio desconectado da bobina.','Realize um diagnóstico de falha na bobina OU inspecione a conexão do fio.','Y8','up'],
 ['55','Falha na bobina de descida.','Defeito na bobina OU fio desconectado da bobina.','Realize um diagnóstico de falha na bobina OU inspecione a conexão do fio.','Y7','down'],
 ['56','Falha na bobina de giro à direita.','Defeito na bobina OU fio desconectado da bobina.','Realize um diagnóstico de falha na bobina OU inspecione a conexão do fio.','Y3','right'],
 ['57','Falha na bobina de giro à esquerda.','Defeito na bobina OU fio desconectado da bobina.','Realize um diagnóstico de falha na bobina OU inspecione a conexão do fio.','Y4','left'],
 ['58','Falha na bobina do freio.','Defeito na bobina OU fio desconectado da bobina.','Realize um diagnóstico de falha na bobina OU inspecione a conexão do fio.','BRK_MAN',null],
 ['59','Falha na bobina em série/paralelo.','Configuração incorreta da chave DIP.','Realize um diagnóstico de falha e corrija as configurações da chave DIP.','Y1',null],
 ['68','Baixa tensão na bateria.','Baterias descarregadas.','Recarregue as baterias.','B5',null],
 ['LL','Falha - Desnivelado.','Inclinação do chassi excede o ajuste do sensor de nível.','Reduza o ângulo do chassi.','S7','tilt'],
 ['OL','Falha de corte por sobrecarga.','Excesso de peso na plataforma.','Remova peso.','CR_BLOCK',null]];
const FB={};FAULTS.forEach(f=>FB[f[0]]=f);
const FOUT=[
 ['ER2','Lâmpada de erro de elevação pisca 2 vezes em vermelho.','Defeito na bobina OU fio desconectado da bobina (falha na bobina de subida).','Realize um diagnóstico de falha na bobina OU inspecione a conexão do fio.','Y8',null,{lamp:'ER',n:2}],
 ['LF2','Lâmpada do estabilizador dianteiro esquerdo pisca 2 vezes em vermelho.','Defeito na bobina OU fio desconectado da bobina.','Realize um diagnóstico de falha na bobina OU inspecione a conexão do fio.','Y35',null,{lamp:'LF',n:2}],
 ['RF2','Lâmpada do estabilizador dianteiro direito pisca 2 vezes em vermelho.','Defeito na bobina OU fio desconectado da bobina.','Realize um diagnóstico de falha na bobina OU inspecione a conexão do fio.','Y36',null,{lamp:'RF',n:2}],
 ['RR2','Lâmpada do estabilizador traseiro direito pisca 2 vezes em vermelho.','Defeito na bobina OU fio desconectado da bobina.','Realize um diagnóstico de falha na bobina OU inspecione a conexão do fio.','Y34',null,{lamp:'RR',n:2}],
 ['LR2','Lâmpada do estabilizador traseiro esquerdo pisca 2 vezes em vermelho.','Defeito na bobina OU fio desconectado da bobina.','Realize um diagnóstico de falha na bobina OU inspecione a conexão do fio.','Y33',null,{lamp:'LR',n:2}],
 ['LF3','Lâmpada do estabilizador dianteiro esquerdo pisca 3 vezes em vermelho (falha no transdutor de pressão).','Curto com o terra OU fio desconectado do transdutor de pressão.','Inspecione a conexão da fiação.','PT1',null,{lamp:'LF',n:3}],
 ['RF3','Lâmpada do estabilizador dianteiro direito pisca 3 vezes em vermelho (falha no transdutor de pressão).','Curto com o terra OU fio desconectado do transdutor de pressão.','Inspecione a conexão da fiação.','PT2',null,{lamp:'RF',n:3}],
 ['RR3','Lâmpada do estabilizador traseiro direito pisca 3 vezes em vermelho (falha no transdutor de pressão).','Curto com o terra OU fio desconectado do transdutor de pressão.','Inspecione a conexão da fiação.','PT3',null,{lamp:'RR',n:3}],
 ['LR3','Lâmpada do estabilizador traseiro esquerdo pisca 3 vezes em vermelho (falha no transdutor de pressão).','Curto com o terra OU fio desconectado do transdutor de pressão.','Inspecione a conexão da fiação.','PT4',null,{lamp:'LR',n:3}],
 ['LF4','Lâmpada do estabilizador dianteiro esquerdo pisca 4 vezes em vermelho (falha no transdutor de pressão).','Curto com a alimentação.','Realize o diagnóstico do chicote do transdutor de pressão OU substitua o chicote.','PT1',null,{lamp:'LF',n:4}],
 ['AFB','Lâmpadas dos estabilizadores piscam em vermelho, alternando dianteiros e traseiros (falha no sensor de nível).','Curto com o terra OU fio desconectado do sensor de nível.','Inspecione a conexão da fiação.','S8',null,{alt:'fb'}],
 ['ALR','Lâmpadas dos estabilizadores piscam em vermelho, alternando da esquerda para a direita (falha no sensor de nível).','Curto com a alimentação.','Realize o diagnóstico do chicote do sensor dos estabilizadores OU substitua o chicote.','S8',null,{alt:'lr'}],
 ['CW','Lâmpadas piscam em vermelho no sentido horário (falha na bobina de extensão).','Defeito na bobina OU fio desconectado da bobina.','Realize um diagnóstico de falha na bobina OU inspecione a conexão da fiação.','Y40',null,{cw:1}],
 ['CCW','Lâmpadas piscam em vermelho no sentido anti-horário (falha na bobina de retração).','Defeito na bobina OU fio desconectado da bobina.','Realize um diagnóstico de falha na bobina OU inspecione a conexão da fiação.','Y39',null,{cw:-1}],
 ['CAL','Todas as lâmpadas ficam vermelhas na partida inicial e o alarme soa (sem dados de calibragem).','Sensor de nível e transdutores de pressão dos estabilizadores não estão calibrados.','Calibre o sensor de nível dos estabilizadores e os transdutores de pressão dos estabilizadores.','S8',null,{allred:1}],
 ['NL','Após o nivelamento automático, todas as lâmpadas ficam vermelhas e o alarme soa (falha de estabilizador desnivelado).','A máquina está desnivelada OU nenhum estabilizador está em contato com o solo.','Reposicione a máquina OU acione novamente os estabilizadores.','S8',null,{allred:1}]];
FOUT.forEach(f=>FB[f[0]]=f);
/* ===== 08b · E-DRIVE · códigos padrão do manual (H, P, U, F, C). A peça de cada código é definida em EDRIVE_PART_MAP. ===== */
const EDRIVE_MODEL=['3246','3232'];
const ED=(c,lcd,desc,causes,mode)=>[c,`[${lcd}] ${desc}`,causes,`Modo de falha: ${mode}. Verifique as causas e consulte o manual de serviço.`,null,null];
const EDRIVE=[
ED('H001','PLAT UP1:BAT-','Curto-circuito da subida da plataforma nº 1 com o negativo da bateria.','Chicote da subida nº 1 em curto; bobina da subida nº 1 em curto; GCON ECM.','subida da plataforma inibida'),
ED('H002','PLAT UP1:OPEN','Circuito aberto da subida da plataforma nº 1.','Chicote da subida nº 1 em circuito aberto; bobina da subida nº 1 aberta; GCON ECM.','subida da plataforma inibida'),
ED('H003','PLAT UP1:BAT+','Curto-circuito da subida da plataforma nº 1 com a bateria positiva.','Chicote da subida nº 1 em curto; bobina da subida nº 1 em curto; GCON ECM.','todas as funções inibidas, exceto descida da plataforma'),
ED('H009','PLAT DOWN1:BAT+','Curto-circuito da descida da plataforma nº 1 com a bateria positiva.','Chicote da descida nº 1 em curto; bobina da descida nº 1 em curto; GCON ECM.','todas as funções inibidas'),
ED('H013','DRIVE FWD1:BAT-','Curto-circuito da tração à frente nº 1 com o negativo da bateria.','Chicote da tração à frente nº 1 em curto; bobina da tração à frente nº 1 em curto; GCON ECM.','tração à frente inibida'),
ED('H014','DRIVE FWD1:OPEN','Circuito aberto da tração à frente nº 1.','Chicote da tração à frente nº 1 em circuito aberto; bobina aberta; GCON ECM.','tração à frente inibida'),
ED('H015','DRIVE FWD1:BAT+','Curto-circuito da tração à frente nº 1 com a bateria positiva.','Chicote da tração à frente nº 1 em curto; bobina em curto; GCON ECM.','todas as funções inibidas, exceto descida da plataforma'),
ED('H019','DRIVE REV1:BAT-','Curto-circuito da tração à ré nº 1 com o negativo da bateria.','Chicote da tração à ré nº 1 em curto; bobina da tração à ré nº 1 em curto; GCON ECM.','tração à ré inibida'),
ED('H020','DRIVE REV1:OPEN','Circuito aberto da tração à ré nº 1.','Chicote da tração à ré nº 1 em circuito aberto; bobina aberta; GCON ECM.','tração à ré inibida'),
ED('H021','DRIVE REV1:BAT+','Curto-circuito da tração à ré nº 1 com a bateria positiva.','Chicote da tração à ré nº 1 em curto; bobina em curto; GCON ECM.','todas as funções inibidas, exceto descida da plataforma'),
ED('H027','DRIVE STEER RIGHT:BAT+','Curto-circuito da direção à direita com a bateria positiva.','Chicote da direção à direita em curto; bobina da direção à direita em curto; GCON ECM.','todas as funções inibidas, exceto descida da plataforma'),
ED('H030','DRIVE STEER LEFT:BAT+','Curto-circuito da direção à esquerda com a bateria positiva.','Chicote da direção à esquerda em curto; bobina da direção à esquerda em curto; GCON ECM.','todas as funções inibidas, exceto descida da plataforma'),
ED('H033','HI/LO SPEED:BAT+','Curto-circuito da bobina de velocidade alta/baixa com a bateria positiva.','Chicote da bobina de velocidade alta/baixa em curto; bobina em curto; GCON ECM.','bobina desabilitada; a máquina opera em velocidade baixa'),
ED('H043','BRAKE REL:BAT-','Curto-circuito do circuito do freio com o negativo da bateria.','Chicote de habilitação da liberação do freio em curto; relé de liberação do freio em curto; GCON ECM.','todas as funções inibidas, exceto descida da plataforma'),
ED('H045','BRAKE REL:BAT+','Curto-circuito do circuito do freio com a bateria positiva.','Chicote de habilitação da liberação do freio em curto; relé de liberação do freio em curto; GCON ECM.','todas as funções inibidas, exceto descida da plataforma'),
ED('H049','O/R EXTEND:BAT-','Curto-circuito da bobina de extensão do estabilizador com o negativo da bateria.','Chicote da bobina de extensão do estabilizador em curto; bobina em curto; GCON ECM.','somente a extensão do estabilizador desabilitada'),
ED('H050','O/R EXTEND:OPEN','Circuito aberto da bobina de extensão do estabilizador.','Chicote da bobina de extensão do estabilizador em circuito aberto; bobina aberta; GCON ECM.','somente a extensão do estabilizador desabilitada'),
ED('H051','O/R EXTEND:BAT+','Curto-circuito da bobina de extensão do estabilizador com a bateria positiva.','Chicote da bobina de extensão do estabilizador em curto; bobina em curto; GCON ECM.','todas as funções inibidas, exceto descida da plataforma'),
ED('H052','O/R RETRACT:BAT-','Curto-circuito da bobina de retração do estabilizador com o negativo da bateria.','Chicote da bobina de retração do estabilizador em curto; bobina em curto; GCON ECM.','somente a retração do estabilizador desabilitada'),
ED('H053','O/R RETRACT:OPEN','Circuito aberto da bobina de retração do estabilizador.','Chicote da bobina de retração do estabilizador em circuito aberto; bobina aberta; GCON ECM.','somente a retração do estabilizador desabilitada'),
ED('H054','O/R RETRACT:BAT+','Curto-circuito da bobina de retração do estabilizador com a bateria positiva.','Chicote da bobina de retração do estabilizador em curto; bobina em curto; GCON ECM.','todas as funções inibidas, exceto descida da plataforma'),
ED('H057','LF RIGGER:BAT+','Curto-circuito da bobina do estabilizador dianteiro esquerdo com a bateria positiva.','Chicote do estabilizador dianteiro esquerdo em curto; bobina em curto; GCON ECM.','todas as funções inibidas, exceto descida da plataforma'),
ED('H060','LR RIGGER:BAT+','Curto-circuito da bobina do estabilizador traseiro esquerdo com a bateria positiva.','Chicote do estabilizador traseiro esquerdo em curto; bobina em curto; GCON ECM.','todas as funções inibidas, exceto descida da plataforma'),
ED('H063','RF RIGGER:BAT+','Curto-circuito da bobina do estabilizador dianteiro direito com a bateria positiva.','Chicote do estabilizador dianteiro direito em curto; bobina em curto; GCON ECM.','todas as funções inibidas, exceto descida da plataforma'),
ED('H066','RR RIGGER:BAT+','Curto-circuito da bobina do estabilizador traseiro direito com a bateria positiva.','Chicote do estabilizador traseiro direito em curto; bobina em curto; GCON ECM.','todas as funções inibidas, exceto descida da plataforma'),
ED('H067','MC ENABLE:BAT-','Curto-circuito do circuito de habilitação do controlador do motor com o negativo da bateria.','Chicote de habilitação do controlador do motor em curto; controlador do motor; bobina do contator em curto com o negativo; GCON ECM.','todas as funções inibidas, exceto descida da plataforma'),
ED('H069','MC ENABLE:BAT+','Curto-circuito do circuito de habilitação do controlador do motor com a bateria positiva.','Chicote de habilitação do controlador do motor em curto; controlador do motor; bobina do contator; GCON ECM.','todas as funções inibidas, exceto descida da plataforma'),
ED('H070','MC THROTTLE:BAT-','Curto-circuito do circuito de aceleração do controlador do motor com o negativo da bateria.','Chicote de aceleração do controlador do motor em curto; controlador do motor; GCON ECM.','todas as funções inibidas, exceto descida da plataforma'),
ED('H072','MC THROTTLE:BAT+','Curto-circuito do circuito de aceleração do controlador do motor com a bateria positiva.','Chicote de aceleração do controlador do motor em curto; controlador do motor; GCON ECM.','todas as funções inibidas, exceto descida da plataforma'),
ED('H074','LF RIGGER','Curto-circuito ou circuito aberto do estabilizador dianteiro esquerdo (com a bateria positiva, negativa ou aberto).','Chicote do estabilizador dianteiro esquerdo em curto ou aberto; bobina em curto ou aberta; GCON ECM.','estabilizador dianteiro esquerdo inibido'),
ED('H075','LR RIGGER','Curto-circuito ou circuito aberto do estabilizador traseiro esquerdo.','Chicote do estabilizador traseiro esquerdo em curto ou aberto; bobina em curto ou aberta; GCON ECM.','estabilizador traseiro esquerdo inibido'),
ED('H076','RF RIGGER','Curto-circuito ou circuito aberto do estabilizador dianteiro direito.','Chicote do estabilizador dianteiro direito em curto ou aberto; bobina em curto ou aberta; GCON ECM.','estabilizador dianteiro direito inibido'),
ED('H077','RR RIGGER','Curto-circuito ou circuito aberto do estabilizador traseiro direito.','Chicote do estabilizador traseiro direito em curto ou aberto; bobina em curto ou aberta; GCON ECM.','estabilizador traseiro direito inibido'),
ED('H078','PLAT DOWN1','Curto-circuito ou circuito aberto da descida da plataforma nº 1.','Chicote da descida nº 1 em curto ou aberto; bobina da descida nº 1 em curto ou aberta; GCON ECM.','descida da plataforma inibida'),
ED('H079','HI/LO SPEED','Curto-circuito ou circuito aberto da bobina de velocidade alta/baixa.','Chicote da velocidade alta/baixa em curto ou aberto; bobina em curto ou aberta; GCON ECM.','bobina desabilitada; com aberto ou curto para a bateria positiva a máquina opera em velocidade alta, e com curto para a negativa, em velocidade baixa'),
ED('H080','STEER LEFT','Curto-circuito com o negativo da bateria ou circuito aberto na direção à esquerda.','Chicote da direção à esquerda em curto ou aberto; bobina da direção à esquerda em curto ou aberta; GCON ECM.','direção à esquerda inibida'),
ED('H081','STEER RIGHT','Curto-circuito com o negativo da bateria ou circuito aberto na direção à direita.','Chicote da direção à direita em curto ou aberto; bobina da direção à direita em curto ou aberta; GCON ECM.','direção à direita inibida'),
ED('H102','RELIEF VALVE:BAT+','Curto-circuito do circuito da válvula de alívio com a bateria positiva.','Chicote da válvula de alívio em curto; bobina da válvula de alívio em curto; GCON ECM.','todas as funções inibidas, exceto descida com a plataforma acima do fim de curso'),
ED('H103','RELIEF VALVE:BAT-','Curto-circuito do circuito da válvula de alívio com o negativo da bateria.','Chicote da válvula de alívio em curto; bobina da válvula de alívio em curto; GCON ECM.','todas as funções inibidas, exceto descida com a plataforma acima do fim de curso'),
ED('H104','RELIEF VALVE:OPEN','Circuito aberto da válvula de alívio.','Chicote da válvula de alívio em circuito aberto; bobina da válvula aberta; GCON ECM.','todas as funções inibidas, exceto descida com a plataforma acima do fim de curso'),
ED('H106','DECK EXTEND:BAT-','Curto-circuito da extensão da plataforma com o negativo da bateria.','Chicote do PED em curto; bobina da válvula de extensão do PED em curto; GCON ECM.','todas as funções inibidas'),
ED('H107','DECK EXTEND:OPEN','Circuito aberto da extensão da plataforma.','Chicote do PED em circuito aberto; bobina da válvula de extensão do PED aberta; GCON ECM.','todas as funções inibidas'),
ED('H108','DECK EXTEND:BAT+','Curto-circuito da extensão da plataforma com a bateria positiva.','Chicote do PED em curto; bobina da válvula de extensão do PED em curto; GCON ECM.','todas as funções inibidas'),
ED('H109','DECK RETRACT:BAT-','Curto-circuito da retração da plataforma com o negativo da bateria.','Chicote do PED em curto; bobina da válvula de retração do PED em curto; GCON ECM.','todas as funções inibidas'),
ED('H110','DECK RETRACT:OPEN','Circuito aberto da retração da plataforma.','Chicote do PED em circuito aberto; bobina da válvula de retração do PED aberta; GCON ECM.','todas as funções inibidas'),
ED('H111','DECK RETRACT:BAT+','Curto-circuito da retração da plataforma com a bateria positiva.','Chicote do PED em curto; bobina da válvula de retração do PED em curto; GCON ECM.','todas as funções inibidas'),
ED('H114','DECK ENABLE:BAT+','Curto-circuito do circuito de habilitação da plataforma com a bateria positiva.','Chicote do PED em curto; bobina da válvula de habilitação do PED em curto; GCON ECM.','todas as funções inibidas'),
ED('H115','DECK ENABLE','Curto-circuito do circuito de habilitação da plataforma.','Chicote do PED em curto; GCON ECM.','todas as funções inibidas'),
ED('P001','PWR FAULT SW PWR1:BAT-','Curto-circuito da alimentação chaveada nº 1 com o negativo da bateria.','Chicote da alimentação chaveada nº 1, da chave de limite de descida, da chave de buraco e da chave digital de inclinação em curto; GCON ECM.','todas as funções inibidas'),
ED('P003','PWR FAULT SW PWR1:BAT+','Curto-circuito da alimentação chaveada nº 1 com a bateria positiva.','Chicote da alimentação chaveada nº 1, da chave de limite de descida, da chave de buraco e da chave digital de inclinação em curto; GCON ECM.','todas as funções inibidas'),
ED('P004','DEVICE FAULT HORN:BAT-','Curto-circuito do circuito da buzina automotiva com o negativo da bateria.','Chicote da buzina automotiva em curto; buzina em curto; GCON ECM.','buzina automotiva inibida'),
ED('P005','DEVICE FAULT HORN:OPEN','Circuito aberto da buzina automotiva.','Chicote da buzina automotiva em circuito aberto; buzina aberta; GCON ECM.','buzina automotiva inibida'),
ED('P006','DEVICE FAULT HORN:BAT+','Curto-circuito do circuito da buzina automotiva com a bateria positiva.','Chicote da buzina automotiva em curto; buzina em curto; GCON ECM.','buzina automotiva inibida'),
ED('P007','DEVICE FAULT GCON ALARM:BAT-','Curto-circuito do circuito do alarme do GCON com o negativo da bateria.','Chicote do alarme do GCON em curto; alarme do GCON em curto; GCON ECM.','alarme do GCON inibido'),
ED('P009','DEVICE FAULT GCON ALARM:BAT+','Curto-circuito do circuito do alarme do GCON com a bateria positiva.','Chicote do alarme do GCON em curto; alarme do GCON em curto; GCON ECM.','alarme do GCON inibido'),
ED('P013','PWR FAULT PCON PWRET:BAT-','Curto-circuito do retorno de alimentação do PCON com o negativo da bateria.','Chicote do retorno de alimentação do PCON em curto; GCON ECM.','todas as funções inibidas'),
ED('P015','PWR FAULT PCON PWRET:BAT+','Curto-circuito do retorno de alimentação do PCON com a bateria positiva.','Chicote do retorno de alimentação do PCON em curto; GCON ECM.','todas as funções inibidas'),
ED('P018','PWR FAULT PCON POWER:BAT-','Curto-circuito da alimentação do PCON com o negativo da bateria.','Chicote da alimentação do PCON em curto; GCON ECM.','todas as funções inibidas'),
ED('P019','PWR FAULT PCON POWER:BAT+','Curto-circuito da alimentação do PCON com a bateria positiva.','Chicote da alimentação do PCON em curto; GCON ECM.','todas as funções inibidas'),
ED('P023','PUMP MOTOR VOLTAGE NOT OK','Tensão do motor da bomba fora da faixa.','Tensão da bomba baixa demais ou alta demais; DCON ECM.','todas as funções inibidas'),
ED('P025','PUMP MOTOR CURRENT FEEDBK+','Circuito P- aberto ou em curto entre o controlador de tração traseiro direito e o motor da bomba.','Cabo P- do motor da bomba aberto ou em curto; bomba com defeito; DCON ECM.','todas as funções inibidas'),
ED('P026','MOTOR RIGHT REAR VOLTAGE NOT OK','Circuito U ou W aberto ou em curto entre o controlador e o motor de tração traseiro direito.','Cabo U ou W do motor de tração traseiro direito aberto; motor de tração; DCON ECM.','todas as funções inibidas'),
ED('P028','CONTACTOR STUCK CLOSED','Contator principal travado na posição fechada.','Curto-circuito no chicote do contator principal; contator com defeito; DCON ECM.','todas as funções inibidas'),
ED('P029','CONTACTOR DOES NOT CLOSE','Contator principal travado na posição aberta.','Circuito aberto no chicote do contator principal; contator com defeito; DCON ECM.','todas as funções inibidas'),
ED('P030','COIL FAULT','Curto-circuito da bobina do contator principal com o negativo da bateria, ou circuito aberto.','Circuito aberto ou curto no chicote do contator principal; contator com defeito; DCON ECM.','todas as funções inibidas'),
ED('P037','BATTERY OUT OF RANGE','Tensão da bateria fora da faixa na partida.','Circuitos do sensor de tensão abertos ou em curto; baterias fracas; bateria com defeito; carregador conectado à rede elétrica; DCON ECM.','todas as funções inibidas'),
ED('P039','DEVICE FAULT BRAKE PWR RELAY','Circuito do contato ou da bobina do relé do freio aberto ou em curto.','Circuito aberto ou em curto no chicote do relé do freio; contato do relé preso fechado; relé com defeito; GCON ECM.','todas as funções inibidas'),
ED('P040','COIL FAULT BRAKE PWR OPEN','Circuito do contato ou da bobina do relé do freio aberto ou em curto com o negativo da bateria.','Circuito aberto ou em curto no chicote do relé do freio; relé com defeito; DCON ECM esquerdo ou direito; GCON ECM.','todas as funções inibidas'),
ED('P053','COIL FAULT BRAKE/LC:Bat+','Circuito do freio aberto ou em curto com a bateria positiva.','Carga do driver aberta ou em curto; chicote ou conectores com defeito; DCON ECM.','todas as funções inibidas, exceto descida da plataforma'),
ED('P054','COIL FAULT MC:OPEN','Controlador do motor aberto ou em curto.','Carga do driver aberta ou em curto; conexões ou chicote com defeito; DCON ECM.','todas as funções inibidas, exceto descida da plataforma'),
ED('P056','MOTOR CURRENT FEEDBACK','Circuito do controlador do motor em curto com o negativo da bateria.','Fuga para o chassi das fases U, V ou W; motor de tração; DCON ECM.','todas as funções inibidas, exceto descida da plataforma'),
ED('P057','MOTOR CURRENT OVERLOAD','Circuito do motor de tração em curto.','Curto externo na conexão do motor U, V ou W; ruído no encoder de velocidade; parâmetros do motor fora da faixa; DCON ECM.','todas as funções inibidas, exceto descida da plataforma'),
ED('P059','MOTOR RF PHASE OPEN','Circuito aberto do motor de tração dianteiro direito.','Circuito aberto; conexões ou chicote com defeito.','todas as funções inibidas, exceto descida da plataforma'),
ED('P060','MOTOR LF PHASE OPEN','Circuito aberto do motor de tração dianteiro esquerdo.','Circuito aberto; conexões ou chicote com defeito.','todas as funções inibidas, exceto descida da plataforma'),
ED('P061','COIL FAULT SUPPLY: Bat-','Alimentação da bobina em curto.','Alimentação da bobina em curto.','todas as funções inibidas, exceto descida da plataforma'),
ED('P070','COIL FAULT BRAKE RF:B+','Carga do driver aberta ou em curto no freio dianteiro direito (positivo).','Carga do driver aberta ou em curto; pinos do conector com defeito no controlador ou na bobina do contator; conexões ou chicote com defeito.','todas as funções inibidas, exceto descida da plataforma'),
ED('P071','COIL FAULT BRAKE LF:B+','Carga do driver aberta ou em curto no freio dianteiro esquerdo (positivo).','Carga do driver aberta ou em curto; pinos do conector com defeito no controlador ou na bobina do contator; conexões ou chicote com defeito.','todas as funções inibidas, exceto descida da plataforma'),
ED('P072','COIL FAULT BRAKE RF:B-','Carga do driver aberta ou em curto no freio dianteiro direito (negativo).','Carga do driver aberta ou em curto; pinos do conector com defeito no controlador ou na bobina do contator; conexões ou chicote com defeito.','todas as funções inibidas, exceto descida da plataforma'),
ED('P073','COIL FAULT BRAKE LF:B-','Carga do driver aberta ou em curto no freio dianteiro esquerdo (negativo).','Carga do driver aberta ou em curto; pinos do conector com defeito no controlador ou na bobina do contator; conexões ou chicote com defeito.','todas as funções inibidas, exceto descida da plataforma'),
ED('U001','SWITCHFAULT GCON MAIN FTN EN','Curto-circuito da chave de habilitação da função principal do GCON na partida.','Chave de habilitação da função principal do GCON em curto; GCON ECM.','todas as funções do GCON inibidas'),
ED('U002','SWITCHFAULT GCON PLAT UP','Curto-circuito da chave direcional de subida do GCON na partida.','Chave direcional de subida do GCON em curto; GCON ECM.','todas as funções do GCON inibidas, exceto descida da plataforma'),
ED('U003','SWITCHFAULT GCON PLAT DOWN','Curto-circuito da chave direcional de descida do GCON na partida.','Chave direcional de descida do GCON em curto; GCON ECM.','todas as funções do GCON inibidas, exceto subida da plataforma'),
ED('U004','SWITCHFAULT GCON LCD UP','Curto-circuito da chave de rolagem para cima do display do GCON na partida.','Chave de rolagem para cima do GCON em curto; GCON ECM.','todas as funções do menu do display do GCON inibidas'),
ED('U005','SWITCHFAULT GCON LCD DOWN','Curto-circuito da chave de rolagem para baixo do display do GCON na partida.','Chave de rolagem para baixo do GCON em curto; GCON ECM.','todas as funções do menu do display do GCON inibidas'),
ED('U006','SWITCHFAULT GCON LCD ENTER','Curto-circuito da chave Enter do display do GCON na partida.','Chave Enter do GCON em curto; GCON ECM.','todas as funções do menu do display do GCON inibidas'),
ED('U007','SWITCHFAULT GCON LCD ESCAPE','Curto-circuito da chave Escape do display do GCON na partida.','Chave Escape do GCON em curto; GCON ECM.','todas as funções do menu do display do GCON inibidas'),
ED('U014','SWITCHFAULT PCON DRIVE EN','Curto-circuito da chave de habilitação de tração do PCON na partida.','Chave de habilitação de tração do PCON em curto; GCON ECM.','todas as funções de tração e direção do PCON inibidas'),
ED('U015','SWITCHFAULT PCON STEER LEFT','Curto-circuito da chave de direção à esquerda do PCON na partida.','Chave de direção à esquerda do PCON em curto; GCON ECM.','todas as funções de tração e direção do PCON inibidas'),
ED('U016','SWITCHFAULT PCON STEER RIGHT','Curto-circuito da chave de direção à direita do PCON na partida.','Chave de direção à direita do PCON em curto; GCON ECM.','todas as funções de tração e direção do PCON inibidas'),
ED('U017','SWITCHFAULT PCON HORN','Curto-circuito da chave da buzina do PCON na partida.','Chave da buzina do PCON em curto; GCON ECM.','buzina do PCON inibida'),
ED('U018','SWITCHFAULT PCON LO DRIV SPD','Curto-circuito da chave de velocidade baixa de tração do PCON na partida.','Chave de velocidade baixa de tração do PCON em curto; GCON ECM.','máquina limitada a velocidade baixa de tração'),
ED('U019','SWITCHFAULT PCON LO LIFT SPD','Curto-circuito da chave de velocidade baixa de elevação do PCON na partida.','Chave de velocidade baixa de elevação do PCON em curto; GCON ECM.','subida e descida do PCON inibidas'),
ED('U020','SWITCHFAULT PCON HI LIFT SPD','Curto-circuito da chave de velocidade alta de elevação do PCON na partida.','Chave de velocidade alta de elevação do PCON em curto; GCON ECM.','subida e descida do PCON inibidas'),
ED('U021','SWITCHFAULT PCON UP','Curto-circuito da chave direcional de subida do PCON na partida.','Chave direcional de subida do PCON em curto; GCON ECM.','subida do PCON inibida'),
ED('U022','SWITCHFAULT PCON DOWN','Curto-circuito da chave direcional de descida do PCON na partida.','Chave direcional de descida do PCON em curto; GCON ECM.','descida do PCON inibida'),
ED('U023','SWITCHFAULT PCON O/R ENABLE','Curto-circuito da chave de habilitação dos estabilizadores do PCON na partida.','Chave de habilitação dos estabilizadores do PCON em curto; GCON ECM.','todas as funções dos estabilizadores inibidas'),
ED('U033','JSTICKFAULT OUT OF CAL RANGE','Sinal do joystick do PCON fora da faixa de calibração aceitável na partida.','Joystick não está em neutro na partida; joystick do PCON; GCON ECM.','todas as funções de tração e direção do PCON inibidas'),
ED('U034','JSTICKFAULT OUT OF RANGE:HI','Curto-circuito do sinal de tração do joystick com a bateria positiva na partida.','Circuito do sinal de tração do joystick em curto; joystick do PCON; GCON ECM.','tração e direção do PCON inibidas'),
ED('U035','JSTICKFAULT OUT OF RANGE:LO','Curto-circuito do sinal de tração do joystick com a bateria negativa na partida.','Circuito do sinal de tração do joystick em curto; joystick do PCON; GCON ECM.','tração e direção do PCON inibidas'),
ED('U036','SWITCHFAULT GCON + PCON:ON','Ligação errada ou curto na chave de ligação do GCON.','Chave de ligação do GCON; GCON ECM.','todas as funções inibidas'),
ED('U037','SWITCHFAULT FOOTSW PRESSED','Pedal pressionado na partida.','Curto-circuito no chicote do pedal; pedal; GCON ECM.','todas as funções inibidas'),
ED('U038','SWITCHFAULT FOOTSWITCH:BAT+','Ligação errada ou curto do pedal com a bateria positiva.','Curto-circuito no chicote do pedal; pedal; GCON ECM.','todas as funções inibidas'),
ED('U039','SWITCHFAULT FOOTSW:OPEN/BAT-','Ligação errada, circuito aberto ou curto do pedal com o negativo da bateria.','Curto-circuito no chicote do pedal; pedal; GCON ECM.','todas as funções inibidas'),
ED('U040','SWITCHFAULT FOOTSW:TIMEOUT','Chave de plataforma do PCON pressionada na partida.','Curto-circuito no chicote do pedal; pedal; GCON ECM.','todas as funções inibidas'),
ED('U041','SWITCHFAULT GCON DECK ENABLE','Chave de habilitação da plataforma do GCON presa fechada ou pressionada na partida.','Chave de habilitação do GCON presa fechada ou pressionada na partida; GCON ECM.','todas as funções inibidas'),
ED('U042','SWITCHFAULT PCON DRIVE MODE','Chave de modo de tração do PCON presa fechada ou pressionada na partida.','Chave de modo de tração presa fechada ou pressionada na partida; PCON ECM.','funções de tração inibidas'),
ED('U043','SWITCHFAULT PCON OR MODE','Chave de modo dos estabilizadores do PCON presa fechada ou pressionada na partida.','Chave de modo dos estabilizadores presa fechada ou pressionada na partida; PCON ECM.','extensão e retração dos estabilizadores inibidas'),
ED('U045','SWITCHFAULT PCON FUNCTION EN','Chave de habilitação de função do PCON presa fechada ou pressionada na partida.','Chave de habilitação de função presa fechada ou pressionada na partida; PCON ECM.','todas as funções de tração e direção inibidas'),
ED('U046','SWITCHFAULT PCON LIFT MODE','Chave de modo de elevação do PCON presa fechada ou pressionada na partida.','Chave de modo de elevação presa fechada ou pressionada na partida; PCON ECM.','todas as funções, exceto subida e descida da plataforma'),
ED('F001','SWITCHFAULT UP LIMIT1:BAT+','Curto-circuito da chave limite de subida nº 1 na partida.','Circuito da chave limite de subida em curto; chave em curto; GCON ECM.','subida da plataforma inibida'),
ED('F003','SWITCHFAULT DOWN LIMIT1:BAT+','Curto-circuito da chave limite de descida nº 1 na partida.','Circuito da chave limite de descida em curto; chave em curto; GCON ECM.','todas as funções inibidas, exceto descida da plataforma'),
ED('F005','SWITCHFAULT POTHOLE:BAT+','Curto-circuito da chave de buraco nº 1 na partida.','Circuito da chave de buraco em curto; chave em curto; GCON ECM.','todas as funções inibidas, exceto descida, enquanto elevada; recolhida, todas as funções são restabelecidas'),
ED('F007','SWITCHFAULT CHASSISTILT:BAT+','Curto-circuito da chave digital de inclinação do chassi na partida.','Circuito da chave de inclinação do chassi em curto; chave em curto; GCON ECM.','todas as funções inibidas, exceto descida, enquanto elevada; recolhida, todas as funções são restabelecidas'),
ED('F008','SENSORFAULT OVLD XDUCER:BAT+','Curto-circuito do transdutor de sobrecarga da plataforma com a bateria positiva.','Curto-circuito no circuito do transdutor; transdutor de pressão com defeito; GCON ECM.','todas as funções inibidas'),
ED('F009','SENSORFAULT OVLD XDUCER:BAT-','Curto-circuito do transdutor de sobrecarga da plataforma com o negativo da bateria.','Curto-circuito no circuito do transdutor; transdutor de pressão com defeito; GCON ECM.','todas as funções inibidas'),
ED('F010','SENSORFAULT PLAT HEIGHT:BAT+','Curto-circuito do sensor de altura da plataforma com a bateria positiva.','Curto-circuito no circuito de altura da plataforma; sensor de altura com defeito; GCON ECM.','todas as funções inibidas, exceto descida, enquanto elevada; recolhida, todas as funções são restabelecidas'),
ED('F011','SENSORFAULT PLAT HEIGHT:BAT-','Curto-circuito do sensor de altura da plataforma com o negativo da bateria.','Curto-circuito no circuito de altura da plataforma; sensor de altura com defeito; GCON ECM.','todas as funções inibidas, exceto descida, enquanto elevada; recolhida, todas as funções são restabelecidas'),
ED('F012','SENSORFAULT LEVEL PITCH:BAT+','Curto-circuito do sensor de nível de inclinação (pitch) com a bateria positiva.','Curto-circuito no circuito do sensor de nível de inclinação; sensor de nível com defeito; GCON ECM.','todas as funções inibidas'),
ED('F013','SENSORFAULT LEVEL PITCH:BAT-','Curto-circuito do sensor de nível de inclinação (pitch) com o negativo da bateria.','Curto-circuito no circuito do sensor de nível de inclinação; sensor de nível com defeito; GCON ECM.','todas as funções inibidas'),
ED('F014','SENSORFAULT LEVEL ROLL:BAT+','Curto-circuito do sensor de nível de rolagem (roll) com a bateria positiva.','Curto-circuito no circuito do sensor de nível de rolagem; sensor de nível com defeito; GCON ECM.','todas as funções inibidas'),
ED('F015','SENSORFAULT LEVEL ROLL:BAT-','Curto-circuito do sensor de nível de rolagem (roll) com o negativo da bateria.','Curto-circuito no circuito do sensor de nível de rolagem; sensor de nível com defeito; GCON ECM.','todas as funções inibidas'),
ED('F016','SENSORFAULT LF RIGGER:BAT+','Curto-circuito do sensor do estabilizador dianteiro esquerdo com a bateria positiva.','Curto-circuito no circuito do sensor do estabilizador; transdutor de pressão com defeito; GCON ECM.','estabilizador dianteiro esquerdo inibido se a extensão estiver ativada; ele ainda pode ser recolhido'),
ED('F017','SENSORFAULT LF RIGGER:BAT-','Curto-circuito do sensor do estabilizador dianteiro esquerdo com o negativo da bateria.','Curto-circuito no circuito do sensor do estabilizador; transdutor de pressão com defeito; GCON ECM.','estabilizador dianteiro esquerdo inibido se a extensão estiver ativada; ele ainda pode ser recolhido'),
ED('F018','SENSORFAULT RF RIGGER:BAT+','Curto-circuito do sensor do estabilizador dianteiro direito com a bateria positiva.','Curto-circuito no circuito do sensor do estabilizador; transdutor de pressão com defeito; GCON ECM.','estabilizador dianteiro direito inibido se a extensão estiver ativada; ele ainda pode ser recolhido'),
ED('F019','SENSORFAULT RF RIGGER:BAT-','Curto-circuito do sensor do estabilizador dianteiro direito com o negativo da bateria.','Curto-circuito no circuito do sensor do estabilizador; transdutor de pressão com defeito; GCON ECM.','estabilizador dianteiro direito inibido se a extensão estiver ativada; ele ainda pode ser recolhido'),
ED('F020','SENSORFAULT LR RIGGER:BAT+','Curto-circuito do sensor do estabilizador traseiro esquerdo com a bateria positiva.','Curto-circuito no circuito do sensor do estabilizador; transdutor de pressão com defeito; GCON ECM.','estabilizador traseiro esquerdo inibido se a extensão estiver ativada; ele ainda pode ser recolhido'),
ED('F021','SENSORFAULT LR RIGGER:BAT-','Curto-circuito do sensor do estabilizador traseiro esquerdo com o negativo da bateria.','Curto-circuito no circuito do sensor do estabilizador; transdutor de pressão com defeito; GCON ECM.','estabilizador traseiro esquerdo inibido se a extensão estiver ativada; ele ainda pode ser recolhido'),
ED('F022','SENSORFAULT RR RIGGER:BAT+','Curto-circuito do sensor do estabilizador traseiro direito com a bateria positiva.','Curto-circuito no circuito do sensor do estabilizador; transdutor de pressão com defeito; GCON ECM.','estabilizador traseiro direito inibido se a extensão estiver ativada; ele ainda pode ser recolhido'),
ED('F023','SENSORFAULT RR RIGGER:BAT-','Curto-circuito do sensor do estabilizador traseiro direito com o negativo da bateria.','Curto-circuito no circuito do sensor do estabilizador; transdutor de pressão com defeito; GCON ECM.','estabilizador traseiro direito inibido se a extensão estiver ativada; ele ainda pode ser recolhido'),
ED('F034','SENSORFAULT OVLD:PLAT HEIGHT','Sensor de altura não calibrado corretamente.','Configurações do sensor de altura não calibradas para altura recolhida e altura máxima; GCON ou PCON ECM.','todas as funções inibidas'),
ED('F035','SENSORFAULT OVLD RANGE:LOW','Ajuste do sensor de altura menor que a altura recolhida calibrada.','Sensor de altura não calibrado para altura recolhida; GCON ou PCON ECM.','todas as funções inibidas'),
ED('F036','SENSORFAULT OVLD RANGE:HI','Ajuste do sensor de altura maior que a altura máxima calibrada.','Sensor de altura não calibrado para altura máxima; GCON ou PCON ECM.','todas as funções inibidas'),
ED('F072','SENSORFAULT FUNCTION CUT B+','Falha de B+ no sensor de corte de funções.','Chave limite de extensão da plataforma com defeito; chave de proximidade do portão com defeito; GCON ECM.','todas as funções inibidas'),
ED('F073','SENSORFAULT DECK SENSOR B+','Falha de B+ no sensor da plataforma.','Curto-circuito no circuito de entrada do sensor da plataforma; GCON ECM.','todas as funções inibidas'),
ED('F081','DCON ECM THERM PROTECTION','Proteção térmica do DCON ativada.','Controlador em ambiente extremo; carga excessiva no equipamento; montagem inadequada do controlador impedindo a refrigeração; controlador com desempenho limitado nesta temperatura.','todas as funções inibidas, exceto descida da plataforma'),
ED('F082','MOTOR RF ENCODER FAULT','Parâmetro de passos do encoder não corresponde ao encoder real (motor dianteiro direito).','Verifique em AC Motor Setup > Quadrature Encoder > Encoder Steps; encoder do motor com defeito; crimpagem ruim ou chicote com defeito; impedância alta na alimentação de +5 V.','todas as funções inibidas, exceto descida da plataforma'),
ED('F083','MOTOR LF ENCODER FAULT','Parâmetro de passos do encoder não corresponde ao encoder real (motor dianteiro esquerdo).','Verifique em AC Motor Setup > Quadrature Encoder > Encoder Steps; encoder do motor com defeito; crimpagem ruim ou chicote com defeito; impedância alta na alimentação de +5 V.','todas as funções inibidas, exceto descida da plataforma'),
ED('F084','MOTOR RF STALL/ENCODER','Motor dianteiro direito travado ou falha no encoder.','Motor travado; encoder do motor com defeito; crimpagem ruim ou chicote com defeito; problemas na alimentação do encoder.','todas as funções de tração e direção inibidas'),
ED('F085','MOTOR LF STALL/ENCODER','Motor dianteiro esquerdo travado ou falha no encoder.','Motor travado; encoder do motor com defeito; crimpagem ruim ou chicote com defeito; problemas na alimentação do encoder.','todas as funções de tração e direção inibidas'),
ED('F086','RH BRAKE FAIL SET','Movimento detectado depois que o freio eletromagnético foi acionado (lado direito).','Freio eletromagnético não mantém o motor parado.','todas as funções inibidas, exceto descida da plataforma'),
ED('F087','MOTOR LIMIT RUN','Estratégia de operação limitada (LOS) ativada.','Encoder do motor com defeito; crimpagem ruim ou chicote com defeito; veículo travado.','todas as funções de tração e direção inibidas'),
ED('F088','LH BRAKE FAIL SET','Movimento detectado depois que o freio eletromagnético foi acionado (lado esquerdo).','Freio eletromagnético não mantém o motor parado.','todas as funções inibidas, exceto descida da plataforma'),
ED('F129','TILT SENSOR FAULT','Divergência de dois acelerômetros dentro do sensor de inclinação UTS.','UTS com defeito.','todas as funções inibidas'),
ED('C001','GCON ECM FAULT TYPE 1','Erro de verificação CRC do GCON ECM.','Arquivo de software incorreto; falha interna do GCON ECM.','todas as funções inibidas'),
ED('C004','GCON ECM FAULT TYPE 4','Erro na chave geral (master) do GCON ECM.','Curto-circuito no circuito da chave geral; GCON ECM.','todas as funções inibidas'),
ED('C005','GCOM ECM FAULT TYPE 5','Erro na chave de segurança do GCON ECM.','Curto-circuito no circuito da chave de segurança; GCON ECM.','todas as funções inibidas'),
ED('C006','GCON ECM FAULT TYPE 6','Erro de redundância de entrada do GCON ECM.','Falha no circuito de condicionamento de entrada; GCON ECM.','todas as funções inibidas'),
ED('C007','GCON ECM FAULT TYPE 7','Erro de comunicação entre processadores do GCON ECM.','Dispositivo programado incorretamente; erro ao carregar software no dispositivo; GCON ECM.','todas as funções inibidas'),
ED('C009','GCON ECM FAULT TYPE 9','Falha tipo 9 do GCON ECM.','Entre em contato com o suporte Genie.','todas as funções inibidas'),
ED('C010','SECONDARY NOT PROGRAMMED','Processador secundário do GCON não programado.','Dispositivo programado incorretamente; erro ao carregar software no dispositivo; GCON ECM.','todas as funções inibidas'),
ED('C021','PCON NOT DETECTED','PCON não detectado.','PCON desconectado; falha de comunicação CAN; GCON ou PCON ECM.','todas as funções inibidas'),
ED('C023','MACHINE MODEL FAULT','Modelo detectado diferente do modelo programado.','Modelo da máquina programado incorretamente; GCON ou PCON ECM.','todas as funções inibidas'),
ED('C025','SYSTEMFAULT PLAT OVLD:NOCAL','Sistema de sobrecarga da plataforma não calibrado.','Sistema de sobrecarga da plataforma não calibrado; GCON ou PCON ECM.','todas as funções inibidas'),
ED('C028','SERVICE OVERRIDE MODE ON','Máquina em modo de override de serviço.','Máquina programada para uso em modo de override de serviço.','todas as funções inibidas, exceto descida e subida; a plataforma só pode ser elevada uma vez, até o tempo máximo de XX segundos (depende do modelo)'),
ED('C029','SYSTEMFAULT O/R SENSOR:NOCAL','Estabilizadores não calibrados.','Estabilizadores não calibrados; GCON ECM.','todas as funções operam, mas não sobe acima do limite de descida'),
ED('C053','PCON-GCOM SOFTWARE MISMATCH','As revisões de software não coincidem entre o PCON e o GCON.','Curto-circuito no circuito da chave de segurança; GCON ECM.','todas as funções inibidas'),
ED('C055','DCON ECM Fault Type 01','Falha de hardware do controlador de tração.','DCON ECM.','desempenho reduzido ou todas as funções inibidas'),
ED('C056','DCON ECM Fault Type 02','Falha na inicialização do controlador de tração na partida.','Entrada de tração ativa na partida; joystick com defeito; software incorreto (D14); DCON ECM.','desempenho reduzido ou todas as funções inibidas'),
ED('C058','DCON ECM Fault Type 04','Tensão do controlador de tração fora da faixa.','Carregador de bateria conectado à rede elétrica; baterias fracas; DCON ECM.','todas as funções inibidas'),
ED('C059','DCON ECM Fault Type 05','Falha de carga do capacitor do controlador de tração.','Aberto em B+ ou B- para o controlador de tração; DCON ECM.','todas as funções inibidas'),
ED('C061','DCON ECM Fault Type 07','Circuito aberto da chave ou da alimentação do controlador de tração.','Chicote do controlador aberto; circuito aberto para B+ e/ou B-; relé da chave de alimentação não fechado; DCON ou GCON ECM.','todas as funções inibidas'),
ED('C063','DCON ECM Fault Type 09','Erro de comunicação CAN entre o GCON e o controlador do motor.','Chicote do controlador do motor aberto; DCON ou GCON ECM.','todas as funções inibidas'),
ED('C064','DCON ECM Fault Type 10','Erro de saída do sensor térmico do controlador do motor.','DCON ECM.','todas as funções inibidas'),
ED('C079','MOTOR SPEED MONITOR','Velocidade do motor acima do limite definido.','Velocidade do motor excede o limite do parâmetro Max Speed Supervision; parâmetros de Max Speed Supervision mal ajustados.','todas as funções inibidas, exceto descida da plataforma'),
ED('C080','MOTOR TRAVEL MONITOR','Máquina parada, mas a frequência ou a fase do motor excede o limite do parâmetro Travel Control Supervision.','Parâmetros de Travel Control Supervision mal ajustados.','todas as funções inibidas, exceto descida da plataforma'),
ED('C081','MOTOR INTERLOCK FAULT','Durante uma frenagem por intertravamento, a velocidade do motor excedeu o limite do parâmetro Interlock Braking Supervision.','Parâmetros de Interlock Braking Supervision mal ajustados.','todas as funções inibidas, exceto descida da plataforma'),
ED('C082','SYSTEMFAULT OHL:NoCal','Limite de altura externa (outdoor) não calibrado.','Altura externa (OHL) não calibrada.','todas as funções inibidas, exceto descida da plataforma'),
ED('C083','DCON ECM SETUP INVALID','Parâmetro não modificado com sucesso pelo GCON.','Parâmetro não modificado com sucesso pelo GCON.','todas as funções de tração e direção inibidas'),
];
const EDRIVE_PART_MAP={'Y8':'H001 H002 H003','Y7':'H009 H078','Y6':'H013 H014 H015','Y5':'H019 H020 H021','Y3':'H027 H081','Y4':'H030 H080','Y1':'H033 H079','BRK_MAN':'H043 H045 P039 P040 P053','Y40':'H049 H050 H051','Y39':'H052 H053 H054','Y35':'H057 H074','Y33':'H060 H075','Y36':'H063 H076','Y34':'H066 H077','U6':'H067 H069 H070 H072 P028 P029 P030 P054 C055 C056 C058 C059 C061 C063 C064 C079 C080 C081 C083 F081','RELIEF':'H102 H103 H104','PED_VALVE':'H106 H107 H108 H109 H110 H111 H114 H115','PED_LS':'F072 F073','BRK_R':'F086 P070 P072','BRK_L':'F088 P071 P073','DRV_L':'F083 F085 F087 P056 P057 P060','DRV_R':'F082 F084 P026 P059','M5':'P023 P025','B5':'P037','H5':'P004 P005 P006 P007 P009','CB2':'P001 P003','U5':'P061 C001 C004 C005 C006 C007 C009 C010 C023 C025 C028','U3':'P013 P015 P018 P019 C021 C053 U014 U015 U016 U017 U018 U019 U020 U021 U022 U023 U037 U038 U039 U040 U042 U043 U045 U046','JC1':'U033 U034 U035','GRD_BOX':'U001 U002 U003 U004 U005 U006 U007 U041','KS1':'U036','S8':'F012 F013 F014 F015 F129','S7':'F007','LS6':'F003','LS5A':'F001 C082','LS7':'F005','LIFT_CYL':'F008 F009 F010 F011 F034 F035 F036','PT1':'F016 F017','PT2':'F018 F019','PT3':'F022 F023','PT4':'F020 F021','U42':'C029'};
EDRIVE.forEach(f=>{for(const [part,codes] of Object.entries(EDRIVE_PART_MAP)) if(codes.split(' ').includes(f[0])) f[4]=part;});
EDRIVE.forEach(f=>FB[f[0]]=f);
/* coluna "modelo" do manual de reparos 1272217PBGT: nem todo código vale para todo modelo */
const SO_3232='H049 H050 H051 H052 H053 H054 H057 H060 H063 H066 H074 H075 H076 H077 F001 F012 F013 F014 F015 F016 F017 F018 F019 F020 F021 F022 F023 U023 U043 C029'.split(' ');
/* GS-1330m, GS-4047 e GS-2646AV, que não estão no simulador */
const OUTROS='H043 H045 H102 H103 H104 H106 H107 H108 H109 H110 H111 H114 H115 P023 P025 P026 P028 P029 P030 P037 P039 P040 F072 F073'.split(' ');
const edrive=()=>EDRIVE.filter(f=>!OUTROS.includes(f[0])&&(S.model==='3232'?f[0]!=='U040':!SO_3232.includes(f[0])));
function buildFaults(){
  const base=FAULTS.filter(f=>!(S.model==='3232'&&f[0]==='54'));
  const item=f=>`<div class="fl-item" role="listitem" data-c="${f[0]}"><button class="fl-h" aria-pressed="false" aria-expanded="false" aria-controls="fd-${f[0]}"><span class="cd">${f[0]}</span><span>${f[1]}</span></button><div class="dt" id="fd-${f[0]}" role="region" aria-label="Detalhes do código ${f[0]}"><b>Causa provável:</b> ${f[2]}<br><b>Solução:</b> ${f[3]}<br>${f[4]?`<button class="chip" data-go="${f[4]}" style="margin-top:8px">Ver peça: ${REG[f[4]].code}</button>`:''}${Diag.extra(f[0])}</div></div>`;
  $('#faults').innerHTML=base.map(item).join('')+(S.model==='3232'?`<h4>Estabilizadores: padrões do teclado</h4><p class="note">Nestes casos o código aparece como lâmpadas piscando no teclado (U36). Ligue a chave em Plataforma para ver.</p>`+FOUT.map(item).join(''):'')+(EDRIVE_MODEL.includes(S.model)?`<h4>E-Drive: códigos do manual</h4><p class="note">Códigos padrão do controlador E-Drive. Toque num código para destacar a peça no modelo 3D.</p>`+edrive().map(item).join(''):'');
  $$('.fl-item > .fl-h').forEach(b=>b.onclick=()=>setFault(b.parentNode.dataset.c));
  $$('.fl-item [data-go]').forEach(b=>b.onclick=()=>select(b.dataset.go,true));
  $$('.fl-item [data-diag]').forEach(b=>b.onclick=()=>Diag.start(b.dataset.diag))}


/* ===== 09 · INFO · seleção, painel da peça, lista e falhas ===== */
function select(id,focus){
  if(!REG[id])return;
  if(Quiz.waiting){Quiz.answer(id);return}
  if(S.sel&&REG[S.sel]){REG[S.sel].node.classList.remove('sel');(REG[S.sel].lines||[]).forEach(l=>LN[l]&&LN[l].g.classList.remove('hl'))}
  S.sel=id;const r=REG[id];r.node.classList.add('sel');r.lines.forEach(l=>LN[l]&&LN[l].g.classList.add('hl'));
  if(focus)focusOn(r.pos,Math.max(tgt.zoom,2.2*bz()));
  if(typeof Panels!=='undefined'&&!Panels.is('side'))Panels.set('side',true,true);
  tab('info');renderInfo();A11y.say(r.code+', '+r.name);
  $$('#plist button').forEach(b=>b.classList.toggle('cur',b.dataset.id===id))}
function renderInfo(){
  const id=S.sel,p=$('#p-info');
  if(!id){p.innerHTML=`<h2>Toque numa peça</h2><p>Clique em qualquer componente do modelo 3D, num rótulo ou na aba Lista para ver função, especificações e ligações.</p><p>Arraste para girar, Shift + arraste (ou botão direito) para mover, roda do mouse ou pinça para aproximar.</p><h4>Dicas</h4><p>Ligue a chave em Plataforma, escolha Elevação e segure ▲. O óleo laranja sai da bomba, passa pela válvula Y8 do distribuidor e chega ao cilindro. Use Camada: Hidráulico ou Elétrico para isolar cada sistema.</p>`;return}
  const r=REG[id],tl={hyd:'Hidráulica',ele:'Elétrica',mec:'Estrutura'}[r.layer];
  const rel=[...new Set(r.lines.flatMap(l=>LN[l]?LN[l].comps:[]).filter(c=>c!==id&&REG[c]))];
  p.innerHTML=`<span class="tag ${r.layer}">${tl}</span><span class="tag">${r.code}</span><h2>${r.name}</h2><p>${r.desc}</p>
   <div class="live" id="liveBox"></div>
   ${r.specs&&r.specs.length?`<h4>Especificações do manual</h4><table class="sp">${r.specs.map(s=>`<tr><td>${s[0]}</td><td>${s[1]}</td></tr>`).join('')}</table>`:''}
   ${rel.length?`<h4>Ligada a</h4><div class="links">${rel.map(c=>`<button data-go="${c}">${REG[c].code} · ${REG[c].name.split(' (')[0]}</button>`).join('')}</div>`:''}
   ${Schem.infoSection(id)}
   ${r.src?`<p class="src">${r.src}</p>`:''}`;
  $$('#p-info [data-go]').forEach(b=>b.onclick=()=>select(b.dataset.go,true));Schem.hydrate(id);liveInfo()}
const OUTMAP={Y8:'Y8',Y7:'Y7',Y9:'Y9',Y6:'Y6',Y5:'Y5',Y3:'Y3',Y4:'Y4',Y1:'Y1'};
function liveInfo(){const b=$('#liveBox');if(!b||!S.sel)return;const id=S.sel;let t='';
  if(OUTMAP[id])t=S.out[id]?'<b style="color:var(--pos)">ENERGIZADA</b> agora':'Desenergizada';
  else if(id==='M5'||id==='PUMP')t=S.pump?'<b style="color:var(--hyd)">EM FUNCIONAMENTO</b> agora':'Parado';
  else if(id==='MANIFOLD')t=S.pump?`Recebendo óleo da bomba, pressão ilustrativa <b>${S.P.toFixed(0)} bar</b>`:'Sem fluxo de pressão';
  else if(id==='B5')t=`Tensão <b>${S.V.toFixed(1)} V</b>`+(S.fault==='68'?' (baixa)':'');
  else if(id==='H5')t=S.out.H5?'<b style="color:var(--pos)">SOANDO</b>':'Silencioso';
  else if(id==='P1')t=S.estop?'<b style="color:var(--bad)">PRESSIONADO</b>, comando cortado':'Liberado';
  else if(id==='KS1')t={off:'Desligada',ground:'Controles de solo',platform:'Controles da plataforma'}[S.key];
  else if(id==='BRK_L'||id==='BRK_R')t=S.out.Y6||S.out.Y5?'<b style="color:var(--hyd)">LIBERADO</b> pela pressão':'Aplicado (mola)';
  else if(id==='LIFT_CYL'||id==='UP_CYL')t=`Elevação <b>${(S.u*100).toFixed(0)}%</b>`;
  else if(id==='S7')t=S.tilt?'<b style="color:var(--bad)">Chassi desnivelado</b>, código LL':'Nivelado';
  else if(id==='STEER_CYL')t=`Ângulo das rodas <b>${(S.steer).toFixed(0)}°</b>`;
  else if(id==='U5')t=powered()?'Energizado, em funcionamento':'Sem alimentação';
  else t=powered()?'Circuito de comando energizado':'Circuito de comando desligado';
  if(S.fault&&FB[S.fault][4]===id)t+=` · <b style="color:var(--bad)">Falha ${S.fault} simulada</b>`;
  if(b._h!==t){b._h=t;b.innerHTML=t}}
/* lista de peças */
function buildList(q=''){
  q=q.toLowerCase();const G={hyd:[],ele:[],mec:[]};
  Object.values(REG).forEach(r=>{if(!inModel(r))return;if(q&&!(r.name+' '+r.code+' '+r.desc).toLowerCase().includes(q))return;(G[r.layer]||G.mec).push(r)});
  $('#plist').innerHTML=[['hyd','Hidráulica'],['ele','Elétrica'],['mec','Estrutura']].map(([k,t])=>G[k].length?`<h4>${t}</h4>`+G[k].map(r=>`<button data-id="${r.id}"><span class="cd">${r.code}</span><span>${r.name}</span></button>`).join(''):'').join('')||'<p class="note">Nada encontrado.</p>';
  $$('#plist button').forEach(b=>b.onclick=()=>select(b.dataset.id,true))}
$('#srch').oninput=e=>buildList(e.target.value);
/* falhas */
$('#clrFault').onclick=()=>setFault(null);
function setFault(c){
  if(c)Quiz.stop();
  Diag.stop();
  const partOf=k=>(FB[k]&&FB[k][4]&&REG[FB[k][4]])||null;
  const prev=partOf(S.fault);if(prev)prev.node.classList.remove('flt');
  S.fault=(c===S.fault)?null:c;S.tilt=S.fault==='LL';
  const cur=partOf(S.fault);if(cur)cur.node.classList.add('flt');
  $$('.fl-item').forEach(i=>{const on=i.dataset.c===S.fault;i.dataset.on=on;const h=i.firstElementChild;h.setAttribute('aria-pressed',on);h.setAttribute('aria-expanded',on)});
  A11y.say(S.fault?'Falha '+S.fault+' simulada: '+FB[S.fault][1]:'Falha limpa');
  if(cur)focusOn(cur.pos,2.2*bz());
  liveInfo()}
/* ===== MÓDULO · Schem: esquemas do manual (por faixa de série), pontos clicáveis e miniaturas com destaque ===== */
const Schem=(()=>{
  const PGN=k=>'6-'+k.slice(1);
  const SCHEMS=[
   {kd:'Hidráulico',t:'Esquema hidráulico',pg:{46:['h90'],32:['h90']},lbl:{46:'GS4605-75438 a GS4606-79027'},rng:{46:[[5,75438],[6,79027]]}},
   {kd:'Hidráulico',t:'Esquema hidráulico',pg:{46:['h91']},lbl:{46:'GS4606-79028 a GS4607-84839'},rng:{46:[[6,79028],[7,84839]]}},
   {kd:'Hidráulico',t:'Esquema hidráulico',pg:{46:['h92'],32:['h92']},lbl:{46:'após GS4607-84839 e a partir de GS4609C-101',32:'após GS3207-84866 e a partir de GS3208C-101'},rng:{46:[[7,84840],null],32:[[7,84867],null]}},
   {kd:'Hidráulico',t:'Hidráulico dos estabilizadores',pg:{32:['h93']},lbl:{32:'a partir de GS3207-84867 e de GS3208C-101'},rng:{32:[[7,84867],null]}},
   {kd:'Elétrico ANSI, CSA e Austrália',t:'Esquema elétrico ANSI',pg:{46:['a26','a27','a28']},lbl:{46:'GS4605-75438 a GS4606-78915'},rng:{46:[[5,75438],[6,78915]]}},
   {kd:'Elétrico ANSI, CSA e Austrália',t:'Esquema elétrico ANSI',pg:{46:['a30','a31','a32']},lbl:{46:'GS4606-78916 a GS4607-82535'},rng:{46:[[6,78916],[7,82535]]}},
   {kd:'Elétrico ANSI, CSA e Austrália',t:'Esquema elétrico ANSI',pg:{46:['a34','a35','a36']},lbl:{46:'GS4607-82536 a GS4607-84839'},rng:{46:[[7,82536],[7,84839]]}},
   {kd:'Elétrico ANSI, CSA e Austrália',t:'Esquema elétrico ANSI',pg:{46:['a38','a39','a41'],32:['a38','a39','a40','a41']},lbl:{46:'após GS4607-84839 e a partir de GS4609C-101',32:'após GS3207-84866 e a partir de GS3208C-101'},rng:{46:[[7,84840],null],32:[[7,84867],null]}},
   {kd:'Elétrico CE',t:'Esquema elétrico CE',pg:{46:['c66','c67','c68']},lbl:{46:'GS4605-75438 a GS4605-76734'},rng:{46:[[5,75438],[5,76734]]}},
   {kd:'Elétrico CE',t:'Esquema elétrico CE',pg:{46:['c70','c71','c72']},lbl:{46:'GS4605-76735 a GS4606-78915'},rng:{46:[[5,76735],[6,78915]]}},
   {kd:'Elétrico CE',t:'Esquema elétrico CE',pg:{46:['c74','c75','c76']},lbl:{46:'GS4606-78916 a GS4607-82535'},rng:{46:[[6,78916],[7,82535]]}},
   {kd:'Elétrico CE',t:'Esquema elétrico CE',pg:{46:['c78','c79','c80']},lbl:{46:'GS4607-82536 a GS4607-84839'},rng:{46:[[7,82536],[7,84839]]}},
   {kd:'Elétrico CE',t:'Esquema elétrico CE',pg:{46:['c82','c83','c85'],32:['c82','c83','c84','c85']},lbl:{46:'após GS4607-84839 e a partir de GS4609C-101',32:'após GS3207-84866 e a partir de GS3208C-101'},rng:{46:[[7,84840],null],32:[[7,84867],null]}},
   {kd:'Chicotes',t:'Chicote dos controles de solo e sensores de nível',pg:{46:['w6'],32:['w6']},lbl:{46:'todas as séries',32:'todas as séries'},rng:{46:[[0,0],null],32:[[0,0],null]}},
   {kd:'Chicotes',t:'Caixa de controle da plataforma e teclado dos estabilizadores',pg:{46:['w7'],32:['w7']},lbl:{46:'todas as séries',32:'todas as séries'},rng:{46:[[0,0],null],32:[[0,0],null]}}];
  SCHEMS[0].rng[32]=null;delete SCHEMS[0].rng[32];SCHEMS[0].pg={46:['h90']};
  /* posições (fração da página) de cada símbolo, extraídas da camada de texto do PDF do manual */
  const HOT={"a26":{"P1":[[0.3565,0.2237,0.3826,0.2393]],"KS1":[[0.4489,0.271,0.4848,0.2866]],"H5":[[0.8205,0.3041,0.8474,0.3198]],"LS7":[[0.8246,0.3595,0.8589,0.3752]],"TS66":[[0.7033,0.3722,0.7467,0.3879]],"CB2":[[0.332,0.4041,0.3688,0.4197]],"LS8":[[0.8246,0.4231,0.8589,0.4387]],"G6":[[0.4528,0.7686,0.4805,0.7842]],"QD1":[[0.3184,0.7919,0.3568,0.8076],[0.3119,0.5335,0.3503,0.5492]],"U5":[[0.7699,0.6159,0.7968,0.6315]],"U6":[[0.3418,0.6715,0.3687,0.6872]],"M5":[[0.4086,0.5997,0.4379,0.6153],[0.39,0.5766,0.4185,0.5923]],"U9":[[0.2654,0.6029,0.2923,0.6185]],"F6":[[0.2438,0.5611,0.2691,0.5768]],"B5":[[0.1379,0.6585,0.164,0.6742]]},"a27":{"U5":[[0.445,0.262,0.4635,0.2734],[0.3395,0.6159,0.3664,0.6315]],"LS6":[[0.2515,0.3429,0.2856,0.3585]],"S7":[[0.7902,0.46,0.8162,0.4757]],"Y1":[[0.165,0.7317,0.1911,0.7473]],"Y3":[[0.2484,0.7317,0.2745,0.7473]],"Y4":[[0.3303,0.7317,0.3563,0.7473]],"Y5":[[0.4128,0.7317,0.4389,0.7473]],"Y6":[[0.4964,0.7317,0.5225,0.7473]],"Y9":[[0.5802,0.7317,0.6062,0.7473]],"Y7":[[0.6615,0.7317,0.6876,0.7473]],"Y8":[[0.744,0.7317,0.7701,0.7473]]},"a28":{"U3":[[0.273,0.3033,0.2998,0.3189]],"JC1":[[0.4341,0.3502,0.4683,0.3658]]},"a30":{"P1":[[0.3565,0.2237,0.3826,0.2393]],"KS1":[[0.4489,0.271,0.4848,0.2866]],"H5":[[0.8205,0.3041,0.8474,0.3198]],"LS7":[[0.8246,0.3595,0.8589,0.3752]],"TS66":[[0.7033,0.3722,0.7467,0.3879]],"CB2":[[0.332,0.4041,0.3688,0.4197]],"LS8":[[0.8246,0.4231,0.8589,0.4387]],"G6":[[0.4528,0.7686,0.4805,0.7842]],"QD1":[[0.3184,0.7919,0.3568,0.8076],[0.3119,0.5335,0.3503,0.5492]],"U5":[[0.7699,0.6159,0.7968,0.6315]],"U6":[[0.3418,0.6715,0.3687,0.6872]],"M5":[[0.4086,0.5997,0.4379,0.6153],[0.39,0.5766,0.4185,0.5923]],"U9":[[0.2654,0.6029,0.2923,0.6185]],"F6":[[0.2438,0.5611,0.2691,0.5768]],"B5":[[0.1379,0.6585,0.164,0.6742]]},"a31":{"U5":[[0.445,0.262,0.4635,0.2734],[0.3395,0.6159,0.3664,0.6315]],"LS6":[[0.2515,0.3429,0.2856,0.3585]],"S7":[[0.7902,0.46,0.8162,0.4757]],"Y1":[[0.165,0.7317,0.1911,0.7473]],"Y3":[[0.2484,0.7317,0.2745,0.7473]],"Y4":[[0.3303,0.7317,0.3563,0.7473]],"Y5":[[0.4128,0.7317,0.4389,0.7473]],"Y6":[[0.4964,0.7317,0.5225,0.7473]],"Y9":[[0.5802,0.7317,0.6062,0.7473]],"Y7":[[0.6615,0.7317,0.6876,0.7473]],"Y8":[[0.744,0.7317,0.7701,0.7473]]},"a32":{"U3":[[0.273,0.3033,0.2998,0.3189]],"JC1":[[0.4341,0.3502,0.4683,0.3658]]},"a34":{"P1":[[0.3561,0.224,0.3821,0.2396]],"KS1":[[0.4485,0.2713,0.4843,0.2869]],"H5":[[0.82,0.3044,0.8469,0.3201]],"LS7":[[0.8242,0.3598,0.8585,0.3755]],"TS66":[[0.7029,0.3725,0.7463,0.3882]],"CB2":[[0.3316,0.4044,0.3684,0.42]],"LS8":[[0.8242,0.4233,0.8585,0.439]],"G6":[[0.4524,0.7689,0.4801,0.7845]],"QD1":[[0.3179,0.7922,0.3563,0.8079],[0.3114,0.5338,0.3499,0.5495]],"U5":[[0.7695,0.6162,0.7964,0.6318]],"U6":[[0.3414,0.6718,0.3683,0.6875]],"M5":[[0.4082,0.6,0.4375,0.6156],[0.3896,0.5769,0.4181,0.5926]],"U9":[[0.265,0.6032,0.2919,0.6188]],"F6":[[0.2434,0.5614,0.2687,0.5771]],"B5":[[0.1375,0.6588,0.1636,0.6745]]},"a35":{"U5":[[0.4446,0.2624,0.4631,0.2737],[0.3391,0.6162,0.366,0.6319]],"LS6":[[0.2511,0.3432,0.2852,0.3589]],"S7":[[0.7897,0.4603,0.8158,0.476]],"Y1":[[0.1646,0.732,0.1906,0.7476]],"Y3":[[0.248,0.732,0.274,0.7476]],"Y4":[[0.3298,0.732,0.3559,0.7476]],"Y5":[[0.4124,0.732,0.4384,0.7476]],"Y6":[[0.496,0.732,0.5221,0.7476]],"Y9":[[0.5798,0.732,0.6058,0.7476]],"Y7":[[0.6611,0.732,0.6871,0.7476]],"Y8":[[0.7436,0.732,0.7697,0.7476]]},"a36":{"U3":[[0.2725,0.3036,0.2993,0.3192]],"JC1":[[0.4337,0.3505,0.4678,0.3661]]},"a38":{"P1":[[0.357,0.2278,0.3831,0.2435]],"KS1":[[0.4494,0.2752,0.4852,0.2908]],"H5":[[0.821,0.3083,0.8479,0.3239]],"LS7":[[0.8251,0.3637,0.8594,0.3793]],"TS66":[[0.7038,0.3764,0.7472,0.3921]],"CB2":[[0.3956,0.4067,0.4323,0.4224]],"QD1":[[0.3124,0.5377,0.3508,0.5534],[0.3189,0.7961,0.3573,0.8117]],"F6":[[0.2443,0.5653,0.2696,0.581]],"M5":[[0.3905,0.5808,0.419,0.5964],[0.4091,0.6038,0.4384,0.6195]],"U9":[[0.2659,0.607,0.2928,0.6227]],"U5":[[0.7704,0.62,0.7973,0.6357]],"LS8":[[0.8251,0.4272,0.8594,0.4429]],"B5":[[0.1384,0.6627,0.1645,0.6783]],"G6":[[0.4535,0.7771,0.4813,0.7927]],"U6":[[0.3423,0.6757,0.3692,0.6913]]},"a39":{},"a40":{},"a41":{},"c66":{"P1":[[0.3544,0.2237,0.3805,0.2393]],"KS1":[[0.4466,0.271,0.4824,0.2866]],"H5":[[0.8174,0.3041,0.8443,0.3198]],"LS7":[[0.8216,0.3595,0.8558,0.3752]],"TS66":[[0.7006,0.3722,0.7438,0.3879]],"CB2":[[0.33,0.4041,0.3667,0.4197]],"LS8":[[0.8216,0.4231,0.8558,0.4387]],"G6":[[0.4508,0.7746,0.4785,0.7902]],"QD1":[[0.3164,0.7919,0.3547,0.8076],[0.3099,0.5335,0.3482,0.5492]],"U5":[[0.767,0.6159,0.7939,0.6315]],"U6":[[0.3398,0.6715,0.3667,0.6872]],"M5":[[0.4064,0.5997,0.4357,0.6153],[0.3879,0.5766,0.4164,0.5923]],"U9":[[0.2636,0.6029,0.2904,0.6185]],"F6":[[0.242,0.5611,0.2672,0.5768]],"B5":[[0.1363,0.6585,0.1624,0.6742]]},"c67":{"U5":[[0.445,0.262,0.4635,0.2734],[0.3395,0.6159,0.3664,0.6315]],"LS6":[[0.5614,0.3188,0.5957,0.3344]],"S7":[[0.7902,0.46,0.8162,0.4757]],"Y1":[[0.165,0.7317,0.1911,0.7473]],"Y3":[[0.2484,0.7317,0.2745,0.7473]],"Y4":[[0.3303,0.7317,0.3563,0.7473]],"Y5":[[0.4128,0.7317,0.4389,0.7473]],"Y6":[[0.4964,0.7317,0.5225,0.7473]],"Y9":[[0.5781,0.7317,0.6041,0.7473]],"Y7":[[0.6615,0.7317,0.6876,0.7473]],"Y8":[[0.744,0.7317,0.7701,0.7473]]},"c68":{"U3":[[0.2779,0.3033,0.3047,0.3189]],"JC1":[[0.439,0.3502,0.4732,0.3658]]},"c70":{"P1":[[0.356,0.2237,0.382,0.2393]],"KS1":[[0.4482,0.271,0.484,0.2866]],"H5":[[0.819,0.3041,0.8459,0.3198]],"LS7":[[0.8231,0.3595,0.8574,0.3752]],"TS66":[[0.7021,0.3722,0.7454,0.3879]],"CB2":[[0.3316,0.4041,0.3683,0.4197]],"LS8":[[0.8232,0.4231,0.8574,0.4387]],"G6":[[0.4523,0.7746,0.48,0.7902]],"QD1":[[0.3179,0.7919,0.3563,0.8076],[0.3115,0.5335,0.3498,0.5492]],"U5":[[0.7686,0.6159,0.7954,0.6315]],"U6":[[0.3414,0.6715,0.3682,0.6872]],"M5":[[0.408,0.5997,0.4373,0.6153],[0.3894,0.5766,0.4179,0.5923]],"U9":[[0.2651,0.6029,0.292,0.6185]],"F6":[[0.2436,0.5611,0.2688,0.5768]],"B5":[[0.1379,0.6585,0.1639,0.6742]]},"c71":{"U5":[[0.445,0.262,0.4635,0.2734],[0.3395,0.6159,0.3664,0.6315]],"LS6":[[0.5614,0.3188,0.5957,0.3344]],"S7":[[0.7902,0.46,0.8162,0.4757]],"Y1":[[0.165,0.7317,0.1911,0.7473]],"Y3":[[0.2484,0.7317,0.2745,0.7473]],"Y4":[[0.3303,0.7317,0.3563,0.7473]],"Y5":[[0.4128,0.7317,0.4389,0.7473]],"Y6":[[0.4964,0.7317,0.5225,0.7473]],"Y9":[[0.5781,0.7317,0.6041,0.7473]],"Y7":[[0.6615,0.7317,0.6876,0.7473]],"Y8":[[0.744,0.7317,0.7701,0.7473]]},"c72":{"U3":[[0.273,0.3033,0.2998,0.3189]],"JC1":[[0.4341,0.3502,0.4683,0.3658]]},"c74":{"P1":[[0.356,0.2237,0.382,0.2393]],"KS1":[[0.4482,0.271,0.484,0.2866]],"H5":[[0.819,0.3041,0.8459,0.3198]],"LS7":[[0.8231,0.3595,0.8574,0.3752]],"TS66":[[0.7021,0.3722,0.7454,0.3879]],"CB2":[[0.3316,0.4041,0.3683,0.4197]],"LS8":[[0.8232,0.4231,0.8574,0.4387]],"G6":[[0.4523,0.7746,0.48,0.7902]],"QD1":[[0.3179,0.7919,0.3563,0.8076],[0.3115,0.5335,0.3498,0.5492]],"U5":[[0.7686,0.6159,0.7954,0.6315]],"U6":[[0.3414,0.6715,0.3682,0.6872]],"M5":[[0.408,0.5997,0.4373,0.6153],[0.3894,0.5766,0.4179,0.5923]],"U9":[[0.2651,0.6029,0.292,0.6185]],"F6":[[0.2436,0.5611,0.2688,0.5768]],"B5":[[0.1379,0.6585,0.1639,0.6742]]},"c75":{"U5":[[0.445,0.262,0.4635,0.2734],[0.3395,0.6159,0.3664,0.6315]],"LS6":[[0.5614,0.3188,0.5957,0.3344]],"S7":[[0.7902,0.46,0.8162,0.4757]],"Y1":[[0.165,0.7317,0.1911,0.7473]],"Y3":[[0.2484,0.7317,0.2745,0.7473]],"Y4":[[0.3303,0.7317,0.3563,0.7473]],"Y5":[[0.4128,0.7317,0.4389,0.7473]],"Y6":[[0.4964,0.7317,0.5225,0.7473]],"Y9":[[0.5781,0.7317,0.6041,0.7473]],"Y7":[[0.6615,0.7317,0.6876,0.7473]],"Y8":[[0.744,0.7317,0.7701,0.7473]]},"c76":{"U3":[[0.273,0.3033,0.2998,0.3189]],"JC1":[[0.4341,0.3502,0.4683,0.3658]]},"c78":{"P1":[[0.356,0.2236,0.382,0.2393]],"KS1":[[0.4482,0.271,0.484,0.2866]],"H5":[[0.819,0.3041,0.8459,0.3197]],"LS7":[[0.8231,0.3595,0.8574,0.3751]],"TS66":[[0.7021,0.3722,0.7454,0.3879]],"CB2":[[0.3316,0.4041,0.3683,0.4197]],"LS8":[[0.8232,0.423,0.8574,0.4387]],"G6":[[0.4523,0.7746,0.48,0.7902]],"QD1":[[0.3179,0.7919,0.3563,0.8076],[0.3115,0.5335,0.3498,0.5492]],"U5":[[0.7686,0.6159,0.7954,0.6315]],"U6":[[0.3414,0.6715,0.3682,0.6871]],"M5":[[0.408,0.5996,0.4373,0.6153],[0.3894,0.5766,0.4179,0.5923]],"U9":[[0.2651,0.6028,0.292,0.6185]],"F6":[[0.2436,0.5611,0.2688,0.5768]],"B5":[[0.1379,0.6585,0.1639,0.6742]]},"c79":{"U5":[[0.445,0.262,0.4635,0.2734],[0.3395,0.6159,0.3664,0.6315]],"LS6":[[0.5614,0.3188,0.5957,0.3344]],"S7":[[0.7902,0.46,0.8162,0.4757]],"Y1":[[0.165,0.7317,0.1911,0.7473]],"Y3":[[0.2484,0.7317,0.2745,0.7473]],"Y4":[[0.3303,0.7317,0.3563,0.7473]],"Y5":[[0.4128,0.7317,0.4389,0.7473]],"Y6":[[0.4964,0.7317,0.5225,0.7473]],"Y9":[[0.5781,0.7317,0.6041,0.7473]],"Y7":[[0.6615,0.7317,0.6876,0.7473]],"Y8":[[0.744,0.7317,0.7701,0.7473]]},"c80":{"U3":[[0.2779,0.3032,0.3047,0.3188]],"JC1":[[0.439,0.3502,0.4732,0.3658]]},"c82":{"P1":[[0.3565,0.2278,0.3825,0.2435]],"KS1":[[0.4487,0.2752,0.4845,0.2908]],"H5":[[0.8195,0.3083,0.8464,0.3239]],"LS7":[[0.8236,0.3637,0.8579,0.3793]],"TS66":[[0.7026,0.3764,0.7459,0.3921]],"CB2":[[0.3321,0.4083,0.3688,0.4239]],"U5":[[0.769,0.62,0.7959,0.6357]],"U6":[[0.3419,0.6757,0.3687,0.6913]],"QD1":[[0.3184,0.7961,0.3568,0.8117],[0.312,0.5377,0.3503,0.5534]],"M5":[[0.4085,0.6038,0.4377,0.6195],[0.3899,0.5808,0.4184,0.5964]],"U9":[[0.2656,0.607,0.2925,0.6227]],"F6":[[0.2441,0.5653,0.2693,0.581]],"B5":[[0.1384,0.6627,0.1644,0.6783]],"LS8":[[0.8236,0.4272,0.8579,0.4429]],"G6":[[0.4528,0.7838,0.4805,0.7995]]},"c83":{"U5":[[0.4456,0.2639,0.4641,0.2753],[0.3401,0.6177,0.3669,0.6334]],"KS1":[[0.7943,0.2685,0.8178,0.2799]],"LS6":[[0.562,0.3206,0.5963,0.3363]],"S7":[[0.7937,0.4618,0.8198,0.4775]],"Y1":[[0.1655,0.7335,0.1916,0.7491]],"Y3":[[0.2489,0.7335,0.275,0.7491]],"Y4":[[0.3308,0.7335,0.3568,0.7491]],"Y5":[[0.4134,0.7335,0.4394,0.7491]],"Y6":[[0.497,0.7335,0.523,0.7491]],"Y9":[[0.5798,0.7335,0.6059,0.7491]],"Y7":[[0.6621,0.7335,0.6881,0.7491]],"Y8":[[0.7446,0.7335,0.7707,0.7491]]},"c84":{},"c85":{},"h90":{"Y7":[[0.4223,0.2237,0.4413,0.2365]],"Y9":[[0.3174,0.3359,0.3365,0.3487]],"Y3":[[0.5834,0.4142,0.6024,0.427]],"Y4":[[0.4469,0.4145,0.4659,0.4273]],"Y1":[[0.7875,0.4342,0.8065,0.447]],"Y5":[[0.847,0.4784,0.8661,0.4912]],"Y6":[[0.6925,0.4785,0.7115,0.4913]],"Y8":[[0.3049,0.5894,0.3239,0.6022]],"LIFT_CYL":[[0.2887,0.2784,0.3518,0.2912]],"UP_CYL":[[0.1839,0.2995,0.2746,0.3111]],"DRV_L":[[0.7125,0.2978,0.748,0.3106]],"DRV_R":[[0.8292,0.295,0.8647,0.3078]],"BRK_MAN":[[0.5522,0.2509,0.62,0.2753]],"MANIFOLD":[[0.6963,0.5847,0.862,0.6042]],"PUMP":[[0.2148,0.7022,0.2803,0.715]],"M5":[[0.2148,0.7022,0.2803,0.715]],"TANK":[[0.2882,0.749,0.3742,0.7618]],"FILTER":[[0.4577,0.7053,0.4918,0.7162]],"STEER_CYL":[[0.4985,0.2904,0.5366,0.3032],[0.553,0.2904,0.5911,0.3032]]},"h91":{"Y7":[[0.4223,0.2237,0.4413,0.2365]],"Y9":[[0.3174,0.346,0.3365,0.3588]],"Y3":[[0.5834,0.4142,0.6024,0.427]],"Y4":[[0.4469,0.4145,0.4659,0.4273]],"Y1":[[0.7875,0.4342,0.8065,0.447]],"Y5":[[0.847,0.4784,0.8661,0.4912]],"Y6":[[0.6925,0.4785,0.7115,0.4913]],"Y8":[[0.3049,0.5894,0.3239,0.6022]],"LIFT_CYL":[[0.359,0.1693,0.422,0.1809]],"UP_CYL":[[0.1839,0.3096,0.2746,0.3213]],"DRV_L":[[0.7125,0.2978,0.748,0.3106]],"DRV_R":[[0.8292,0.295,0.8647,0.3078]],"BRK_MAN":[[0.5336,0.2496,0.6192,0.2815]],"MANIFOLD":[[0.6963,0.5847,0.862,0.6042]],"PUMP":[[0.2148,0.7022,0.2803,0.715]],"M5":[[0.2148,0.7022,0.2803,0.715]],"TANK":[[0.2882,0.749,0.3742,0.7618]],"FILTER":[[0.4577,0.7053,0.4918,0.7162]],"STEER_CYL":[[0.4985,0.2904,0.5366,0.3032],[0.553,0.2904,0.5911,0.3032]]},"h92":{"Y7":[[0.427,0.233,0.4461,0.245]],"Y9":[[0.3222,0.3553,0.3412,0.3673]],"Y3":[[0.5881,0.4235,0.6072,0.4356]],"Y4":[[0.4517,0.4238,0.4707,0.4359]],"Y1":[[0.7923,0.4435,0.8112,0.4555]],"Y5":[[0.8518,0.4877,0.8708,0.4997]],"Y6":[[0.6972,0.4878,0.7163,0.4998]],"Y8":[[0.3096,0.5987,0.3287,0.6107]],"LIFT_CYL":[[0.2934,0.2889,0.3566,0.2998]],"UP_CYL":[[0.1886,0.3189,0.2794,0.3299]],"DRV_L":[[0.7172,0.3071,0.7528,0.3191]],"DRV_R":[[0.834,0.3043,0.8695,0.3163]],"BRK_MAN":[[0.5384,0.2613,0.624,0.2894]],"MANIFOLD":[[0.7059,0.6005,0.8715,0.6163]],"PUMP":[[0.2195,0.7115,0.2851,0.7235]],"M5":[[0.2195,0.7115,0.2851,0.7235]],"TANK":[[0.2929,0.7582,0.3789,0.7703]],"FILTER":[[0.4624,0.7146,0.4965,0.7249]],"STEER_CYL":[[0.5033,0.2997,0.5413,0.3118],[0.5578,0.2997,0.5959,0.3118]]},"h93":{"Y35":[[0.2915,0.2934,0.3155,0.3054]],"Y36":[[0.7098,0.2934,0.7338,0.3054]],"Y39":[[0.4268,0.4064,0.4508,0.4185]],"Y40":[[0.5654,0.4065,0.5894,0.4185]],"Y33":[[0.2965,0.5412,0.3205,0.5532]],"Y34":[[0.7104,0.5412,0.7344,0.5532]],"OUT_LF":[[0.1617,0.2545,0.2371,0.2665]],"OUT_RF":[[0.7826,0.2548,0.8595,0.2668]],"OUT_LR":[[0.1657,0.5024,0.2421,0.5145]],"OUT_RR":[[0.7823,0.5027,0.8602,0.5148]],"OUT_MAN":[[0.5307,0.3699,0.608,0.3835]]},"w6":{"KS1":[[0.7352,0.1872,0.7682,0.2018]],"CB2":[[0.6506,0.1881,0.6843,0.2028]],"G6":[[0.7512,0.2432,0.7769,0.2578]],"TS66":[[0.752,0.2876,0.7916,0.3022]],"P1":[[0.7388,0.3324,0.763,0.3471]],"H5":[[0.3693,0.4283,0.3961,0.4454],[0.3693,0.6314,0.3961,0.6485]],"LS6":[[0.223,0.4401,0.2572,0.4572],[0.223,0.6433,0.2572,0.6604]],"S7":[[0.1262,0.4528,0.1522,0.4699],[0.1262,0.6559,0.1522,0.673]]},"w7":{"JC1":[[0.3769,0.2982,0.4102,0.315]],"U36":[[0.5694,0.6389,0.6035,0.6557]]}};
  function cmp(a,b){return a[0]-b[0]||a[1]-b[1]}
  function parseSerial(v){const m=/GS\s?(\d\d)(\d\d)\s?[A-D]?\s?-?\s?(\d+)/i.exec(v||'');return m?{ser:m[1],key:[+m[2],+m[3]]}:null}
  function inRange(r,k){return r&&cmp(k,r[0])>=0&&(!r[1]||cmp(k,r[1])<=0)}
  let matchK=null,curId=null,lastFocus=null;
  const ser=()=>MODELS[S.model].ser;
  const imgs={};
  const load=k=>imgs[k]||(imgs[k]=new Promise((ok,no)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=no;i.src=IMG_URL(k)}));

  /* ---- aba Esquemas: lista por tipo ---- */
  function build(){
    const s=ser(),groups={};
    SCHEMS.filter(x=>x.rng[s]).forEach(x=>(groups[x.kd]=groups[x.kd]||[]).push(x));
    $('#schList').innerHTML=Object.keys(groups).map(g=>`<h4>${g}</h4>`+groups[g].map((x,i)=>{const pg=x.pg[s],m=matchK&&matchK.ser===s&&inRange(x.rng[s],matchK.key)&&x.rng[s][0][0]>0;
      return `<div class="it${m?' match':''}"><b>${x.t}</b><small>Série: ${x.lbl[s]}${m?' · é a sua versão':''}</small><div class="pg"><button class="all" data-p="${pg.join(',')}" data-t="${x.t} (${x.lbl[s]})">Abrir tudo</button>${pg.map(k=>`<button data-p="${k}" data-t="${x.t}, pág. ${PGN(k)}">Pág. ${PGN(k)}</button>`).join('')}</div></div>`}).join('')).join('');
    $$('#schList [data-p]').forEach(b=>b.onclick=()=>open(b.dataset.p.split(','),b.dataset.t,S.sel))}
  function go(){const v=$('#serial').value.trim(),p=parseSerial(v),msg=$('#serialMsg');
    if(!p){matchK=null;msg.textContent=v?'Não entendi o número de série. Use o formato GS4607-83000.':'';build();if(S.sel)renderInfo();Store.save();return}
    const want=ser();
    if(p.ser!==want){matchK=null;msg.textContent=p.ser==='32'?'Esse número é de GS-3232. Troque o modelo no topo.':p.ser==='46'?'Esse número é de GS-2046, GS-2646 ou GS-3246. Troque o modelo no topo.':'Série fora de GS-2046, GS-2646, GS-3246 e GS-3232.';build();if(S.sel)renderInfo();Store.save();return}
    matchK=p;build();const n=$$('#schList .it.match').length;
    msg.textContent=n?`Série ${v.toUpperCase()}: ${n} esquema(s) marcado(s) abaixo.`:(p.ser==='32'?'O manual só traz esquemas do GS-3232 a partir de GS3207-84867.':'Nenhuma faixa do manual cobre esse número.');
    if(S.sel)renderInfo();Store.save()}
  $('#serialGo').onclick=go;$('#serial').addEventListener('keydown',e=>{if(e.key==='Enter')go()});

  /* ---- versão vigente de cada esquema: a do nº de série digitado, senão a mais recente ---- */
  function chosen(){const s=ser(),by={},out=[];
    SCHEMS.filter(x=>x.rng[s]).forEach(x=>(by[x.t]=by[x.t]||[]).push(x));
    for(const t in by){const c=by[t];let v=null;if(matchK&&matchK.ser===s)v=c.find(x=>x.rng[s][0][0]>0&&inRange(x.rng[s],matchK.key));out.push({e:v||c[c.length-1],exact:!!v})}
    return out}
  function pagesFor(id){const s=ser(),out=[];
    for(const {e,exact} of chosen()){const hit=e.pg[s].filter(k=>HOT[k]&&HOT[k][id]);hit.forEach(k=>out.push({k,t:e.t,lbl:e.lbl[s],set:e.pg[s],exact}))}
    return out}

  /* ---- painel "Peça": miniaturas recortadas com o símbolo circulado ---- */
  function infoSection(id){
    const L=pagesFor(id),r=REG[id];
    if(!L.length)return `<h4>No esquema do manual</h4><p class="note">${r.code} não tem símbolo próprio nos esquemas elétrico e hidráulico do manual (é peça estrutural ou só aparece em desenhos de procedimento).</p>`;
    const note=matchK&&matchK.ser===ser()?'Versão do número de série digitado, quando houver. Senão, a mais recente.':'Mostrando a versão mais recente. Digite o número de série na aba Esquemas para trocar de versão.';
    const noteX=S.model==='2046'?' Os esquemas do manual de serviço cobrem GS-2646 e GS-3246; para o GS-2046 confira a faixa de série.':'';
    return `<h4>No esquema do manual</h4><p class="note">${note}${noteX} Toque numa miniatura para abrir a página inteira; os símbolos da página também são clicáveis.</p>
      <div class="thumbs sc">${L.map(x=>`<button class="th" data-k="${x.k}" data-set="${x.set.join(',')}" data-t="${x.t} (${x.lbl})" aria-label="Abrir ${x.t}, página ${PGN(x.k)}, com ${r.code} destacado"><canvas width="540" height="225" aria-hidden="true"></canvas><span>${x.t} · pág. ${PGN(x.k)}<small>${x.lbl}</small></span></button>`).join('')}</div>`}
  function drawCrop(cv,img,boxes){
    const W=img.naturalWidth,H=img.naturalHeight,cw=cv.width,ch=cv.height;
    const x0=Math.min(...boxes.map(b=>b[0])),y0=Math.min(...boxes.map(b=>b[1])),x1=Math.max(...boxes.map(b=>b[2])),y1=Math.max(...boxes.map(b=>b[3]));
    const cx=(x0+x1)/2*W,cy=(y0+y1)/2*H,sw=W*.5,sh=sw*ch/cw;
    const sx=clamp(cx-sw/2,0,W-sw),sy=clamp(cy-sh/2,0,H-sh),k=cw/sw,g=cv.getContext('2d');
    g.fillStyle='#fff';g.fillRect(0,0,cw,ch);g.drawImage(img,sx,sy,sw,sh,0,0,cw,ch);
    g.lineWidth=3;g.strokeStyle='#d6249f';g.fillStyle='rgba(214,36,159,.14)';
    for(const b of boxes){const x=(b[0]*W-sx)*k,y=(b[1]*H-sy)*k,w=(b[2]-b[0])*W*k,h=(b[3]-b[1])*H*k;
      if(x+w<0||x>cw||y+h<0||y>ch)continue;
      const px=Math.max(6,(26-w)/2),py=Math.max(6,(16-h)/2);
      g.beginPath();if(g.roundRect)g.roundRect(x-px,y-py,w+2*px,h+2*py,8);else g.rect(x-px,y-py,w+2*px,h+2*py);g.fill();g.stroke()}}
  function hydrate(id){
    $$('#p-info .th').forEach(b=>{const k=b.dataset.k;
      b.onclick=()=>open(b.dataset.set.split(','),b.dataset.t,id,k);
      load(k).then(img=>{if(S.sel===id&&b.isConnected)drawCrop(b.querySelector('canvas'),img,HOT[k][id])}).catch(()=>{})})}

  /* ---- janela com a página inteira, símbolos clicáveis e foco no componente ---- */
  function pageHTML(k,t){
    const boxes=HOT[k]||{};
    const hs=Object.keys(boxes).filter(id=>REG[id]&&inModel(REG[id])).flatMap(id=>boxes[id].map(b=>`<button class="hs${id===curId?' cur':''}" data-id="${id}" style="left:${b[0]*100}%;top:${b[1]*100}%;width:${(b[2]-b[0])*100}%;height:${(b[3]-b[1])*100}%" aria-label="${REG[id].code}: ${REG[id].name}" title="${REG[id].code} · ${REG[id].name}"></button>`)).join('');
    return `<div class="pgw" data-k="${k}"><img alt="${t}, página ${PGN(k)}" src="${IMG_URL(k)}">${hs}</div>`}
  function setSel(id){$$('#mI .hs').forEach(b=>b.classList.toggle('cur',b.dataset.id===id));const r=id&&REG[id];$('#mSel').textContent=r?`${r.code} · ${r.name}`:'';$('#mGo').hidden=!r}
  function open(keys,t,id,scrollKey){
    curId=id&&REG[id]?id:null;lastFocus=document.activeElement;
    $('#mI').innerHTML=keys.map(k=>pageHTML(k,t)).join('');$('#mTitle').textContent=t;
    $('#modal').hidden=false;zoom('fit');setSel(curId);
    $$('#mI .hs').forEach(b=>b.onclick=()=>{curId=b.dataset.id;select(curId,false);setSel(curId);A11y.say(REG[curId].code+', '+REG[curId].name)});
    $('#mX').focus();
    const c=(scrollKey&&$(`#mI .pgw[data-k="${scrollKey}"] .hs.cur`))||$('#mI .hs.cur');
    if(c)requestAnimationFrame(()=>c.scrollIntoView({block:'center',inline:'center'}))}
  function close(){$('#modal').hidden=true;if(lastFocus&&lastFocus.focus&&lastFocus.isConnected)lastFocus.focus()}
  function zoom(m){$$('#mI .pgw').forEach(p=>{p.style.width=m==='fit'?'min(100%,900px)':m})}
  $('#mX').onclick=close;$('#mZ1').onclick=()=>zoom('fit');$('#mZ2').onclick=()=>zoom('1800px');$('#mZ3').onclick=()=>zoom('2700px');
  $('#mGo').onclick=()=>{const id=curId;close();if(id&&REG[id])select(id,true)};
  $('#modal').addEventListener('keydown',e=>{ /* foco preso dentro da janela */
    if(e.key==='Escape'){e.preventDefault();close();return}
    if(e.key!=='Tab')return;const f=$$('#modal button:not([hidden]),#modal [tabindex="-1"]').filter(x=>x.tabIndex>=0&&!x.hidden);if(!f.length)return;
    const a=document.activeElement,i=f.indexOf(a);if(e.shiftKey&&i<=0){e.preventDefault();f[f.length-1].focus()}else if(!e.shiftKey&&i===f.length-1){e.preventDefault();f[0].focus()}});
  return {SCHEMS,HOT,build,go,pagesFor,infoSection,hydrate,open,close,parseSerial,inRange,get matchK(){return matchK}}
})();
const buildSchem=()=>Schem.build();

/* ===== 14 · UI · abas (ARIA), painéis recolhíveis, som, comandos e atalhos ===== */
const tabBtns=$$('.tabs [role=tab]'),panes=$$('.pane');let curTab='info';
function tab(t,focus){curTab=t;
  tabBtns.forEach(b=>{const on=b.dataset.t===t;b.setAttribute('aria-selected',on);b.tabIndex=on?0:-1;if(on&&focus)b.focus()});
  panes.forEach(p=>{const on=p.id==='p-'+t;p.classList.toggle('act',on);p.hidden=!on});Store.save()}
$('.tabs').addEventListener('keydown',e=>{const i=tabBtns.indexOf(document.activeElement);if(i<0)return;let n=-1;
  if(e.key==='ArrowRight')n=(i+1)%tabBtns.length;else if(e.key==='ArrowLeft')n=(i-1+tabBtns.length)%tabBtns.length;else if(e.key==='Home')n=0;else if(e.key==='End')n=tabBtns.length-1;
  if(n>=0){e.preventDefault();tab(tabBtns[n].dataset.t,true)}});
tabBtns.forEach(b=>b.onclick=()=>tab(b.dataset.t));

const Panels={is:n=>!$('#app').classList.contains('hide-'+n),
  set(n,open,quiet){$('#app').classList.toggle('hide-'+n,!open);const b=$('#'+n+'Btn');b.setAttribute('aria-pressed',open);b.setAttribute('aria-expanded',open);if(!quiet)Store.save()}};
$('#ctlBtn').onclick=()=>Panels.set('ctl',!Panels.is('ctl'));$('#sideBtn').onclick=()=>Panels.set('side',!Panels.is('side'));

function setSound(v,quiet){Sound.set(v);const b=$('#sndBtn');b.setAttribute('aria-pressed',v);b.textContent=v?'♪ Som: lig.':'♪ Som: desl.';
  b.setAttribute('aria-label',v?'Som ligado. Desativar som':'Som desligado. Ativar som');if(!quiet){Store.save();A11y.say(v?'Som ligado':'Som desligado')}}
$('#sndBtn').onclick=()=>setSound(!Sound.enabled);
['pointerdown','keydown'].forEach(ev=>addEventListener(ev,()=>Sound.unlock(),{passive:true}));   /* libera o áudio no 1º gesto */

/* ---------- comandos ---------- */
function seg(sel,attr,fn){const bs=$$(sel+' button');bs.forEach(b=>b.onclick=()=>{bs.forEach(x=>x.setAttribute('aria-pressed',x===b));fn(b.dataset[attr],b);Store.save()})}
seg('#keySeg','k',(v,b)=>{S.key=v;A11y.say('Chave KS1: '+b.textContent)});seg('#modeSeg','m',(v,b)=>{S.mode=v;A11y.say('Modo: '+b.textContent)});seg('#spdSeg','s',v=>S.speedx=+v);
const tog=(id,fn)=>$(id).onclick=function(){const v=this.getAttribute('aria-pressed')!=='true';this.setAttribute('aria-pressed',v);fn(v);Store.save()};
tog('#estop',v=>{S.estop=v;A11y.say(v?'Parada de emergência acionada':'Parada de emergência liberada')});
tog('#qd1',v=>{S.qd1=v;$('#qd1').textContent=v?'Bateria conectada (QD1)':'Bateria desconectada (QD1)';A11y.say(v?'Bateria conectada':'Bateria desconectada')});
tog('#torque',v=>S.torque=v);
$('#roll').oninput=e=>{S.roll=+e.target.value;$('#rollV').textContent=S.roll+'°'};$('#pitch').oninput=e=>{S.pitch=+e.target.value;$('#pitchV').textContent=S.pitch+'°'};
$('#uRange').oninput=e=>{S.u=e.target.value/100;scissor()};
$('#btnExt').onclick=e=>{platFx.eT=platFx.eT?0:1;e.currentTarget.setAttribute('aria-pressed',!!platFx.eT);A11y.say(platFx.eT?'Extensão do piso abrindo':'Extensão do piso recolhendo')};
$('#btnGate').onclick=e=>{platFx.gT=platFx.gT?0:1;e.currentTarget.setAttribute('aria-pressed',!!platFx.gT);A11y.say(platFx.gT?'Portinhola aberta':'Portinhola fechada')};

/* botões "segure para acionar": mouse, toque (captura do ponteiro) e teclado (Espaço/Enter) */
function bindHold(b,k){
  const on=e=>{if(e.type==='keydown'&&(e.repeat||(e.key!==' '&&e.key!=='Enter')))return;e.preventDefault();S.held[k]=1;b.classList.add('on');b.setAttribute('aria-pressed','true')};
  const off=()=>{S.held[k]=0;b.classList.remove('on');b.setAttribute('aria-pressed','false')};
  b.addEventListener('pointerdown',e=>{try{b.setPointerCapture(e.pointerId)}catch(_){}on(e)});
  ['pointerup','pointercancel','lostpointercapture','blur'].forEach(ev=>b.addEventListener(ev,off));
  b.addEventListener('keydown',on);b.addEventListener('keyup',e=>{if(e.key===' '||e.key==='Enter')off()});
  b.addEventListener('contextmenu',e=>e.preventDefault())}
$$('[data-hold]').forEach(b=>bindHold(b,b.dataset.hold));
const KM={ArrowUp:'up',ArrowDown:'down',ArrowLeft:'left',ArrowRight:'right'};
addEventListener('keydown',e=>{
  if(e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;
  const t=document.activeElement;if(t&&t.closest&&t.closest('input,select,textarea,[role=tablist]'))return;   /* setas navegam abas e campos */
  if(!$('#modal').hidden)return;
  if(KM[e.key]){S.held[KM[e.key]]=1;e.preventDefault()}
  else if(e.key==='m'||e.key==='M')setSound(!Sound.enabled)});
addEventListener('keyup',e=>{if(KM[e.key])S.held[KM[e.key]]=0});
addEventListener('blur',()=>{for(const k in S.held)S.held[k]=0});

/* camadas, carcaça, rótulos, vistas */
let layerMode='all',shellVal='0.16';
function setLayer(m,quiet){layerMode=m;$$('[data-mode]').forEach(x=>x.setAttribute('aria-pressed',x.dataset.mode===m));
  ['hyd','ele','mec'].forEach(c=>GW.classList.remove('mode-'+c));if(m!=='all')GW.classList.add('mode-'+m);if(!quiet)Store.save()}
$$('[data-mode]').forEach(b=>b.onclick=()=>{setLayer(b.dataset.mode);A11y.say('Camada: '+b.textContent)});
function setShell(v,quiet){shellVal=v;$$('[data-shell]').forEach(x=>x.setAttribute('aria-pressed',x.dataset.shell===v));GW.style.setProperty('--so',v);chassis.style.display=v==='0'?'none':'';if(!quiet)Store.save()}
$$('[data-shell]').forEach(b=>b.onclick=()=>setShell(b.dataset.shell));
function setPins(v,quiet){$('#pinsBtn').setAttribute('aria-pressed',v);stage.classList.toggle('nopins',!v);GW.classList.toggle('nopins',!v);if(!quiet)Store.save()}
$('#pinsBtn').onclick=function(){setPins(this.getAttribute('aria-pressed')!=='true')};
$$('[data-view]').forEach(b=>b.onclick=()=>view(b.dataset.view));
GW.style.setProperty('--so','.16');

/* persistência: o que é salvo e como é restaurado (valores validados) */
Store.collect=()=>({model:S.model,key:S.key,mode:S.mode,speed:S.speedx,torque:S.torque,layer:layerMode,shell:shellVal,pins:!stage.classList.contains('nopins'),
  tab:curTab,ctl:Panels.is('ctl'),side:Panels.is('side'),sound:Sound.enabled,tmode:Touch.mode,serial:$('#serial').value});
function restorePrefs(sv){
  Store.quiet=true;
  try{
    const click=s=>{const b=$(s);if(b)b.click()};
    if(['off','ground','platform'].includes(sv.key))click(`#keySeg [data-k="${sv.key}"]`);
    if(['lift','drive'].includes(sv.mode))click(`#modeSeg [data-m="${sv.mode}"]`);
    if([1,5,10].includes(sv.speed))click(`#spdSeg [data-s="${sv.speed}"]`);
    if(typeof sv.torque==='boolean'&&sv.torque!==S.torque)click('#torque');
    if(['all','hyd','ele','mec'].includes(sv.layer))setLayer(sv.layer,true);
    if(['0.5','0.16','0'].includes(sv.shell))setShell(sv.shell,true);
    if(typeof sv.pins==='boolean')setPins(sv.pins,true);
    if(['info','live','list','fault','doc'].includes(sv.tab))tab(sv.tab);
    if(typeof sv.ctl==='boolean')Panels.set('ctl',sv.ctl,true);
    if(typeof sv.side==='boolean')Panels.set('side',sv.side,true);
    if(typeof sv.sound==='boolean')setSound(sv.sound,true);
    if(['camera','operation'].includes(sv.tmode))Touch.set(sv.tmode,true);
    if(typeof sv.serial==='string'&&sv.serial.length<40&&sv.serial){$('#serial').value=sv.serial;Schem.go()}
  }finally{Store.quiet=false}}


/* ===== 11 · LOGIC · lógica do ECM (hidráulica/elétrica) e passo da simulação ===== */
function powered(){return S.key!=='off'&&!S.estop&&S.qd1}
function outrOK(){return S.oext>=1&&S.lev>=1&&!S.eos}
/* efeito dos códigos E-Drive na máquina, lido do texto "Modo de falha" de cada código.
   Modos sem função correspondente no simulador (buzina, alarme, menu do display etc.) não bloqueiam nada. */
const DRIVE=['fwd','rev','left','right'],OUTR=['ext','ret'],ALL=['up','down',...DRIVE,...OUTR];
function faultFx(){
  const code=Quiz.code||S.fault,f=code&&/^[HPUFC]\d{3}$/.test(code)&&FB[code];
  const fx={code,mode:'',off:new Set(),slow:false};
  if(!f)return fx;
  const m=fx.mode=f[3].replace(/^Modo de falha: /,'').replace(/\. Verifique as causas.*$/,''),up=S.u>.03;
  const has=t=>m.includes(t),block=(...a)=>a.forEach(k=>fx.off.add(k)),allBut=(...a)=>block(...ALL.filter(k=>!a.includes(k)));
  const ground=S.key==='ground',plat=S.key==='platform';
  if(m==='todas as funções inibidas')allBut();
  else if(has('com a plataforma acima do fim de curso'))allBut(...(up?['down']:[]));
  else if(has('enquanto elevada')){if(up)allBut('down')}
  else if(m==='todas as funções inibidas, exceto descida da plataforma')allBut('down');
  else if(has('exceto descida e subida'))allBut('up','down');
  else if(has('funções do GCON inibidas')){if(ground)allBut(...(has('exceto descida')?['down']:has('exceto subida')?['up']:[]))}
  else if(has('exceto subida e descida'))allBut('up','down');
  else if(has('tração e direção do PCON')){if(plat)block(...DRIVE)}
  else if(has('subida e descida do PCON')){if(plat)block('up','down')}
  else if(has('subida do PCON')){if(plat)block('up')}
  else if(has('descida do PCON')){if(plat)block('down')}
  else if(has('tração e direção'))block(...DRIVE);
  else if(has('funções de tração inibidas'))block('fwd','rev');
  else if(has('subida da plataforma inibida'))block('up');
  else if(has('descida da plataforma inibida'))block('down');
  else if(has('tração à frente'))block('fwd');
  else if(has('tração à ré'))block('rev');
  else if(has('direção à esquerda'))block('left');
  else if(has('direção à direita'))block('right');
  else if(has('extensão do estabilizador')||has('se a extensão estiver ativada'))block('ext');
  else if(has('retração do estabilizador'))block('ret');
  else if(has('estabilizador'))block(...OUTR);   /* no simulador as quatro sapatas se movem juntas */
  else if(has('desempenho reduzido')||has('velocidade baixa de tração')||m==='bobina desabilitada; a máquina opera em velocidade baixa')fx.slow=true;
  return fx}
function ecm(){
  const o={Y8:0,Y7:0,Y9:0,Y6:0,Y5:0,Y3:0,Y4:0,Y1:0,H5:0,FB:0,pump:0,Y39:0,Y40:0,Y33:0,Y34:0,Y35:0,Y36:0},h=S.held,w={up:0,down:0,fwd:0,rev:0,left:0,right:0};
  if(powered()){
    if(S.key==='platform'){if(S.mode==='lift'){w.up=h.up;w.down=h.down}else{w.fwd=h.up;w.rev=h.down}w.left=h.left;w.right=h.right}
    else{w.up=h.up;w.down=h.down}
    const f=S.fault;
    if(f==='54'||S.u>=1)w.up=0;if(f==='55'||S.u<=0)w.down=0;if(f==='52')w.fwd=0;if(f==='53')w.rev=0;if(f==='56'||f==='43')w.right=0;if(f==='57'||f==='42')w.left=0;
    if(S.tilt){w.up=0;w.fwd=0;w.rev=0}
    const off=faultFx().off;for(const k of ['up','down',...DRIVE])if(off.has(k))w[k]=0;
    let od={ext:0,ret:0};
    if(S.model==='3232'){
      od.ext=(h.oen&&h.oex&&!h.ore&&f!=='CW'&&!(S.oext>=1&&(S.lev>=1||S.eos)))?1:0;
      od.ret=(h.oen&&h.ore&&!h.oex&&f!=='CCW'&&S.u<=.03&&(S.oext>0||S.lev>0))?1:0;
      if(off.has('ext'))od.ext=0;if(off.has('ret'))od.ret=0;
      if(S.oext>.02||od.ext||od.ret){w.fwd=w.rev=w.left=w.right=0}
      if(!outrOK())w.up=0}
    o.Y8=w.up;o.Y7=o.Y9=w.down;o.Y6=w.fwd;o.Y5=w.rev;o.Y3=w.right;o.Y4=w.left;
    o.Y1=(S.torque&&(w.fwd||w.rev))?1:0;
    o.pump=(w.up||w.fwd||w.rev||w.left||w.right)?1:0;
    if(S.model==='3232'){o.Y40=od.ext;o.Y39=od.ret;const on=(od.ext||od.ret)?1:0;o.Y33=o.Y34=o.Y35=o.Y36=on;if(on)o.pump=1}
    o.H5=(w.down||S.tilt||(S.fault&&S.fault!=='68'&&S.flash%1<.5))?1:0;
    o.FB=1;o._w=w}
  else o._w=w;
  return o}
function step(dt){
  S.flash+=dt*1.6;
  const o=ecm(),w=o._w;S.out=o;S.pump=!!o.pump;
  const MD=MODELS[S.model];
  if(o.Y8)S.u=clamp(S.u+dt*S.speedx/MD.tUp,0,1);
  if(o.Y7)S.u=clamp(S.u-dt*S.speedx/MD.tDown,0,1);
  if(S.model==='3232'){
    if(o.Y40){if(S.oext<1)S.oext=Math.min(1,S.oext+dt*S.speedx/10);else if(S.lev<1&&!S.eos){S.lev=Math.min(1,S.lev+dt*S.speedx/6);if((Math.abs(S.roll)>5||Math.abs(S.pitch)>3)&&S.lev>=.6){S.lev=.6;S.eos=true}}}
    if(o.Y39){S.eos=false;if(S.lev>0)S.lev=Math.max(0,S.lev-dt*S.speedx/4);else S.oext=Math.max(0,S.oext-dt*S.speedx/10)}}
  const raised=S.u>.03;
  let vmax=raised?.8:(S.torque?1.8:3.5);if(faultFx().slow)vmax=Math.min(vmax,.8);
  const dir=o.Y6?1:o.Y5?-1:0;const vt=dir*vmax;S.v=lerp(S.v,vt,clamp(dt*3,0,1));
  if(w.right)S.steer=clamp(S.steer+dt*28,-28,28);if(w.left)S.steer=clamp(S.steer-dt*28,-28,28);
  const vps=S.v/3.6*150; /* px/s */
  S.wheel+=vps/30/D*dt;S.psi+=vps/300*Math.tan(S.steer*D)*dt;S.px+=vps*Math.cos(S.psi)*dt;S.pz+=vps*Math.sin(S.psi)*dt;
  if(o.pump)S.mspin+=dt*900;
  const pT=o.Y8?70+S.u*90:o.Y6||o.Y5?(o.Y1?130:80):(o.Y3||o.Y4)?60:(o.Y39||o.Y40)?100:o.Y7?8:0;S.P=lerp(S.P,pT,clamp(dt*4,0,1));
  const sag=o.pump?(1.1+(o.Y1?.5:0)):0;S.V=lerp(S.V,(S.fault==='68'?20.8:25.4)-sag-(S.qd1?0:25.4),clamp(dt*3,0,1));
  if(!S.qd1)S.V=Math.max(0,S.V);
}
/* ===== 12 · RENDER · aplicação do estado na cena (escritas só quando mudam) ===== */
function setLit(n,on,color){if(n._lit===on&&(!on||n._col===color))return;n._lit=on;n.classList.toggle('lit',on);if(color&&n._col!==color){n._col=color;n.style.setProperty('--lit',color)}}
function render(){
  const o=S.out,pw=powered();
  const dir=o.Y6?1:o.Y5?-1:0;
  const st=(id,s)=>lineSt(id,s);
  /* hidráulico */
  const press=S.pump;
  st('h_suct',press?'f':'');st('h_press',press?'f':'');if(S.model==='3232'){st('h_pA',press?'f':'');st('h_pB',(press&&!(o.Y39||o.Y40)||press&&(o.Y8||o.Y6||o.Y5||o.Y3||o.Y4))?'f':'');const os=o.Y40?'f':o.Y39?'r':'';['LF','RF','LR','RR'].forEach(k=>st('h_o'+k,os))}
  st('h_ret',(o.Y7||o.Y6||o.Y5||o.Y3||o.Y4)?'f':'');st('h_retf',(o.Y7||o.Y6||o.Y5||o.Y3||o.Y4)?'f':'');
  st('h_lift',o.Y8?'f':o.Y7?'r':'');st('h_upper',o.Y8?'f':o.Y9?'r':'');
  st('h_steerL',o.Y3?'f':o.Y4?'r':'');st('h_steerR',o.Y4?'f':o.Y3?'r':'');
  st('h_dLf',dir>0?'f':dir<0?'r':'');st('h_dLr',dir<0?'f':dir>0?'r':'');st('h_dRf',dir>0?'f':dir<0?'r':'');st('h_dRr',dir<0?'f':dir>0?'r':'');
  st('h_brk',dir?'f':'');st('h_brkL',dir?'f':'');st('h_brkR',dir?'f':'');st('h_acc',(o.Y3||o.Y4||dir)?'f':'');
  /* elétrico */
  const live=S.qd1;
  st('e_bat',live?'live':'');st('e_main',live?'live':'');st('e_main2',live?'live':'');st('e_neg',live?'live':'');
  st('e_motor',press?'f':live?'live':'');st('e_chg','');
  st('e_ctl',pw?'f':'');st('e_ctl2',pw?'live':'');st('e_bus',pw?'live':'');
  for(const k in coils)st('e_'+k,o[k]?'f':pw?'live':'');
  st('e_Y7',o.Y7?'f':pw?'live':'');st('e_Y9',o.Y9?'f':pw?'live':'');
  st('e_cab',pw&&S.key==='platform'?'f':pw?'live':'');
  for(const k of ['S7','LS6','LS7','LS8','G6'])st('e_'+k,pw?'f':'');
  st('e_H5',o.H5?'f':pw?'live':'');st('e_FB',pw?'f':'');
  if(S.model==='3232'){for(const k of ['Y39','Y40'])st('e_o_'+k,o[k]?'f':pw?'live':'');for(const k of ['LF','RF','LR','RR'])st('e_o_'+k,o['Y'+({LF:35,RF:36,LR:33,RR:34}[k])]?'f':pw?'live':'');for(const k of ['PT1','PT2','PT3','PT4','S8','kp','mc','LS5'])st('e_o_'+k,pw?'f':'');
    for(const k of ['Y39','Y40','Y33','Y34','Y35','Y36'])setLit(REG[k].node,!!o[k],'#ffd43b');renderOut()}
  /* peças */
  for(const k of ['Y8','Y4','Y3','Y1','Y6','Y5','Y7','Y9'])setLit(REG[k].node,!!o[k],'#ffd43b');
  const fl=(S.flash%1)<.5;
  setLit(REG.H5.node,!!o.H5&&fl,'#ff5d5d');setLit(REG.FB.node,pw&&fl,'#ffb347');
  setLit(L16,pw&&S.key==='platform'&&S.mode==='lift','#7ee081');setLit(L17,pw&&S.key==='platform'&&S.mode==='drive','#7ee081');setLit(L21,pw&&S.torque,'#ffd43b');
  setLit(REG.U5.node,pw,'#59ff8a');setLit(REG.S7.node,S.tilt,'#ff5d5d');
  setLit(REG.BRK_L.node,!!dir,'#ff7a3d');setLit(REG.BRK_R.node,!!dir,'#ff7a3d');
  setTf(mrot,`rotateX(${(S.mspin%360).toFixed(0)}deg)`);
  /* rodas e chão */
  const wr=(S.wheel%360).toFixed(1),sr=(-S.steer).toFixed(2);
  for(const k in wheels){const w=wheels[k];setTf(w.sp,`rotateZ(${wr}deg)`);if(w.steer)setTf(w.st,`rotateY(${sr}deg)`)}
  setTf(tie,`translate3d(143px,-30px,${(S.steer/28*10).toFixed(2)}px)`);
  setTf(gw,`rotateY(${(S.psi/D).toFixed(2)}deg)`);GLR.setOff(S.px,S.pz);
  if(S.model!=='3232'&&root._t){setTf(root,'');setTf(ground,'');root._t=0}
  /* HUD */
  setTx($c('#hUp'),(S.u*100).toFixed(0));setW($c('#hUpB'),(S.u*100).toFixed(1)+'%');
  setTx($c('#hP'),S.P.toFixed(0));setW($c('#hPB'),Math.min(100,S.P/255*100).toFixed(1)+'%');
  setTx($c('#hV'),S.V.toFixed(1));setTx($c('#hSp'),Math.abs(S.v).toFixed(1));
  const dg=$('#diag'),f=S.fault,fx=f&&FB[f]&&FB[f][6];dg.classList.toggle('err',(!!f&&!fx&&pw)||!!Quiz.code);
  setTx($c('#diagTx'),Quiz.code||(!pw?'--':(f&&!fx)?f:'OK'));
  /* lâmpadas */
  const lamps=[['Energia',pw,''],['Bomba',S.pump,'o'],['Alarme',!!o.H5,'r'],['Torque alto',S.torque&&pw,'y'],['Freio solto',!!dir,'o'],['Plataforma elevada',S.u>.03,''],['Desnivelado',S.tilt,'r']].concat(S.model==='3232'?[['Estabilizadores',S.oext>.02,'y'],['Nivelada',S.lev>=1,'y'],['Elevação habilitada',outrOK()&&pw,'']]:[]);
  const lh=lamps.map(l=>`<span class="lamp ${l[1]?'on '+l[2]:''}" role="listitem" aria-label="${l[0]}: ${l[1]?'ativo':'inativo'}">${l[0]}</span>`).join('');
  if(lh!==lampsH){lampsH=lh;$c('#lamps').innerHTML=lh}
  const padT=!pw?'Gire a chave e libere a emergência para operar.':S.key==='ground'?'Solo: ▲ ▼ sobem e descem pela chave TS66.':S.mode==='lift'?'Elevação: ▲ sobe, ▼ desce. ◀ ▶ esterçam.':'Movimento: ▲ avança, ▼ ré. ◀ ▶ esterçam.';
  const oCapT=`Estabilizadores ${Math.round(S.oext*100)}% · nivelamento ${Math.round(S.lev*100)}%`+(S.eos?' · FIM DE CURSO: declive acima do limite do manual':'')+(outrOK()?' · elevação habilitada':'')+(S.oext>.02?' · movimento e direção desativados':'');
  const ffx=Quiz.code?null:faultFx();
  setTx($c('#padCap'),ffx&&(ffx.off.size||ffx.slow)?`Falha ${ffx.code}: ${ffx.mode}.`:padT);setTx($c('#oCap'),oCapT);
  const uv=(S.u*100).toFixed(1),ur=$c('#uRange');if(ur._v!==uv){ur._v=uv;ur.value=uv;ur.setAttribute('aria-valuetext',Math.round(S.u*100)+' por cento')}
}
function renderOut(){
  const pw=powered(),T=performance.now()/1000,sr=Math.sin(S.roll*D),sp=Math.sin(S.pitch*D),g={};
  const gm=Math.max(...Object.keys(OUTP).map(k=>g[k]=OUTP[k][1]*sr-OUTP[k][0]*sp));
  for(const k in OUTP)setTf(feet[k],`translate3d(0,${(S.lev>0?22+S.lev*(gm-g[k]):S.oext*22).toFixed(2)}px,0)`);
  setTf(root,`translate3d(0,${(-S.lev*gm).toFixed(2)}px,0) rotateX(${(S.roll*(1-S.lev)).toFixed(3)}deg) rotateZ(${(S.pitch*(1-S.lev)).toFixed(3)}deg)`);setTf(ground,`rotateX(${S.roll}deg) rotateZ(${S.pitch}deg)`);root._t=1;
  const ok=outrOK(),keys=['LF','RF','LR','RR'],R='#ff5d5d',G='#4ade80',L={};
  keys.forEach(k=>L[k]=!pw?null:(S.oext>=1?G:R));L.EN=pw&&ok?G:null;L.ER=pw&&!ok?R:null;
  let alarm=false;
  if(pw&&S.eos){let w=keys[0];keys.forEach(k=>{if(g[k]<g[w])w=k});L[w]=R;alarm=true}
  const f=S.fault&&FB[S.fault]&&FB[S.fault][6];
  if(f&&pw){const cyc=T%3;
    if(f.lamp){L[f.lamp]=(cyc<f.n*.5&&(cyc%.5)<.25)?R:null}
    else if(f.alt){const a=Math.floor(T*2)%2;keys.forEach(k=>L[k]=null);(f.alt==='fb'?(a?['LR','RR']:['LF','RF']):(a?['RF','RR']:['LF','LR'])).forEach(k=>L[k]=R)}
    else if(f.cw){const od=['LF','RF','RR','LR'];if(f.cw<0)od.reverse();keys.forEach(k=>L[k]=null);L[od[Math.floor(T*3)%4]]=R}
    else if(f.allred){keys.forEach(k=>L[k]=R);L.ER=R;L.EN=null;alarm=true}}
  for(const k in KLAMP)setLit(KLAMP[k],!!L[k],L[k]||'#000');
  setLit(H8n,alarm&&(T%.5<.25),R);setLit(REG.U42.node,pw,'#59ff8a');setLit(REG.U36.node,false)}
let sysTick=0;
function updateSys(){
  const o=S.out,names=[['Y8','Subida'],['Y7','Descida'],['Y9','Descida 2'],['Y6','Avanço'],['Y5','Ré'],['Y3','Giro dir.'],['Y4','Giro esq.'],['Y1','Paralelo'],['H5','Alarme'],['FB','Pisca']].concat(S.model==='3232'?[['Y40','Estender'],['Y39','Retrair'],['Y33','Est. TE'],['Y34','Est. TD'],['Y35','Est. DE'],['Y36','Est. DD']]:[]);
  const oh=names.map(([k,t])=>`<div class="out ${o[k]?'on':''}"><span>${t}</span><b>${k}</b></div>`).join('');if(oh!==outsH){outsH=oh;$c('#outs').innerHTML=oh}
  let h='Nenhuma função ativa. Bomba parada, sem fluxo.',e=powered()?'Bateria 24 V → fusível F6 → controlador U6 em espera. Disjuntor CB2 → chave KS1 → ECM U5 energizado.':'Sem energia de comando. Gire KS1, libere a emergência e conecte a bateria.';
  if(o.Y8){h='Motor M5 gira a bomba. Óleo sai pela porta P, passa pela válvula AI (Y8 energizada) e vai ao cilindro de elevação. AJ limita a pressão. A bobina Y7 fica fechada e segura a carga.';e='ECM pino A6 energiza Y8 e comanda o U6 (pinos A8 e A9). O U6 liga o motor M5 com 24 V.'}
  else if(o.Y7){h='Y7 e Y9 abrem os cilindros. O óleo volta por gravidade pelo orifício calibrado e pelo distribuidor até o tanque, passando pelo filtro. O motor não gira. O alarme H5 soa.';e='ECM pino B6 energiza Y7 (e Y9) e o alarme H5 no pino B9.'}
  else if(o.Y6||o.Y5){h=`Pressão chega à válvula AG (${o.Y6?'Y6 avanço':'Y5 ré'}) e aos motores de acionamento. A válvula AF (3,4 bar) libera os freios.${o.Y1?' Y1 (AE) coloca os motores em paralelo para mais torque.':''}`;e=`ECM pino ${o.Y6?'C6':'A7'} energiza ${o.Y6?'Y6':'Y5'}. O U6 liga o motor M5.`}
  else if(o.Y40||o.Y39){h=`A bomba entrega óleo ao distribuidor dos estabilizadores (IN). A válvula BA (${o.Y40?'Y40 estende':'Y39 retrai'}) envia o óleo aos quatro cilindros, cujas válvulas CA a CD estão abertas. BB limita a 241 bar. O restante sai por OUT.`;e=`O ECM dos estabilizadores U42 energiza ${o.Y40?'Y40 (pino C4)':'Y39 (pino C3)'} e Y33 a Y36, e liga o controlador do motor.`}
  else if(o.Y3||o.Y4){h=`Óleo passa pelo regulador AH (2,8 L/min, 103 bar), pelo disco AD e pela válvula AC (${o.Y3?'Y3 direita':'Y4 esquerda'}) até o cilindro de direção.`;e=`ECM pino ${o.Y3?'C7':'B7'} energiza ${o.Y3?'Y3':'Y4'}. O U6 liga o motor M5.`}
  setTx($c('#hydTxt'),h);setTx($c('#eleTxt'),e)}

/* ===== 14b · TREINO · o aluno recebe um código e toca na peça suspeita ===== */
const Quiz=(()=>{
  const btn=document.createElement('button');btn.type='button';btn.className='quizbtn';btn.textContent='Modo treino';
  const card=document.createElement('div');card.className='quiz';card.hidden=true;card.setAttribute('role','region');card.setAttribute('aria-label','Modo treino');
  stage.append(btn,card);
  /* peças que ficam no mesmo conjunto: qualquer uma das duas vale */
  const SAME={U5:['GRD_BOX'],GRD_BOX:['U5'],LIFT_CYL:['UP_CYL']};
  let on=false,q=null,done=false,tries=0,msg='',hint=false,hits=0,total=0,last=null;
  const pool=()=>(EDRIVE_MODEL.includes(S.model)?edrive():FAULTS).filter(f=>f[4]&&REG[f[4]]&&inModel(REG[f[4]]));
  const unmark=()=>{if(S.sel&&REG[S.sel]){REG[S.sel].node.classList.remove('sel');(REG[S.sel].lines||[]).forEach(l=>LN[l]&&LN[l].g.classList.remove('hl'))}S.sel=null;renderInfo()};
  /* sorteia primeiro a peça e depois o código, para as peças com muitos códigos não dominarem */
  function draw(){
    const L=pool(),parts=[...new Set(L.map(f=>f[4]))].filter(k=>k!==last),part=parts[Math.random()*parts.length|0],C=L.filter(f=>f[4]===part);
    q=C[Math.random()*C.length|0];last=part;done=false;tries=0;msg='';hint=false;unmark();view('iso');show()}
  function show(){
    const m=q[1].match(/^\[(.*?)\] (.*)$/),lcd=m?m[1]:'',desc=m?m[2]:q[1],r=REG[q[4]];
    card.innerHTML=`<div class="qh"><b>Treino</b><span>${hits} de ${total} na primeira tentativa</span><button type="button" data-q="stop" aria-label="Sair do treino">✕</button></div>
      <div class="qc">${q[0]}</div>${lcd?`<div class="lcd">${lcd}</div>`:''}
      ${done||hint||!lcd?`<p>${desc}</p>`:''}
      ${done?`<p><b>Peça:</b> ${r.code} · ${r.name}</p><p><b>Causa provável:</b> ${q[2]}</p><p>${q[3]}</p>`:'<p class="qs">Toque na peça suspeita no modelo 3D ou num rótulo.</p>'}
      <p class="qm" role="status">${msg}</p>
      <div class="qb">${done?'<button type="button" data-q="next">Próximo código</button><button type="button" data-q="part">Ver peça</button>'
        :`${lcd&&!hint?'<button type="button" data-q="hint">Dica</button>':''}<button type="button" data-q="give">Mostrar resposta</button>`}</div>`}
  function reveal(){done=true;total++;select(q[4],true);show()}
  function answer(id){
    if(!REG[id])return;
    if(id===q[4]||(SAME[q[4]]||[]).includes(id)){if(!tries)hits++;msg=`<span class="ok">Certo!</span>${tries?` Acertou na ${tries+1}ª tentativa.`:''}`;reveal()}
    else{tries++;const tl={hyd:'hidráulico',ele:'elétrico',mec:'estrutural'}[REG[q[4]].layer];
      msg=`<span class="no">Não é ${REG[id].code}.</span> ${tries>=2?`A peça é do grupo ${tl}.`:'Tente de novo.'}`;show()}
    A11y.say(card.querySelector('.qm').textContent)}
  function start(){if(!pool().length)return;Diag.stop();setFault(null);setLayer('all');on=true;hits=total=0;last=null;card.hidden=false;btn.hidden=true;draw()}
  function stop(){if(!on)return;on=false;q=null;card.hidden=true;btn.hidden=false;unmark()}
  btn.onclick=start;
  card.onclick=e=>{const b=e.target.closest('[data-q]');if(!b)return;const a=b.dataset.q;
    if(a==='stop')stop();else if(a==='next')draw();else if(a==='hint'){hint=true;show()}else if(a==='give'){msg='';reveal()}else if(a==='part')select(q[4],true)};
  return{stop,answer,get on(){return on},get waiting(){return on&&!done},get code(){return on&&q?q[0]:null}}})();

/* ===== 14c · DIAGNÓSTICO passo a passo dos códigos H e P (manual 1272217PBGT, págs. 177 a 179) ===== */
const Diag=(()=>{
  /* pino do GCON e fio: Mapa E/S do GCON */
  const PINO={};
  [['J2-01','18 OR','H001 H002 H003'],['J2-02','18 OR/BK','H009 H078'],['J2-06','18 WH','H013 H014 H015'],['J2-10','18 WH/BK','H019 H020 H021'],
   ['J2-04','18 BL','H027 H081'],['J2-03','18 BL/BK','H030 H080'],['J2-05','18 RD/WH','H033 H079'],['J4-11','18 GR','H049 H050 H051'],['J4-12','18 GR/BK','H052 H053 H054'],
   ['J4-07','18 RD/WH','H057 H074 '],['J4-09','18 BL/WH','H060 H075'],['J4-08','18 OR/WH','H063 H076'],['J4-10','18 GR/WH','H066 H077'],
   ['J2-08','18 GR/WH','H067 H069'],['J2-11','18 GR','H070 H072'],['J3-03','14 RD','P001 P003'],['J3-04','18 WH','P004 P005 P006'],['J3-02','18 BL','P007 P009'],
   ['J1-03','18 WH','P013 P015'],['J1-02','18 RD','P018 P019'],['J3-07','18 OR','F003'],['J3-05','18 OR/RD','F005'],['J3-08','18 RD/BK','F007'],
   ['J3-09','18 BL/WH','F008 F009'],['J3-10','18 OR/WH','F010 F011'],['J4-01','18 WH','F016 F017'],['J4-02','18 OR','F018 F019'],['J4-03','18 BL','F020 F021'],['J4-04','18 GR','F022 F023']
  ].forEach(([pin,fio,cs])=>cs.trim().split(' ').forEach(c=>PINO[c]=[pin,fio]));
  /* resistência típica do dispositivo (etapa 1) */
  const RES={};
  [['25 Ω','válvula solenoide de subida','H001 H002 H003'],['6,25 Ω','válvula solenoide de descida','H009 H078'],['27,2 Ω','válvula solenoide de acionamento','H013 H014 H015 H019 H020 H021'],
   ['19 Ω','válvula solenoide de direção','H027 H030 H080 H081'],['5,7 kΩ','controlador do motor, habilitar','H067 H069'],['5,7 kΩ','controlador do motor, acelerador (no manual, "carburador")','H070 H072'],
   ['1,0 Ω','buzina','P004 P005 P006'],['acima de 1 MΩ','alarme do GCON','P007 P009']
  ].forEach(([v,n,cs])=>cs.split(' ').forEach(c=>RES[c]=[v,n]));
  /* o manual só dá o procedimento para H e P; os P acima de P040 não constam nele */
  const tem=c=>/^H/.test(c)||(/^P/.test(c)&&+c.slice(1)<=40);
  const semPeca=c=>/^P0(01|03|13|15|18|19)$/.test(c);   /* falhas de alimentação: não há um dispositivo único para medir */
  function passos(c){
    const [pin,fio]=PINO[c]||[],r=RES[c],lcd=FB[c][1],L=[];
    const alvo=pin?`o pino ${pin} do GCON (fio ${fio})`:'o pino do circuito (consulte o Mapa E/S do GCON)';
    if(!semPeca(c))L.push({t:'Verifique o dispositivo',ruim:'Substitua o dispositivo com falha.',
      li:['Desconecte o conector do dispositivo com falha.','Meça com o multímetro a resistência entre os dois terminais do dispositivo.',
        r?`Valor esperado: <b>${r[0]}</b> (${r[1]}).`:'O manual não informa a resistência típica deste dispositivo.']});
    L.push({t:'Verifique o chicote',ruim:'Substitua ou repare o chicote.',
      li:['Desconecte os conectores J1, J2 e J3 do ECM do GCON'+(pin&&pin[1]==='4'?' e o J4, onde está este circuito':'')+'.','Desconecte o conector do dispositivo com falha.',
        `Continuidade entre ${alvo} e o lado do sinal do dispositivo. Esperado: <b>perto de 0 Ω</b>.`,
        'Continuidade entre o retorno do dispositivo e o terra do sistema. Esperado: <b>perto de 0 Ω</b>.',
        'Resistência entre retorno e sinal no plugue do chicote. Esperado: <b>1 MΩ ou mais</b>.']});
    const neg=/BAT-/.test(lcd),pos=/BAT\+/.test(lcd),aberto=/OPEN/.test(lcd),li=['Desconecte os conectores J1, J2 e J3 do ECM do GCON.'];
    if(neg||(!pos&&!aberto))li.push(`Curto com terra: meça entre J1-7 (terra) e ${alvo}. Esperado: <b>acima de 5 kΩ</b>.`);
    if(pos||(!neg&&!aberto))li.push(`Curto com B+: meça entre J1-12 (alimentação) e ${alvo}. Esperado: <b>acima de 50 kΩ</b>.`);
    if(aberto)li.push('O manual só dá medições de curto-circuito nesta etapa, não de circuito aberto.');
    L.push({t:'Verifique o ECM do GCON',ruim:'Substitua o ECM do GCON.',li,aberto});
    return L}
  const card=document.createElement('div');card.className='quiz';card.hidden=true;card.setAttribute('role','region');card.setAttribute('aria-label','Diagnóstico passo a passo');
  stage.append(card);
  let code=null,L=[],i=0,fim='';
  function show(){
    const p=L[i];
    card.innerHTML=`<div class="qh"><b>Diagnóstico ${code}</b><span>${fim?'conclusão':`etapa ${i+1} de ${L.length}`}</span><button type="button" data-d="x" aria-label="Fechar diagnóstico">✕</button></div>
      ${fim?`<p class="qm">${fim}</p>`:`<p><b>${p.t}</b></p><ol>${p.li.map(x=>`<li>${x}</li>`).join('')}</ol>`}
      <div class="qb">${fim?'<button type="button" data-d="again">Recomeçar</button>':`<button type="button" data-d="ok">${p.aberto?'Sem defeito aparente':'Dentro do esperado'}</button><button type="button" data-d="bad">${p.aberto?'Defeito no ECM':'Fora do esperado'}</button>`}${i&&!fim?'<button type="button" data-d="back">Voltar</button>':''}</div>`;
    card.scrollTop=0}
  function start(c){if(!tem(c))return;Quiz.stop();if(S.fault!==c)setFault(c);code=c;L=passos(c);i=0;fim='';card.hidden=false;stage.classList.add('diagon');show();
    stage.scrollIntoView({block:'nearest',behavior:'smooth'})}
  function stop(){code=null;card.hidden=true;stage.classList.remove('diagon')}
  card.onclick=e=>{const b=e.target.closest('[data-d]');if(!b)return;const a=b.dataset.d;
    if(a==='x')return stop();
    if(a==='again'){i=0;fim=''}else if(a==='back')i--;else if(a==='bad')fim=`<span class="no">Encontrado:</span> ${L[i].ruim}`;
    else if(i<L.length-1)i++;else fim='As etapas não mostraram defeito. O manual não indica outra etapa: revise conexões e conectores e, se o código continuar, fale com o suporte da Genie.';
    show();A11y.say(card.textContent)};
  function extra(c){
    if(!/^[HPUFC]\d{3}$/.test(c))return'';
    if(tem(c))return`<button class="chip" data-diag="${c}" style="margin-top:8px">Diagnóstico passo a passo</button>`;
    const pin=PINO[c];
    return`<br><small>O manual não traz passo a passo para este código.${pin?` Pino do GCON: ${pin[0]}, fio ${pin[1]}.`:''}</small>`}
  return{start,stop,extra}})();

/* ===== 15 · LOOP DE ANIMAÇÃO ===== */
let t0=performance.now(),frame=0;
document.addEventListener('visibilitychange',()=>{t0=performance.now()});
function platAnim(dt){const f=platFx,k=1-Math.exp(-dt*3.5);let ch=false;
  if(f.e!==f.eT){f.e=Math.abs(f.eT-f.e)<.002?f.eT:f.e+(f.eT-f.e)*k;ch=true}
  if(f.g!==f.gT){f.g=Math.abs(f.gT-f.g)<.002?f.gT:f.g+(f.gT-f.g)*k;ch=true}
  if(ch||!f._i){f._i=1;setTf(f.ext,`translate3d(${(f.e*134).toFixed(1)}px,0,0)`);setTf(f.extR,`translate3d(0,-8px,0) scale3d(1,${Math.max(.001,f.e).toFixed(3)},1)`);setTf(pedRod,`translate3d(${(f.e*134).toFixed(1)}px,0,0)`);setTf(f.gate,`translate3d(-166px,-8px,-83px) rotateY(${(-105*f.g).toFixed(1)}deg)`)}}
function loop(t){
  const dt=Math.min(.1,(t-t0)/1000);t0=t;
  step(dt);platAnim(dt);
  const k=1-Math.exp(-dt*6);
  /* inércia da câmera depois de soltar o arraste */
  if(!ptrs.size&&(Math.abs(vel.x)>.5||Math.abs(vel.y)>.5)){tgt.ry+=vel.x*dt;tgt.rx=clamp(tgt.rx+vel.y*dt,-90,0);const d=Math.exp(-dt*4);vel.x*=d;vel.y*=d}
  /* suavização exponencial independente da taxa de quadros, com "snap" para a câmera repousar (sem escrita no DOM) */
  for(const p of CAMK){const e=p==='zoom'?.0005:(p==='rx'||p==='ry')?.01:.05;cam[p]=Math.abs(tgt[p]-cam[p])<e?tgt[p]:lerp(cam[p],tgt[p],k)}
  if(!S.sel&&!S.fault&&!ptrs.size&&tgt.rx>-80){const g=autoTy();tgt.ty=Math.abs(g-tgt.ty)<.05?g:lerp(tgt.ty,g,.05)}
  if(autoZ&&!S.sel&&!S.fault){if(lastAutoZ&&Math.abs(tgt.zoom-lastAutoZ)>1e-6)autoZ=false;else{const z=VIEWS[curView].z*bz()*fitZ();tgt.zoom=lastAutoZ=z}}
  applyCam();
  if(S.u!==S._u){scissor();S._u=S.u}
  render();
  Sound.update(S,S.out,powered(),S.flash%1<.5);
  GLR.draw(t);
  if(++frame%6===0){liveInfo();updateSys()}
  requestAnimationFrame(loop)}

/* ===== 15b · DESEMPENHO · modo leve (manual ou automático) ===== */
const Perf=(()=>{const KEY='sim-lite';let mode='auto',on=false;
  try{mode=localStorage.getItem(KEY)||'auto'}catch(e){}
  const btn=document.getElementById('liteBtn');
  const paint=()=>{document.body.classList.toggle('lite',on);if(btn){btn.setAttribute('aria-pressed',on);btn.textContent=on?'Modo leve: lig.':'Modo leve: desl.'}};
  const set=(v,save)=>{on=v;GLR.setLite(v);paint();if(save){mode=v?'on':'off';try{localStorage.setItem(KEY,mode)}catch(e){}}};
  if(btn)btn.onclick=()=>{set(!on,true);A11y.say(on?'Modo leve ligado: menos detalhes, mais fluidez.':'Modo leve desligado: todos os detalhes.')};
  if(mode==='on')set(true);else paint();
  /* sonda de quadros: se a média ficar abaixo de ~40 fps nos primeiros segundos, liga sozinho */
  if(mode==='auto'){let n=0,t1=0,t0=0;const probe=t=>{if(document.hidden){t0=0;n=0;requestAnimationFrame(probe);return}
      if(!t0){t0=t;n=0}else n++;
      if(t-t0>3500){const fps=n*1000/(t-t0);if(fps<40&&!on){set(true);A11y.say('Modo leve ligado automaticamente para manter a fluidez. Dá para desligar no botão Modo leve.')}return}
      requestAnimationFrame(probe)};setTimeout(()=>requestAnimationFrame(probe),1500)}
  return{set,get on(){return on}}})();

/* ===== 16 · INICIALIZAÇÃO ===== */
const saved=Store.load();
Store.quiet=true;
setModel(MODELS[saved.model]?saved.model:'3246');buildSchem();updateSys();Object.assign(cam,tgt);
S.key='platform';$$('#keySeg button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.k==='platform'));
Store.quiet=false;
restorePrefs(saved);
setTx($c('#padCap'),'Gire a chave e libere a emergência para operar.');
booted=true;
requestAnimationFrame(loop);
/* seleção programável por URL hash simples */
if(location.hash.length>1){const id=decodeURIComponent(location.hash.slice(1));if(REG[id])setTimeout(()=>select(id,true),100)}

/* ===== API de depuração/testes (não usada pela interface) ===== */
window.GS={S,REG,LN,GEO,MODELS,FAULTS,FOUT,FB,Store,Sound,Touch,A11y,Schem,
  Scene:{node,box,cyl,pin,setSeg},GL:GLR,Camera:{cam,tgt,view,focusOn,applyCam},
  Logic:{ecm,step,powered,outrOK},Render:{render,renderOut,updateSys},
  UI:{select,tab,setModel,setFault,Panels,setSound,setLayer,setShell,setPins}};

})();
