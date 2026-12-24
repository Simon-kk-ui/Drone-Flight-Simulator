import {logFlight} from './flight-log';
import {connect} from './remote';
import {loadKestrel} from './aircraft';
import * as THREE from 'three';
import './style.css';
import { loadCampus } from './campus';
import { createAtmosphere, sampleWind } from './environment';
import { RotorAudio } from './audio';
import { Explorer, savePhoto } from './explorer';

document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
<header><small>NUAA / V016</small><h1>Urban Flight<span style="color:#5b8267">.</span></h1><p>南京航空航天大学 · 将军路校区</p></header>
<div class="view" id="view">第三人称 / V 切换</div><div id="notice" role="status"></div>
<div class="panel" id="panel"><section class="card"><small>YOUR SKY. YOUR PACE.</small><h2>飞越将军路校区。</h2><p>WASD 前后左右 · 鼠标转向<br>Space 上升 · Ctrl 下降 · Shift 冲刺<br>V 切换视角 · Esc 暂停并释放鼠标<br>松开按键自动悬停，碰撞后回到安全位置。</p><p class="destinations">东区操场 / 图书馆 / 御风园 / 砚湖<br>N 昼夜 · M 音效 · F 航拍打卡 · P 截图</p><button id="start">开始飞行 ↗</button><p id="help">建议使用键盘与鼠标，在桌面浏览器中体验。</p></section></div>
<footer><kbd>W A S D</kbd> 移动 &nbsp; / &nbsp; <kbd>SPACE · CTRL</kbd> 升降 &nbsp; / &nbsp; <kbd>SHIFT</kbd> 冲刺 &nbsp; / &nbsp; <kbd>V</kbd> 视角 &nbsp; / &nbsp; <kbd>ESC</kbd> 暂停</footer>`;
const panel = document.querySelector<HTMLElement>('#panel')!;
const notice = document.querySelector<HTMLElement>('#notice')!;
const help = document.querySelector<HTMLElement>('#help')!;
let renderer: THREE.WebGLRenderer;
try { renderer = new THREE.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true, powerPreference: 'high-performance' }); }
catch { help.textContent = 'WebGL 初始化失败，请启用浏览器硬件加速后刷新。'; throw new Error('WebGL unavailable'); }
const maxRenderScale = Math.min(devicePixelRatio, 1.5);
renderer.setPixelRatio(maxRenderScale);
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ReinhardToneMapping;
renderer.toneMappingExposure = 1.4; renderer.outputColorSpace=THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.needsUpdate = true;
renderer.setClearColor(0xa2d0e8);
document.body.prepend(renderer.domElement);
logFlight('scene-init');const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xa2d0e8, 3000, 13500);
const ambient = new THREE.HemisphereLight(0xbcd1e6, 0x777266, 1.2); scene.add(ambient);
const sun = new THREE.DirectionalLight(0xffefcf, 2.3);
sun.target.position.set(-700, 0, 100);
sun.position.set(-2000, 800, 1200); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -850, right: 850, top: 850, bottom: -850, near: 10, far: 5000 });
sun.shadow.bias = -.00015; sun.shadow.normalBias = .22;
scene.add(sun); scene.add(sun.target);
const camera = new THREE.PerspectiveCamera(65, innerWidth / innerHeight, .035, 24000);
const startButton=document.querySelector<HTMLButtonElement>('#start')!;
startButton.disabled=true;
const touch=matchMedia('(pointer: coarse)').matches||navigator.maxTouchPoints>0;
logFlight('campus-load');const world=await loadCampus(scene,s=>startButton.textContent=s).catch(err=>{
  help.textContent='校园载入失败，请检查网络后刷新。';startButton.textContent='加载失败';throw err;
});
logFlight('aircraft-load');const aircraft=await loadKestrel().catch(e=>{help.textContent='无人机加载失败，请刷新';throw e});
const {drone}=aircraft;scene.add(drone);
startButton.disabled=false;startButton.textContent='开始飞行 ↗';
if(touch)help.textContent='左杆升降与转向，右杆平移，滑动画面俯仰，点视角切换。';

const atmosphere = createAtmosphere(scene, sun, ambient);
const explorer = new Explorer(scene,world.map,world.floor);
const rotorAudio = new RotorAudio();
const wind = new THREE.Vector3();
let screenshotRequested = false, screenshotBusy = false, fps = 60, elapsed = 0;
function toggleDay() { const night = atmosphere.toggle(); document.querySelector('#day-toggle')!.textContent = night ? 'N · 夜晚' : 'N · 白昼'; }
async function toggleAudio() {
  try { const enabled = await rotorAudio.toggle(); document.querySelector('#audio-toggle')!.textContent = enabled ? 'M · 音效开' : 'M · 音效关'; }
  catch { explorer.toast('浏览器暂时无法开启音效，请点击音效按钮重试'); }
}
function requestPhoto() { if (!screenshotBusy) screenshotRequested = true; }
function checkIn() {
  explorer.checkIn(position, camera, (from, to) => {
    const distance = from.distanceTo(to), ray = new THREE.Ray(from, to.clone().sub(from).normalize());
    return world.obstruction(ray,distance)<distance-10;

  });
}
document.querySelector('#day-toggle')!.addEventListener('click', toggleDay);
document.querySelector('#audio-toggle')!.addEventListener('click', () => { void toggleAudio(); });
document.querySelector('#photo')!.addEventListener('click', requestPhoto);
document.querySelector('#check-in')!.addEventListener('click', checkIn);
document.addEventListener('keydown', event => {
  if (event.repeat || !['KeyN','KeyM','KeyF','KeyP'].includes(event.code) || event.ctrlKey || event.metaKey || event.altKey) return;
  event.preventDefault();
  if (event.code === 'KeyN') toggleDay();
  if (event.code === 'KeyM') void toggleAudio();
  if (event.code === 'KeyF') checkIn();
  if (event.code === 'KeyP') requestPhoto();
});
const position=world.spawn.clone(),velocity=new THREE.Vector3(),safe=position.clone();
const foot=.066;
position.y=Math.max(...[-.23,0,.23].flatMap(dx=>[-.23,0,.23].map(dz=>world.floor(position.x+dx,position.z+dz))))+foot+.001;
let grounded=true,arming=0;
const downRay=new THREE.Ray(new THREE.Vector3(),new THREE.Vector3(0,-1,0));
let yaw=-.35,pitch=-.12,firstPerson=false,active=false,noticeUntil=0;
const keys=new Set<string>();
const supported=['KeyW','KeyA','KeyS','KeyD','Space','ControlLeft','ControlRight','ShiftLeft','ShiftRight','KeyV'];
document.addEventListener('keydown',e=>{
  if(!active)return;
  if(supported.includes(e.code)) e.preventDefault();
  keys.add(e.code);
  if(e.code==='KeyV'&&!e.repeat){firstPerson=!firstPerson;document.querySelector('#view')!.textContent=firstPerson?'第一人称 / V 切换':'第三人称 / V 切换';}
});
document.addEventListener('keyup',e=>keys.delete(e.code));
function clearInput(){keys.clear();velocity.set(0,0,0);}
const leftStick=new THREE.Vector2(),rightStick=new THREE.Vector2();
logFlight('ui-mounted')
new MutationObserver(()=>logFlight('panel',panel.hidden?'hidden':'visible')).observe(panel,{attributes:true,attributeFilter:['hidden']})
let remoteSession=false
function pause(){active=false;panel.hidden=false;clearInput();leftStick.set(0,0);rightStick.set(0,0);
  document.querySelectorAll<HTMLElement>('.stick i').forEach(i=>i.style.transform='none');
  if(document.pointerLockElement)document.exitPointerLock();}
const phone=connect(live=>{
 // A stale controller freezes motion without leaving the simulator.
 remoteSession=true
 active=live
 clearInput();leftStick.set(0,0);rightStick.set(0,0)
 if(!panel.hidden)panel.hidden=true
 logFlight(live?'control-live':'control-hold')
})
renderer.domElement.addEventListener('click',()=>{
 if(remoteSession&&!phone.live){remoteSession=false;startButton.click()}
});
window.addEventListener('blur',()=>{if(!remoteSession)pause();else keys.clear()});
document.addEventListener('visibilitychange',()=>{if(document.hidden){if(remoteSession)phone.suspend();else pause()}});

document.addEventListener('pointerlockchange',()=>{if(remoteSession)return;active=document.pointerLockElement===renderer.domElement;panel.hidden=active;clearInput();});
document.addEventListener('pointerlockerror',()=>{help.textContent='鼠标锁定失败，请重新点击开始，或使用独立浏览器窗口打开。';});
startButton.onclick=()=>{
 if(!touch){renderer.domElement.requestPointerLock()?.catch(()=>help.textContent='请重新点击开始飞行');return}
 active=true;panel.hidden=true;
};
if(touch){
 document.body.classList.add('mobile');
 for(const stick of [leftStick,rightStick]){
  const pad=document.createElement('div'),knob=document.createElement('i');
  pad.className='stick '+(stick===leftStick?'left':'right');pad.append(knob);document.body.append(pad);
  let id=-1;
  function move(e:PointerEvent){
    if(id!==e.pointerId||!active)return;
    const r=pad.getBoundingClientRect();
    stick.set((e.clientX-r.left-54)/38,(e.clientY-r.top-54)/38).clampLength(0,1);
    knob.style.transform='translate('+stick.x*38+'px,'+stick.y*38+'px)';
  }
  pad.onpointerdown=e=>{if(id!==-1)return;id=e.pointerId;pad.setPointerCapture(id);move(e)};
  pad.onpointermove=move;
  pad.onlostpointercapture=e=>{if(id===e.pointerId){id=-1;stick.set(0,0);knob.style.transform='none'}};
 }
 const stop=document.createElement('button');stop.className='pause';stop.textContent='暂停';stop.onclick=pause;document.body.append(stop);
 document.querySelector<HTMLElement>('#view')!.onclick=()=>document.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyV'}));
 renderer.domElement.onpointermove=e=>{if(active&&e.pointerType==='touch')pitch=THREE.MathUtils.clamp(pitch-e.movementY*.005,-1.1,1.1)};
}
document.addEventListener('mousemove',e=>{if(active&&document.pointerLockElement){yaw-=e.movementX*.002;pitch=THREE.MathUtils.clamp(pitch-e.movementY*.002,-1.1,1.1);}});
const forward=new THREE.Vector3(),right=new THREE.Vector3(),targetVelocity=new THREE.Vector3(),look=new THREE.Vector3(),cameraTarget=new THREE.Vector3();
const bodyBounds=new THREE.Box3(),radius=new THREE.Vector3(.265,.044,.265);
function collides(p:THREE.Vector3){bodyBounds.min.copy(p).sub(radius);bodyBounds.max.copy(p).add(radius);return world.collides(bodyBounds);}
// Move clear of painted midfield geometry if the footprint crosses a raised strip.
for(const dz of [0,1,-1,2,-2,4,-4,6,-6]){
  position.z=world.spawn.z+dz;
  position.y=world.floor(position.x,position.z)+foot+.001;
  if(!collides(position)&&!collides(position.clone().setY(position.y+.06)))break;
}
if(collides(position))throw Error('起飞点被占用');
safe.copy(position);
let previous=performance.now();
function frame(now:number){
  requestAnimationFrame(frame);
  const realDt = Math.max(.001, (now-previous)/1000);
  const dt=Math.min((now-previous)/1000,.05);previous=now;
  elapsed += dt;
  fps = THREE.MathUtils.damp(fps, 1 / realDt, 2, dt);
  sampleWind(position, elapsed, wind);
  const pad=Array.from(navigator.getGamepads?.()??[]).find(p=>p&&p.axes.length>=4);
  const axis=(i:number)=>{const a=pad?.axes[i]??0;return Math.abs(a)<.1?0:a};
  phone.step(dt,position.y,grounded);
  const [turn,lift,slide,move]=phone.axes;
  if(active)yaw-=(turn+leftStick.x+axis(0))*dt*1.9;
  const climb=Number(keys.has('Space'))-Number(keys.has('ControlLeft')||keys.has('ControlRight'))-lift-leftStick.y-axis(1);
  if(grounded){
    arming=active&&climb>.07?Math.min(1,arming+dt*1.65):Math.max(0,arming-dt*2);
    velocity.set(0,0,0);wind.set(0,0,0);
    if(arming>=1)grounded=false;
  }
  forward.set(-Math.sin(yaw),0,-Math.cos(yaw));right.set(Math.cos(yaw),0,-Math.sin(yaw));
  if(active&&!grounded){
    // Small substeps avoid tunnelling at sprint speed and low frame rates.
    const steps=Math.max(1,Math.ceil(dt*Math.max(120,velocity.length()/.09))),step=dt/steps;
    for(let i=0;i<steps;i++){
      targetVelocity.set(0,0,0).addScaledVector(forward,Number(keys.has('KeyW'))-Number(keys.has('KeyS'))).addScaledVector(right,Number(keys.has('KeyD'))-Number(keys.has('KeyA')));
      targetVelocity.y=climb;
      targetVelocity.addScaledVector(forward,-move-rightStick.y-axis(3)).addScaledVector(right,slide+rightStick.x+axis(2));
      targetVelocity.clampLength(0,1).multiplyScalar(keys.has('ShiftLeft')||keys.has('ShiftRight')?48:18);
      downRay.origin.copy(position);
      let clearance=world.obstruction(downRay,3)-foot;
      if(clearance<.45){
        for(const dx of [-.16,.16])for(const dz of [-.14,.14]){
          downRay.origin.set(position.x+dx,position.y,position.z+dz);
          clearance=Math.min(clearance,world.obstruction(downRay,1)-foot);
        }
        const blend=THREE.MathUtils.smoothstep(clearance,.06,.45);
        targetVelocity.x*=blend;targetVelocity.z*=blend;
      }
      targetVelocity.y=THREE.MathUtils.clamp(targetVelocity.y,-Math.min(5,.42+clearance*2),Math.min(6,1.6+clearance*3));
      velocity.lerp(targetVelocity,1-Math.exp(-(phone.live?(targetVelocity.lengthSq()?6.5:8):5)*step));
      if(targetVelocity.lengthSq()===0&&velocity.lengthSq()<.0001)velocity.set(0,0,0);
      safe.copy(position);position.addScaledVector(velocity,step);
      if(velocity.y<0 && clearance<.012-velocity.y*step && climb<-.05){
        position.copy(safe);position.y-=clearance-.001;
        grounded=true;arming=0;velocity.set(0,0,0);break;
      }
      if(collides(position)&&velocity.y<0){
        position.y=safe.y;
        if(!collides(position)){velocity.y=0;if(targetVelocity.y<0)velocity.set(0,0,0)}

      }
      if(position.y>1&&(!phone.live||targetVelocity.lengthSq()>0))position.addScaledVector(wind,step);
      if(collides(position)){
        position.copy(safe);velocity.set(0,0,0);notice.textContent='发生碰撞 · 已恢复到安全位置';noticeUntil=now+2200;break;
      }
    }
  }
  if(now>noticeUntil)notice.textContent='';
  drone.position.copy(position);drone.visible=!firstPerson;
  const power=grounded?arming*.56:THREE.MathUtils.clamp(.59+velocity.length()*.004+velocity.y*.027,.4,.96);
  const thrust=aircraft.update(dt,yaw,remoteSession?phone.pitch:pitch,velocity,forward,right,power,!grounded);
  phone.report(aircraft.lens,position.y,velocity.length(),grounded);
  rotorAudio.update(thrust, active&&thrust>.005);
  look.set(-Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch));
  if(firstPerson){aircraft.lens.getWorldPosition(camera.position);aircraft.lens.getWorldQuaternion(camera.quaternion);if(remoteSession)camera.rotation.set(pitch,yaw,0,'YXZ');}
  else{
    cameraTarget.copy(position).addScaledVector(look,-1.48);cameraTarget.y+=.42;cameraTarget.y=Math.max(cameraTarget.y,position.y+.18);
    // Keep the follow camera out of buildings, including at sharp turns.
    const ray=new THREE.Ray(position, cameraTarget.clone().sub(position).normalize());
    let distance=position.distanceTo(cameraTarget);
    distance=Math.max(.2,world.obstruction(ray,distance+.25)-.25);

    camera.position.copy(position).addScaledVector(ray.direction,distance);
    camera.lookAt(cameraTarget.copy(position).addScaledVector(look,.46));
  }
  // Optical vibration only: the base camera and collision-aware follow distance remain unchanged.
  const shake = active ? THREE.MathUtils.smoothstep(velocity.length(), 25, 48) * .0015 : 0;
  camera.rotateX(Math.sin(elapsed * 83) * shake); camera.rotateZ(Math.sin(elapsed * 71) * shake * .7);
  const lighting = atmosphere.update(dt, elapsed, camera);

  world.lights.update(lighting.night);

  world.update(camera);
  explorer.update(now, position, velocity, yaw, wind, active, fps, thrust, camera);
  renderer.render(scene,camera);
  if(grounded&&!phone.live)phone.warm(renderer,scene,camera);
  if(phone.live)phone.video(renderer,scene,drone,aircraft.lens,position,forward,c=>world.update(c),(r,d)=>world.obstruction(r,d),camera);
  if (screenshotRequested && !screenshotBusy) {
    screenshotRequested = false; screenshotBusy = true;
    void savePhoto(renderer.domElement).then(() => explorer.toast('航拍 PNG 已生成，请查看浏览器下载'), () => explorer.toast('截图失败，请重试')).finally(() => { screenshotBusy = false; });
  }
}
requestAnimationFrame(frame);
window.addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);});
