import * as THREE from 'three';
import type { CitySurface } from './city-materials.ts';

export const urbanDistricts = [
  { id: 'oldtown', name: '西城 · 老街商住区', x: -800, z: 80, w: 440, d: 440, color: '#bc916d', altitude: 48 },
  { id: 'housing', name: '南岸 · 滨海住宅', x: -800, z: 575, w: 530, d: 460, color: '#b8bd9a', altitude: 55 },
  { id: 'campus', name: '西北 · 大学校园', x: -1530, z: -410, w: 510, d: 370, color: '#94b5a0', altitude: 50 },
  { id: 'station', name: '中央 · 铁路客站', x: -1180, z: -330, w: 130, d: 250, color: '#a5adba', altitude: 45 },
  { id: 'logistics', name: '西港 · 仓储物流', x: -1540, z: 360, w: 510, d: 340, color: '#b8a78a', altitude: 60 },
  { id: 'village', name: '西湾 · 低层社区', x: -1640, z: -30, w: 380, d: 220, color: '#b7b18a', altitude: 35 },
  { id: 'medical', name: '北城 · 医疗生活区', x: -800, z: -490, w: 400, d: 540, color: '#afbdc6', altitude: 65 },
  { id: 'coastwalk', name: '西海岸 · 观景步道', x: -1904, z: 80, w: 120, d: 600, color: '#88ad9a', altitude: 30 },
] as const;
export type UrbanRoad = { x: number; z: number; length: number; alongX: boolean; width: number };
export const urbanRoads: UrbanRoad[] = [];
for (const x of [-1000, -900, -800, -700, -600]) urbanRoads.push({ x, z: 70, length: 440, alongX: false, width: x === -800 ? 19 : 12 });
for (const z of [-150, -40, 70, 180, 290]) urbanRoads.push({ x: -800, z, length: 400, alongX: true, width: z === 70 ? 18 : 12 });
for (const x of [-1050, -900, -750, -600]) urbanRoads.push({ x, z: 575, length: 450, alongX: false, width: 13 });
for (const z of [350, 500, 650, 800]) urbanRoads.push({ x: -825, z, length: 450, alongX: true, width: z === 350 ? 21 : 12 });
for (const x of [-1800, -1280]) urbanRoads.push({ x, z: 0, length: 1200, alongX: false, width: 15 });
for (const z of [-600, -220, 150, 600]) urbanRoads.push({ x: -1540, z, length: 520, alongX: true, width: 14 });
urbanRoads.push(
  { x: -546.5, z: 126, length: 107, alongX: true, width: 18 },
  { x: -546.5, z: 390, length: 107, alongX: true, width: 18 },
  { x: -600, z: 320, length: 60, alongX: false, width: 15 },
  { x: -1140, z: 350, length: 280, alongX: true, width: 21 },
  { x: -1140, z: -150, length: 280, alongX: true, width: 16 },
  { x: -1140, z: -600, length: 280, alongX: true, width: 16 },
);
for (const x of [-1000, -600]) urbanRoads.push({ x, z: -445, length: 590, alongX: false, width: 16 });
for (const z of [-740, -575, -350]) urbanRoads.push({ x: -800, z, length: 400, alongX: true, width: 15 });
urbanRoads.push({ x: -546.5, z: -314, length: 107, alongX: true, width: 16 });

export type CityKit = {
  part(kind: string, surface: CitySurface, w: number, h: number, d: number, x: number, y: number, z: number, tier?: number, color?: number, solid?: boolean, yaw?: number, quaternion?: THREE.Quaternion): void;
  box(surface: CitySurface, w: number, h: number, d: number, x: number, y: number, z: number, tier?: number, color?: number, solid?: boolean): void;
  road(x: number, z: number, length: number, alongX: boolean, y?: number, width?: number): void;
  building(x: number, z: number, w: number, d: number, h: number, modern: boolean): void;
  tree(x: number, z: number, scale?: number): void;
  lamp(x: number, z: number, color?: number): void;
  bench(x: number, z: number): void;
  countBuilding(): void;
  random(): number;
  ground(x: number, z: number): number;
};

export function addUrbanDistricts(kit: CityKit) {
  const { part, box, building, road, tree, lamp, bench, random, countBuilding } = kit;
  for (const r of urbanRoads) road(r.x, r.z, r.length, r.alongX, 4.25, r.width);
  function shop(x: number, z: number, width: number, cool = false) {
    box('glass', width, 3.1, .15, x, 6.2, z, 1);
    box(cool ? 'coolLamp' : 'shop', width, .55, .25, x, 8.5, z + .15, 1);
    box('paint', width + .6, .18, 2.2, x, 8.15, z + .8, 1, cool ? 0x597e83 : 0x9b674c);
    for (const side of [-1, 1]) box('metal', .12, 3.1, .22, x + side * width / 2, 6.2, z + .1, 2);
  }
  function busStop(x: number, z: number) {
    for (const dx of [-4, 4]) box('metal', .15, 3.1, .15, x + dx, 5.95, z, 1);
    box('metal', 10, .25, 3, x, 7.65, z, 1);
    box('glass', 9, 2.4, .12, x, 6, z - .8, 1);
    box('shop', 1.6, 2.2, .15, x - 3, 5.7, z - .7, 1);
    bench(x + 1, z); lamp(x + 6, z);
  }
  function house(x: number, z: number, tint: number) {
    countBuilding(); const h = 8 + Math.floor(random() * 3) * 3.3;
    box('stone', 10, h, 19, x, 4.4 + h / 2, z, 0, tint, true);
    part('pitched', 'roof', 11.4, 4.2, 20.6, x, 4.4 + h + 2.1, z, 0, 0x8d949a, true);
    box('metal', 1.6, 2.6, .2, x - 2.5, 5.7, z + 9.6, 1);
    box('paving', 2.3, .2, 3, x - 2.5, 4.5, z + 10.8, 1);
    box('paint', 1.1, 1.1, 1, x + 3.7, 4.95, z + 11, 2, 0x506e60);
    box('leaf', 9, 1.3, 1, x, 5, z - 11, 1);
  }
  // Irregular perimeter blocks: occupied street edges, mixed shops, service courtyards.
  for (const x of [-950, -850, -750, -650]) for (const z of [-95, 15, 125, 235]) {
    if (x === -850 && z === 125) { box('paving', 75, .2, 80, x, 4.2, z); for (const dx of [-25, 25]) { tree(x + dx, z, 1.1); bench(x + dx, z + 7); } continue; }
    const h = 15 + Math.floor(random() * 5) * 3.6;
    building(x - 27, z, 15, 69, h, false);
    building(x + 27, z - 5, 15, 59, h + (random() > .5 ? 3.6 : -3.6), false);
    building(x, z - 26, 39, 16, h - 3.6, false);
    box('paving', 39, .1, 44, x, 4.1, z + 5);
    for (const dx of [-27, 27]) shop(x + dx, z + 35, 11, random() > .7);
    for (let n = 0; n < 3; n++) box('paint', 1.1, 1.1, .9, x - 9 + n * 2, 4.95, z - 13, 2, [0x506e60, 0x71695d, 0x4c667b][n]);
    tree(x, z + 6, .7);
  }
  busStop(-817, 20); busStop(-613, 230); busStop(-1267, -315);
  // Residential estates combine slender apartment slabs, row houses and shared greens.
  for (const x of [-975, -825, -675]) for (const z of [425, 575, 725]) {
    for (const dx of [-38, 38]) building(x + dx, z - 22, 20, 66, 20 + Math.floor(random() * 6) * 3.3, false);
    box('paint', 44, .12, 68, x, 4.1, z - 12, 0, 0x7d9666);
    box('paving', 3, .15, 92, x, 4.25, z);
    for (const dx of [-12, 12]) { tree(x + dx, z - 16); bench(x + dx, z + 5); }
    for (let n = 0; n < 5; n++) house(x - 49 + n * 24, z + 48, [0xd1c9ad, 0xf0debf, 0xc4cfd0][n % 3]);
    lamp(x, z + 20, 0xffd29b);
  }
  // Western low-rise neighborhood: quieter lanes, setbacks and pitched roofs.
  for (let x = -1758; x <= -1350; x += 34) for (const z of [-145, -80, 5, 80]) {
    house(x, z, [0xd8cfb4, 0xb7c9c8, 0xe9d9bd][Math.floor(random() * 3)]);
  }
  for (const z of [-112, 42]) road(-1540, z, 480, true, 4.25, 9);
  // University: quadrangles, a library, laboratory wings and an athletics ground.
  for (const x of [-1700, -1540, -1380]) {
    building(x, -480, 82, 23, 17 + random() * 8, false);
    building(x - 28, -410, 22, 66, 18, false);
    box('paving', 78, .2, 62, x, 4.2, -412);
    for (const dx of [-16, 16]) { tree(x + dx, -410); bench(x + dx, -395); }
    lamp(x, -380, 0xf4e0b2);
  }
  countBuilding();
  box('stone', 98, 23, 49, -1535, 15.9, -290, 0, 0xffffff, true);
  box('glass', 99, 14, 49.2, -1535, 16, -290, 1);
  box('copper', 106, 2.3, 58, -1535, 28.5, -290);
  box('paint', 85, .1, 51, -1730, 4.2, -300, 0, 0x597e65);
  for (const dx of [-41, 41]) box('paint', .15, .02, 49, -1730 + dx, 4.27, -300, 2);
  box('paint', 82, .02, .15, -1730, 4.27, -300, 2);
  // Freight district: lower floor-area ratio, large doors, loading courts, parked trailers.
  for (const x of [-1700, -1525, -1350]) for (const z of [245, 430]) {
    countBuilding();
    box('paint', 110, 17, 67, x, 12.9, z, 0, 0xb5b7ac, true);
    part('pitched', 'roof', 114, 7, 71, x, 24.9, z, 0, 0xb3bdbe, true);
    box('paving', 132, .18, 74, x, 4.2, z + 67);
    for (const dx of [-37, -12, 12, 37]) {
      box('metal', 10, 7, .2, x + dx, 7.9, z + 33.6, 1);
      box('paving', 12, 1.2, 5, x + dx, 4.8, z + 36, 1, 0xffffff, true);
      box('paint', 3.5, 3.5, 14, x + dx, 6.1, z + 53, 1, 0xd5d2c6, true);
    }
    lamp(x + 65, z + 45, 0xb9dcff);
  }
  // Rail corridor and station. Tracks continue through the whole district instead of ending at a building.
  box('roof', 38, .18, 1550, -1180, 4.15, 0);
  for (const dx of [-7, 7]) for (const rail of [-.8, .8]) box('metal', .12, .16, 1550, -1180 + dx + rail, 4.4, 0, 1);
  for (let z = -760; z < 775; z += 4) box('wood', 23, .1, .28, -1180, 4.3, z, 2);
  for (const dx of [-20, 20]) {
    box('paving', 10, 1.1, 190, -1180 + dx, 4.7, -330, 0, 0xffffff, true);
    box('copper', 12, .6, 190, -1180 + dx, 10, -330);
    for (let z = -410; z < -240; z += 20) box('metal', .25, 5, .25, -1180 + dx, 7.2, z, 1);
  }
  countBuilding(); box('stone', 42, 16, 100, -1240, 12.4, -330, 0, 0xffffff, true);
  box('glass', 42.2, 10, 90, -1240, 12.4, -330, 1);
  for(let n=0;n<5;n++) {
    const z=-392+n*25;
    box('paint',3.2,3.2,23,-1187,6.15,z,0,0xd7d5c7,true);
    box('glass',3.25,1.3,20,-1187,6.7,z,1);
    box('coolLamp',3.3,.16,22,-1187,5.1,z,1);
    box('metal',1,.4,2,-1187,4.85,z+12,2);
  }
  // Grade-separated road crossings keep road and rail surfaces coherent.
  for (const z of [-150, 350]) {
    road(-1180, z, 95, true, 13, 18);
    box('paving', 95, 1, 20, -1180, 12.3, z, 0, 0xffffff, true);
    for (const dx of [-52, 52]) for (let n = 0; n < 12; n++) {
      const side = Math.sign(dx), x = -1180 + dx + side * n * 4;
      box('road', 4.1, .6, 18, x, 12.8 - n / 11 * 8.4, z, 0, 0xffffff, true);
    }
  }
  // Public services have front courts, access roads and parking rather than random placement.
  building(-800, -475, 44, 48, 49, true);
  for (const x of [-850, -750]) for (const z of [-430, -510]) building(x, z, 28, 62, 20, true);
  building(-800, -410, 66, 20, 14, true); building(-800, -528, 66, 18, 11, false);
  for (const x of [-950, -650]) for (const z of [-265, -380]) building(x, z, 51, 35, 19 + random() * 15, true);
  for (const x of [-950, -650]) for (const z of [-430, -530, -630]) for (const dx of [-18, 18]) building(x + dx, z, 23, 31, 12 + Math.floor(random() * 4) * 3.3, false);
  for (const [x, tint] of [[-950, 0xadaf9f], [-650, 0xbb9a80]]) {
    countBuilding(); box('paint', 76, 10, 38, x, 9.4, -693, 0, tint, true);
    box('roof', 80, .7, 42, x, 14.8, -693);
    shop(x, -673.8, 52, x === -650);
    box('paving', 80, .16, 18, x, 4.2, -659);
    for (let n = 0; n < 12; n++) box('paint', .12, .025, 5, x - 38 + n * 6.8, 4.33, -659, 2);
  }
  busStop(-615, -487);
  let previous: THREE.Vector3 | undefined;
  for (let n = 0; n <= 60; n++) {
    const angle = Math.PI / 2 + n / 60 * Math.PI, x = -1080 + Math.cos(angle) * 824, z = 80 + Math.sin(angle) * 752;
    const p = new THREE.Vector3(x, kit.ground(x, z) + .25, z);
    if (previous) {
      const mid = previous.clone().add(p).multiplyScalar(.5), delta = p.clone().sub(previous);
      part('box', 'paving', 4, .15, delta.length() + .2, mid.x, mid.y, mid.z, 0, 0xffffff, false, Math.atan2(delta.x, delta.z));
    }
    if (n % 6 === 0) { bench(x, z); tree(x + 8, z, 1.3); lamp(x, z, 0xffd49c); }
    previous = p;
  }
  for (let n = 0; n < 160; n++) tree(-1960 + random() * 120, -620 + random() * 1300, .8 + random() * .8);
  // Street furniture is tied to routes, entrances and waiting areas.
  for (const r of urbanRoads) for (let n = -r.length / 2 + 20; n < r.length / 2; n += 48) {
    const x = r.x + (r.alongX ? n : r.width / 2 + 2.2), z = r.z + (r.alongX ? r.width / 2 + 2.2 : n);
    lamp(x, z, r.x < -1250 && r.z > 150 ? 0xb9dcff : 0xffd49c);
    if (Math.floor(n / 48) % 2 === 0) tree(x + (r.alongX ? 0 : 5), z + (r.alongX ? 5 : 0), .85);
  }
  return { districts: urbanDistricts, roads: urbanRoads };
}
