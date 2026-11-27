import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
const scene=new T.Scene(), camera=new T.PerspectiveCamera(43,1,.1,180), renderer=new T.WebGLRenderer({antialias:true});
document.body.prepend(renderer.domElement);
renderer.setPixelRatio(Math.min(devicePixelRatio,1.6)); renderer.shadowMap.enabled=true;
scene.background=new T.Color(0x191431); scene.fog=new T.FogExp2(0x211a40,.024);
const controls=new OrbitControls(camera,renderer.domElement);controls.target.set(0,2,0); controls.enableDamping=true;controls.minDistance=7;controls.maxDistance=34;controls.maxPolarAngle=1.48;controls.enablePan=false;
camera.position.set(8,7,19);
const composer=new EffectComposer(renderer);composer.addPass(new RenderPass(scene,camera));composer.addPass(new UnrealBloomPass(new T.Vector2(),.58,.52,.78));composer.addPass(new OutputPass());
let seed=12345;function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
const cube=new T.BoxGeometry(),sphere=new T.IcosahedronGeometry(1,1),materials=new Map();
function mesh(g,c,x,y,z,sx,sy,sz,parent=scene,glow=0){const key=c+':'+glow;if(!materials.has(key))materials.set(key,new T.MeshStandardMaterial({color:c,roughness:.94,flatShading:true,emissive:c,emissiveIntensity:glow}));let m=new T.Mesh(g,materials.get(key));m.position.set(x,y,z);m.scale.set(sx,sy,sz);m.castShadow=!glow;m.receiveShadow=true;parent.add(m);return m}
function group(x,y,z,p=scene){let g=new T.Group();p.add(g);g.position.set(x,y,z);return g}
function light(c,i,x,y,z){let l=new T.PointLight(c,i,11);scene.add(l);l.position.set(x,y,z)}
scene.add(new T.HemisphereLight(0xb9bafa,0x6e395d,1.7));let moon=new T.DirectionalLight(0xb8befc,3);moon.position.set(-8,15,6);moon.castShadow=true;moon.shadow.mapSize.set(2048,2048);Object.assign(moon.shadow.camera,{left:-12,right:12,top:12,bottom:-12});moon.shadow.normalBias=.025;scene.add(moon);
mesh(sphere,0x394344,0,-1,0,10,1.1,7.6);
const roof=new T.ConeGeometry(1,1,4);roof.rotateY(Math.PI/4);const tower=new T.CylinderGeometry(1,1,1,8),spire=new T.ConeGeometry(1,1,8);
function windowPane(p,x,y,z,w=.49){mesh(cube,0x492c39,x,y,z,w+.13,.93,.12,p);mesh(cube,0xff9c3c,x,y,z+.07,w,.77,.06,p,2);mesh(cube,0x523843,x,y,z+.12,.045,.8,.04,p);mesh(cube,0x523843,x,y,z+.12,w,.045,.04,p)}
function house(x,z,size,color,lean){let h=group(x,0,z);h.scale.setScalar(size);h.rotation.z=lean;h.rotation.y=.08+rand()*.24;mesh(cube,color,0,1.85,0,3,3.7,2,h);
for(let i=0;i<16;i++)mesh(cube,color,0,.18+i*.22,1,3.03,.045,.07,h);
mesh(roof,0x483452,-.12,4.63,0,2.65,2.15,1.86,h).rotation.z=-.09;
mesh(cube,0x83505b,.9,4.76,-.3,.42,1.9,.5,h).rotation.z=.12;
for(let xx of [-.92,.82])for(let yy of [1,2.75])windowPane(h,xx,yy,1.07);
mesh(cube,0x553748,0,.75,1.07,.62,1.5,.14,h);
mesh(tower,color,-1.48,2.1,.35,.69,4.2,.69,h);mesh(spire,0x403552,-1.53,5.25,.35,.88,2.45,.88,h).rotation.z=.12;windowPane(h,-1.48,3.18,1,.32);light(0xff893d,9,x,1.7,z+1.5)}
house(-3,-1.4,.9,0xb9809b,.066);house(.45,-2.4,1.23,0xca91a8,-.042);house(4,-1.4,.78,0x8e97a5,-.085);
for(let i=0;i<26;i++){let z=i*.31-1;for(let side of [-1,1])mesh(sphere,rand()>.5?0x867580:0x776879,Math.sin(z*.95)*.94+side*.31,.09,z,.36,.12,.24).rotation.y=rand()}
const stalk=new T.CylinderGeometry(.045,.07,1,6),flower=new T.LatheGeometry([[.035,0],[.07,.25],[.13,.38],[.27,.49],[.32,.47],[.24,.42],[.085,.25]].map(([x,y])=>new T.Vector2(x,y)),9);
let blooms=[];for(let i=0;i<135;i++){let x=(rand()-.5)*17,z=(rand()-.4)*10;if(x*x/76+z*z/44>1||Math.abs(x-Math.sin(z*.95)*.94)<1||z<1&&Math.abs(x)<5.5)continue;let g=group(x,0,z),h=.38+rand()*.85;mesh(stalk,0x386357,0,h/2,0,1,h,1,g);let c=rand()>.52?0x39bdfa:0xf052bc;
if(i%3){let f=mesh(flower,c,0,h,0,1,1,1,g,1.15);f.rotation.z=.55;f.rotation.x=.37;mesh(sphere,0x487967,.1,h*.52,0,.09,.28,.08,g).rotation.z=-.64;blooms.push(g)}else mesh(sphere,c,0,h,0,.33,.18,.33,g,1.1)}
for(let [x,z] of [[-6,-2],[6,-3],[-5,1],[6,.5]]){mesh(stalk,0x5f4554,x,1.4,z,2,2.8,2);for(let j=0;j<38;j++){let r=.8*(1-j/42);mesh(sphere,0x477371,x+r*Math.cos(j*.41),.34+j*.085,z+r*Math.sin(j*.41),r*.54+.13,.21,r*.54+.13)}}
light(0xd12caa,22,-3,1,3);light(0x337aff,27,4,1,3);
function dust(n,far,color,size){let a=[];for(let i=0;i<n;i++){let v=new T.Vector3(rand()-.5,far?rand():rand()*.35,rand()-.5);if(far)v.normalize();v.multiplyScalar(far?83:16);a.push(...v.toArray())}let g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(a,3));let p=new T.Points(g,new T.PointsMaterial({color,size,fog:!far}));scene.add(p);return p}
dust(1450,true,0xded4ff,.14);let spores=dust(150,false,0xffc6fb,.038);
function resize(){camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);composer.setSize(innerWidth,innerHeight)}resize();addEventListener('resize',resize);
let paused=false,t=0,last=0;document.querySelector('button').onclick=e=>{paused=!paused;e.target.textContent=paused?'Resume animation':'Pause animation'};
renderer.setAnimationLoop(now=>{if(!paused)t+=Math.min(now-last,60)/1000;last=now;let frame=Math.floor(t*15)/15;blooms.forEach((g,i)=>g.rotation.z=.06*Math.sin(frame+i));spores.rotation.y=t*.025;spores.position.y=.22*Math.sin(t);controls.update();composer.render()});
