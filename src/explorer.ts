import * as THREE from 'three';
import { islands, islandStops } from './island-layout.ts';
import { islandRoutes } from './island-scenery.ts';
import { islandWaterHeight } from './islands.ts';
import { terrainHeight } from './world.ts';
import { cityConfig, cityRiverX } from './city.ts';
import { urbanDistricts, urbanRoads } from './urban-districts.ts';

export type PointOfInterest = { id: string; name: string; position: THREE.Vector3; radius: number };
export function pointsOfInterest(summit: THREE.Vector3): PointOfInterest[] {
  return [
    { id: 'skyline', name: '主岛 · 铜冠退台塔', position: cityConfig.tower.clone(), radius: 260 },
    { id: 'bridges', name: '主岛 · 不等高斜拉桥', position: cityConfig.bridge.clone(), radius: 260 },
    { id: 'lighthouse', name: '主岛 · 海角灯塔', position: cityConfig.lighthouse.clone(), radius: 210 },
    { id: 'summit', name: '高山岛 · 云顶气象站', position: summit.clone().add(new THREE.Vector3(0, 15, 0)), radius: 260 },
    ...islandStops.map(p=>{const island=islands[p.island],x=island.x+p.x,z=island.z+p.z;return {id:p.id,name:p.name,position:new THREE.Vector3(x,Math.max(3,terrainHeight(x,z))+p.lift,z),radius:260};}),
    { id: 'pavilion', name: '主岛 · 铜绿文化馆', position: cityConfig.pavilion.clone().add(new THREE.Vector3(0, 4, 0)), radius: 210 },
    ...urbanDistricts.map(d => ({ id: d.id, name: d.name, position: new THREE.Vector3(d.x, d.altitude, d.z), radius: 240 })),
  ];
}
export function photoCandidate(position: THREE.Vector3, direction: THREE.Vector3, pois: PointOfInterest[], visited: Set<string>) {
  return pois.filter(poi => !visited.has(poi.id) && position.distanceTo(poi.position) < poi.radius)
    .filter(poi => poi.position.clone().sub(position).normalize().dot(direction) > .58)
    .sort((a, b) => position.distanceToSquared(a.position) - position.distanceToSquared(b.position))[0];
}

export class Explorer {
  readonly visited = new Set<string>();
  readonly pois: PointOfInterest[];
  private hud: HTMLElement;
  private route: HTMLElement;
  private checklist: HTMLElement;
  private map: HTMLCanvasElement;
  private mapBase = document.createElement('canvas');
  private lastUpdate = -1;
  private direction = new THREE.Vector3();
  private range = 10000;
  private visiblePoints: { poi: PointOfInterest; marker: THREE.Group }[] = [];
  constructor(scene: THREE.Scene, summit: THREE.Vector3) {
    this.pois = pointsOfInterest(summit);
    try { const saved = JSON.parse(localStorage.getItem('urban-flight.visits.v1') ?? '[]'); if (Array.isArray(saved)) for (const id of saved) if (this.pois.some(p => p.id === id)) this.visited.add(id); } catch { /* private mode still supports in-memory progress */ }
    document.querySelector('#app')!.insertAdjacentHTML('beforeend', `
      <section class="telemetry glass" aria-label="飞行仪表"><div class="eyebrow">FLIGHT TELEMETRY <span id="flight-state">HOVER</span></div><div id="instruments"></div></section>
      <aside class="map-panel glass" aria-label="群岛小地图"><div class="eyebrow">ARCHIPELAGO <span>北 ↑</span></div><canvas id="minimap" width="256" height="256" aria-label="群岛、兴趣点与无人机位置"></canvas><div class="map-caption">全域 10 km · 数字为航拍点</div></aside>
      <aside class="exploration glass"><div class="eyebrow">航拍收藏 <span id="collection-count"></span></div><div id="checklist"></div><p id="route"></p><p class="hint">接近地标并对准镜头，按 F 打卡<br>P 保存当前航拍 PNG</p></aside>
      <nav class="tools" aria-label="环境与航拍操作"><button id="day-toggle" title="N 切换昼夜">N · 白昼</button><button id="audio-toggle" title="M 开启螺旋桨音效">M · 音效关</button><button id="photo" title="P 保存航拍截图">P · 截图</button><button id="check-in" title="F 航拍打卡">F · 打卡</button></nav>
      <div class="crosshair" aria-hidden="true">+</div><div class="toast" id="toast" role="status"></div>`);
    this.hud = document.querySelector('#instruments')!; this.route = document.querySelector('#route')!;
    this.checklist = document.querySelector('#checklist')!; this.map = document.querySelector('#minimap')!;
    this.buildMap(); this.refreshChecklist();
    const ringGeo = new THREE.TorusGeometry(9, .25, 5, 32);
    for (const poi of this.pois) {
      const marker = new THREE.Group(); marker.position.copy(poi.position);
      const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: this.visited.has(poi.id) ? 0x7cd7b1 : 0xf3ce7f, transparent: true, opacity: .8 }));
      marker.add(ring); scene.add(marker); this.visiblePoints.push({ poi, marker });
    }
  }
  private buildMap() {
    this.mapBase.width = this.mapBase.height = 256;
    const ctx = this.mapBase.getContext('2d')!, data = ctx.createImageData(256, 256);
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
      const h = terrainHeight((x / 256 - .5) * this.range, (y / 256 - .5) * this.range);
      const water=islandWaterHeight((x/256-.5)*this.range,(y/256-.5)*this.range);
      const color = water>h && water>0 ? [57,118,129] : h < 0 ? [27, 66, 86] : h < 3 ? [196, 180, 130] : h > 270 ? [213, 225, 225] : h > 45 ? [100, 122, 116] : [105, 139, 100];
      const i = (y * 256 + x) * 4; data.data.set([...color, 255], i);
    }
    ctx.putImageData(data, 0, 0);
    const project = (v: number) => (v / this.range + .5) * 256;
    for (const d of urbanDistricts) { ctx.fillStyle = `${d.color}75`; ctx.fillRect(project(d.x-d.w/2), project(d.z-d.d/2), d.w / this.range * 256, d.d / this.range * 256); }
    ctx.strokeStyle = '#d3c5a970'; ctx.lineWidth = .6;
    for (const r of urbanRoads) { ctx.beginPath(); ctx.moveTo(project(r.x-(r.alongX?r.length/2:0)), project(r.z-(r.alongX?0:r.length/2))); ctx.lineTo(project(r.x+(r.alongX?r.length/2:0)), project(r.z+(r.alongX?0:r.length/2))); ctx.stroke(); }
    for (const x of [-482, -394, -306, -218, -130, -42, 46]) { ctx.beginPath(); ctx.moveTo(project(x), project(-314)); ctx.lineTo(project(x), project(390)); ctx.stroke(); }
    for (const z of [-314, -226, -138, -50, 38, 126, 214, 302, 390]) { ctx.beginPath(); ctx.moveTo(project(-482), project(z)); ctx.lineTo(project(46), project(z)); ctx.stroke(); }
    for (const z of [-160, 430]) { ctx.beginPath(); ctx.moveTo(project(cityRiverX(z) - 316), project(z)); ctx.lineTo(project(cityRiverX(z) + 316), project(z)); ctx.stroke(); }
    ctx.strokeStyle='#d3c5a9a0';ctx.lineWidth=.8;
    for(const route of islandRoutes){const island=islands[route.island];ctx.beginPath();route.points.forEach(([x,z],i)=>{if(i===0)ctx.moveTo(project(island.x+x),project(island.z+z));else ctx.lineTo(project(island.x+x),project(island.z+z));});ctx.stroke();}
    ctx.strokeStyle = '#a7c0c019'; ctx.lineWidth = 1;
    for (let n = 0; n < 256; n += 32) { ctx.beginPath(); ctx.moveTo(n, 0); ctx.lineTo(n, 256); ctx.moveTo(0, n); ctx.lineTo(256, n); ctx.stroke(); }
    ctx.fillStyle = '#d8e5df'; ctx.font = '10px Segoe UI'; ctx.textAlign = 'center';
    for (const island of [{ x: -130, z: 0, name: '主岛' }, ...islands]) ctx.fillText(island.name, (island.x / this.range + .5) * 256, (island.z / this.range + .5) * 256 + 25);
  }
  private refreshChecklist() {
    this.checklist.innerHTML = this.pois.map((poi, i) => `<div class="poi-row ${this.visited.has(poi.id) ? 'visited' : ''}"><span>${this.visited.has(poi.id) ? '✓' : i + 1}</span>${poi.name}</div>`).join('');
    document.querySelector('#collection-count')!.textContent = `${this.visited.size} / ${this.pois.length}`;
  }
  checkIn(position: THREE.Vector3, camera: THREE.Camera, occluded: (from: THREE.Vector3, to: THREE.Vector3) => boolean) {
    if (position.y < Math.max(0, terrainHeight(position.x, position.z)) + 5) return this.toast('请升高到离地 5 米以上进行航拍');
    camera.getWorldDirection(this.direction);
    const poi = photoCandidate(position, this.direction, this.pois, this.visited);
    if (!poi) return this.toast(this.visited.size === this.pois.length ? '全部航拍点已收集完成' : '靠近未收集的兴趣点，并让镜头对准金色圆环');
    if (occluded(camera.position, poi.position)) return this.toast('镜头被地形或建筑遮挡，请调整拍摄位置');
    this.visited.add(poi.id);
    let persisted = true;
    try { localStorage.setItem('urban-flight.visits.v1', JSON.stringify([...this.visited])); } catch { persisted = false; }
    this.refreshChecklist();
    const marker = this.visiblePoints.find(p => p.poi.id === poi.id)!.marker;
    ((marker.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial).color.set(0x7cd7b1);
    this.toast(`已打卡：${poi.name}${persisted ? '' : '（本次会话有效）'}`);
  }
  toast(message: string) {
    const node = document.querySelector<HTMLElement>('#toast')!; node.textContent = message; node.classList.add('show');
    window.clearTimeout(Number(node.dataset.timer)); node.dataset.timer = String(window.setTimeout(() => node.classList.remove('show'), 3500));
  }
  update(now: number, position: THREE.Vector3, velocity: THREE.Vector3, yaw: number, wind: THREE.Vector3, active: boolean, fps: number, thrust: number, camera: THREE.Camera) {
    for (const { poi, marker } of this.visiblePoints) { marker.visible = position.distanceToSquared(poi.position) < 1200 ** 2; marker.lookAt(camera.position); }
    if (now - this.lastUpdate < 160) return; this.lastUpdate = now;
    const heading = ((THREE.MathUtils.radToDeg(-yaw) % 360) + 360) % 360;
    const district=urbanDistricts.find(d=>Math.abs(position.x-d.x)<d.w/2&&Math.abs(position.z-d.z)<d.d/2);
    const island=islands.find(d=>Math.hypot(position.x-d.x,position.z-d.z)<d.radius);
    document.querySelector('.map-caption')!.textContent=`${district?.name??island?.name??(position.x>-530&&position.x<660&&Math.abs(position.z)<640?'滨水主城':'海岸与航道')} · 全域 10 km`;
    const agl = Math.max(0, position.y - Math.max(0, terrainHeight(position.x, position.z)));
    const groundVelocity = velocity.clone(); if (active) groundVelocity.add(wind);
    this.hud.innerHTML = `<div><b>${(groundVelocity.length() * 3.6).toFixed(0)}</b><small>地速 km/h</small></div><div><b>${position.y.toFixed(0)}</b><small>海拔 m</small></div><div><b>${agl.toFixed(0)}</b><small>离地 m</small></div><div><b>${heading.toFixed(0).padStart(3, '0')}°</b><small>航向</small></div><div><b>${groundVelocity.y >= 0 ? '+' : ''}${groundVelocity.y.toFixed(1)}</b><small>升降 m/s</small></div><div><b>${wind.length().toFixed(1)}</b><small>风速 m/s</small></div><div><b>${Math.round(thrust * 100)}%</b><small>相对推力</small></div><div><b>${Math.round(fps)}</b><small>FPS</small></div>`;
    document.querySelector('#flight-state')!.textContent = !active ? 'PAUSED' : velocity.length() > 30 ? 'SPRINT' : velocity.length() > .5 ? 'FLYING' : 'HOVER';
    const nearest = this.pois.filter(p => !this.visited.has(p.id)).sort((a, b) => position.distanceToSquared(a.position) - position.distanceToSquared(b.position))[0];
    this.route.textContent = nearest ? `最近：${nearest.name} · ${Math.round(position.distanceTo(nearest.position))} m` : '全部航拍地标已收集 ✓';
    const ctx = this.map.getContext('2d')!; ctx.drawImage(this.mapBase, 0, 0);
    for (const [i, poi] of this.pois.entries()) {
      const x = (poi.position.x / this.range + .5) * 256, y = (poi.position.z / this.range + .5) * 256;
      ctx.fillStyle = this.visited.has(poi.id) ? '#7cd7b1' : '#f3ce7f'; ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#153143'; ctx.font = 'bold 9px Segoe UI'; ctx.textAlign = 'center'; ctx.fillText(`${i + 1}`, x, y + 3);
    }
    const x = THREE.MathUtils.clamp((position.x / this.range + .5) * 256, 6, 250), y = THREE.MathUtils.clamp((position.z / this.range + .5) * 256, 6, 250);
    ctx.save(); ctx.translate(x, y); ctx.rotate(-yaw); ctx.fillStyle = '#fff'; ctx.strokeStyle = '#153143'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(-5, 6); ctx.lineTo(0, 3); ctx.lineTo(5, 6); ctx.closePath(); ctx.stroke(); ctx.fill(); ctx.restore();
    if (Math.abs(position.x) > this.range / 2 || Math.abs(position.z) > this.range / 2) { ctx.fillStyle = '#fff'; ctx.font = '11px Segoe UI'; ctx.fillText('已飞出群岛 · 海域继续延伸', 128, 246); }
  }
}

export function savePhoto(canvas: HTMLCanvasElement): Promise<void> {
  return new Promise((resolve, reject) => canvas.toBlob(blob => {
    if (!blob) return reject(new Error('无法生成图像'));
    const url = URL.createObjectURL(blob), link = document.createElement('a');
    link.href = url; link.download = `Urban-Flight-${new Date().toISOString().replace(/[:.]/g, '-')}.png`;
    link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 15000); resolve();
  }, 'image/png'));
}
