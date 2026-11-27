import * as THREE from 'three';
import './style.css';
import { createWorld } from './world';
import { createOcean, createAtmosphere, sampleWind } from './environment';
import { RotorAudio } from './audio';
import { Explorer, savePhoto } from './explorer';

document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
<header><small>LIVING COAST / 05</small><h1>Urban Flight<span style="color:#5b8267">.</span></h1><p>穿行街巷，探索海岸。</p></header>
<div class="view" id="view">第三人称 / V 切换</div><div id="notice" role="status"></div>
<div class="panel" id="panel"><section class="card"><small>YOUR SKY. YOUR PACE.</small><h2>从城市，飞向群岛。</h2><p>WASD 前后左右 · 鼠标转向<br>Space 上升 · Ctrl 下降 · Shift 冲刺<br>V 切换视角 · Esc 暂停并释放鼠标<br>松开按键自动悬停，碰撞后回到安全位置。</p><p class="destinations">主岛 / 高山岛 / 度假岛 / 工业岛<br>N 昼夜 · M 音效 · F 航拍打卡 · P 截图</p><button id="start">开始飞行 ↗</button><p id="help">建议使用键盘与鼠标，在桌面浏览器中体验。</p></section></div>
<footer><kbd>W A S D</kbd> 移动 &nbsp; / &nbsp; <kbd>SPACE · CTRL</kbd> 升降 &nbsp; / &nbsp; <kbd>SHIFT</kbd> 冲刺 &nbsp; / &nbsp; <kbd>V</kbd> 视角 &nbsp; / &nbsp; <kbd>ESC</kbd> 暂停</footer>`;
const panel = document.querySelector<HTMLElement>('#panel')!;
const notice = document.querySelector<HTMLElement>('#notice')!;
const help = document.querySelector<HTMLElement>('#help')!;
let renderer: THREE.WebGLRenderer;
try { renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }); }
catch { help.textContent = 'WebGL 初始化失败，请启用浏览器硬件加速后刷新。'; throw new Error('WebGL unavailable'); }
const maxRenderScale = Math.min(devicePixelRatio, 1.5);
let renderScale = maxRenderScale, qualitySeconds = 0, qualityFrames = 0, stableSeconds = 0;
renderer.setPixelRatio(renderScale);
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.2;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.needsUpdate = true;
renderer.setClearColor(0xa2d0e8);
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xa2d0e8, 3000, 13500);
const ambient = new THREE.HemisphereLight(0xbcd1e6, 0x777266, 1.2); scene.add(ambient);
const sun = new THREE.DirectionalLight(0xffefcf, 2.3);
sun.target.position.set(-700, 0, 100);
sun.position.set(-2000, 800, 1200); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -1650, right: 1650, top: 1650, bottom: -1650, near: 10, far: 5000 });
sun.shadow.bias = -.00015; sun.shadow.normalBias = .22;
scene.add(sun); scene.add(sun.target);
const camera = new THREE.PerspectiveCamera(65, innerWidth / innerHeight, .15, 24000);
const box = new THREE.BoxGeometry(1, 1, 1);
function block(w:number,h:number,d:number,x:number,y:number,z:number,color:number,parent:THREE.Object3D=scene){
  const m = new THREE.Mesh(box, new THREE.MeshLambertMaterial({color}));
  m.scale.set(w,h,d); m.position.set(x,y,z); parent.add(m); return m;
}
const world = createWorld(scene);
const ocean = createOcean(scene);
const atmosphere = createAtmosphere(scene, sun, ambient);
const explorer = new Explorer(scene, world.summit);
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
    const hit = new THREE.Vector3();
    for (const bounds of world.nearby(new THREE.Box3().setFromPoints([from, to]))) {
      if (ray.intersectBox(bounds, hit) && from.distanceTo(hit) < distance - 10) return true;
    }
    for (let n = 3; n < distance - 10; n += 3) { hit.copy(from).addScaledVector(ray.direction, n); if (hit.y < world.groundHeight(hit.x, hit.z)) return true; }
    return false;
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
const drone = new THREE.Group(); scene.add(drone);
block(.65,.24,.95,0,0,0,0xe7e9df,drone);
const rotors:THREE.Mesh[]=[];
for(const x of [-.7,.7]) for(const z of [-.65,.65]){
  const arm=block(1.05,.08,.12,x/2,0,z/2,0x28383e,drone);arm.rotation.y=-Math.atan2(z,x);
  const motor=new THREE.Mesh(new THREE.CylinderGeometry(.12,.12,.2,8),new THREE.MeshLambertMaterial({color:0x26373f}));
  motor.position.set(x,.08,z);drone.add(motor);
  rotors.push(block(.9,.025,.09,x,.2,z,0x52666d,drone));
}
block(.2,.12,.08,0,0,-.49,0x58c6a5,drone);
block(.42,.16,.36,0,.18,-.05,0x51676f,drone);
block(.24,.2,.24,0,-.19,-.4,0x253c46,drone);
const lens=new THREE.Mesh(new THREE.CylinderGeometry(.075,.075,.09,12),new THREE.MeshLambertMaterial({color:0x70a9b5}));
lens.rotation.x=Math.PI/2;lens.position.set(0,-.19,-.55);drone.add(lens);
for(const x of [-.38,.38]){
  block(.06,.28,.06,x,-.22,.25,0x344b54,drone);
  block(.06,.28,.06,x,-.22,-.25,0x344b54,drone);
  block(.08,.06,.85,x,-.36,0,0x344b54,drone);
}

const position=world.spawn.clone(),velocity=new THREE.Vector3(),safe=position.clone();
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
window.addEventListener('blur',()=>{clearInput();if(document.pointerLockElement)document.exitPointerLock();});
document.addEventListener('visibilitychange',()=>{if(document.hidden){clearInput();document.exitPointerLock();}});
document.addEventListener('pointerlockchange',()=>{active=document.pointerLockElement===renderer.domElement;panel.hidden=active;clearInput();});
document.addEventListener('pointerlockerror',()=>{help.textContent='鼠标锁定失败，请重新点击开始，或使用独立浏览器窗口打开。';});
document.querySelector('#start')!.addEventListener('click',()=>{renderer.domElement.requestPointerLock()?.catch(()=>{help.textContent='无法锁定鼠标，请重试或使用桌面浏览器打开。';});});
document.addEventListener('mousemove',e=>{if(active){yaw-=e.movementX*.002;pitch=THREE.MathUtils.clamp(pitch-e.movementY*.002,-1.1,1.1);}});
const forward=new THREE.Vector3(),right=new THREE.Vector3(),targetVelocity=new THREE.Vector3(),look=new THREE.Vector3(),cameraTarget=new THREE.Vector3();
const bodyBounds=new THREE.Box3(),radius=new THREE.Vector3(1.15,.4,1.15);
function collides(p:THREE.Vector3){bodyBounds.min.copy(p).sub(radius);bodyBounds.max.copy(p).add(radius);return world.collides(bodyBounds);}
let previous=performance.now();
function frame(now:number){
  requestAnimationFrame(frame);
  const realDt = Math.max(.001, (now-previous)/1000);
  const dt=Math.min((now-previous)/1000,.05);previous=now;
  if (active && realDt < .5) {
    qualitySeconds += realDt; qualityFrames++;
    if (qualitySeconds >= 3) {
      const average = qualityFrames / qualitySeconds;
      let nextScale = renderScale;
      if (average < 38) { nextScale = Math.max(.75, renderScale - .1); stableSeconds = 0; }
      else if (average > 56) { stableSeconds += qualitySeconds; if (stableSeconds >= 12) { nextScale = Math.min(maxRenderScale, renderScale + .1); stableSeconds = 0; } }
      else stableSeconds = 0;
      if (nextScale !== renderScale) { renderScale = nextScale; renderer.setPixelRatio(renderScale); }
      qualitySeconds = 0; qualityFrames = 0;
    }
  } else { qualitySeconds = 0; qualityFrames = 0; stableSeconds = 0; }
  elapsed += dt;
  fps = THREE.MathUtils.damp(fps, 1 / realDt, 2, dt);
  sampleWind(position, elapsed, wind);
  forward.set(-Math.sin(yaw),0,-Math.cos(yaw));right.set(Math.cos(yaw),0,-Math.sin(yaw));
  if(active){
    // Small substeps avoid tunnelling at sprint speed and low frame rates.
    const steps=Math.max(1,Math.ceil(dt/(1/120))),step=dt/steps;
    for(let i=0;i<steps;i++){
      targetVelocity.set(0,0,0).addScaledVector(forward,Number(keys.has('KeyW'))-Number(keys.has('KeyS'))).addScaledVector(right,Number(keys.has('KeyD'))-Number(keys.has('KeyA')));
      targetVelocity.y=Number(keys.has('Space'))-Number(keys.has('ControlLeft')||keys.has('ControlRight'));
      targetVelocity.normalize().multiplyScalar(keys.has('ShiftLeft')||keys.has('ShiftRight')?48:18);
      velocity.lerp(targetVelocity,1-Math.exp(-5*step));
      if(targetVelocity.lengthSq()===0&&velocity.lengthSq()<.0001)velocity.set(0,0,0);
      safe.copy(position);position.addScaledVector(velocity,step);
      position.addScaledVector(wind, step);
      if(collides(position)){
        position.copy(safe);velocity.set(0,0,0);notice.textContent='发生碰撞 · 已恢复到安全位置';noticeUntil=now+2200;break;
      }
    }
  }
  if(now>noticeUntil)notice.textContent='';
  drone.position.copy(position);drone.rotation.set(0,yaw,0);drone.visible=!firstPerson;
  const thrust = THREE.MathUtils.clamp(.32 + velocity.length() / 48 * .36 + Math.max(0, velocity.y) / 48 * .22 + wind.length() * .025, 0, 1);
  rotors.forEach((rotor, index) => rotor.rotation.y += dt * (55 + thrust * 160) * (index % 2 ? -1 : 1));
  rotorAudio.update(thrust, active);
  look.set(-Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch));
  if(firstPerson){camera.position.copy(position).addScaledVector(forward,.6);camera.position.y+=.18;camera.lookAt(cameraTarget.copy(camera.position).add(look));}
  else{
    cameraTarget.copy(position).addScaledVector(look,-7);cameraTarget.y+=2;
    // Keep the follow camera out of buildings, including at sharp turns.
    const ray=new THREE.Ray(position, cameraTarget.clone().sub(position).normalize());
    let distance=position.distanceTo(cameraTarget);const hit=new THREE.Vector3();
    const cameraBounds=new THREE.Box3().setFromPoints([position,cameraTarget]);
    for(const bounds of world.nearby(cameraBounds)){if(ray.intersectBox(bounds,hit))distance=Math.min(distance,Math.max(.2,position.distanceTo(hit)-.35));}
    for(let n=.25;n<distance;n+=.25){
      hit.copy(position).addScaledVector(ray.direction,n);
      if(hit.y<world.groundHeight(hit.x,hit.z)+.25){distance=Math.max(.2,n-.3);break;}
    }
    camera.position.copy(position).addScaledVector(ray.direction,distance);
    camera.lookAt(cameraTarget.copy(position).addScaledVector(look,4));
  }
  // Optical vibration only: the base camera and collision-aware follow distance remain unchanged.
  const shake = active ? THREE.MathUtils.smoothstep(velocity.length(), 25, 48) * .0015 : 0;
  camera.rotateX(Math.sin(elapsed * 83) * shake); camera.rotateZ(Math.sin(elapsed * 71) * shake * .7);
  const lighting = atmosphere.update(dt, elapsed, camera);
  world.updateNight(lighting.night); world.updateScene(elapsed, camera.position, lighting.night); ocean.update(camera.position, elapsed, lighting.night, lighting.sky);
  explorer.update(now, position, velocity, yaw, wind, active, fps, thrust, camera);
  renderer.render(scene,camera);
  if (screenshotRequested && !screenshotBusy) {
    screenshotRequested = false; screenshotBusy = true;
    void savePhoto(renderer.domElement).then(() => explorer.toast('航拍 PNG 已生成，请查看浏览器下载'), () => explorer.toast('截图失败，请重试')).finally(() => { screenshotBusy = false; });
  }
}
requestAnimationFrame(frame);
window.addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);});
