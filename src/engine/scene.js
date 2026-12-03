// @ts-nocheck — imperative Three.js scene, typed through ./index.d.ts
import * as THREE from 'three';
import {Sky} from 'three/examples/jsm/objects/Sky.js';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import {ImprovedNoise} from 'three/examples/jsm/math/ImprovedNoise.js';
import {mergeGeometries,mergeVertices} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {EffectComposer} from 'three/examples/jsm/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/examples/jsm/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import {OutputPass} from 'three/examples/jsm/postprocessing/OutputPass.js';
import {SMAAPass} from 'three/examples/jsm/postprocessing/SMAAPass.js';
import {ShaderPass} from 'three/examples/jsm/postprocessing/ShaderPass.js';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {phaseOf,layersOf} from '@/lib/weather/model';

/**
 * Creates the 3D weather scene on the given canvas.
 * @param {HTMLCanvasElement} canvas
 * @param {{initialWeather: import('@/lib/weather/model').WeatherState, modelUrl: string, pixel?: boolean, pixelSize?: number, test?: boolean, onReady?: () => void}} opts
 */
export function createWeatherScene(canvas,{initialWeather,modelUrl,pixel=true,pixelSize=2,test=false,onReady}={}){
const TEST=test;
let pixelOn=pixel,raf=0,disposed=false;
const APP={};
/* =============== helpers =============== */
const hex=h=>[parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16)];
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)};
const lerp=(a,b,t)=>a+(b-a)*t;
const setC=(c,a)=>c.setRGB(a[0]/255,a[1]/255,a[2]/255,THREE.SRGBColorSpace);
const pad=n=>String(n).padStart(2,'0');
const fmtH=h=>{h=((h%24)+24)%24;return pad(Math.floor(h))+':'+pad(Math.round((h%1)*60)%60)};
function rng(seed){return()=>{seed=(seed*16807)%2147483647;return(seed-1)/2147483646}}
const R=rng(20261115);
const perlin=new ImprovedNoise();
const N2=(x,z,y=0)=>perlin.noise(x,y,z);
function fbm(x,z,o=5){let a=0,f=1,amp=1,s=0;for(let i=0;i<o;i++){a+=N2(x*f,z*f,i*7.1)*amp;s+=amp;f*=2.03;amp*=.5}return a/s}
function ridged(x,z){let a=0,f=1,amp=1;for(let i=0;i<5;i++){a+=(1-Math.abs(N2(x*f,z*f,3+i*5.3)))**2*amp;f*=2.1;amp*=.5}return a}

/* =============== weather → visual targets =============== */
let S=null,prevKind='';
const GREY={day:['#8a929d','#c4c9cf'],dawn:['#6f6c80','#a9989a'],dusk:['#4a4358','#857078'],night:['#0c0e18','#1c2030']};
const NIGHTSKY=['#0a1436','#2a3a78'];
const HORIZON={day:[196,218,236],dawn:[236,186,160],dusk:[214,140,118],night:[22,28,52]};
const P={bare:0,drift:0,puddle:0,dryFl:0,hay:0,litter:0,petals:0,snowman:0,drizzle:0,hail:0,ice:0,blizzard:0,heat:0,frost:0,dust:0,smog:0,leafT:[1,1,1],pineT:[1,1,1],terrT:[1,1,1],grB:[46,87,20],grT:[159,191,69],grD:[194,180,98],growW:1,bfly:0,ffly:0,aur:0,autumnLeaf:0,domeTop:[0,0,0],domeBot:[0,0,0],domeOp:0,fogCol:[196,218,236],fogD:.0012,oc:0,cloud:.35,rain:0,snow:0,wind:0,fog:0,gs:0,wet:0,grow:1,stars:0,storm:0,turb:2.5};
let T={...P};

const SEASON={
 summer:{leaf:[1,1,1],pine:[1,1,1],terr:[1,1,1],gb:[46,87,20],gt:[159,191,69],gd:[194,180,98]},
 spring:{leaf:[.82,1.15,.78],pine:[.95,1.08,.95],terr:[.93,1.08,.9],gb:[52,104,26],gt:[166,216,84],gd:[178,206,104]},
 autumn:{leaf:[5.4,1.75,.32],pine:[1.05,1,.9],terr:[1.3,1.0,.66],gb:[84,80,36],gt:[200,164,82],gd:[214,170,92]},
 winter:{leaf:[2.2,1.25,1.1],pine:[.85,.9,.9],terr:[1.12,1.03,.92],gb:[82,84,60],gt:[164,154,112],gd:[176,164,124]}};

function targetFor(s){
 const k=layersOf(s),ph=phaseOf(s.hour,s.sr,s.ss),oc=k.oc||0,night=ph==='night',SE=SEASON[s.season]||SEASON.summer,se=s.season;
 const warmSeason=se==='summer'||se==='spring',dry=!k.rain&&!k.storm&&k.fog<.5,snowy=k.snow>0;
 let dTop,dBot,dOp;
 if(night){dTop=mix(hex(NIGHTSKY[0]),hex(GREY.night[0]),oc);dBot=mix(hex(NIGHTSKY[1]),hex(GREY.night[1]),oc);dOp=.93}
 else if(ph==='day'){dTop=mix([52,118,212],hex(GREY.day[0]),oc);dBot=mix([166,204,240],hex(GREY.day[1]),oc);dOp=.5+.44*oc+.055*smooth(.88,1,oc)}
 else{dTop=hex(GREY[ph][0]);dBot=hex(GREY[ph][1]);dOp=oc*.94+.055*smooth(.88,1,oc)}
 let hz=mix(HORIZON[ph],mix(hex(GREY[ph][1]),[200,204,210],k.fog),Math.min(1,Math.max(oc*1.1,k.fog)));
 let fd=.0011+oc*.0012;if(k.rain)fd+=.004*k.rain;if(k.snow)fd+=.006*k.snow;fd=lerp(fd,.03,k.fog);
 if(k.dust){const ds=k.dust;hz=mix(hz,night?[60,45,30]:[204,152,96],ds*.9);fd+=ds*.014;dBot=mix(dBot,night?[50,38,26]:[210,160,104],ds*.85);dTop=mix(dTop,night?[30,24,20]:[166,126,86],ds*.7);dOp=Math.max(dOp,ds*.9)}
 if(k.blizzard){hz=mix(hz,night?[40,46,62]:[226,231,239],k.blizzard*.8);fd+=k.blizzard*.012}
 if(k.heat&&!night){hz=mix(hz,[228,220,198],k.heat*.32);dBot=mix(dBot,[214,222,228],k.heat*.28)}
 if(k.smog){const sm=k.smog;hz=mix(hz,night?[48,48,52]:[158,157,154],sm*.9);fd+=sm*.009;dBot=mix(dBot,night?[44,44,48]:[172,170,166],sm*.8);dTop=mix(dTop,night?[26,26,30]:[140,140,140],sm*.6);if(!night)dOp=Math.max(dOp,sm*.8)}
  {const wo=Math.max(k.fog,k.blizzard*.9);if(wo>0){dBot=mix(dBot,hz,wo);dTop=mix(dTop,mix(hz,dTop,.25),wo);dOp=Math.max(dOp,wo*.99)}}
 return{drizzle:k.drizzle,hail:k.hail,ice:k.ice,blizzard:k.blizzard,heat:k.heat,frost:k.frost,dust:k.dust,smog:k.smog,domeTop:dTop,domeBot:dBot,domeOp:dOp,fogCol:hz,fogD:fd,oc,cloud:k.cl||0,rain:k.rain||0,snow:k.snow||0,
  wind:Math.max(k.wind||0,clamp((s.wind-10)/45,0,1)*.8),fog:k.fog||0,
  gs:(k.ice&&!snowy)?.08:k.hail?Math.max(.38*k.hail,(snowy||s.temp<=-4)?1:0):(snowy||s.temp<=-4||(se==='winter'&&s.temp<=1))?1:(s.temp<=0?.35:0),wet:Math.max(se==='spring'&&!snowy&&s.temp>0?.38:0,k.ice?1:k.rain?Math.min(1,.45+k.rain*.7):(snowy?.25:0)),
  grow:((se==='summer'&&s.temp>4)||(se==='autumn'&&s.temp>-6))&&!snowy?1:0,
  bare:se==='winter'?1:0,drift:(se==='winter'&&(snowy||s.temp<=1))?1:0,snowman:(se==='winter'&&(snowy||s.temp<=1))?1:0,
  puddle:((se==='spring'&&s.temp>0&&!snowy)||(k.rain>.3&&!snowy))?1:0,dryFl:se==='autumn'?1:0,hay:(se==='autumn'&&!snowy)?1:0,litter:(se==='autumn'&&!snowy)?1:0,
  petals:(se==='spring'&&!k.rain&&!snowy&&s.temp>5)?1:0,growW:(warmSeason&&s.temp>2&&!snowy)?1:0,
  leafT:SE.leaf,pineT:SE.pine,terrT:mix(SE.terr,[1.18,1.06,.78],k.heat*.45),grB:mix(SE.gb,[96,92,40],k.heat*.3),grT:mix(SE.gt,[212,190,108],k.heat*.42),grD:mix(SE.gd,[222,198,120],k.heat*.4),
  bfly:(warmSeason&&!night&&ph!=='dusk'&&s.temp>13&&dry&&!snowy&&oc<.7&&k.smog<.5&&k.wind<.6)?1:0,
  ffly:(warmSeason&&night&&s.temp>9&&dry&&!snowy)?1:0,
  aur:(night&&oc<.35&&k.smog<.4&&(se==='winter'||se==='autumn'||s.temp<0))?1:0,
  autumnLeaf:(se==='autumn'&&!k.snow)?1:0,stars:night?clamp(1-oc*1.2-k.smog*.8,0,1):0,storm:k.storm||0,turb:1.8+oc*10+k.smog*12};
}

function lerpP(f,fs){for(const key in T){const t=T[key];const ff=(key==='bare'||key==='drift'||key==='puddle'||key==='dryFl'||key==='hay'||key==='litter'||key==='snowman'||key==='gs'||key==='wet'||key==='grow'||key==='growW'||key==='leafT'||key==='terrT'||key==='grB'||key==='grT'||key==='grD'||key==='pineT')?fs:f;if(Array.isArray(t))P[key]=mix(P[key],t,ff);else P[key]+=(t-P[key])*ff}}
/* =============== renderer / scene =============== */
const renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.6));
renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=.55;
renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
const scene=new THREE.Scene();
scene.fog=new THREE.FogExp2(0xc4dbec,.0012);
const camera=new THREE.PerspectiveCamera(42,1,.1,12000);
const controls=new OrbitControls(camera,canvas);
controls.enableDamping=true;controls.dampingFactor=.06;controls.enablePan=false;
controls.minDistance=3;controls.maxDistance=40;controls.maxPolarAngle=1.72;controls.minPolarAngle=1.15;

/* shared weather uniforms injected into standard materials */
const U={uIce:{value:0},uFrost:{value:0},uTime:{value:0},uWind:{value:0},uSnow:{value:0},uWet:{value:0},uCloudOff:{value:new THREE.Vector2()},uCloudCov:{value:0},uSunVis:{value:1}};
const GLSL_NOISE=`float hsh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}\nfloat vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hsh(i),hsh(i+vec2(1.,0.)),f.x),mix(hsh(i+vec2(0.,1.)),hsh(i+vec2(1.,1.)),f.x),f.y);}\nfloat fbm2(vec2 p){return vn(p)*.5+vn(p*2.03+7.1)*.25+vn(p*4.07+3.3)*.125+vn(p*8.1+1.7)*.0625;}\nfloat cloudShadow(vec2 xz,vec2 off,float cov){float n=fbm2((xz+off)*.0045);return smoothstep(.62-cov*.22,.78-cov*.2,n);}\n`;
const UG={value:1},UGW={value:1};// grow (sunflowers / wildflowers)
let broadMesh,terrainMat,broadMat,pineMat2,grassGeo,grassFull=0;
function weatherize(mat,{sway=0,mode='world',snow=1,wet=1,grow=false,leafy=0,puddle=false}={}){
 mat.onBeforeCompile=sh=>{
  Object.assign(sh.uniforms,U);sh.uniforms.uSway={value:sway};sh.uniforms.uGrow=grow==='wild'?UGW:(grow?UG:{value:1});
  sh.vertexShader='uniform float uTime,uWind,uSway,uGrow;\nvarying float vUp;\nvarying vec3 vWP;\n'+sh.vertexShader
  .replace('#include <beginnormal_vertex>',`#include <beginnormal_vertex>
   #ifdef USE_INSTANCING
    vUp=normalize(mat3(modelMatrix)*mat3(instanceMatrix)*objectNormal).y;
   #else
    vUp=normalize(mat3(modelMatrix)*objectNormal).y;
   #endif`)
  .replace('#include <project_vertex>',`
   vec4 mvPosition=vec4(transformed,1.0);
   #ifdef USE_INSTANCING
    mvPosition=instanceMatrix*mvPosition;
    vec4 org=modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.);
   #else
    vec4 org=modelMatrix*vec4(0.,0.,0.,1.);
   #endif
   vec4 wp=modelMatrix*mvPosition;
   ${mode==='world'?'float hh=max(wp.y,0.);':'float hh=max(wp.y-org.y,0.);'}
   float ph=uTime*1.7+org.x*.37+org.z*.23;
   float gust=.55+.45*sin(uTime*.6+org.x*.05);
   wp.x+=uSway*hh*hh*(sin(ph)*.5+.6)*(.03+uWind*.16*gust);
   wp.z+=uSway*hh*hh*cos(ph*.73)*.015*(.3+uWind);
   wp.y*=uGrow; wp.xz=org.xz+(wp.xz-org.xz)*max(uGrow,.001);
   vWP=wp.xyz;
   mvPosition=viewMatrix*wp;
   gl_Position=projectionMatrix*mvPosition;`);
  sh.fragmentShader='uniform float uSnow,uWet,uCloudCov,uSunVis,uIce,uFrost;\nuniform vec2 uCloudOff;\nvarying float vUp;\nvarying vec3 vWP;\n'+GLSL_NOISE+sh.fragmentShader
  .replace('#include <color_fragment>',`#include <color_fragment>
   diffuseColor.rgb*=1.0-.42*uWet*${wet.toFixed(2)};
   float pd=${puddle?'smoothstep(.5,.66,fbm2(vWP.xz*.21))*smoothstep(.3,1.,uWet)':'0.'};diffuseColor.rgb*=1.-.3*pd;
   ${leafy?`float lf=vn(vWP.xz*3.1+vWP.y*2.3)*.6+vn(vWP.xy*7.3+vWP.z*1.7)*.4;diffuseColor.rgb*=mix(1.,.55+.9*lf,${leafy.toFixed(2)});`:''}
   diffuseColor.rgb*=1.-.42*uSunVis*cloudShadow(vWP.xz,uCloudOff,uCloudCov);
   float snowAmt=clamp(uSnow*${snow.toFixed(2)}*smoothstep(.25,.75,vUp),0.,1.);
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.86,.9,.97),snowAmt);
   float icA=uIce*${snow.toFixed(2)};diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.82,.92,1.08)+.05,icA*.6);
   float frA=uFrost*${snow.toFixed(2)}*smoothstep(.05,.8,vUp)*(.45+.55*vn(vWP.xz*7.+vWP.y*5.));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.9,.93,.98),frA*.6);`)
  .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
   roughnessFactor=mix(roughnessFactor,.08,uWet*${wet.toFixed(2)}*(1.-snowAmt));roughnessFactor=mix(roughnessFactor,.015,pd*(1.-snowAmt));roughnessFactor=mix(roughnessFactor,.03,icA*(1.-snowAmt));`);
 };
 return mat;
}

/* =============== procedural textures =============== */
function cnv(w,h,f,srgb=true){const c=document.createElement('canvas');c.width=w;c.height=h;f(c.getContext('2d'),w,h);const t=new THREE.CanvasTexture(c);if(srgb)t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;return t}
function wrapBlob(x,w,h,cx,cy,r,col){for(const ox of[-w,0,w])for(const oy of[-h,0,h]){const g=x.createRadialGradient(cx+ox,cy+oy,0,cx+ox,cy+oy,r);g.addColorStop(0,col);g.addColorStop(1,'rgba(0,0,0,0)');x.fillStyle=g;x.fillRect(cx+ox-r,cy+oy-r,r*2,r*2)}}
const asphaltTex=cnv(512,512,(x,w,h)=>{
 x.fillStyle='#5a5b60';x.fillRect(0,0,w,h);
 for(let i=0;i<70;i++)wrapBlob(x,w,h,R()*w,R()*h,20+R()*90,R()<.5?'rgba(25,25,30,.18)':'rgba(140,140,145,.12)');
 const id=x.getImageData(0,0,w,h),d=id.data;for(let i=0;i<d.length;i+=4){const n=(R()-.5)*46+(R()<.02?40:0);d[i]+=n;d[i+1]+=n;d[i+2]+=n}x.putImageData(id,0,0);
 for(const u of[.2,.31,.69,.8]){const g=x.createLinearGradient((u-.06)*w,0,(u+.06)*w,0);g.addColorStop(0,'rgba(20,20,24,0)');g.addColorStop(.5,'rgba(20,20,24,.22)');g.addColorStop(1,'rgba(20,20,24,0)');x.fillStyle=g;x.fillRect((u-.06)*w,0,.12*w,h)}
 for(const u of[.015,.985]){const g=x.createLinearGradient((u-.03)*w,0,(u+.03)*w,0);g.addColorStop(0,'rgba(120,115,105,0)');g.addColorStop(.5,'rgba(120,115,105,.35)');g.addColorStop(1,'rgba(120,115,105,0)');x.fillStyle=g;x.fillRect((u-.03)*w,0,.06*w,h)}
 x.strokeStyle='rgba(25,25,28,.55)';x.lineWidth=1.3;for(let i=0;i<9;i++){x.beginPath();let px=R()*w,py=R()*h;x.moveTo(px,py);for(let k=0;k<14;k++){px+=(R()-.5)*34;py+=(R()-.3)*30;x.lineTo(px,py)}x.stroke()}
});asphaltTex.wrapS=asphaltTex.wrapT=THREE.RepeatWrapping;
function heightCanvas(w,h,f){const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');f(x,w,h);const d=x.getImageData(0,0,w,h).data,hf=new Float32Array(w*h);for(let i=0;i<w*h;i++)hf[i]=d[i*4]/255;return hf}
function normalFromHeight(hf,w,h,st){return cnv(w,h,(x)=>{const id=x.createImageData(w,h),d=id.data;for(let j=0;j<h;j++)for(let i=0;i<w;i++){const l=hf[j*w+(i-1+w)%w],r=hf[j*w+(i+1)%w],u=hf[((j-1+h)%h)*w+i],dn=hf[((j+1)%h)*w+i];const nx=(l-r)*st,ny=(u-dn)*st,L=Math.hypot(nx,ny,1),k=(j*w+i)*4;d[k]=(nx/L*.5+.5)*255;d[k+1]=(ny/L*.5+.5)*255;d[k+2]=(1/L*.5+.5)*255;d[k+3]=255}x.putImageData(id,0,0)},false)}
const asphaltN=(()=>{const hf=heightCanvas(512,512,(x,w,h)=>{x.fillStyle='#808080';x.fillRect(0,0,w,h);for(let i=0;i<9000;i++){const v=R()<.5?40:200;x.fillStyle=`rgba(${v},${v},${v},${.25+R()*.5})`;const r=.6+R()*1.8;x.beginPath();x.arc(R()*w,R()*h,r,0,7);x.fill()}for(let i=0;i<40;i++)wrapBlob(x,w,h,R()*w,R()*h,20+R()*60,'rgba(255,255,255,.12)')});return normalFromHeight(hf,512,512,3.2)})();
asphaltN.wrapS=asphaltN.wrapT=THREE.RepeatWrapping;
const groundN=(()=>{const hf=heightCanvas(256,256,(x,w,h)=>{x.fillStyle='#808080';x.fillRect(0,0,w,h);for(let i=0;i<500;i++)wrapBlob(x,w,h,R()*w,R()*h,3+R()*18,R()<.5?'rgba(255,255,255,.35)':'rgba(0,0,0,.35)')});return normalFromHeight(hf,256,256,2.2)})();
groundN.wrapS=groundN.wrapT=THREE.RepeatWrapping;groundN.repeat.set(320,320);
const groundTex=cnv(512,512,(x,w,h)=>{
 x.fillStyle='#d8d8d8';x.fillRect(0,0,w,h);
 for(let i=0;i<260;i++)wrapBlob(x,w,h,R()*w,R()*h,8+R()*60,R()<.55?'rgba(70,80,40,.22)':'rgba(255,250,215,.2)');
 const id=x.getImageData(0,0,w,h),d=id.data;for(let i=0;i<d.length;i+=4){const n=(R()-.5)*70;d[i]+=n;d[i+1]+=n;d[i+2]+=n*.8}x.putImageData(id,0,0);
});groundTex.wrapS=groundTex.wrapT=THREE.RepeatWrapping;groundTex.repeat.set(320,320);
const sunflowerTex=cnv(256,256,(x)=>{
 x.translate(128,128);
 for(let ring=0;ring<2;ring++){const n=24,len=ring?98:90,wd=ring?15:17;
  for(let i=0;i<n;i++){x.save();x.rotate((i+ring*.5)/n*Math.PI*2+R()*.06);const g=x.createLinearGradient(0,30,0,len);g.addColorStop(0,ring?'#f2a20d':'#e8930a');g.addColorStop(.5,'#ffc61f');g.addColorStop(1,'#ffdc4a');x.fillStyle=g;
   x.beginPath();x.moveTo(0,30);x.quadraticCurveTo(wd,len*.55,1,len+R()*8);x.quadraticCurveTo(-wd,len*.55,0,30);x.fill();
   x.strokeStyle='rgba(180,110,0,.35)';x.lineWidth=1.5;x.beginPath();x.moveTo(0,34);x.lineTo(0,len*.9);x.stroke();x.restore()}}
 const g=x.createRadialGradient(0,0,0,0,0,48);g.addColorStop(0,'#3a2410');g.addColorStop(.75,'#5b3a18');g.addColorStop(1,'#3a2410');x.fillStyle=g;x.beginPath();x.arc(0,0,48,0,7);x.fill();
 const gold=Math.PI*(3-Math.sqrt(5));for(let i=0;i<420;i++){const r=Math.sqrt(i/420)*45,a=i*gold;x.fillStyle=i%3?'rgba(110,70,25,.9)':'rgba(30,18,8,.9)';x.beginPath();x.arc(Math.cos(a)*r,Math.sin(a)*r,1.6,0,7);x.fill()}
});
const seedTex=cnv(256,256,(x)=>{x.translate(128,128);const g=x.createRadialGradient(0,0,0,0,0,128);g.addColorStop(0,'#2a180a');g.addColorStop(.7,'#4f3216');g.addColorStop(.9,'#6b4a1c');g.addColorStop(1,'#3a5a1c');x.fillStyle=g;x.beginPath();x.arc(0,0,128,0,7);x.fill();
 const gold=Math.PI*(3-Math.sqrt(5));for(let i=0;i<900;i++){const r=Math.sqrt(i/900)*118,a=i*gold,sz=1.2+r/118*2.2;x.fillStyle=i%4===0?'rgba(150,100,40,.9)':i%3?'rgba(95,60,25,.95)':'rgba(25,14,6,.95)';x.beginPath();x.ellipse(Math.cos(a)*r,Math.sin(a)*r,sz,sz*.8,a,0,7);x.fill()}});
const petalTex=cnv(64,160,(x,w,h)=>{const g=x.createLinearGradient(0,h,0,0);g.addColorStop(0,'#c86a00');g.addColorStop(.35,'#f5a800');g.addColorStop(1,'#ffc414');x.fillStyle=g;
 x.beginPath();x.moveTo(w/2,h);x.bezierCurveTo(w*.05,h*.7,w*.02,h*.2,w*.5,2);x.bezierCurveTo(w*.98,h*.2,w*.95,h*.7,w/2,h);x.fill();
 x.strokeStyle='rgba(190,110,0,.45)';x.lineWidth=1.2;for(const o of[-8,0,8]){x.beginPath();x.moveTo(w/2,h-4);x.quadraticCurveTo(w/2+o*.6,h*.5,w/2+o,h*.12);x.stroke()}});
const leafTex=cnv(128,64,(x,w,h)=>{
 const g=x.createLinearGradient(0,0,w,0);g.addColorStop(0,'#2f5e1c');g.addColorStop(1,'#4d8a2a');x.fillStyle=g;
 x.beginPath();x.moveTo(2,h/2);x.bezierCurveTo(30,0,90,2,126,h/2);x.bezierCurveTo(90,h-2,30,h,2,h/2);x.fill();
 x.strokeStyle='rgba(170,210,120,.55)';x.lineWidth=2;x.beginPath();x.moveTo(4,h/2);x.lineTo(122,h/2);x.stroke();x.lineWidth=1;
 for(let i=1;i<7;i++){const px=i*17;x.beginPath();x.moveTo(px,h/2);x.lineTo(px+12,h/2-14);x.moveTo(px,h/2);x.lineTo(px+12,h/2+14);x.stroke()}
});
const wildTex=cnv(64,64,(x)=>{x.translate(32,32);x.fillStyle='#fff';for(let i=0;i<5;i++){x.rotate(Math.PI*2/5);x.beginPath();x.ellipse(0,-14,9,14,0,0,7);x.fill()}x.fillStyle='#f3d24a';x.beginPath();x.arc(0,0,7,0,7);x.fill()});
const mkPuff=()=>cnv(128,128,(x,w,h)=>{for(let i=0;i<16;i++){const cx=30+R()*68,cy=36+R()*54,r=16+R()*28;const g=x.createRadialGradient(cx,cy,0,cx,cy,r);g.addColorStop(0,'rgba(255,255,255,.6)');g.addColorStop(.6,'rgba(255,255,255,.35)');g.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=g;x.fillRect(0,0,w,h)}});
const puffTexs=[mkPuff(),mkPuff(),mkPuff(),mkPuff()];
const dotTex=cnv(32,32,(x)=>{const g=x.createRadialGradient(16,16,0,16,16,16);g.addColorStop(0,'#fff');g.addColorStop(.5,'rgba(255,255,255,.8)');g.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=g;x.fillRect(0,0,32,32)});
const glowTex=cnv(128,128,(x)=>{const g=x.createRadialGradient(64,64,0,64,64,64);g.addColorStop(0,'rgba(255,255,255,1)');g.addColorStop(.2,'rgba(255,255,255,.4)');g.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=g;x.fillRect(0,0,128,128)});

/* =============== terrain =============== */
const ROAD_W=7;
const roadX=z=>Math.sin(z*.011)*6+Math.sin(z*.0037+1)*14-11.8;
function terrainH(x,z){
 const d=x-roadX(z),ad=Math.abs(d),r=Math.hypot(x,z+60);
 let h=N2(x*.06,z*.06,1.3)*.18*smooth(4.5,9,ad);
 const near=smooth(18,46,ad);
 h+=near*(fbm(x*.006,z*.006)*18+(ad-18)*.16);
 if(d>0)h+=smooth(11,34,ad)*(7+5*N2(z*.015,0,5));
 h+=smooth(380,760,r)*smooth(30,90,ad)*(ridged(x*.0028,z*.0028)*70+fbm(x*.01,z*.01)*10);
 return h;
}
{
 const SZ=2400,SEG=360;
 const g=new THREE.PlaneGeometry(SZ,SZ,SEG,SEG);g.rotateX(-Math.PI/2);
 const p=g.attributes.position;
 for(let i=0;i<p.count;i++){const x=p.getX(i),z=p.getZ(i);p.setY(i,terrainH(x,z))}
 g.computeVertexNormals();
 const nrm=g.attributes.normal,col=new Float32Array(p.count*3),c=new THREE.Color();
 const G1=new THREE.Color('#4f7f24'),G2=new THREE.Color('#86a33a'),DRY=new THREE.Color('#a8a05a'),DIRT=new THREE.Color('#7d6a4f'),GRAV=new THREE.Color('#8f8a80'),ROCK=new THREE.Color('#6f6d6c'),FOR=new THREE.Color('#2c4f22'),SNOWC=new THREE.Color('#e9eef6');
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i),ad=Math.abs(x-roadX(z)),ny=nrm.getY(i);
  const n=fbm(x*.02,z*.02,3)*.5+.5;
  c.copy(G1).lerp(G2,n);c.lerp(DRY,smooth(.62,.9,fbm(x*.008,z*.008+40,3)*.5+.5)*.6);
  c.lerp(FOR,smooth(25,60,ad)*.55*smooth(.4,.7,N2(x*.01,z*.01,9)*.5+.5));
  c.lerp(GRAV,(1-smooth(4.2,4.9,ad))*.9);c.lerp(DIRT,smooth(3.8,4.4,ad)*(1-smooth(4.6,5.6,ad))*.6);
  c.lerp(ROCK,smooth(.86,.66,ny));
  c.lerp(ROCK,smooth(70,110,y)*.7);c.lerp(SNOWC,smooth(105,140,y)*smooth(.6,.85,ny));
  col.set([c.r,c.g,c.b],i*3);
 }
 g.setAttribute('color',new THREE.BufferAttribute(col,3));
 const m=weatherize(new THREE.MeshStandardMaterial({vertexColors:true,map:groundTex,normalMap:groundN,normalScale:new THREE.Vector2(.9,.9),roughness:.96,envMapIntensity:.6}),{snow:1,wet:.55});
 terrainMat=m;const terrain=new THREE.Mesh(g,m);terrain.receiveShadow=true;scene.add(terrain);
}
/* road */
{
 const pos=[],uv=[],idx=[],lines=[],luv=[],lidx=[],dash=[],didx=[];
 let vi=0,li=0,di=0,acc=0;
 const Z0=60,Z1=-1100,ST=1.5;
 for(let z=Z0;z>=Z1;z-=ST){
  const cx=roadX(z),dx=(roadX(z-.5)-roadX(z+.5));const nx=1/Math.hypot(1,dx),nz=dx*nx;// perpendicular
  const y=.035;
  for(const s of[-1,1]){pos.push(cx+s*ROAD_W/2*nx,y,z+s*ROAD_W/2*nz);uv.push(s<0?0:1,(Z0-z)/7)}
  for(const off of[-(ROAD_W/2-.32),ROAD_W/2-.32])for(const s of[-1,1]){lines.push(cx+(off+s*.075)*nx,y+.008,z+(off+s*.075)*nz);luv.push(0,0)}
  if(z<Z0){const a=vi-2;idx.push(a,a+1,a+2,a+1,a+3,a+2);const b=li-4;lidx.push(b,b+1,b+4,b+1,b+5,b+4,b+2,b+3,b+6,b+3,b+7,b+6)}
  vi+=2;li+=4;
  acc+=ST;const on=(acc%9)<3.5;
  for(const s of[-1,1])dash.push(cx+s*.06*nx,y+.008,z+s*.06*nz);
  if(z<Z0&&on){const a=di-2;didx.push(a,a+1,a+2,a+1,a+3,a+2)}
  di+=2;
 }
 const rg=new THREE.BufferGeometry();rg.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));rg.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));rg.setIndex(idx);rg.computeVertexNormals();
 rg.computeTangents?.();const road=new THREE.Mesh(rg,weatherize(new THREE.MeshStandardMaterial({map:asphaltTex,normalMap:asphaltN,normalScale:new THREE.Vector2(.7,.7),roughness:.85,color:0xdddddd}),{snow:.7,wet:1,puddle:true}));road.receiveShadow=true;scene.add(road);
 const lm=weatherize(new THREE.MeshStandardMaterial({color:0xf2f2ee,roughness:.6}),{snow:.7,wet:.6});
 const lg=new THREE.BufferGeometry();lg.setAttribute('position',new THREE.Float32BufferAttribute(lines,3));lg.setIndex(lidx);lg.computeVertexNormals();
 const l=new THREE.Mesh(lg,lm);l.receiveShadow=true;scene.add(l);
 const dg=new THREE.BufferGeometry();dg.setAttribute('position',new THREE.Float32BufferAttribute(dash,3));dg.setIndex(didx);dg.computeVertexNormals();
 const dm=new THREE.Mesh(dg,lm);dm.receiveShadow=true;scene.add(dm);
}

/* =============== grass (instanced shader) =============== */
const grassU={uIce:U.uIce,uFrost:U.uFrost,uTime:U.uTime,uWind:U.uWind,uSnow:U.uSnow,uWet:U.uWet,uSun:{value:new THREE.Color()},uAmb:{value:new THREE.Color()},uFogColor:{value:new THREE.Color()},uFogD:{value:.001},
 uCloudOff:U.uCloudOff,uCloudCov:U.uCloudCov,uSunVis:U.uSunVis,uBase:{value:new THREE.Color('#2e5714')},uTip:{value:new THREE.Color('#9fbf45')},uDry:{value:new THREE.Color('#c2b462')}};
{
 const seg=4,pos=[],idx=[];
 for(let i=0;i<=seg;i++){const t=i/seg,w=.5*(1-t*.92);pos.push(-w,t,0,w,t,0)}
 for(let i=0;i<seg;i++){const a=i*2;idx.push(a,a+1,a+2,a+1,a+3,a+2)}
 const g=new THREE.InstancedBufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setIndex(idx);
 const NB=150000,off=new Float32Array(NB*3),prm=new Float32Array(NB*4);let n=0;
 while(n<NB){
  const z=26-Math.pow(R(),1.45)*150,side=R()<.5?-1:1,dd=3.75+Math.pow(R(),1.3)*44;const x=roadX(z)+side*dd;
  const y=terrainH(x,z);
  const shoulder=smooth(3.75,5.2,dd);
  off.set([x,y,z],n*3);prm.set([R()*Math.PI*2,(.22+R()*.5)*(.45+.55*shoulder)*(1+.5*smooth(10,30,dd)),R(),R()*6.28],n*4);n++;
 }
 g.setAttribute('offset',new THREE.InstancedBufferAttribute(off,3));g.setAttribute('params',new THREE.InstancedBufferAttribute(prm,4));g.instanceCount=NB;grassGeo=g;grassFull=NB;
 const mat=new THREE.ShaderMaterial({uniforms:grassU,side:THREE.DoubleSide,
  vertexShader:`
   attribute vec3 offset;attribute vec4 params;uniform float uTime,uWind,uSnow;
   varying float vH,vVar,vDepth;varying vec2 vXZ;
   void main(){
    vec3 p=position;float h=params.y*(1.-.65*uSnow);p.y*=h;p.x*=.055;
    float c=cos(params.x),s=sin(params.x);
    p=vec3(p.x*c,p.y,p.x*s);
    float t=position.y;
    float gust=.55+.45*sin(uTime*.6+offset.x*.05);
    float sw=(sin(uTime*1.9+offset.x*.45+offset.z*.31+params.w)*.5+.55)*(.08+uWind*.65*gust)+.1;
    p.x+=(sw*cos(.3)+.12*s)*t*t*h;p.z+=(sw*.35+.12*c)*t*t*h;
    vec4 wp=vec4(offset+p,1.);vH=t;vVar=params.z;vXZ=wp.xz;
    vec4 mv=viewMatrix*wp;vDepth=-mv.z;gl_Position=projectionMatrix*mv;
   }`,
  fragmentShader:`
   uniform vec3 uSun,uAmb,uFogColor,uBase,uTip,uDry;uniform float uFogD,uSnow,uWet,uCloudCov,uSunVis,uIce,uFrost;uniform vec2 uCloudOff;
   varying float vH,vVar,vDepth;varying vec2 vXZ;
   `+GLSL_NOISE+`
   void main(){
    vec3 col=mix(uBase,mix(uTip,uDry,smoothstep(.6,1.,vVar)*.7),pow(vH,.8))*(.78+.4*vVar);
    col*=mix(.45,1.,vH);
    col=mix(col,vec3(.86,.9,.97),uSnow*smoothstep(.1,.9,vH)*.92);
    col=mix(col,vec3(.9,.94,1.),uFrost*smoothstep(.35,1.,vH)*.75);col=mix(col,col*vec3(.85,.95,1.1)+.04,uIce*.5);
    col*=1.-.35*uWet;
    float cs=1.-.75*uSunVis*cloudShadow(vXZ,uCloudOff,uCloudCov);
    float patchy=.82+.36*vn(vXZ*.35);
    vec3 light=uAmb+uSun*(.35+.65*vH)*cs;col*=patchy;
    col*=light;
    float f=1.-exp(-uFogD*uFogD*vDepth*vDepth);
    col=mix(col,uFogColor,clamp(f,0.,1.));
    gl_FragColor=vec4(col,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`});
 const grass=new THREE.Mesh(g,mat);grass.frustumCulled=false;scene.add(grass);
}

/* =============== sunflowers & wildflowers =============== */
const flowerParts=[];
{
 const spots=[];
 const NF=950;
 for(let i=0;i<NF*3&&spots.length<NF;i++){
  const z=18-R()*95;let dd,side;
  if(R()<.82){side=-1;dd=4.6+R()*13}else{side=1;dd=4.9+R()*4.5;if(z>-8||z<-40)continue}
  const x=roadX(z)+side*dd;
  if(N2(x*.12,z*.12,4)<-.35)continue;
  spots.push([x,z,1.25+R()*.85]);
 }
 const n=spots.length;
 const stemG=new THREE.CylinderGeometry(.02,.03,1,7,3);stemG.translate(0,.5,0);
 const headG=(()=>{
  const center=new THREE.CircleGeometry(.095,40,0,Math.PI*2);{const p=center.attributes.position;for(let i=0;i<p.count;i++){const x=p.getX(i),y=p.getY(i);p.setZ(i,(.095*.095-(x*x+y*y))*2.2)}}
  const petals=[];
  for(let ring=0;ring<2;ring++){const n=21;for(let i=0;i<n;i++){
   const len=ring?.15:.165,wd=ring?.055:.06;const g=new THREE.PlaneGeometry(wd,len,2,5);g.translate(0,len/2,0);
   const p=g.attributes.position,curl=-.55-R()*.5,cup=(R()-.5)*.25;
   for(let k=0;k<p.count;k++){const y=p.getY(k),x=p.getX(k);const t=y/len;p.setZ(k,curl*t*t*len+Math.abs(x)*.35*(1-t*.5)-ring*.006)}
   g.rotateZ(cup);g.translate(0,.088,0);g.rotateZ((i+ring*.5)/n*Math.PI*2+R()*.08);petals.push(g)}}
  const calyx=new THREE.CircleGeometry(.13,24);calyx.translate(0,0,-.03);
  [center,calyx,...petals].forEach(g=>g.computeVertexNormals());
  const pet=mergeGeometries(petals);
  return mergeGeometries([center,pet,calyx],true);
 })();
  const leafG=new THREE.PlaneGeometry(.34,.17);leafG.translate(.17,0,0);
 const stemM=weatherize(new THREE.MeshStandardMaterial({color:0x4a7a27,roughness:.8}),{sway:1,snow:.5,grow:true});
 const headM=[weatherize(new THREE.MeshStandardMaterial({map:seedTex,roughness:.9}),{sway:1,snow:.6,grow:true}),weatherize(new THREE.MeshStandardMaterial({map:petalTex,alphaTest:.5,side:THREE.DoubleSide,roughness:.65}),{sway:1,snow:.6,grow:true})];
 const backM=weatherize(new THREE.MeshStandardMaterial({color:0x3f6a22,roughness:.8,side:THREE.DoubleSide}),{sway:1,snow:.5,grow:true});headM.push(backM);
 const leafM=weatherize(new THREE.MeshStandardMaterial({map:leafTex,alphaTest:.45,side:THREE.DoubleSide,roughness:.7}),{sway:1,snow:.6,grow:true});
 const stems=new THREE.InstancedMesh(stemG,stemM,n),heads=new THREE.InstancedMesh(headG,headM,n),leaves=new THREE.InstancedMesh(leafG,leafM,n*6);
 const o=new THREE.Object3D();let li=0;
 spots.forEach(([x,z,h],i)=>{
  const y=terrainH(x,z);
  o.position.set(x,y,z);o.rotation.set((R()-.5)*.06,0,(R()-.5)*.06);o.scale.set(1,h,1);o.updateMatrix();stems.setMatrixAt(i,o.matrix);
  const face=.35+(R()-.5)*.7;
  o.position.set(x+Math.sin(face)*.08,y+h,z+Math.cos(face)*.08);o.rotation.set(-.3-R()*.35,face,0,'YXZ');const s=1.25+R()*.5;o.scale.set(s,s,s);o.updateMatrix();heads.setMatrixAt(i,o.matrix);
  for(let k=0;k<6;k++){o.position.set(x,y+h*(.2+k*.12),z);o.rotation.set(0,R()*Math.PI*2,-.35-R()*.4,'YXZ');const ls=.8+R()*.5-(k*.08);o.scale.set(ls,ls,ls);o.updateMatrix();leaves.setMatrixAt(li++,o.matrix)}
 });
 for(const m of[stems,heads,leaves]){m.castShadow=true;m.receiveShadow=true;m.instanceMatrix.needsUpdate=true;scene.add(m);flowerParts.push(m)}
 // wildflowers
 const NW=5000,wf=new THREE.InstancedMesh(new THREE.PlaneGeometry(.13,.13),weatherize(new THREE.MeshStandardMaterial({map:wildTex,alphaTest:.5,side:THREE.DoubleSide,roughness:.8}),{sway:1.4,snow:.8,grow:'wild'}),NW);
 const cols=['#d8323e','#e2516b','#f07fa0','#ffffff','#b45fd6','#e8422c','#f5c542'].map(c=>new THREE.Color(c));
 for(let i=0;i<NW;i++){
  const z=20-R()*110,side=R()<.6?1:-1,dd=4.7+R()*26;const x=roadX(z)+side*dd;
  const patch=N2(x*.05,z*.05,11);if(patch<.05){i--;continue}
  o.position.set(x,terrainH(x,z)+.18+R()*.28,z);o.rotation.set(-1.1+R()*.5,R()*6.28,0,'YXZ');const s=.7+R()*.7;o.scale.set(s,s,s);o.updateMatrix();wf.setMatrixAt(i,o.matrix);
  const ci=patch>.3?(R()<.7?0:5):Math.floor(R()*cols.length);wf.setColorAt(i,cols[ci]);
 }
 wf.instanceMatrix.needsUpdate=true;scene.add(wf);flowerParts.push(wf);
}

/* =============== trees & rocks =============== */
function lumpy(geo,amt,seed){geo.deleteAttribute('normal');geo.deleteAttribute('uv');geo=mergeVertices(geo);const p=geo.attributes.position,v=new THREE.Vector3();for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i);const n=N2(v.x*1.6+seed,v.z*1.6,v.y*1.6+seed);v.multiplyScalar(1+n*amt);p.setXYZ(i,v.x,v.y,v.z)}geo.computeVertexNormals();return geo}
function colorize(geo,top,bot,y0,y1){const p=geo.attributes.position,c=new Float32Array(p.count*3),a=new THREE.Color(top),b=new THREE.Color(bot),t=new THREE.Color();for(let i=0;i<p.count;i++){t.copy(b).lerp(a,smooth(y0,y1,p.getY(i)));c.set([t.r,t.g,t.b],i*3)}geo.setAttribute('color',new THREE.BufferAttribute(c,3));return geo}
function nonIdx(g){const n=g.index?g.toNonIndexed():g;n.deleteAttribute('uv');return n}
const broadGeo=(()=>{const parts=[];const tr=new THREE.CylinderGeometry(.16,.28,3.2,7);tr.translate(0,1.6,0);parts.push(colorize(nonIdx(tr),'#5e4632','#3e2c1e',0,3));
 const blobs=[[0,4.3,0,1.7],[1.15,3.7,.3,1.25],[-1.1,3.8,-.2,1.3],[.2,3.6,-1.05,1.15],[-.3,5.3,.3,1.2],[.4,3.5,1.05,1.1],[.9,4.9,-.5,.95],[-.9,4.8,.7,.95],[.1,6.0,-.2,.8],[1.5,4.3,-.6,.8],[-1.5,4.2,.5,.8]];
 blobs.forEach(([x,y,z,r],i)=>{const b=lumpy(new THREE.IcosahedronGeometry(r,3),.38,i*3.1);b.translate(x,y,z);parts.push(colorize(nonIdx(b),'#5d8f34','#1f3d14',2.4,5.8))});
 return mergeGeometries(parts)})();
const pineGeo=(()=>{const parts=[];const tr=new THREE.CylinderGeometry(.12,.22,2.2,6);tr.translate(0,1.1,0);parts.push(colorize(nonIdx(tr),'#5a4130','#3a281b',0,2));
 for(let k=0;k<5;k++){const c=lumpy(new THREE.ConeGeometry(2.1-k*.36,2.3,10,3),.12,k*5);c.translate(0,1.6+k*1.25,0);parts.push(colorize(nonIdx(c),'#3c6b34','#143019',1,8))}
 return mergeGeometries(parts)})();
{
 const bm=weatherize(new THREE.MeshStandardMaterial({vertexColors:true,roughness:.9}),{sway:.012,mode:'origin',snow:1,wet:.4,leafy:1});
 const pm=weatherize(new THREE.MeshStandardMaterial({vertexColors:true,roughness:.9}),{sway:.008,mode:'origin',snow:1,wet:.4,leafy:.8});broadMat=bm;pineMat2=pm;
 const NBT=1300,NPT=1100;const broad=new THREE.InstancedMesh(broadGeo,bm,NBT),pine=new THREE.InstancedMesh(pineGeo,pm,NPT);
 const o=new THREE.Object3D(),c=new THREE.Color();let nb=0,np=0,tries=0;
 while((nb<NBT||np<NPT)&&tries<60000){tries++;
  const z=30-Math.pow(R(),.8)*700,x=(R()-.5)*900;
  const d=x-roadX(z),ad=Math.abs(d);if(ad<(d<0?21:17))continue;
  if(Math.hypot(x,z+60)>620)continue;
  const dens=N2(x*.012,z*.012,21)+(d<0&&ad<34&&z>-90?.55:0);if(dens<.02)continue;
  const y=terrainH(x,z);if(y>105)continue;
  const pineP=smooth(25,70,y)+(R()<.25?.5:0);
  o.position.set(x,y-.2,z);o.rotation.set((R()-.5)*.08,R()*6.28,(R()-.5)*.08);
  if(R()<pineP){if(np>=NPT)continue;const s=.9+R()*1.3;o.scale.set(s,s*(.9+R()*.5),s);o.updateMatrix();pine.setMatrixAt(np,o.matrix);c.setHSL(.27+R()*.08,.18+R()*.18,.42+R()*.2,THREE.SRGBColorSpace);pine.setColorAt(np++,c)}
  else{if(nb>=NBT)continue;const s=.9+R()*1.1;o.scale.set(s,s*(.85+R()*.4),s);o.updateMatrix();broad.setMatrixAt(nb,o.matrix);c.setHSL(.17+R()*.12,.2+R()*.22,.42+R()*.22,THREE.SRGBColorSpace);broad.setColorAt(nb++,c)}
 }
 broad.count=nb;pine.count=np;broadMesh=broad;
 for(const m of[broad,pine]){m.castShadow=true;m.receiveShadow=true;m.instanceMatrix.needsUpdate=true;scene.add(m)}
 // rocks on the right embankment
 const rg=lumpy(new THREE.DodecahedronGeometry(1,2),.35,4);
 const rocks=new THREE.InstancedMesh(rg,weatherize(new THREE.MeshStandardMaterial({color:0xb0aca4,roughness:.92,normalMap:groundN,normalScale:new THREE.Vector2(1.5,1.5)}),{snow:1,wet:.5,leafy:.6}),90);
 for(let i=0;i<90;i++){const z=25-R()*110,dd=11+R()*22;const x=roadX(z)+dd;o.position.set(x,terrainH(x,z)-.3,z);o.rotation.set(R()*3,R()*3,R()*3);const s=.6+R()*2.6;o.scale.set(s,s*(.5+R()*.5),s*(.7+R()*.5));o.updateMatrix();rocks.setMatrixAt(i,o.matrix);c.setHSL(.08,.04+R()*.08,.55+R()*.2,THREE.SRGBColorSpace);rocks.setColorAt(i,c)}
 rocks.castShadow=rocks.receiveShadow=true;scene.add(rocks);
}

/* =============== power lines & pylons =============== */
function wire(a,b,sag,r){const pts=[];for(let i=0;i<=20;i++){const t=i/20,p=a.clone().lerp(b,t);p.y-=sag*4*t*(1-t);pts.push(p)}return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts),30,r,4,false)}
function beam(a,b,r){const d=b.clone().sub(a),len=d.length();const g=new THREE.BoxGeometry(r,len,r);g.translate(0,len/2,0);g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),d.normalize()));g.translate(a.x,a.y,a.z);return g}
const wireGeos=[];
{ // wooden poles
 const poleParts=[],woodM=weatherize(new THREE.MeshStandardMaterial({color:0x6b5440,roughness:.9}),{snow:.8});
 const tops=[];
 for(let z=28;z>-480;z-=34){
  const x=roadX(z)+5.9,y=terrainH(x,z);const ang=Math.atan2(roadX(z-1)-roadX(z+1),-2);
  const g=new THREE.Group();g.position.set(x,y,z);g.rotation.y=ang;
  const pole=new THREE.CylinderGeometry(.1,.14,10,8);pole.translate(0,5,0);
  const arm=new THREE.BoxGeometry(2.4,.13,.13);arm.translate(0,9.3,0);
  const brace=beam(new THREE.Vector3(0,8.6,0),new THREE.Vector3(.7,9.25,0),.07);
  const parts=[pole,arm,brace];
  for(const ix of[-1,0,1]){const ins=new THREE.CylinderGeometry(.045,.06,.22,8);ins.translate(ix*1.05,9.48,0);parts.push(ins)}
  const m=mergeGeometries(parts.map(p=>{p.deleteAttribute('uv');return p.index?p.toNonIndexed():p}));
  const mesh=new THREE.Mesh(m,woodM);mesh.castShadow=true;g.add(mesh);scene.add(g);
  g.updateMatrixWorld();tops.push([-1,0,1].map(ix=>new THREE.Vector3(ix*1.05,9.6,0).applyMatrix4(g.matrixWorld)));
 }
 for(let i=0;i<tops.length-1;i++)for(let k=0;k<3;k++)wireGeos.push(wire(tops[i][k],tops[i+1][k],.7,.014));
}
{ // lattice pylons crossing the valley
 const pyl=[];for(const z of[2,-120,-245,-370]){const x=roadX(z)-48-(z<-100?25:0);pyl.push(new THREE.Vector3(x,terrainH(x,z),z))}
 const A=pyl[0],B=pyl[3];
 const dir=pyl[1].clone().sub(pyl[0]).setY(0).normalize(),ang=Math.atan2(dir.x,dir.z);
 const steel=weatherize(new THREE.MeshStandardMaterial({color:0x9aa0a6,roughness:.55,metalness:.6}),{snow:.6});
 const H=36,lv=[];for(let y=0;y<=H*.78;y+=3.2)lv.push(y);
 const half=y=>y<H*.78?lerp(4.2,1.1,y/(H*.78)):1.1;
 const corner=(y,s)=>{const h=half(y);return[new THREE.Vector3(-h,y,-h),new THREE.Vector3(h,y,-h),new THREE.Vector3(h,y,h),new THREE.Vector3(-h,y,h)]};
 const parts=[];
 for(let i=0;i<lv.length-1;i++){const a=corner(lv[i]),b=corner(lv[i+1]);
  for(let k=0;k<4;k++){parts.push(beam(a[k],b[k],.22));parts.push(beam(a[k],a[(k+1)%4],.1));parts.push(beam(a[k],b[(k+1)%4],.07));parts.push(beam(a[(k+1)%4],b[k],.07))}}
 const top=lv[lv.length-1],tc=corner(top),peak=new THREE.Vector3(0,H,0);for(const c of tc){parts.push(beam(c,peak,.16))}
 for(const k of[0,1,2,3])parts.push(beam(tc[k],tc[(k+1)%4],.1));
 const arms=[H*.66,H*.8];const attach=[];
 for(const ay of arms){const w=ay===arms[0]?10:7.5;const h=half(ay);
  for(const s of[-1,1]){const tip=new THREE.Vector3(s*w,ay,0);parts.push(beam(new THREE.Vector3(s*h,ay,-h),tip,.12));parts.push(beam(new THREE.Vector3(s*h,ay,h),tip,.12));parts.push(beam(new THREE.Vector3(s*h,ay+2.2,0),tip,.09));attach.push(new THREE.Vector3(s*w,ay-1.6,0))}}
 attach.push(new THREE.Vector3(0,H,0));
 const geo=mergeGeometries(parts.map(p=>{p.deleteAttribute('uv');return p}));
 const pts=[];
 for(const p of pyl){const m=new THREE.Mesh(geo,steel);m.position.copy(p);m.rotation.y=ang;m.castShadow=true;scene.add(m);m.updateMatrixWorld();pts.push(attach.map(a=>a.clone().applyMatrix4(m.matrixWorld)))}
 for(let i=0;i<pts.length-1;i++)for(let k=0;k<pts[i].length;k++)wireGeos.push(wire(pts[i][k],pts[i+1][k],6,k===4?.03:.045));
 // extend wires from the first pylon toward the camera side
 const far=A.clone().add(dir.clone().multiplyScalar(-180));far.y=terrainH(far.x,far.z)+28;
 for(let k=0;k<4;k++){const e=pts[0][k].clone().add(dir.clone().multiplyScalar(-190));e.y=pts[0][k].y+6;wireGeos.push(wire(pts[0][k],e,7,.045))}
}
{const wm=new THREE.MeshStandardMaterial({color:0x2a2a2e,roughness:.6,metalness:.3});const w=new THREE.Mesh(mergeGeometries(wireGeos),wm);w.castShadow=false;scene.add(w)}

/* road reflector posts */
{
 const pg=new THREE.BoxGeometry(.1,1,.12);pg.translate(0,.5,0);const bg=new THREE.BoxGeometry(.105,.18,.125);bg.translate(0,.78,0);const rf=new THREE.BoxGeometry(.06,.1,.13);rf.translate(0,.86,0);
 const list=[];for(let z=40;z>-600;z-=25)for(const sd of[-1,1]){const x=roadX(z)+sd*(ROAD_W/2+.7);list.push([x,z])}
 const mk=(g,c,e=0)=>{const m=new THREE.InstancedMesh(g,weatherize(new THREE.MeshStandardMaterial({color:c,roughness:.5,emissive:e?c:0,emissiveIntensity:e}),{snow:.6}),list.length);const o=new THREE.Object3D();list.forEach(([x,z],i)=>{o.position.set(x,terrainH(x,z),z);o.rotation.y=R()*.1;o.updateMatrix();m.setMatrixAt(i,o.matrix)});m.castShadow=true;scene.add(m);return m};
 mk(pg,0xf4f4f0);mk(bg,0x1a1a1a);mk(rf,0xff8a1e,.0);
}
/* birds */
const birds=new THREE.Group();scene.add(birds);const birdList=[];
{
 const wingG=new THREE.BufferGeometry();wingG.setAttribute('position',new THREE.Float32BufferAttribute([0,0,-.15, 0,0,.2, .9,0,0],3));wingG.computeVertexNormals();
 const bodyG=new THREE.ConeGeometry(.09,.55,5);bodyG.rotateX(Math.PI/2);
 const bm=new THREE.MeshStandardMaterial({color:0x1d1d22,roughness:.8,side:THREE.DoubleSide});
 for(let i=0;i<11;i++){const b=new THREE.Group();b.add(new THREE.Mesh(bodyG,bm));const l=new THREE.Mesh(wingG,bm),r=new THREE.Mesh(wingG,bm);r.scale.x=-1;b.add(l,r);b.scale.setScalar(.9+R()*.4);
  b.userData={l,r,ph:R()*6,off:new THREE.Vector3((R()-.5)*14,(R()-.5)*5,(R()-.5)*10)};birds.add(b);birdList.push(b)}
}

/* =============== life: butterflies, fireflies, cars =============== */
const butterflies=[];
{
 const wingTex=(c1,c2)=>cnv(64,64,(x)=>{x.fillStyle=c1;x.beginPath();x.moveTo(2,34);x.bezierCurveTo(10,0,60,0,58,22);x.bezierCurveTo(56,34,30,34,2,34);x.fill();x.beginPath();x.moveTo(2,34);x.bezierCurveTo(20,40,48,46,40,60);x.bezierCurveTo(30,64,10,52,2,34);x.fill();
  x.fillStyle=c2;x.beginPath();x.arc(44,18,6,0,7);x.fill();x.beginPath();x.arc(30,50,4,0,7);x.fill();x.strokeStyle='rgba(30,20,10,.7)';x.lineWidth=2;x.beginPath();x.moveTo(2,34);x.bezierCurveTo(10,0,60,0,58,22);x.stroke()});
 const mats=[['#f7f3e6','#3a3a3a'],['#ffcf3a','#2a2010'],['#ff8a2a','#1b1208'],['#9ec8ff','#24324f']].map(([a,b])=>new THREE.MeshStandardMaterial({map:wingTex(a,b),alphaTest:.4,side:THREE.DoubleSide,roughness:.7}));
 const wg=new THREE.PlaneGeometry(.11,.11);wg.translate(.055,0,0);wg.rotateX(-Math.PI/2);
 for(let i=0;i<26;i++){const g=new THREE.Group(),m=mats[i%4];const l=new THREE.Mesh(wg,m),r=new THREE.Mesh(wg,m);r.scale.x=-1;g.add(l,r);
  const z=4-R()*28,cx=roadX(z)-5-R()*10;g.userData={l,r,c:new THREE.Vector3(cx,1.5+R()*.9,z),p:R()*6.28,sp:.6+R()*.6,rad:.8+R()*2.2};g.visible=false;scene.add(g);butterflies.push(g)}
}
const NF2=260,ffPos=new Float32Array(NF2*3),ffCol=new Float32Array(NF2*3),ffD=[];
for(let i=0;i<NF2;i++){const z=12-R()*45,side=R()<.6?-1:1,x=roadX(z)+side*(4.2+R()*14);ffPos.set([x,.25+R()*2,z],i*3);ffD.push([x,ffPos[i*3+1],z,R()*6.28,.5+R()])}
const ffG=new THREE.BufferGeometry();ffG.setAttribute('position',new THREE.BufferAttribute(ffPos,3).setUsage(THREE.DynamicDrawUsage));ffG.setAttribute('color',new THREE.BufferAttribute(ffCol,3).setUsage(THREE.DynamicDrawUsage));
const fireflies=new THREE.Points(ffG,new THREE.PointsMaterial({size:.32,map:dotTex,vertexColors:true,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,fog:false}));fireflies.frustumCulled=false;scene.add(fireflies);
// cars: detailed procedural models (sedan / hatch / suv), two lanes
const CAR_COLS=[0xb3202a,0xf2f2f0,0x1f2d3d,0x2a6fd6,0x111214,0x2f8f4e,0xe8b923,0x8a8f96,0x5b2a86];
const glassM=new THREE.MeshStandardMaterial({color:0x0e141c,roughness:.04,metalness:.95});
const trimM=new THREE.MeshStandardMaterial({color:0x16181b,roughness:.6});
const chromeM=new THREE.MeshStandardMaterial({color:0xd8dde2,roughness:.18,metalness:1});
const tyreM=new THREE.MeshStandardMaterial({color:0x121212,roughness:.92});
const plateM=new THREE.MeshStandardMaterial({color:0xf4f4f0,roughness:.5});
const CAR_TYPES={
 sedan:{len:4.5,w:1.8,wr:.33,wb:1.4,body:[[-2.25,.3],[2.25,.3],[2.3,.5],[2.22,.72],[1.25,.9],[-1.85,.95],[-2.22,.86],[-2.3,.52]],cab:[[1.2,.86],[.32,1.36],[-.95,1.39],[-1.78,.92]],roof:[[.3,1.34],[-.93,1.37]]},
 hatch:{len:4.0,w:1.76,wr:.32,wb:1.25,body:[[-2.0,.3],[2.0,.3],[2.05,.5],[1.97,.72],[1.05,.9],[-1.9,.98],[-2.02,.8],[-2.05,.5]],cab:[[1.0,.86],[.15,1.4],[-1.62,1.44],[-1.92,.95]],roof:[[.13,1.38],[-1.6,1.42]]},
 suv:{len:4.7,w:1.9,wr:.4,wb:1.48,body:[[-2.35,.38],[2.35,.38],[2.4,.62],[2.3,.92],[1.35,1.08],[-2.25,1.12],[-2.38,1.0],[-2.4,.62]],cab:[[1.3,1.04],[.6,1.68],[-1.95,1.7],[-2.2,1.1]],roof:[[.58,1.66],[-1.93,1.68]]}};
function extrudeSide(pts,width,mat,bevel=.07){const sh=new THREE.Shape();pts.forEach(([u,v],i)=>i?sh.lineTo(u,v):sh.moveTo(u,v));sh.closePath();
 const g=new THREE.ExtrudeGeometry(sh,{depth:width-bevel*2,bevelEnabled:true,bevelThickness:bevel,bevelSize:bevel,bevelSegments:3,curveSegments:6});
 g.translate(0,0,-(width-bevel*2)/2);g.rotateY(-Math.PI/2);g.computeVertexNormals();const m=new THREE.Mesh(g,mat);m.castShadow=true;m.receiveShadow=true;return m}
function makeCar(type){
 const T2=CAR_TYPES[type],g=new THREE.Group(),paint=new THREE.MeshPhysicalMaterial({color:0xb3202a,roughness:.32,metalness:.55,clearcoat:1,clearcoatRoughness:.08});
 g.add(extrudeSide(T2.body,T2.w,paint,.1));
 g.add(extrudeSide(T2.cab,T2.w-.16,glassM,.05));
 // roof + pillars in paint
 const r0=T2.roof[0],r1=T2.roof[1];g.add(extrudeSide([[r0[0],r0[1]],[r1[0],r1[1]],[r1[0],r1[1]+.05],[r0[0]-.02,r0[1]+.05]],T2.w-.12,paint,.03));
 const cab=T2.cab;for(const s of[-1,1]){const bp=new THREE.Mesh(new THREE.BoxGeometry(.04,(cab[1][1]-cab[0][1])*.92,.07),paint);bp.position.set(s*(T2.w/2-.1),(cab[0][1]+cab[1][1])/2+.02,(cab[0][0]+cab[3][0])/2*.15);g.add(bp)}
 // bumpers, grille, sills
 const fz=T2.body[1][0],rz=T2.body[0][0],by=T2.body[0][1];
 const bump=(z,w)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(T2.w+.02,.2,.22),trimM);m.position.set(0,by+.12,z);g.add(m)};bump(fz+.02);bump(rz-.02);
 const gr=new THREE.Mesh(new THREE.BoxGeometry(T2.w*.5,.16,.06),trimM);gr.position.set(0,by+.36,fz+.07);g.add(gr);
 for(let i=0;i<4;i++){const bar=new THREE.Mesh(new THREE.BoxGeometry(T2.w*.48,.012,.07),chromeM);bar.position.set(0,by+.3+i*.035,fz+.08);g.add(bar)}
 for(const s of[-1,1]){const sill=new THREE.Mesh(new THREE.BoxGeometry(.06,.12,T2.wb*2-.7),trimM);sill.position.set(s*(T2.w/2-.02),by+.08,0);g.add(sill)}
 const plF=new THREE.Mesh(new THREE.BoxGeometry(.52,.12,.02),plateM);plF.position.set(0,by+.14,fz+.14);g.add(plF);const plR=plF.clone();plR.position.z=rz-.14;g.add(plR);
 // lights
 const hl=new THREE.MeshStandardMaterial({color:0xffffff,emissive:0xfff3d6,emissiveIntensity:0});const tl=new THREE.MeshStandardMaterial({color:0x6a0a0a,emissive:0xff2a1a,emissiveIntensity:.4});
 const hy=by+.42;for(const s of[-1,1]){const h=new THREE.Mesh(new THREE.BoxGeometry(.42,.12,.08),hl);h.position.set(s*(T2.w/2-.3),hy,fz-.01);h.rotation.y=s*-.15;g.add(h);
  const t=new THREE.Mesh(new THREE.BoxGeometry(.38,.13,.08),tl);t.position.set(s*(T2.w/2-.27),hy+.04,rz+.01);g.add(t);
  const mir=new THREE.Mesh(new THREE.BoxGeometry(.18,.11,.12),paint);mir.position.set(s*(T2.w/2+.06),cab[0][1]+.06,cab[0][0]-.15);g.add(mir)}
 // wheels with rims and arches
 const tyre=new THREE.CylinderGeometry(T2.wr,T2.wr,.24,24);tyre.rotateZ(Math.PI/2);const rim=new THREE.CylinderGeometry(T2.wr*.62,T2.wr*.62,.25,10);rim.rotateZ(Math.PI/2);
 const hub=new THREE.CylinderGeometry(T2.wr*.18,T2.wr*.18,.27,8);hub.rotateZ(Math.PI/2);const arch=new THREE.CylinderGeometry(T2.wr+.06,T2.wr+.06,.26,20,1,true,0,Math.PI);arch.rotateZ(Math.PI/2);
 const wheels=[];for(const[sx,sz]of[[-1,1],[1,1],[-1,-1],[1,-1]]){const w=new THREE.Group();w.position.set(sx*(T2.w/2-.13),T2.wr,sz*T2.wb);
  const ty=new THREE.Mesh(tyre,tyreM);ty.castShadow=true;w.add(ty);const rm=new THREE.Mesh(rim,chromeM);w.add(rm);
  for(let k=0;k<5;k++){const sp=new THREE.Mesh(new THREE.BoxGeometry(.255,.05,T2.wr*1.1),chromeM);sp.rotation.x=k/5*Math.PI;w.add(sp)}w.add(new THREE.Mesh(hub,trimM));g.add(w);wheels.push(w);
  const ar=new THREE.Mesh(arch,trimM);ar.material=new THREE.MeshStandardMaterial({color:0x0b0b0c,roughness:.9,side:THREE.DoubleSide});ar.position.set(sx*(T2.w/2-.13),T2.wr,sz*T2.wb);ar.rotation.x=Math.PI/2;g.add(ar)}
 // glows + headlight spot
 const glows=[];const glow=(c,x,z,sc)=>{const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTex,color:c,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,opacity:0}));sp.position.set(x,hy,z);sp.scale.set(sc,sc,1);g.add(sp);glows.push(sp)};
 for(const s of[-1,1]){glow(0xfff1c8,s*(T2.w/2-.3),fz+.12,.65);glow(0xff3020,s*(T2.w/2-.27),rz-.1,.45)}
 const spot=new THREE.SpotLight(0xfff1d0,0,75,.45,.6,1.2);spot.position.set(0,hy,fz);const tg=new THREE.Object3D();tg.position.set(0,-.4,22);g.add(spot,tg);spot.target=tg;
 g.userData={paint,hl,tl,glows,spot,wheels,wr:T2.wr};g.visible=false;scene.add(g);return g;
}
const carSlots=[1,-1].map(dir=>({dir,on:false,z:0,speed:16,wait:dir>0?2:9,cars:{sedan:makeCar('sedan'),hatch:makeCar('hatch'),suv:makeCar('suv')},cur:null}));
const carState=carSlots[0];
/* factory chimney (burgundy/white) with smoke */
const stackTex=cnv(64,512,(x,w,h)=>{const n=9;for(let i=0;i<n;i++){x.fillStyle=i%2?'#f1efea':'#7a1c26';x.fillRect(0,i*h/n,w,h/n+1)}
 const id=x.getImageData(0,0,w,h),d=id.data;for(let i=0;i<d.length;i+=4){const v=(R()-.5)*22;d[i]+=v;d[i+1]+=v;d[i+2]+=v}x.putImageData(id,0,0);
 for(let i=0;i<14;i++){const g=x.createLinearGradient(0,0,0,h);x.fillStyle=`rgba(40,30,25,${.04+R()*.06})`;x.fillRect(R()*w,R()*h*.3,1+R()*3,h*.4)}});
const factory=new THREE.Group();scene.add(factory);
const FX=-98,FZ=-164,FY=terrainH(FX,FZ)-.5,STACK_H=78;
{
 const st=new THREE.Mesh(new THREE.CylinderGeometry(2.6,4.6,STACK_H,28,1,true),new THREE.MeshStandardMaterial({map:stackTex,roughness:.85}));st.position.set(FX,FY+STACK_H/2,FZ);st.castShadow=true;factory.add(st);
 const lip=new THREE.Mesh(new THREE.TorusGeometry(2.7,.35,8,28),new THREE.MeshStandardMaterial({color:0x3a3a3c,roughness:.7}));lip.rotation.x=Math.PI/2;lip.position.set(FX,FY+STACK_H,FZ);factory.add(lip);
 const top=new THREE.Mesh(new THREE.CircleGeometry(2.55,24),new THREE.MeshBasicMaterial({color:0x111111}));top.rotation.x=-Math.PI/2;top.position.set(FX,FY+STACK_H-.3,FZ);factory.add(top);
 for(const y of[.35,.7]){const ring=new THREE.Mesh(new THREE.TorusGeometry(lerp(4.6,2.6,y)+.25,.18,6,28),new THREE.MeshStandardMaterial({color:0x2a2a2c,roughness:.6,metalness:.4}));ring.rotation.x=Math.PI/2;ring.position.set(FX,FY+STACK_H*y,FZ);factory.add(ring)}
 const bm=new THREE.MeshStandardMaterial({color:0x8d8a83,roughness:.9}),rm=new THREE.MeshStandardMaterial({color:0x5a5f66,roughness:.7,metalness:.3});
 for(const[dx,dz,w,h,d]of[[-14,4,22,13,16],[10,8,16,9,26],[-2,-14,28,17,12],[20,-8,10,22,10]]){const b=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),bm);b.position.set(FX+dx,FY+h/2,FZ+dz);b.castShadow=true;factory.add(b);const r=new THREE.Mesh(new THREE.BoxGeometry(w+.6,.6,d+.6),rm);r.position.set(FX+dx,FY+h+.3,FZ+dz);factory.add(r)}
 const st2=new THREE.Mesh(new THREE.CylinderGeometry(1.1,1.6,34,16),new THREE.MeshStandardMaterial({color:0x9a958c,roughness:.9}));st2.position.set(FX+22,FY+17,FZ-8);factory.add(st2);
}
const factoryMats=[];factory.traverse(o=>{if(o.isMesh&&o.material.emissive&&!factoryMats.includes(o.material)){o.material.fog=false;o.material.userData.base=o.material.color.clone();factoryMats.push(o.material)}});
const stackLight=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTex,color:0xff2a1a,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,opacity:0}));stackLight.position.set(FX,FY+STACK_H+1.2,FZ);stackLight.scale.set(9,9,1);scene.add(stackLight);
const smoke=[];
for(let i=0;i<140;i++){const m=new THREE.SpriteMaterial({map:puffTexs[i%4],transparent:true,depthWrite:false,fog:false,color:0x444446,opacity:0,rotation:R()*6.28});
 const sp=new THREE.Sprite(m);sp.userData={age:R(),life:22+R()*14,ox:(R()-.5)*3,oz:(R()-.5)*3,sp:.7+R()*.6};scene.add(sp);smoke.push(sp)}
const smoke2=[];
for(let i=0;i<40;i++){const m=new THREE.SpriteMaterial({map:puffTexs[i%4],transparent:true,depthWrite:false,fog:false,color:0xdddddd,opacity:0});const sp=new THREE.Sprite(m);sp.userData={age:R(),life:14+R()*8};scene.add(sp);smoke2.push(sp)}

/* hail, ground drift (dust / blizzard), diamond dust, 22° halo */
const PBOX={x:30,y:22,z:30};
const NH=2600,hailPos=new Float32Array(NH*3),hailV=new Float32Array(NH),hailB=new Uint8Array(NH);
for(let i=0;i<NH;i++){hailPos.set([(R()-.5)*PBOX.x*2,R()*PBOX.y,(R()-.5)*PBOX.z*2],i*3);hailV[i]=-(16+R()*8)}
const hailG=new THREE.BufferGeometry();hailG.setAttribute('position',new THREE.BufferAttribute(hailPos,3).setUsage(THREE.DynamicDrawUsage));
const hailPts=new THREE.Points(hailG,new THREE.PointsMaterial({size:.07,map:dotTex,transparent:true,depthWrite:false,color:0xeaf4ff}));hailPts.frustumCulled=false;scene.add(hailPts);
const NG=4000,gpPos=new Float32Array(NG*3),gpD=[];
for(let i=0;i<NG;i++){gpPos.set([(R()-.5)*PBOX.x*2,Math.pow(R(),2)*4,(R()-.5)*PBOX.z*2],i*3);gpD.push([8+R()*10,R()*6.28])}
const gpG=new THREE.BufferGeometry();gpG.setAttribute('position',new THREE.BufferAttribute(gpPos,3).setUsage(THREE.DynamicDrawUsage));
const gpMat=new THREE.PointsMaterial({size:.06,map:dotTex,transparent:true,depthWrite:false,color:0xffffff,opacity:.8});const gpPts=new THREE.Points(gpG,gpMat);gpPts.frustumCulled=false;scene.add(gpPts);
const NSP=1600,spPos=new Float32Array(NSP*3),spCol=new Float32Array(NSP*3),spD=[];
for(let i=0;i<NSP;i++){spPos.set([(R()-.5)*24,.3+R()*7,(R()-.5)*24],i*3);spD.push([R()*6.28,1+R()*3])}
const spG=new THREE.BufferGeometry();spG.setAttribute('position',new THREE.BufferAttribute(spPos,3).setUsage(THREE.DynamicDrawUsage));spG.setAttribute('color',new THREE.BufferAttribute(spCol,3).setUsage(THREE.DynamicDrawUsage));
const sparkle=new THREE.Points(spG,new THREE.PointsMaterial({size:.05,map:dotTex,vertexColors:true,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,fog:false}));sparkle.frustumCulled=false;scene.add(sparkle);
const halo=new THREE.Mesh(new THREE.RingGeometry(560,660,128),new THREE.ShaderMaterial({transparent:true,depthWrite:false,fog:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide,
 uniforms:{op:{value:0}},vertexShader:'varying float vR;void main(){vR=length(position.xy);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
 fragmentShader:'uniform float op;varying float vR;void main(){float t=clamp((vR-560.)/100.,0.,1.);vec3 c=mix(vec3(1.,.55,.4),vec3(.85,.9,1.),t);gl_FragColor=vec4(c*pow(sin(t*3.14159),2.)*op*(1.-t*.5),1.);}'}));
halo.visible=false;scene.add(halo);
/* icicles on the wooden poles' cross-arms (freezing rain / frost) */
const icicles=new THREE.InstancedMesh((()=>{const g=new THREE.ConeGeometry(.035,.32,6);g.rotateX(Math.PI);g.translate(0,-.16,0);return g})(),new THREE.MeshStandardMaterial({color:0xdff3ff,roughness:.05,metalness:.1,transparent:true,opacity:.85}),600);
{const o=new THREE.Object3D();let n=0;for(let z=28;z>-480&&n<600;z-=34){const x=roadX(z)+5.9,y=terrainH(x,z),ang=Math.atan2(roadX(z-1)-roadX(z+1),-2);
 for(let k=0;k<14&&n<600;k++){const lx=-1.15+k*.17+(R()-.5)*.05;o.position.set(x+Math.cos(ang)*lx,y+9.23,z-Math.sin(ang)*lx);o.rotation.set(0,0,0);const sc=.5+R()*1.1;o.scale.set(1,sc,1);o.updateMatrix();icicles.setMatrixAt(n++,o.matrix)}}
 icicles.count=n;icicles.visible=false;scene.add(icicles)}

/* =============== seasonal environment =============== */
// bare winter trees: same spots as the leafy broadleaf trees
const bareTrees=(()=>{
 const parts=[];const tr=new THREE.CylinderGeometry(.12,.28,4.2,7);tr.translate(0,2.1,0);parts.push(colorize(nonIdx(tr),'#5a4636','#3a2a1e',0,4));
 const br=(x0,y0,z0,dx,dy,dz,len,r,depth)=>{const a=new THREE.Vector3(x0,y0,z0),d=new THREE.Vector3(dx,dy,dz).normalize(),b=a.clone().addScaledVector(d,len);
  const g=nonIdx(beam(a,b,r));g.deleteAttribute('normal');g.computeVertexNormals();parts.push(colorize(g,'#4f3c2e','#3d2d21',0,8));
  if(depth>0)for(let k=0;k<(depth>1?3:2);k++){const nd=d.clone().add(new THREE.Vector3((R()-.5)*1.4,.35+R()*.5,(R()-.5)*1.4));br(b.x,b.y,b.z,nd.x,nd.y,nd.z,len*(.55+R()*.2),r*.62,depth-1)}};
 for(let i=0;i<5;i++){const a=i/5*Math.PI*2+R()*.5;br(0,2.6+R()*1.2,0,Math.cos(a),.9+R()*.6,Math.sin(a),1.6+R()*.6,.11,3)}
 br(0,4,0,0,1,0,1.6,.1,2);
 return mergeGeometries(parts.map(g=>{if(g.attributes.uv)g.deleteAttribute('uv');return g}))})();
const bareMesh=new THREE.InstancedMesh(bareTrees,weatherize(new THREE.MeshStandardMaterial({vertexColors:true,roughness:.95}),{sway:.006,mode:'origin',snow:1,wet:.5}),broadMesh.count);
for(let i=0;i<broadMesh.count;i++){const m=new THREE.Matrix4();broadMesh.getMatrixAt(i,m);bareMesh.setMatrixAt(i,m)}
bareMesh.castShadow=true;bareMesh.receiveShadow=true;bareMesh.visible=false;scene.add(bareMesh);
// snowdrifts: plough banks along the road + drifts in the fields
const snowMat2=new THREE.MeshStandardMaterial({color:0xf2f6fc,roughness:.92,normalMap:groundN,normalScale:new THREE.Vector2(.6,.6)});
const drifts=(()=>{const g=lumpy(new THREE.SphereGeometry(1,18,10,0,Math.PI*2,0,Math.PI/2),.18,9);const list=[];
 for(let z=36;z>-260;z-=2.6)for(const sd of[-1,1]){const x=roadX(z)+sd*(ROAD_W/2+1.15+R()*.4);list.push([x,z,1.2+R()*.6,.45+R()*.35,1.9+R()*.8])}
 for(let i=0;i<120;i++){const z=20-R()*120,sd=R()<.5?-1:1,x=roadX(z)+sd*(6+R()*30);list.push([x,z,1.5+R()*3,.35+R()*.6,2+R()*4])}
 const m=new THREE.InstancedMesh(g,snowMat2,list.length),o=new THREE.Object3D();
 list.forEach(([x,z,sx,sy,sz],i)=>{o.position.set(x,terrainH(x,z)-.08,z);o.rotation.set(0,Math.atan2(roadX(z-1)-roadX(z+1),-2)+(R()-.5)*.3,0);o.scale.set(sx,sy,sz);o.updateMatrix();m.setMatrixAt(i,o.matrix)});
 m.receiveShadow=true;m.castShadow=true;m.visible=false;scene.add(m);return m})();
// spring meltwater puddles (also after rain)
const puddleMat=new THREE.MeshStandardMaterial({color:0x2c3742,roughness:.04,metalness:.25,envMapIntensity:1.3,transparent:true,opacity:0,polygonOffset:true,polygonOffsetFactor:-2,depthWrite:false});
const puddles=(()=>{const g=new THREE.CircleGeometry(1,40);const p=g.attributes.position;for(let i=1;i<p.count;i++){const x=p.getX(i),y=p.getY(i),a=Math.atan2(y,x),r=1+.28*N2(Math.cos(a)*1.3,Math.sin(a)*1.3,4)+.12*Math.sin(a*3);p.setXY(i,x*r,y*r)}g.rotateX(-Math.PI/2);
 const m=new THREE.InstancedMesh(g,puddleMat,90),o=new THREE.Object3D();
 for(let i=0;i<90;i++){const z=24-R()*120;let x;if(i<36){x=roadX(z)+(R()<.5?-1:1)*(ROAD_W/2+.7+R()*.8)}else x=roadX(z)+(R()<.5?-1:1)*(5+R()*22);
  o.position.set(x,terrainH(x,z)+.035,z);o.rotation.set(0,R()*6.28,0);const s=.5+R()*1.4;o.scale.set(s*(1+R()*.8),1,s);o.updateMatrix();m.setMatrixAt(i,o.matrix)}
 m.receiveShadow=true;m.visible=false;scene.add(m);return m})();
// autumn: round hay bales in the right field
const hayTex=cnv(128,128,(x,w,h)=>{x.fillStyle='#c9a24e';x.fillRect(0,0,w,h);for(let i=0;i<900;i++){x.strokeStyle=`rgba(${120+R()*100|0},${90+R()*70|0},${30+R()*30|0},.6)`;x.lineWidth=1;const y=R()*h;x.beginPath();x.moveTo(R()*w,y);x.lineTo(R()*w,y+(R()-.5)*6);x.stroke()}});
hayTex.wrapS=hayTex.wrapT=THREE.RepeatWrapping;
const hayEnd=cnv(128,128,(x,w,h)=>{x.fillStyle='#b88f3e';x.fillRect(0,0,w,h);x.translate(64,64);for(let r=4;r<64;r+=3){x.strokeStyle=`rgba(${100+R()*80|0},${70+R()*50|0},25,.7)`;x.lineWidth=1.5;x.beginPath();x.arc(0,0,r,0,7);x.stroke()}});
const hay=new THREE.Group();scene.add(hay);
{const g=new THREE.CylinderGeometry(.78,.78,1.25,24,1);const mats=[weatherize(new THREE.MeshStandardMaterial({map:hayTex,roughness:.95}),{snow:1,wet:.6}),weatherize(new THREE.MeshStandardMaterial({map:hayEnd,roughness:.95}),{snow:1,wet:.6}),weatherize(new THREE.MeshStandardMaterial({map:hayEnd,roughness:.95}),{snow:1,wet:.6})];
 for(let i=0;i<16;i++){const z=-6-R()*45,x=roadX(z)-(17+R()*3.5);const b=new THREE.Mesh(g,mats);b.position.set(x,terrainH(x,z)+.74,z);b.rotation.set(0,R()*3,Math.PI/2);b.castShadow=true;b.receiveShadow=true;hay.add(b);
  if(R()<.35){const b2=b.clone();b2.position.y+=1.4;b2.position.x+=(R()-.5)*.3;b2.rotation.y+=.2;hay.add(b2)}}}
hay.visible=false;
// autumn leaf litter on the ground
const litter=(()=>{const g=new THREE.PlaneGeometry(.14,.09);g.rotateX(-Math.PI/2);const m=new THREE.InstancedMesh(g,new THREE.MeshStandardMaterial({map:leafTex,alphaTest:.45,side:THREE.DoubleSide,roughness:.8}),4200),o=new THREE.Object3D(),c=new THREE.Color();
 const cols=['#d9771f','#b8401c','#e8b425','#9a5a22','#c9861c','#8f2a16'];
 for(let i=0;i<4200;i++){const z=22-Math.pow(R(),1.3)*100,sd=R()<.5?-1:1,x=roadX(z)+sd*(R()<.25?(R()*ROAD_W/2):(ROAD_W/2+R()*20));
  o.position.set(x,terrainH(x,z)+.045+R()*.02,z);o.rotation.set((R()-.5)*.4,R()*6.28,(R()-.5)*.4);const s=.8+R()*.9;o.scale.set(s,s,s);o.updateMatrix();m.setMatrixAt(i,o.matrix);c.set(cols[i%cols.length]);c.multiplyScalar(2.2);m.setColorAt(i,c)}
 m.receiveShadow=true;m.visible=false;scene.add(m);return m})();
// winter: a snowman by the road
const snowman=new THREE.Group();
{const w=new THREE.MeshStandardMaterial({color:0xf4f7fb,roughness:.9,normalMap:groundN});const blk=new THREE.MeshStandardMaterial({color:0x111111,roughness:.6});
 const ball=(r,y)=>{const m=new THREE.Mesh(lumpy(new THREE.SphereGeometry(r,20,14),.05,r*7),w);m.position.y=y;m.castShadow=true;snowman.add(m)};ball(.55,.45);ball(.4,1.18);ball(.28,1.72);
 const nose=new THREE.Mesh(new THREE.ConeGeometry(.05,.3,8),new THREE.MeshStandardMaterial({color:0xff7a1a,roughness:.6}));nose.rotation.x=Math.PI/2;nose.position.set(0,1.72,.4);snowman.add(nose);
 for(const x of[-.1,.1]){const e=new THREE.Mesh(new THREE.SphereGeometry(.035,8,6),blk);e.position.set(x,1.82,.24);snowman.add(e)}
 for(let i=0;i<3;i++){const b=new THREE.Mesh(new THREE.SphereGeometry(.035,8,6),blk);b.position.set(0,1.05+i*.16,.39-Math.abs(i-1)*.02);snowman.add(b)}
 const hat=new THREE.Mesh(new THREE.CylinderGeometry(.2,.22,.32,16),blk);hat.position.y=2.1;snowman.add(hat);const brim=new THREE.Mesh(new THREE.CylinderGeometry(.32,.32,.04,16),blk);brim.position.y=1.95;snowman.add(brim);
 const scarf=new THREE.Mesh(new THREE.TorusGeometry(.3,.06,8,20),new THREE.MeshStandardMaterial({color:0xc0392b,roughness:.8}));scarf.rotation.x=Math.PI/2;scarf.position.y=1.5;snowman.add(scarf);
 const stick=new THREE.MeshStandardMaterial({color:0x4a3526,roughness:.9});for(const sd of[-1,1]){const a=new THREE.Mesh(new THREE.CylinderGeometry(.02,.025,.8,5),stick);a.position.set(sd*.62,1.3,0);a.rotation.z=sd*-1.0;snowman.add(a)}
 const z=-3;snowman.position.set(roadX(z)-6.2,terrainH(roadX(z)-6.2,z),z);snowman.rotation.y=.5;snowman.visible=false;scene.add(snowman)}
// sunflower tint for dried autumn flowers
const flowerTintMats=[];

/* rainbow */
let rainbowT=0;
const rainbow=new THREE.Mesh(new THREE.RingGeometry(1290,1410,160,1,0,Math.PI),new THREE.ShaderMaterial({transparent:true,depthWrite:false,fog:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide,
 uniforms:{op:{value:0}},
 vertexShader:'varying float vR;void main(){vR=length(position.xy);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
 fragmentShader:'uniform float op;varying float vR;void main(){float t=clamp((vR-1290.)/120.,0.,1.);float h=(1.-t)*.78;vec3 c=clamp(abs(mod(h*6.+vec3(0.,4.,2.),6.)-3.)-1.,0.,1.);gl_FragColor=vec4(c*sin(t*3.14159)*op,1.);}'}));
rainbow.visible=false;scene.add(rainbow);
/* aurora */
const auroraMat=new THREE.ShaderMaterial({transparent:true,depthWrite:false,fog:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide,
 uniforms:{uT:{value:0},op:{value:0}},
 vertexShader:'uniform float uT;varying vec2 vUv;void main(){vUv=uv;vec3 p=position;p.z+=sin(p.x*.0035+uT*.15)*180.+sin(p.x*.011-uT*.3)*40.;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}',
 fragmentShader:`uniform float uT,op;varying vec2 vUv;`+GLSL_NOISE+`void main(){float st=vn(vec2(vUv.x*60.+uT*.4,uT*.15))*.7+vn(vec2(vUv.x*170.-uT*.6,1.3))*.5;st=pow(st,2.2);
  float g=smoothstep(0.,.12,vUv.y)*pow(1.-vUv.y,1.6);vec3 c=mix(vec3(.15,1.,.45),vec3(.65,.25,1.),smoothstep(.3,.95,vUv.y));
  float band=.55+.45*sin(vUv.x*9.+uT*.25);gl_FragColor=vec4(c*st*g*band*op*1.6,1.);}`});
const aurora=new THREE.Group();
for(let i=0;i<3;i++){const m=new THREE.Mesh(new THREE.PlaneGeometry(3400,620,160,1),auroraMat);m.position.set(-300+i*500,520+i*90,-2600-i*250);m.rotation.y=(i-1)*.25;aurora.add(m)}
aurora.visible=false;scene.add(aurora);

/* =============== sky, dome, sun, moon, stars =============== */
const sky=new Sky();sky.scale.setScalar(9000);sky.renderOrder=-3;scene.add(sky);
const skyU=sky.material.uniforms;skyU.mieCoefficient.value=.003;skyU.mieDirectionalG.value=.82;
const domeMat=new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.BackSide,fog:false,
 uniforms:{top:{value:new THREE.Color()},bot:{value:new THREE.Color()},op:{value:0},flash:{value:0},deck:{value:0},uT:{value:0}},
 vertexShader:'varying vec3 vP;void main(){vP=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
 fragmentShader:'uniform vec3 top,bot;uniform float op,flash,deck,uT;varying vec3 vP;'+GLSL_NOISE+'void main(){float h=clamp(vP.y*2.2+.05,0.,1.);vec3 c=mix(bot,top,h);if(deck>.01){vec2 q=vP.xz/(max(vP.y,0.)+.12)*1.6+vec2(uT*.012,uT*.004);float n=vn(q)*.45+vn(q*2.07+3.1)*.3+vn(q*4.3+7.)*.15+vn(q*9.1)*.1;float fade=smoothstep(-.02,.25,vP.y);c*=1.+deck*(n-.5)*.42*fade;c=mix(c,c*.86,deck*smoothstep(.55,.85,n)*fade*.5);}c=mix(c,vec3(1.),flash);gl_FragColor=vec4(c,clamp(op+flash*.5,0.,1.));\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}'});
const domeGeo=new THREE.SphereGeometry(4200,32,16);
const dome=new THREE.Mesh(domeGeo,domeMat);dome.renderOrder=-2;scene.add(dome);
const starsMat=new THREE.PointsMaterial({color:0xfff8e8,size:2.3,sizeAttenuation:false,transparent:true,opacity:0,fog:false,depthWrite:false});
{const n=2600,p=new Float32Array(n*3);for(let i=0;i<n;i++){const th=R()*Math.PI*2,ph=Math.acos(R()*.95+.03);p.set([Math.sin(ph)*Math.cos(th)*3800,Math.cos(ph)*3800,Math.sin(ph)*Math.sin(th)*3800],i*3)}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(p,3));const s=new THREE.Points(g,starsMat);s.renderOrder=-1;scene.add(s)}
const moonMat=new THREE.MeshBasicMaterial({color:0xf2eedc,fog:false,transparent:true});
const moon=new THREE.Mesh(new THREE.SphereGeometry(55,24,16),moonMat);moon.renderOrder=-1;scene.add(moon);
const moonGlow=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTex,color:0x9db4ff,transparent:true,depthWrite:false,fog:false,blending:THREE.AdditiveBlending}));moonGlow.scale.set(700,700,1);moon.add(moonGlow);

/* clouds */
const cloudTops=puffTexs.map((t,i)=>new THREE.SpriteMaterial({map:t,transparent:true,depthWrite:false,fog:false,color:0xffffff,rotation:i*1.3}));
const cloudMids=puffTexs.map((t,i)=>new THREE.SpriteMaterial({map:t,transparent:true,depthWrite:false,fog:false,color:0xe0e6ee,rotation:i*.9+.4}));
const cloudBots=puffTexs.map((t,i)=>new THREE.SpriteMaterial({map:t,transparent:true,depthWrite:false,fog:false,color:0xbfc8d6,rotation:i*1.7+.2}));
const cloudSprites=[];
const clouds=[];
for(let c=0;c<70;c++){
 const g=new THREE.Group();const ang=-Math.PI*.95+R()*Math.PI*1.9,rad=320+R()*1700;
 g.position.set(Math.sin(ang)*rad,80+R()*100+rad*.03,-Math.cos(ang)*rad*.9-150);
 const n=16+Math.floor(R()*24),sx=45+R()*90,sz=35+R()*60,sy=24+R()*34;
 for(let i=0;i<n;i++){const px=(R()-.5)*2*sx,pz=(R()-.5)*2*sz,fall=1-Math.min(1,(px*px)/(sx*sx)+(pz*pz)/(sz*sz)*.5);const py=R()*sy*Math.max(.15,fall);
  const v=Math.floor(R()*4),lvl=py/sy;const s=new THREE.Sprite(lvl<.25?cloudBots[v]:lvl<.55?cloudMids[v]:cloudTops[v]);s.position.set(px,py,pz);const sc=(38+R()*55)*(.6+.6*fall);s.scale.set(sc*1.3,sc,1);s.userData={b:sc,ph:R()*6.28};cloudSprites.push(s);g.add(s)}
 g.userData={v:.6+R()*.8,order:R()};clouds.push(g);scene.add(g);
}
clouds.sort((a,b)=>a.userData.order-b.userData.order);

/* lights */
const hemi=new THREE.HemisphereLight(0xbfd8ff,0x5a6b3a,.6);scene.add(hemi);
const sunL=new THREE.DirectionalLight(0xffffff,3);sunL.castShadow=true;
sunL.shadow.mapSize.set(2048,2048);Object.assign(sunL.shadow.camera,{left:-48,right:48,top:48,bottom:-48,near:1,far:260});sunL.shadow.bias=-.0004;sunL.shadow.normalBias=.04;
scene.add(sunL);scene.add(sunL.target);

/* env map from sky */
const pmrem=new THREE.PMREMGenerator(renderer);const envScene=new THREE.Scene();
const skyEnv=new Sky();skyEnv.material=sky.material;skyEnv.scale.setScalar(9000);envScene.add(skyEnv);
const domeEnv=new THREE.Mesh(domeGeo,domeMat);envScene.add(domeEnv);
let envRT=null,envTimer=0;
function updateEnv(){const rt=pmrem.fromScene(envScene,0,1,20000);if(envRT)envRT.dispose();envRT=rt;scene.environment=rt.texture}

/* =============== particles =============== */
const BOX={x:30,y:22,z:30};
const NR=9000,rainPos=new Float32Array(NR*6),rainV=new Float32Array(NR);
for(let i=0;i<NR;i++){const x=(R()-.5)*BOX.x*2,y=R()*BOX.y,z=(R()-.5)*BOX.z*2;rainPos.set([x,y,z,x,y+.45,z],i*6);rainV[i]=13+R()*5}
const rainG=new THREE.BufferGeometry();rainG.setAttribute('position',new THREE.BufferAttribute(rainPos,3).setUsage(THREE.DynamicDrawUsage));
const rainM=new THREE.LineBasicMaterial({color:0xc8d4e6,transparent:true,opacity:.45,depthWrite:false});
const rain=new THREE.LineSegments(rainG,rainM);rain.frustumCulled=false;scene.add(rain);
const NS=10000,snowPos=new Float32Array(NS*3),snowD=[];
for(let i=0;i<NS;i++){snowPos.set([(R()-.5)*BOX.x*2,R()*BOX.y,(R()-.5)*BOX.z*2],i*3);snowD.push([.6+R()*.8,R()*6])}
const snowG=new THREE.BufferGeometry();snowG.setAttribute('position',new THREE.BufferAttribute(snowPos,3).setUsage(THREE.DynamicDrawUsage));
// snowflake atlas: 4 different six-armed crystals
const flakeTex=cnv(256,256,(x)=>{
 const draw=(cx,cy,v)=>{x.save();x.translate(cx,cy);x.strokeStyle='#fff';x.lineCap='round';x.shadowColor='rgba(200,225,255,.9)';x.shadowBlur=4;
  for(let a=0;a<6;a++){x.save();x.rotate(a*Math.PI/3);
   x.lineWidth=v===3?7:4.5;x.beginPath();x.moveTo(0,0);x.lineTo(0,-50);x.stroke();
   x.lineWidth=3;
   if(v===0){for(const[d,l]of[[18,14],[32,11],[43,7]]){x.beginPath();x.moveTo(0,-d);x.lineTo(-l,-d-l*.8);x.moveTo(0,-d);x.lineTo(l,-d-l*.8);x.stroke()}}
   if(v===1){x.beginPath();x.moveTo(0,-22);x.lineTo(-13,-34);x.moveTo(0,-22);x.lineTo(13,-34);x.stroke();x.beginPath();x.moveTo(-6,-44);x.lineTo(0,-52);x.lineTo(6,-44);x.stroke();}
   if(v===2){x.beginPath();x.moveTo(-9,-28);x.lineTo(0,-38);x.lineTo(9,-28);x.lineTo(0,-18);x.closePath();x.stroke();x.beginPath();x.moveTo(0,-40);x.lineTo(-8,-48);x.moveTo(0,-40);x.lineTo(8,-48);x.stroke()}
   if(v===3){x.fillStyle='#fff';x.beginPath();x.moveTo(0,-54);x.lineTo(-9,-36);x.lineTo(0,-30);x.lineTo(9,-36);x.closePath();x.fill()}
   x.restore()}
  x.fillStyle='#fff';x.beginPath();x.arc(0,0,v===3?12:6,0,7);x.fill();x.restore()};
 draw(64,64,0);draw(192,64,1);draw(64,192,2);draw(192,192,3)});
const flakeVar=new Float32Array(NS),flakeRot=new Float32Array(NS),flakeSc=new Float32Array(NS);
for(let i=0;i<NS;i++){flakeVar[i]=Math.floor(R()*4);flakeRot[i]=R()*6.28;flakeSc[i]=(.09+Math.pow(R(),2.2)*.22)*(R()<.5?-1:1)}
snowG.setAttribute('aVar',new THREE.BufferAttribute(flakeVar,1));snowG.setAttribute('aRot',new THREE.BufferAttribute(flakeRot,1));snowG.setAttribute('aSc',new THREE.BufferAttribute(flakeSc,1));
const snowMat=new THREE.ShaderMaterial({transparent:true,depthWrite:false,
 uniforms:{map:{value:flakeTex},uTime:U.uTime,uScale:{value:600},uColor:{value:new THREE.Color(1,1,1)},uFogColor:{value:new THREE.Color()},uFogD:{value:.001}},
 vertexShader:`attribute float aVar,aRot,aSc;uniform float uTime,uScale;varying float vVar,vRot,vDepth;
  void main(){vec4 mv=modelViewMatrix*vec4(position,1.);vDepth=-mv.z;gl_PointSize=clamp(abs(aSc)*uScale/vDepth,1.5,96.);vVar=aVar;vRot=aRot+uTime*sign(aSc)*(.6+abs(aSc)*8.);gl_Position=projectionMatrix*mv;}`,
 fragmentShader:`uniform sampler2D map;uniform vec3 uColor,uFogColor;uniform float uFogD;varying float vVar,vRot,vDepth;
  void main(){vec2 p=gl_PointCoord-.5;float c=cos(vRot),s=sin(vRot);p=mat2(c,-s,s,c)*p;p+=.5;if(p.x<0.||p.x>1.||p.y<0.||p.y>1.)discard;
   vec2 uv=(p+vec2(mod(vVar,2.),floor(vVar/2.)))*.5;float a=texture2D(map,uv).a;if(a<.05)discard;
   float f=1.-exp(-uFogD*uFogD*vDepth*vDepth);vec3 col=mix(uColor,uFogColor,clamp(f,0.,1.));
   gl_FragColor=vec4(col,a*.95);
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
  }`});
const snowPts=new THREE.Points(snowG,snowMat);snowPts.frustumCulled=false;scene.add(snowPts);
const NL=500,leafPos=new Float32Array(NL*3),leafCol=new Float32Array(NL*3),leafD=[];
for(let i=0;i<NL;i++){leafPos.set([(R()-.5)*BOX.x*2,R()*BOX.y*.6,(R()-.5)*BOX.z*2],i*3);const c=new THREE.Color(['#7cc45a','#e7a33a','#ffc61f','#c9d66a'][i%4]);leafCol.set([c.r,c.g,c.b],i*3);leafD.push([4+R()*4,R()*6])}
const leafG=new THREE.BufferGeometry();leafG.setAttribute('position',new THREE.BufferAttribute(leafPos,3).setUsage(THREE.DynamicDrawUsage));leafG.setAttribute('color',new THREE.BufferAttribute(leafCol,3));
const leafPts=new THREE.Points(leafG,new THREE.PointsMaterial({size:.12,vertexColors:true,map:dotTex,transparent:true,depthWrite:false}));leafPts.frustumCulled=false;scene.add(leafPts);
const boltG=new THREE.BufferGeometry();boltG.setAttribute('position',new THREE.BufferAttribute(new Float32Array(40*3),3));
const bolt=new THREE.Line(boltG,new THREE.LineBasicMaterial({color:0xf4f6ff,transparent:true,opacity:0,fog:false}));bolt.frustumCulled=false;scene.add(bolt);
let flash=0;
function makeBolt(){const a=boltG.attributes.position;const ang=-1.2+R()*2.4;let x=Math.sin(ang)*700,z=-Math.cos(ang)*700,y=320;for(let i=0;i<40;i++){a.setXYZ(i,x,y,z);x+=(R()-.5)*30;z+=(R()-.5)*20;y-=8.5}a.needsUpdate=true}

/* =============== post-processing =============== */
const composer=new EffectComposer(renderer);composer.addPass(new RenderPass(scene,camera));
const heatPass=new ShaderPass({uniforms:{tDiffuse:{value:null},uT:{value:0},amt:{value:0}},
 vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
 fragmentShader:'uniform sampler2D tDiffuse;uniform float uT,amt;varying vec2 vUv;void main(){vec2 uv=vUv;float m=smoothstep(.27,.41,uv.y)*smoothstep(.6,.47,uv.y);uv.x+=sin(uv.y*260.+uT*5.5)*.0009*amt*m+sin(uv.y*90.-uT*2.5)*.0005*amt*m;uv.y+=cos(uv.x*180.+uT*4.)*.0004*amt*m;gl_FragColor=texture2D(tDiffuse,uv);}'});
heatPass.enabled=false;composer.addPass(heatPass);
const bloom=new UnrealBloomPass(new THREE.Vector2(512,512),.32,.55,.86);composer.addPass(bloom);composer.addPass(new OutputPass());
const smaa=new SMAAPass(innerWidth*renderer.getPixelRatio(),innerHeight*renderer.getPixelRatio());composer.addPass(smaa);
const pixelPass=new ShaderPass({uniforms:{tDiffuse:{value:null},res:{value:new THREE.Vector2(1,1)},px:{value:2},levels:{value:32},dith:{value:.6}},
 vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
 fragmentShader:`uniform sampler2D tDiffuse;uniform vec2 res;uniform float px,levels,dith;varying vec2 vUv;
 float bayer(vec2 p){int x=int(mod(p.x,4.)),y=int(mod(p.y,4.));int i=x+y*4;
  float m[16];m[0]=0.;m[1]=8.;m[2]=2.;m[3]=10.;m[4]=12.;m[5]=4.;m[6]=14.;m[7]=6.;m[8]=3.;m[9]=11.;m[10]=1.;m[11]=9.;m[12]=15.;m[13]=7.;m[14]=13.;m[15]=5.;
  for(int k=0;k<16;k++){if(k==i)return m[k]/16.-.5;}return 0.;}
 void main(){vec2 cell=floor(vUv*res/px);vec2 uv=(cell+.5)*px/res;vec3 c=texture2D(tDiffuse,uv).rgb;
  c=floor(c*levels+.5+bayer(cell)*dith)/levels;
  gl_FragColor=vec4(clamp(c,0.,1.),1.);}`});
composer.addPass(pixelPass);

function setPixel(on){pixelOn=on;pixelPass.enabled=on;smaa.enabled=!on}
/* =============== camera / resize =============== */
function resize(){const w=innerWidth,h=innerHeight;renderer.setSize(w,h,false);composer.setSize(w,h);smaa.setSize(w*renderer.getPixelRatio(),h*renderer.getPixelRatio());pixelPass.uniforms.res.value.set(w*renderer.getPixelRatio(),h*renderer.getPixelRatio());camera.aspect=w/h;camera.fov=w/h<.9?62:48;camera.updateProjectionMatrix()}
const onResize=()=>{resize();placeLeo()};addEventListener('resize',onResize);
Object.assign(APP,{fixRoad(z,lat,h,yo,pitch){const dx=roadX(z-5)-roadX(z+5),yr=-Math.atan2(dx,10);const x=roadX(z)+lat;APP.fix(x,terrainH(x,z)+h,z,yr+yo,pitch)},
 fix(x,y,z,yaw,pitch){camera.position.set(x,y,z);controls.target.set(x-Math.sin(yaw)*30*Math.cos(pitch),y+Math.sin(pitch)*30,z-Math.cos(yaw)*30*Math.cos(pitch));controls.update()},
 orbit(r,pol,az){const t=controls.target;camera.position.set(t.x+r*Math.sin(pol)*Math.sin(az),t.y+r*Math.cos(pol),t.z+r*Math.sin(pol)*Math.cos(az));controls.update()},
 info(){return[camera.position.toArray(),controls.target.toArray()]},
 look(x,y,z,tx,ty,tz){camera.position.set(x,y,z);controls.target.set(tx,ty,tz);controls.update()},
 car(z,dir,type){const sl=carSlots[dir>0?0:1];if(sl.cur)sl.cur.visible=false;sl.cur=sl.cars[type||'sedan'];sl.on=true;sl.z=z;sl.cur.visible=true}});
controls.enabled=false;APP.fixRoad(16,3.7,1.8,.21,.15);


/* =============== MeiMei — snow leopard mascot =============== */
const LEO={root:new THREE.Group(),inner:new THREE.Group(),ready:false,dist:1.7,hFrac:.51,yawFix:0,
 bones:{},rest:{},shells:[],jump:0,lastFlash:0,blink:0,nextTwitch:2,twitch:0,twitchEar:'ear.L',nextWave:6,wave:0,lookT:0,look:new THREE.Vector2(),lookTo:new THREE.Vector2()};
scene.add(LEO.root);LEO.root.add(LEO.inner);
function placeLeo(){const c=camera.position,t=controls.target;const f=new THREE.Vector3(t.x-c.x,0,t.z-c.z).normalize();const r=new THREE.Vector3(-f.z,0,f.x);
 // size and screen position are derived from the view frustum so the mascot frames the same way on any aspect ratio
 const asp=camera.aspect,d=LEO.dist,vh=2*d*Math.tan(camera.fov*Math.PI/360);
 const portrait=asp<.9,h=LEO.hFrac*vh*(portrait?.58:1),xN=portrait?.4:asp<1.5?.54:.5,side=xN*vh*asp/2;
 // portrait (phones): the forecast strip covers the lower third, so MeiMei sits higher with her head and paw above it
 const y=portrait?c.y+.11*vh-h:c.y-.7*(h/.77);
 const x=c.x+f.x*d+r.x*side,z=c.z+f.z*d+r.z*side;LEO.root.position.set(x,y,z);
 LEO.root.rotation.y=Math.atan2(c.x-x,c.z-z)+LEO.yawFix;LEO.root.scale.setScalar(h)}
APP.leo=(o)=>{Object.assign(LEO,o);placeLeo()};APP.leoInfo=()=>({ready:LEO.ready,pos:LEO.root.position.toArray(),s:LEO.root.scale.x,cam:camera.position.toArray(),fov:camera.fov,asp:camera.aspect,vis:LEO.root.visible,kids:LEO.inner.children.length});
APP.leoClose=()=>{const p=LEO.root.position,r=LEO.root.rotation.y,h=LEO.root.scale.x;APP.look(p.x+Math.sin(r)*h*1.25,p.y+h*.5,p.z+Math.cos(r)*h*1.25,p.x,p.y+h*.45,p.z)};

/* fur shells: every skinned mesh gets N extruded copies whose fragments are thinned out with a hair-strand noise */
const FURU={uWindV:{value:new THREE.Vector3()},uSnowFur:{value:0},uWetFur:{value:0},uT:{value:0}};
function furShellMaterial(base,layer,N,len,dens){
 const m=new THREE.MeshStandardMaterial({map:base.map,color:base.color.clone(),roughness:1,metalness:0,transparent:false,alphaTest:.5,side:THREE.FrontSide});
 const k=layer/N;
 m.onBeforeCompile=sh=>{
  sh.uniforms.uK={value:k};sh.uniforms.uLen={value:len};sh.uniforms.uDens={value:dens};
  Object.assign(sh.uniforms,FURU);
  sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nuniform float uK,uLen;uniform vec3 uWindV;uniform float uT;varying float vK;varying vec3 vWN;varying vec3 vRest;')
   .replace('#include <skinning_vertex>','#include <skinning_vertex>\nvRest=position;\n{vec3 nn=normalize(objectNormal);float L=uLen*(1.0-0.0);transformed+=nn*uK*L;transformed.y-=uK*uK*L*.55;}')
   .replace('#include <worldpos_vertex>','#include <worldpos_vertex>\nvK=uK;vWN=normalize(mat3(modelMatrix)*objectNormal);');
  // wind: push tips in world space after projection is set up
  sh.vertexShader=sh.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\n{vec4 wp=modelMatrix*vec4(transformed,1.);wp.xyz+=uWindV*uK*uK*(.8+.2*sin(uT*7.+wp.x*20.+wp.z*13.));mvPosition=viewMatrix*wp;gl_Position=projectionMatrix*mvPosition;}');
  sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nuniform float uDens,uSnowFur,uWetFur;varying float vK;varying vec3 vWN;varying vec3 vRest;\nfloat h31(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}')
   .replace('#include <map_fragment>','#include <map_fragment>\n{vec3 g=vRest*uDens;vec3 id=floor(g);vec3 f=fract(g)-.5;float r=h31(id);vec3 o=vec3(h31(id+7.1),h31(id+3.3),h31(id+5.7))-.5;float d=length(f-o*.4);float strand=1.-smoothstep(.0,.62*(1.-vK*(.7+uWetFur*.2)),d);float thick=step(vK*(.85+uWetFur*.3),r*.95+.04);if(strand*thick<.5)discard;'
     +'diffuseColor.rgb*=mix(.62,1.05,vK);diffuseColor.rgb*=1.-uWetFur*.35;float up=clamp(vWN.y,0.,1.);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.95,.97,1.),uSnowFur*up*smoothstep(.3,1.,vK)*.85);}');
 };
 m.customProgramCacheKey=()=>'fur'+layer+'_'+N;
 return m;
}
{new GLTFLoader().load(modelUrl,g=>{
  const m=g.scene;const box=new THREE.Box3().setFromObject(m);const sz=box.getSize(new THREE.Vector3());const s=1/sz.y;
  m.scale.setScalar(s);m.position.set(-(box.min.x+box.max.x)/2*s,-box.min.y*s,-(box.min.z+box.max.z)/2*s);
  const skinned=[];
  m.traverse(o=>{if(o.isBone)LEO.bones[o.name.replace(/[^A-Za-z0-9.]/g,'')]=o;
   if(o.isMesh){o.castShadow=true;o.receiveShadow=false;const mt=o.material;if(mt.map){mt.map.colorSpace=THREE.SRGBColorSpace;mt.map.anisotropy=4}
    mt.envMapIntensity=.5;if(/Eye/.test(o.name)){mt.roughness=.08;mt.metalness=0}
    if(/Pad|Toe/.test(mt.name||'')||/Pad|Toe/.test(o.name)){mt.color.setRGB(.02,.019,.02);mt.roughness=.5}
    if(o.isSkinnedMesh)skinned.push(o)}});
  for(const k in LEO.bones)LEO.rest[k]=LEO.bones[k].quaternion.clone();
  // shells
  const N=12;for(const sm of skinned){const isPaw=/PawFront/.test(sm.name);
   if(!sm.material.map){sm.material.color.setRGB(.66,.66,.64)}
   // paw mesh has no texture: give it a plain light coat
   const baseMat=sm.material.map?sm.material:Object.assign(sm.material,{});
   for(let i=1;i<=N;i++){const sh=new THREE.SkinnedMesh(sm.geometry,furShellMaterial(baseMat,i,N,isPaw?.006:.011,isPaw?520:380));
    sh.bind(sm.skeleton,sm.bindMatrix);sh.castShadow=false;sh.receiveShadow=false;sh.frustumCulled=false;sh.renderOrder=1;sm.parent.add(sh);LEO.shells.push(sh)}}
  LEO.inner.add(m);LEO.ready=true;placeLeo()},undefined,e=>console.error('leo',e))}
const _q=new THREE.Quaternion(),_e=new THREE.Euler();
function boneRot(n,x,y,z){const b=LEO.bones[n];if(!b)return;_e.set(x,y,z,'XYZ');_q.setFromEuler(_e);b.quaternion.copy(LEO.rest[n]).multiply(_q)}
function updLeo(dt){if(!LEO.ready)return;
 const temp=(S&&S.temp!=null)?S.temp:15,k=S?S.kind:'clear';
 const cold=clamp((2-temp)/12,0,1),hot=clamp((temp-27)/8,0,1);
 const sleepy=clamp((P.stars||0)*1.3,0,1),w=P.wind||0,rain=Math.max(P.rain||0,(P.drizzle||0)*.6,P.hail||0);
 const scared=(k==='storm'||k==='hail')?1:0;
 FURU.uT.value=time;FURU.uSnowFur.value=clamp(Math.max(P.snow||0,P.gs||0)*1.2,0,1);FURU.uWetFur.value=clamp(rain*1.3,0,1);
 // wind vector in world space (blows across the road), length ~ fur displacement
 FURU.uWindV.value.set(.012*w*LEO.root.scale.x*.05,0,.004*w*LEO.root.scale.x*.05);
 if(flash>.5&&time-LEO.lastFlash>.8){LEO.jump=1;LEO.lastFlash=time}LEO.jump=Math.max(0,LEO.jump-dt*2.2);
 const hop=Math.sin(LEO.jump*Math.PI);
 // breathing + idle sway
 const spd=1.4-sleepy*.5-hot*.4;const br=Math.sin(time*spd*2.2);
 boneRot('chest',br*.025,0,0);boneRot('spine',br*.01,0,Math.sin(time*spd*.7)*.025);
 // look target: wanders, faces the camera most of the time; sleepy -> droops
 LEO.lookT-=dt;if(LEO.lookT<=0){LEO.lookT=2.5+Math.random()*4;const toCam=Math.random()<.55;LEO.lookTo.set(toCam?0:(Math.random()-.5)*.9,toCam?0:(Math.random()-.5)*.35)}
 LEO.look.lerp(LEO.lookTo,1-Math.pow(.04,dt));
 const tilt=Math.sin(time*.37)*.12+(k==='fog'?Math.sin(time*.9)*.25:0);   // meme head tilt; confused in fog
 const droop=sleepy*(.35+.1*Math.sin(time*.6));
 const shiver=cold*(Math.sin(time*47)*.03+Math.sin(time*61)*.02);
 boneRot('neck',droop*.5+LEO.look.y*.4-hop*.2,LEO.look.x*.45,0);
 boneRot('head',droop*.6+LEO.look.y*.5+shiver,LEO.look.x*.55,tilt+shiver);
 // ears: flatten in rain/storm/wind, random twitches
 LEO.nextTwitch-=dt;if(LEO.nextTwitch<=0){LEO.nextTwitch=1.5+Math.random()*4;LEO.twitch=1;LEO.twitchEar=Math.random()<.5?'ear.L':'ear.R'}
 LEO.twitch=Math.max(0,LEO.twitch-dt*5);
 const flat=clamp(rain*.8+scared*.9+w*.6+LEO.jump,0,1.2);
 for(const [e,s] of [['ear.L',1],['ear.R',-1]]){const tw=(LEO.twitchEar===e?Math.sin(LEO.twitch*Math.PI)*.5:0);boneRot(e,-flat*.6,0,s*(-flat*.5+tw))}
 // raised paw: the meme "boop" toward the camera, plus an occasional wave; tucked when cold/scared
 LEO.nextWave-=dt;if(LEO.nextWave<=0&&LEO.wave<=0&&!scared&&sleepy<.5){LEO.wave=2.2;LEO.nextWave=7+Math.random()*8}
 let wv=0;if(LEO.wave>0){LEO.wave-=dt;wv=Math.sin((2.2-LEO.wave)*Math.PI*2.4)*Math.sin(clamp(LEO.wave/2.2,0,1)*Math.PI)}
 const boop=Math.max(0,Math.sin(time*1.1))**6;
 const tuck=clamp(cold*.6+scared*.8+sleepy*.5,0,1);
 boneRot('upperarm.R',-boop*.15+tuck*.25,0,0);
 boneRot('forearm.R',-boop*.2+tuck*.5,0,wv*.35);
 boneRot('paw.R',boop*.25-tuck*.4,wv*.2,wv*.4);
 // tail sways, faster when windy, stiff when scared
 for(let i=0;i<5;i++){const n='tail.0'+i;boneRot(n,0,Math.sin(time*(1.2+w*2)-i*.6)*(.08+w*.08)*(1-scared*.7),0)}
 // whole body: hop on thunder, shiver, slight lean into wind
 LEO.inner.position.y=hop*.12;LEO.inner.position.x=shiver*.15;LEO.inner.rotation.z=-w*.06*(1+.3*Math.sin(time*1.3));
 LEO.inner.scale.set(1+cold*.02,1-cold*.04+br*.004,1+cold*.02);
}
/* =============== loop =============== */
const tmpV3=new THREE.Vector3(),sunDir=new THREE.Vector3(),moonDir=new THREE.Vector3(),tmpC=new THREE.Color();
function dirFrom(f,elMax,out,az0=Math.PI*.45,az1=Math.PI*1.8,off=0){const el=Math.sin(Math.PI*clamp(f,-.25,1.25))*elMax;const az=lerp(az0,az1,f)+off;out.set(Math.sin(az)*Math.cos(el),Math.sin(el),-Math.cos(az)*Math.cos(el));return out}
let lastLeafSeason='',last=performance.now(),time=0,fpsAcc=0,fpsN=0,slowWin=0,qLevel=0;
function degrade(){qLevel++;if(qLevel===1){grassGeo.instanceCount=Math.floor(grassFull*.6);renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.25));resize()}else if(qLevel===2){grassGeo.instanceCount=Math.floor(grassFull*.35);renderer.setPixelRatio(1);resize();sunL.shadow.mapSize.set(1024,1024);sunL.shadow.map?.dispose();sunL.shadow.map=null}else if(qLevel===3){bloom.enabled=false;grassGeo.instanceCount=Math.floor(grassFull*.2)}}
function frame(now){
 const rawDt=(now-last)/1000;const dt=Math.min(.05,rawDt);last=now;time+=dt;
 if(!TEST&&time>4&&qLevel<3){fpsAcc+=rawDt;fpsN++;if(fpsAcc>2.5){const fps=fpsN/fpsAcc;fpsAcc=0;fpsN=0;if(fps<36){slowWin++;if(slowWin>=2){degrade();slowWin=0}}else slowWin=0}}
 lerpP(1-Math.pow(.15,dt),1-Math.pow(.6,dt));updLeo(dt);
 U.uIce.value=P.ice;U.uFrost.value=P.frost;U.uTime.value=time;U.uWind.value=P.wind;U.uSnow.value=P.gs;U.uWet.value=P.wet;UG.value=P.grow;UGW.value=P.growW;
 broadMat.color.setRGB(...P.leafT);pineMat2.color.setRGB(...P.pineT);terrainMat.color.setRGB(...P.terrT);setC(grassU.uBase.value,P.grB);setC(grassU.uTip.value,P.grT);setC(grassU.uDry.value,P.grD);
 flowerParts.forEach((m,i)=>m.visible=(i<3?P.grow:P.growW)>.01);
 // sun & moon
 const h=S.hour,sr=S.sr,ss=S.ss,f=(h-sr)/(ss-sr);
 dirFrom(f,1.1,sunDir);
 const nf=((h-ss+24)%24)/((sr-ss+24)%24);dirFrom(nf,.9,moonDir);
 const sunEl=sunDir.y,day=smooth(-.12,.25,sunEl),low=1-smooth(.02,.45,sunEl);
 skyU.sunPosition.value.copy(sunDir);skyU.turbidity.value=P.turb;skyU.rayleigh.value=lerp(2.4,.6,P.oc)+low*1.0;
 moon.position.copy(moonDir).multiplyScalar(3500);const mVis=smooth(-.05,.15,moonDir.y)*(1-day);moonMat.opacity=mVis*(1-P.oc*.85)*(1-Math.max(P.fog,P.blizzard,P.dust)*.9);moonGlow.material.opacity=moonMat.opacity*.55;
 // dome
 setC(domeMat.uniforms.top.value,P.domeTop);setC(domeMat.uniforms.bot.value,P.domeBot);domeMat.uniforms.op.value=Math.max(P.domeOp*(1-day*0)+0,(1-day)*.92*(1-smooth(-.12,-.02,sunEl)*0)) ;
 domeMat.uniforms.op.value=clamp(Math.max(P.domeOp*(day>.05?1:0),(1-smooth(-.16,.02,sunEl))*.94,P.oc*.94),0,.97);
 domeMat.uniforms.flash.value=flash*.6;domeMat.uniforms.deck.value=smooth(.82,1,P.oc);domeMat.uniforms.uT.value=time*(1+P.wind*3);
 starsMat.opacity=P.stars*(1-smooth(-.15,0,sunEl))*(1-Math.max(P.fog,P.blizzard,P.dust));
 // fog
 const fogC=mix(P.fogCol,[18,22,40],(1-day)*.85);setC(scene.fog.color,fogC);scene.fog.density=P.fogD;
 {const wo=Math.max(P.fog,P.blizzard*.9);if(wo>.01){setC(domeMat.uniforms.bot.value,mix(P.domeBot,fogC,wo));setC(domeMat.uniforms.top.value,mix(P.domeTop,fogC,wo));domeMat.uniforms.op.value=Math.max(domeMat.uniforms.op.value,Math.min(1,wo*1.15))}}
 // lights
 const sunCol=mix(mix([255,248,232],[255,150,80],low),[255,165,105],P.smog*.6);
 const sunI=day*(1-P.oc*.82)*(1-smooth(.85,1,P.oc)*.75)*(1-P.smog*.45)*3.2;
 const moonI=(1-day)*1.1*(1-P.oc*.6);
 if(sunI>=moonI){sunL.position.copy(controls.target).addScaledVector(sunDir,120);setC(sunL.color,sunCol);sunL.intensity=sunI}
 else{sunL.position.copy(controls.target).addScaledVector(moonDir,120);sunL.color.setRGB(.55,.65,1);sunL.intensity=moonI}
 sunL.target.position.copy(controls.target);
 hemi.intensity=(.38+.5*day)*(1+P.oc*.5)+flash*3;
 setC(hemi.color,mix([90,110,190],mix([190,215,255],[200,205,212],P.oc),day));setC(hemi.groundColor,mix([20,22,30],mix([90,110,60],[200,210,225],P.gs),day));
 renderer.toneMappingExposure=lerp(1.0,.5,day)*(1+P.oc*.25)*(1+flash*.6);
 // grass lighting
 tmpC.copy(sunL.color).multiplyScalar(sunL.intensity*.32);grassU.uSun.value.copy(tmpC);
 tmpC.copy(hemi.color).multiplyScalar(hemi.intensity*.55);grassU.uAmb.value.copy(tmpC);
 grassU.uFogColor.value.copy(scene.fog.color);grassU.uFogD.value=P.fogD;
 // clouds
 const top=mix(mix([255,255,255],[255,196,160],low*.8),[150,155,165],P.oc);const bot=mix(mix([196,205,220],[200,140,130],low*.6),[105,110,122],P.oc);
 const dc=mix(P.domeBot,[255,255,255],.12);const cT=mix(mix(top,dc,P.oc*.85),[40,48,80],(1-day)*.85),cB=mix(mix(bot,dc,P.oc*.85),[28,34,60],(1-day)*.85),cM=mix(cT,cB,.45);
 const cl=.35+1.6*day*(1-P.oc*.55);cloudTops.forEach(m=>{setC(m.color,cT);m.color.multiplyScalar(cl*1.15)});cloudMids.forEach(m=>{setC(m.color,cM);m.color.multiplyScalar(cl)});cloudBots.forEach(m=>{setC(m.color,cB);m.color.multiplyScalar(cl*.85)});
 const nc=P.cloud*clouds.length*(1-smooth(.7,.9,P.oc)*.85)*(1-smooth(.15,.6,Math.max(P.fog,P.blizzard,P.dust)));
 const cSpeed=7+P.wind*32;
 clouds.forEach((c,i)=>{c.position.x+=c.userData.v*dt*cSpeed;c.position.z+=c.userData.v*dt*cSpeed*.25;if(c.position.x>1900)c.position.x=-1900;if(c.position.z>600)c.position.z=-1800;const a=clamp(nc-i,0,1);c.visible=a>.02;c.scale.setScalar(.5+.5*a)});
 for(const sp of cloudSprites){const k=1+.08*Math.sin(time*.25+sp.userData.ph);sp.scale.set(sp.userData.b*1.3*k,sp.userData.b*(2-k),1)}
 U.uCloudOff.value.set(-time*cSpeed*.9,-time*cSpeed*.22);U.uCloudCov.value=P.cloud;U.uSunVis.value=day*(1-P.oc)*smooth(.15,.4,P.cloud);
 // particles centered on camera
 const cx=camera.position.x,cz=camera.position.z,wx=P.wind*7;
 const nr=Math.floor(P.rain*NR);rain.visible=nr>0;
 if(nr){const a=rainG.attributes.position.array;
  const dz=clamp(P.drizzle/(P.rain+.001),0,1)*(1-(P.storm||0)),rl=.45-.32*dz,rs=1-.55*dz;
  for(let i=0;i<nr;i++){const o=i*6;let x=a[o]+wx*dt,y=a[o+1]-rainV[i]*rs*dt,z=a[o+2];
   if(y<0){y=BOX.y;x=cx+(R()-.5)*BOX.x*2;z=cz+(R()-.5)*BOX.z*2}
   if(x-cx>BOX.x)x-=BOX.x*2;if(x-cx<-BOX.x)x+=BOX.x*2;if(z-cz>BOX.z)z-=BOX.z*2;if(z-cz<-BOX.z)z+=BOX.z*2;
   a[o]=x;a[o+1]=y;a[o+2]=z;a[o+3]=x-wx*.035;a[o+4]=y+rl;a[o+5]=z}
  rainG.attributes.position.needsUpdate=true;rainG.setDrawRange(0,nr*2);rainM.opacity=.25+.3*day}
 const ns=Math.floor(P.snow*NS);snowPts.visible=ns>0;
 if(ns){snowMat.uniforms.uScale.value=renderer.domElement.height/(2*Math.tan(camera.fov*Math.PI/360));tmpC.copy(hemi.color).multiplyScalar(.35+.65*Math.min(1,hemi.intensity));snowMat.uniforms.uColor.value.setRGB(Math.min(1.2,.25+tmpC.r),Math.min(1.2,.25+tmpC.g),Math.min(1.25,.3+tmpC.b));snowMat.uniforms.uFogColor.value.copy(scene.fog.color);snowMat.uniforms.uFogD.value=P.fogD}
 if(ns){const a=snowG.attributes.position.array;
  for(let i=0;i<ns;i++){const o=i*3,d=snowD[i];a[o+1]-=d[0]*.85*dt;a[o]+=(Math.sin(time*.9+d[1])*.35+wx*(.5+P.blizzard*1.8))*dt;a[o+2]+=Math.cos(time*.7+d[1])*.2*dt;
   if(a[o+1]<0){a[o+1]=BOX.y;a[o]=cx+(R()-.5)*BOX.x*2;a[o+2]=cz+(R()-.5)*BOX.z*2}
   if(a[o]-cx>BOX.x)a[o]-=BOX.x*2;if(a[o]-cx<-BOX.x)a[o]+=BOX.x*2}
  snowG.attributes.position.needsUpdate=true;snowG.setDrawRange(0,ns)}
 const nl=Math.floor(Math.max(clamp((P.wind-.25)/.75,0,1),P.autumnLeaf*.35,P.petals*.3)*NL);leafPts.visible=nl>0;
 if(nl){const a=leafG.attributes.position.array;
  for(let i=0;i<nl;i++){const o=i*3,d=leafD[i];a[o]+=d[0]*dt*(.4+P.wind);a[o+1]+=Math.sin(time*3+d[1])*.8*dt-.1*dt;
   if(a[o]-cx>BOX.x){a[o]=cx-BOX.x;a[o+1]=R()*BOX.y*.5;a[o+2]=cz+(R()-.5)*BOX.z*2}if(a[o+1]<0)a[o+1]=BOX.y*.5}
  leafG.attributes.position.needsUpdate=true;leafG.setDrawRange(0,nl)}
 if(P.storm>.5&&flash<.05&&Math.random()<dt*.3){flash=1;makeBolt()}
 bolt.material.opacity=flash>.5?1:0;flash*=Math.pow(.015,dt);
 // butterflies
 const bv=P.bfly>.05;butterflies.forEach((b,i)=>{b.visible=bv&&P.grow+P.growW>.3;if(!b.visible)return;const u=b.userData,t=time*u.sp+u.p;
  const x=u.c.x+Math.sin(t*.7)*u.rad+Math.sin(t*2.3)*.25,z=u.c.z+Math.cos(t*.53)*u.rad,y=u.c.y+Math.sin(t*1.7)*.35+Math.sin(t*5.1)*.06;
  const dx=x-b.position.x,dz=z-b.position.z;b.position.set(x,y,z);b.rotation.y=Math.atan2(dx,dz);const fl=Math.sin(time*26+u.p)*1.15;u.l.rotation.z=fl;u.r.rotation.z=-fl});
 // fireflies
 fireflies.visible=P.ffly>.03;
 if(fireflies.visible){const a=ffG.attributes.position.array,c=ffG.attributes.color.array;
  for(let i=0;i<NF2;i++){const d=ffD[i];a[i*3]=d[0]+Math.sin(time*.4*d[4]+d[3])*1.2;a[i*3+1]=d[1]+Math.sin(time*.7*d[4]+d[3]*2)*.4;a[i*3+2]=d[2]+Math.cos(time*.35*d[4]+d[3])*1.2;
   const fl=(.15+.85*Math.max(0,Math.sin(time*1.6*d[4]+d[3]*5))**3)*P.ffly;c[i*3]=.75*fl;c[i*3+1]=1*fl;c[i*3+2]=.25*fl}
  ffG.attributes.position.needsUpdate=true;ffG.attributes.color.needsUpdate=true}
 // cars
 const dark=1-day*(1-P.oc*.5),lightsOn=smooth(.3,.7,dark+P.fog*.6+P.rain*.35+P.snow*.3+P.smog*.4);
 for(const sl of carSlots){
  if(!sl.on){sl.wait-=dt;if(sl.wait<=0&&P.fog<.75){const types=['sedan','sedan','hatch','suv'];sl.cur=sl.cars[types[Math.floor(R()*4)]];sl.cur.userData.paint.color.setHex(CAR_COLS[Math.floor(R()*CAR_COLS.length)]);
   sl.on=true;sl.z=sl.dir>0?-540:50;sl.speed=(P.snow>.3?9:P.rain>.3?12:16)+R()*6;sl.cur.visible=true}}
  if(sl.on){const c=sl.cur;sl.z+=sl.dir*sl.speed*dt;const z=sl.z,x=roadX(z)+(sl.dir>0?-1.75:1.75);c.position.set(x,0,z);
   c.rotation.y=Math.atan2(roadX(z+sl.dir)-roadX(z),sl.dir);
   c.userData.wheels.forEach(w=>w.rotation.x+=sl.speed*dt/c.userData.wr);
   c.userData.hl.emissiveIntensity=lightsOn*1.6;c.userData.tl.emissiveIntensity=.4+lightsOn*1.6;c.userData.spot.intensity=lightsOn*55;
   c.userData.glows.forEach((g,i)=>g.material.opacity=lightsOn*(i%2?.6:.55));
   if((sl.dir>0&&z>70)||(sl.dir<0&&z<-560)){sl.on=false;c.visible=false;sl.wait=5+R()*14}}}
 // factory: capped haze so the chimney stays readable in grey smog
 {const realFog=Math.max(P.fog,P.blizzard,P.dust)>.04;
  for(const m of factoryMats){if(m.fog!==realFog){m.fog=realFog;m.needsUpdate=true}
   if(realFog){m.color.copy(m.userData.base);m.emissive.setRGB(0,0,0)}
   else{const fdF=Math.min(P.fogD,.0042),dd=210,f=1-Math.exp(-(fdF*dd)*(fdF*dd));m.color.copy(m.userData.base).multiplyScalar(1-f);m.emissive.copy(scene.fog.color).multiplyScalar(f)}}}
 // factory smoke: thick dark plume during smog / NMU, light plume otherwise
 {const sm=P.smog,amt=.28+sm*.72,calm=1-P.wind;
  const dark=mix(mix([205,205,208],[58,58,62],clamp(sm*1.25,0,1)),[22,22,26],(1-day)*.8);
  const sx=FX,sy=FY+STACK_H+2,sz=FZ;
  for(const sp of smoke){const u=sp.userData;u.age+=dt/u.life;if(u.age>1)u.age-=1;const a=u.age;
   const drift=(4+P.wind*22)*a*u.life*.55;const rise=a*u.life*(2.2+1.6*calm)*u.sp*(1-.35*a);
   sp.position.set(sx+u.ox*(1+a*6)+drift,sy+rise,sz+u.oz*(1+a*6)-drift*.15);
   const sc=6+a*(38+sm*30);sp.scale.set(sc,sc,1);
   setC(sp.material.color,mix(dark,mix(dark,[150,150,155],.4),a));sp.material.opacity=amt*(1-a)*smooth(0,.06,a)*.85*(1-Math.min(1,Math.max(P.fog,P.blizzard,P.dust)*1.25));sp.visible=sp.material.opacity>.01}
  for(const sp of smoke2){const u=sp.userData;u.age+=dt/u.life;if(u.age>1)u.age-=1;const a=u.age;
   sp.position.set(FX+22+(3+P.wind*14)*a*u.life*.5,FY+35+a*u.life*2,FZ-8);const sc=3+a*16;sp.scale.set(sc,sc,1);
   setC(sp.material.color,mix([228,228,230],[30,30,34],(1-day)*.8));sp.material.opacity=(.35-sm*.1)*(1-a)*smooth(0,.08,a)*(1-Math.min(1,Math.max(P.fog,P.blizzard,P.dust)*1.25));sp.visible=sp.material.opacity>.01}
  stackLight.material.opacity=(1-day)*(Math.sin(time*3.2)>.2?1:.12)*.9*(1-Math.max(P.fog,P.blizzard,P.dust))}
 // hail
 const nh=Math.floor(P.hail*NH);hailPts.visible=nh>0;
 if(nh){const a=hailG.attributes.position.array;for(let i=0;i<nh;i++){const o=i*3;hailV[i]-=(hailB[i]?28:0)*dt;a[o+1]+=hailV[i]*dt;a[o]+=wx*.6*dt;
   if(a[o+1]<=.04&&!hailB[i]){a[o+1]=.05;hailV[i]=4+R()*3;hailB[i]=1}
   else if(a[o+1]<0&&hailB[i]){a[o+1]=BOX.y;a[o]=cx+(R()-.5)*BOX.x*2;a[o+2]=cz+(R()-.5)*BOX.z*2;hailV[i]=-(16+R()*8);hailB[i]=0}}
  hailG.attributes.position.needsUpdate=true;hailG.setDrawRange(0,nh)}
 // ground drift: blowing dust or snow
 const gAmt=Math.max(P.dust,P.blizzard),ng=Math.floor(gAmt*NG);gpPts.visible=ng>0;
 if(ng){const a=gpG.attributes.position.array;const v=1+P.wind*1.4;for(let i=0;i<ng;i++){const o=i*3,d=gpD[i];a[o]+=d[0]*v*dt;a[o+1]+=Math.sin(time*4+d[1])*.6*dt;a[o+2]+=Math.cos(time*2+d[1])*.8*dt;
   if(a[o]-cx>BOX.x){a[o]=cx-BOX.x;a[o+1]=Math.pow(R(),2)*(P.dust>P.blizzard?6:3);a[o+2]=cz+(R()-.5)*BOX.z*2}if(a[o+1]<0)a[o+1]=.1}
  gpG.attributes.position.needsUpdate=true;gpG.setDrawRange(0,ng);
  const dc=mix([238,242,250],[176,128,78],P.dust/(gAmt+.001));setC(gpMat.color,mix(dc,[30,30,40],(1-day)*.7));gpMat.size=P.dust>P.blizzard?.05:.07}
 // diamond dust sparkles (sunny frost)
 const spA=P.frost*(1-P.oc)*smooth(.05,.3,day);sparkle.visible=spA>.03;
 if(sparkle.visible){const a=spG.attributes.position.array,c=spG.attributes.color.array;for(let i=0;i<NSP;i++){const d=spD[i];
   a[i*3+1]-=.12*dt;if(a[i*3+1]<.2)a[i*3+1]=7;a[i*3]=camera.position.x+((a[i*3]-camera.position.x+12+.05*dt)%24+24)%24-12;
   const tw=Math.max(0,Math.sin(time*d[1]*3+d[0]))**12*spA*1.6;c[i*3]=tw;c[i*3+1]=tw;c[i*3+2]=tw*1.1}
  spG.attributes.position.needsUpdate=true;spG.attributes.color.needsUpdate=true;sparkle.position.set(0,0,0);
  for(let i=0;i<NSP;i+=97){const dz=spPos[i*3+2]-camera.position.z;if(Math.abs(dz)>12)spPos[i*3+2]=camera.position.z+(R()-.5)*24}}
 // 22° halo around the sun on frosty / icy days
 const hOp=Math.max(P.frost,P.ice*.6)*(1-P.oc*.8)*smooth(.05,.25,sunDir.y)*day;halo.visible=hOp>.02;
 if(halo.visible){halo.position.copy(camera.position).addScaledVector(sunDir,1500);halo.lookAt(camera.position);halo.material.uniforms.op.value=hOp*.55}
 icicles.visible=Math.max(P.ice,P.frost*.7)>.15;
 heatPass.enabled=P.heat>.03;heatPass.uniforms.amt.value=P.heat*(day*.8+.2);heatPass.uniforms.uT.value=time;
 // seasonal environment
 {const bare=P.bare>.5;if(broadMesh)broadMesh.visible=!bare;bareMesh.visible=bare;
  drifts.visible=P.drift>.05;if(drifts.visible){drifts.scale.y=Math.min(1,P.drift)}
  puddles.visible=P.puddle>.03&&P.gs<.6;puddleMat.opacity=Math.min(1,P.puddle)*.92;
  hay.visible=P.hay>.5;litter.visible=P.litter>.5;snowman.visible=P.snowman>.5;
  if(!flowerTintMats.length){flowerParts.slice(0,3).forEach(m=>[].concat(m.material).forEach(mt=>{mt.userData.base=mt.color.clone();flowerTintMats.push(mt)}))}
  const dt2=P.dryFl;for(const mt of flowerTintMats){mt.color.copy(mt.userData.base).lerp(new THREE.Color(.42,.29,.16),dt2*.85)}
  const sea=S.season;if(sea!==lastLeafSeason){lastLeafSeason=sea;const pal=sea==='spring'?['#ffd1e3','#ffffff','#ffb3cf','#fff0f5']:sea==='autumn'?['#e07b1f','#c2401c','#f0b52a','#8f4a1f']:['#7cc45a','#e7a33a','#ffc61f','#c9d66a'];
   const c=new THREE.Color();for(let i=0;i<NL;i++){c.set(pal[i%4]);leafCol.set([c.r,c.g,c.b],i*3)}leafG.attributes.color.needsUpdate=true}}
 // rainbow
 rainbowT=Math.max(0,rainbowT-dt/50);
 const rbOp=rainbowT*day*(1-P.oc*.7)*(1-P.rain)*smooth(.02,.12,sunDir.y)*(1-smooth(.55,.75,sunDir.y));
 rainbow.visible=rbOp>.01;if(rainbow.visible){rainbow.material.uniforms.op.value=rbOp*.5;camera.getWorldDirection(tmpV3);tmpV3.y=0;tmpV3.normalize();const ae=-sunDir.y,ac=Math.sqrt(1-ae*ae);tmpV3.set(tmpV3.x*ac+.25*ac*tmpV3.z,ae,tmpV3.z*ac-.25*ac*tmpV3.x).normalize();rainbow.position.copy(camera.position).addScaledVector(tmpV3,1800);rainbow.lookAt(camera.position);rainbow.rotateZ(0)}
 // aurora
 auroraMat.uniforms.uT.value=time;const ao=P.aur*(1-day)*(1-P.oc);auroraMat.uniforms.op.value=ao;aurora.visible=ao>.02;
 // birds
 birds.visible=day>.4&&P.rain<.1&&P.snow<.1&&P.storm<.1&&P.fog<.3;
 if(birds.visible){const cxB=Math.sin(time*.05)*120-30,czB=-160+Math.cos(time*.05)*60;birdList.forEach((b,i)=>{const t=time*.05+i*.02;b.position.set(cxB+b.userData.off.x+Math.sin(time*.3+i)*3,58+b.userData.off.y+Math.sin(time*.5+i)*2,czB+b.userData.off.z);b.rotation.y=Math.atan2(Math.cos(time*.05),-Math.sin(time*.05))+Math.PI/2*0;const fl=Math.sin(time*9+b.userData.ph)*.7;b.userData.l.rotation.z=fl;b.userData.r.rotation.z=-fl})}
 // env map refresh while things change
 envTimer-=dt;if(envTimer<=0){updateEnv();envTimer=.7}
 controls.update();
 bloom.strength=.22+.25*(1-day)*P.stars+flash*.8+low*.15*(1-P.oc);
 composer.render();
 if(!TEST&&!disposed)raf=requestAnimationFrame(frame);
}
APP.cam=(dx,y,z)=>{const zz=z;camera.position.set(roadX(zz)+dx,y,zz);controls.target.set(roadX(zz-6)+dx-1,1.6,zz-6);controls.update()};
APP.step=(n=1)=>{for(let i=0;i<n;i++){last=performance.now()-50;frame(performance.now())}};

/* =============== public API =============== */
function setWeather(next,{cut=false,snap=false}={}){
 S=next;T=targetFor(S);
 if(prevKind&&(prevKind==='rain'||prevKind==='storm')&&(S.kind==='clear'||S.kind==='cloudy'||S.kind==='wind'))rainbowT=1;
 prevKind=S.kind;envTimer=0;
 if(snap)Object.assign(P,JSON.parse(JSON.stringify(T)));
}
resize();pixelPass.uniforms.px.value=pixelSize*renderer.getPixelRatio();setPixel(pixelOn);
setWeather(initialWeather,{snap:true});updateEnv();
if(!TEST)raf=requestAnimationFrame(frame);else APP.step(1);
requestAnimationFrame(()=>onReady&&onReady());
return{
 setWeather,
 setPixel,
 setPixelSize(v){pixelSize=v;pixelPass.uniforms.px.value=v*Math.min(devicePixelRatio||1,1.6)},
 step:APP.step,
 debug:APP,
 dispose(){disposed=true;cancelAnimationFrame(raf);removeEventListener('resize',onResize);controls.dispose();composer.dispose?.();renderer.dispose();renderer.forceContextLoss?.()},
};

}
