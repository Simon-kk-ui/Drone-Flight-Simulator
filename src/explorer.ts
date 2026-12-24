import * as THREE from 'three';

export type PointOfInterest = { id: string; name: string; position: THREE.Vector3; radius: number };
export function pointsOfInterest(): PointOfInterest[] {
 return [['east','东区操场',143,153],['library','图书馆',237,-14],['park','御风园',-62,143],['lake','砚湖',-320,180],['west','西区操场',-140,-188]].map(([id,name,x,z])=>({id:String(id),name:String(name),position:new THREE.Vector3(+x,24,+z),radius:120}));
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
  private range = 1600;
  private visiblePoints: { poi: PointOfInterest; marker: THREE.Group }[] = [];
  constructor(scene: THREE.Scene, private campusMap:HTMLCanvasElement,private terrainHeight:(x:number,z:number)=>number) {
    this.pois = pointsOfInterest();
    try { const saved = JSON.parse(localStorage.getItem('nuaa.visits.v014') ?? '[]'); if (Array.isArray(saved)) for (const id of saved) if (this.pois.some(p => p.id === id)) this.visited.add(id); } catch { /* private mode still supports in-memory progress */ }
    document.querySelector('#app')!.insertAdjacentHTML('beforeend', `
      <section class="telemetry glass" aria-label="飞行仪表"><div class="eyebrow">FLIGHT TELEMETRY <span id="flight-state">HOVER</span></div><div id="instruments"></div></section>
      <aside class="map-panel glass" aria-label="校园小地图"><div class="eyebrow">NUAA <span>北 ↑</span></div><canvas id="minimap" width="256" height="256" aria-label="校园、兴趣点与无人机位置"></canvas><div class="map-caption">全域 10 km · 数字为航拍点</div></aside>
      <aside class="exploration glass"><div class="eyebrow">航拍收藏 <span id="collection-count"></span></div><div id="checklist"></div><p id="route"></p><p class="hint">接近地标并对准镜头，按 F 打卡<br>P 保存当前航拍 PNG</p></aside>
      <nav class="tools" aria-label="环境与航拍操作"><button id="day-toggle" title="N 切换昼夜">N · 白昼</button><button id="audio-toggle" title="M 开启螺旋桨音效">M · 音效关</button><button id="photo" title="P 保存航拍截图">P · 截图</button><button id="check-in" title="F 航拍打卡">F · 打卡</button></nav>
      <div class="crosshair" aria-hidden="true">+</div><div class="toast" id="toast" role="status"></div>`);
    this.hud = document.querySelector('#instruments')!; this.route = document.querySelector('#route')!;
    this.checklist = document.querySelector('#checklist')!; this.map = document.querySelector('#minimap')!;
    this.buildMap(); this.refreshChecklist();
    const ringGeo = new THREE.TorusGeometry(2, .07, 5, 32);
    for (const poi of this.pois) {
      const marker = new THREE.Group(); marker.position.copy(poi.position);
      const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: this.visited.has(poi.id) ? 0x7cd7b1 : 0xf3ce7f, transparent: true, opacity: .8 }));
      marker.add(ring); scene.add(marker); this.visiblePoints.push({ poi, marker });
    }
  }
  private buildMap() {this.mapBase=this.campusMap;}

  private refreshChecklist() {
    this.checklist.innerHTML = this.pois.map((poi, i) => `<div class="poi-row ${this.visited.has(poi.id) ? 'visited' : ''}"><span>${this.visited.has(poi.id) ? '✓' : i + 1}</span>${poi.name}</div>`).join('');
    document.querySelector('#collection-count')!.textContent = `${this.visited.size} / ${this.pois.length}`;
  }
  checkIn(position: THREE.Vector3, camera: THREE.Camera, occluded: (from: THREE.Vector3, to: THREE.Vector3) => boolean) {
    if (position.y < Math.max(0, this.terrainHeight(position.x, position.z)) + 5) return this.toast('请升高到离地 5 米以上进行航拍');
    camera.getWorldDirection(this.direction);
    const poi = photoCandidate(position, this.direction, this.pois, this.visited);
    if (!poi) return this.toast(this.visited.size === this.pois.length ? '全部航拍点已收集完成' : '靠近未收集的兴趣点，并让镜头对准金色圆环');
    if (occluded(camera.position, poi.position)) return this.toast('镜头被地形或建筑遮挡，请调整拍摄位置');
    this.visited.add(poi.id);
    let persisted = true;
    try { localStorage.setItem('nuaa.visits.v014', JSON.stringify([...this.visited])); } catch { persisted = false; }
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
    document.querySelector('.map-caption')!.textContent=(position.x>0?'东区':'西区')+' · 全域 1.6 km';

    const agl = Math.max(0, position.y - Math.max(0, this.terrainHeight(position.x, position.z)));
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
