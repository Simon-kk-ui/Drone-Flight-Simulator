import * as THREE from 'three';
import { createCityMaterials, type CitySurface } from './city-materials.ts';
import { addUrbanDistricts } from './urban-districts.ts';
import { createCityLife, type LightAnchor } from './city-life.ts';

export const cityConfig = {
  spawn: new THREE.Vector3(-174, 12, 170),
  tower: new THREE.Vector3(-174, 181, -182),
  pavilion: new THREE.Vector3(70, 24, 122),
  bridge: new THREE.Vector3(225 + Math.sin(-160 / 170) * 24, 124, -160),
  lighthouse: new THREE.Vector3(410, 48, 365),
};
export const cityRiverX = (z: number) => 225 + Math.sin(z / 170) * 24;
type Part = { matrix: THREE.Matrix4; color: THREE.Color };
type Batch = { kind: string; surface: CitySurface; tier: number; parts: Part[] };

export function createCity(scene: THREE.Scene, collider: (bounds: THREE.Box3) => void, ground: (x: number, z: number) => number) {
  const palette = createCityMaterials();
  const lightAnchors: LightAnchor[] = [];
  const geometry: Record<string, THREE.BufferGeometry> = {
    box: new THREE.BoxGeometry(1, 1, 1), cylinder: new THREE.CylinderGeometry(.5, .5, 1, 20),
    sphere: new THREE.SphereGeometry(.5, 10, 7), cone: new THREE.ConeGeometry(.5, 1, 16),
  };
  const pitched = new THREE.BufferGeometry();
  pitched.setAttribute('position', new THREE.Float32BufferAttribute([
    -.5,-.5,-.5, .5,-.5,-.5, 0,.5,-.5, -.5,-.5,.5, 0,.5,.5, .5,-.5,.5,
    -.5,-.5,-.5, 0,.5,-.5, 0,.5,.5, -.5,-.5,-.5, 0,.5,.5, -.5,-.5,.5,
    .5,-.5,-.5, .5,-.5,.5, 0,.5,.5, .5,-.5,-.5, 0,.5,.5, 0,.5,-.5,
  ], 3));
  pitched.setAttribute('uv', new THREE.Float32BufferAttribute(Array.from({ length: 18 }, (_, i) => [i % 2, Math.floor(i / 2) % 2]).flat(), 2));
  pitched.computeVertexNormals(); geometry.pitched = pitched;
  const chunks = new Map<string, { x: number; z: number; batches: Map<string, Batch> }>();
  const dummy = new THREE.Object3D(); let buildingCount = 0, seed = 2807, collisionCount = 0;
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  function part(kind: string, surface: CitySurface, w: number, h: number, d: number, x: number, y: number, z: number, tier = 0, color = 0xffffff, solid = false, yaw = 0, quaternion?: THREE.Quaternion) {
    const cx = Math.floor(x / 320) * 320 + 160, cz = Math.floor(z / 320) * 320 + 160, id = `${cx},${cz}`;
    if (!chunks.has(id)) chunks.set(id, { x: cx, z: cz, batches: new Map() });
    const chunk = chunks.get(id)!, key = `${kind}:${surface}:${tier}`;
    if (!chunk.batches.has(key)) chunk.batches.set(key, { kind, surface, tier, parts: [] });
    dummy.position.set(x - cx, y, z - cz); dummy.rotation.set(0, yaw, 0); if (quaternion) dummy.quaternion.copy(quaternion);
    dummy.scale.set(w, h, d); dummy.updateMatrix(); chunk.batches.get(key)!.parts.push({ matrix: dummy.matrix.clone(), color: new THREE.Color(color) });
    if (solid) {
      const ex = (Math.abs(Math.cos(yaw)) * w + Math.abs(Math.sin(yaw)) * d) / 2;
      const ez = (Math.abs(Math.sin(yaw)) * w + Math.abs(Math.cos(yaw)) * d) / 2;
      collider(new THREE.Box3(new THREE.Vector3(x - ex, y - h / 2, z - ez), new THREE.Vector3(x + ex, y + h / 2, z + ez))); collisionCount++;
    }
  }
  const box = (surface: CitySurface, w: number, h: number, d: number, x: number, y: number, z: number, tier = 0, color = 0xffffff, solid = false) => part('box', surface, w, h, d, x, y, z, tier, color, solid);
  function line(from: THREE.Vector3, to: THREE.Vector3, thickness: number, surface: CitySurface, tier = 1) {
    const mid = from.clone().add(to).multiplyScalar(.5), direction = to.clone().sub(from);
    part('cylinder', surface, thickness, direction.length(), thickness, mid.x, mid.y, mid.z, tier, 0xffffff, false, 0, new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize()));
  }
  function road(x: number, z: number, length: number, alongX: boolean, y = 4.25, width = 15) {
    box('paving', alongX ? length : width + 7, .18, alongX ? width + 7 : length, x, y, z);
    box('road', alongX ? length : width, .1, alongX ? width : length, x, y + .12, z);
    for (let n = -length / 2 + 6; n < length / 2; n += 12) box('paint', alongX ? 5 : .2, .025, alongX ? .2 : 5, x + (alongX ? n : 0), y + .19, z + (alongX ? 0 : n), 2, 0xe4d7b4);
  }
  function tree(x: number, z: number, scale = 1) {
    const y = ground(x, z); if (y < 3) return;
    part('cylinder', 'wood', .65 * scale, 7 * scale, .65 * scale, x, y + 3.5 * scale, z, 1);
    part('sphere', 'leaf', 8 * scale, 10 * scale, 8 * scale, x, y + 9 * scale, z, 0, random() > .5 ? 0xccd49f : 0xffffff);
    for (const dx of [-2.1, 2.1]) part('sphere', 'leaf', 6 * scale, 7 * scale, 6 * scale, x + dx * scale, y + 8 * scale, z + 1.1 * scale, 2);
    for (let n = 0; n < 3; n++) {
      const a = n * 2.1;
      part('sphere', 'leaf', 4.8 * scale, 5 * scale, 4.8 * scale, x + Math.cos(a) * 2.6 * scale, y + (8 + n) * scale, z + Math.sin(a) * 2.6 * scale, 2, n === 1 ? 0xe5e4b5 : 0xffffff);
    }
  }
  function lamp(x: number, z: number, color = 0xffd49c) {
    part('cylinder', 'metal', .25, 7, .25, x, 7.8, z, 1);
    box('metal', 1.5, .15, .2, x + .6, 11.3, z, 2);
    box(color === 0xb9dcff ? 'coolLamp' : 'lamp', .9, .18, .6, x + 1.1, 11.18, z, 1);
    lightAnchors.push({ x: x + 1.1, z, color, size: 19, height: 11.18 });
    part('cylinder', 'metal', .7, .25, .7, x, 4.55, z, 2);
  }
  function bench(x: number, z: number) {
    for (const n of [-.5, 0, .5]) box('wood', 3.2, .12, .35, x, 5.1, z + n, 2);
    box('wood', 3.2, .65, .12, x, 5.6, z + .6, 2);
    for (const dx of [-1.2, 1.2]) box('metal', .12, .7, 1.2, x + dx, 4.75, z, 2);
  }
  function building(x: number, z: number, w: number, d: number, h: number, modern: boolean) {
    buildingCount++;
    const base = 4.4, surface: CitySurface = modern ? (random() > .45 ? 'glass' : 'stone') : 'brick';
    const tint = modern ? 0xffffff : [0xffecda, 0xd7c8b9, 0xf4c8a6, 0xf5e0c9][Math.floor(random() * 4)];
    box(surface, w, h, d, x, base + h / 2, z, 0, tint, true);
    box('roof', w + .15, .35, d + .15, x, base + h, z);
    // Roof coping, entrance and floor bands stay actual geometry at useful distances.
    for (const side of [-1, 1]) {
      box('paving', w + .6, 1.15, .45, x, base + h + .55, z + side * d / 2, 1);
      box('paving', .45, 1.15, d, x + side * w / 2, base + h + .55, z, 1);
    }
    for (let floor = modern ? 4 : 2; floor * 3.6 < h; floor += modern ? 5 : 2)
      box('paving', w + .25, .17, d + .25, x, base + floor * 3.6, z, 1, modern ? 0xe2e1d4 : 0xd4c5aa);
    box('metal', 2.8, 3.5, .18, x, base + 1.75, z + d / 2 + .12, 1);
    if (!modern || h < 60) {
      box('glass', w * .7, 2.8, .15, x, base + 1.8, z + d / 2 + .15, 1);
      box('shop', w * .7, .45, .22, x, base + 3.5, z + d / 2 + .25, 1);
      lightAnchors.push({ x, z: z + d / 2 + 2.2, color: modern ? 0xd5e7ed : 0xffd29b, size: 9, height: 7 });
    }
    box('paving', 4.8, .35, 2, x, base + .18, z + d / 2 + .8, 1);
    if (!modern) {
      box('metal', 8, .25, 2.6, x, base + 3.8, z + d / 2 + 1.1, 1);
      for (let floor = 2; floor * 3.6 < h - 2; floor += 2) for (const dx of [-w * .27, w * .27]) {
        const by = base + floor * 3.6;
        box('paving', 3.4, .22, 1.8, x + dx, by, z + d / 2 + .8, 2);
        box('metal', 3.4, .08, .08, x + dx, by + 1.1, z + d / 2 + 1.7, 2);
        for (const sx of [-1.4, 0, 1.4]) box('metal', .07, 1.1, .07, x + dx + sx, by + .55, z + d / 2 + 1.7, 2);
      }
    }
    for (let n = 0; n < 3; n++) {
      const rx = x - w * .26 + n * w * .23;
      box('roof', 3.8, 1.9, 3, rx, base + h + 1.1, z - d * .2, 2, 0xe4e4d8);
      box('metal', 2.7, .1, 2.2, rx, base + h + 2.1, z - d * .2, 2);
      part('cylinder', 'metal', 1.2, .12, 1.2, rx, base + h + 2.2, z - d * .2, 2);
      for (let slat = 0; slat < 4; slat++) box('metal', 2.8, .08, .06, rx, base + h + .5 + slat * .32, z - d * .2 + 1.52, 2);
      part('cylinder', 'metal', .8, 2.2, .8, rx, base + h + 1.3, z + d * .2, 2);
    }
    // Occasional setback penthouse creates varied roof silhouettes.
    if (modern || random() > .6) {
      box(modern ? 'glass' : 'stone', w * .55, modern ? 12 : 3.6, d * .55, x, base + h + (modern ? 6 : 1.8), z, 0, 0xffffff, true);
      box('roof', w * .56, .3, d * .56, x, base + h + (modern ? 12 : 3.6), z, 1);
    }
  }
  // Dense brick district; the launch park opens a continuous route to the waterfront.
  for (const x of [-482, -394, -306, -218, -130, -42, 46]) road(x, 170, 500, false);
  for (const z of [38, 126, 214, 302, 390]) road(-218, z, 550, true);
  for (const x of [-438, -350, -262, -174, -86, 2]) for (const z of [82, 170, 258, 346]) {
    if ((z === 170 && x >= -174) || (z === 82 && x === -86)) continue;
    if (x === 2 && z === 82) continue; // cultural pavilion forecourt
    for (const dx of [-19, 19]) for (const dz of [-19, 19]) building(x + dx, z + dz, 29 + random() * 3, 29 + random() * 3, (5 + Math.floor(random() * 4)) * 3.6, false);
  }
  // Business district on the north bank of the neighborhood.
  for (const z of [-314, -226, -138, -50]) road(-218, z, 550, true);
  for (const x of [-482, -394, -306, -218, -130, -42, 46]) road(x, -138, 352, false);
  for (const x of [-350, -262, -174, -86, 2]) for (const z of [-270, -182, -94]) {
    if (x === -174 && z === -182) continue;
    if (x >= -86 && z === -182) continue; // clear the western bridge approach
    for (const dx of [-20, 20]) building(x + dx, z, 28 + random() * 5, 45 + random() * 7, 54 + random() * (x > -250 ? 70 : 35), true);
  }
  // Three stepped ivory volumes and a deliberately offset bronze crown.
  for (const [w, h, d, y] of [[69, 35, 60, 21.9], [51, 50, 47, 64.4], [40, 48, 37, 113.4]])
    box('stone', w, h, d, -174, y, -182, 0, 0xffffff, true);
  box('bronze', 46, 33, 41, -168, 153.9, -185, 0, 0xffffff, true);
  box('paving', 47, 1, 42, -168, 170.8, -185, 1); buildingCount++;
  line(new THREE.Vector3(-165, 171, -185), new THREE.Vector3(-165, 183, -185), .35, 'metal', 1);

  // Roads cross the east-bank shore and reach the original lighthouse.
  road(431, 0, 640, false); road(431, 320, 210, true); road(431, -314, 210, true);
  for (const z of [-265, -65, 45]) for (const x of [384, 485]) building(x, z, 40, 42, 35 + random() * 50, true);
  // Parks, promenade, tree grates and seating.
  box('paint', 158, .1, 72, -130, 4.1, 170, 0, 0x799159);
  box('paving', 72, .13, 72, 2, 4.2, 82);
  box('paving', 160, .12, 4, -130, 4.22, 170);
  box('paving', 4, .12, 70, -174, 4.22, 170);
  box('paving', 170, .12, 4, -34, 4.22, 170);
  for (const z of [72, 100, 145, 195]) {
    box('paving', 72, .1, 2.5, -86, 4.2, z);
    bench(-95, z + 3); tree(-63, z + 5, .85);
  }
  part('cylinder', 'metal', 16, .25, 16, -174, 4.45, 170);
  for (const x of [-176, -172]) box('paint', .6, .03, 5, x, 4.59, 170, 2, 0xe9e3cd);
  box('paint', 4, .03, .6, -174, 4.59, 170, 2, 0xe9e3cd);
  for (let z = -330; z <= 441; z += 14) {
    const x = cityRiverX(z) - 126;
    box('paving', 14, .35, 16, x, 4.25, z);
    if (z % 28 === -22 || z % 28 === 6) { tree(x - 12, z, .8); lamp(x + 4, z); bench(x - 3, z); }
    for (const dz of [-6, 6]) box('metal', .1, 1, .1, x + 6, 4.9, z + dz, 2);
    box('metal', .1, .08, 14, x + 6, 5.4, z, 2);
  }
  // Cultural pavilion: glazed oval drum, colonnade and patinated copper roof.
  part('cylinder', 'paving', 84, .8, 58, 70, 4.6, 122, 0, 0xffffff, true);
  part('cylinder', 'glass', 73, 14, 46, 70, 12, 122, 0, 0xffffff, true);
  part('sphere', 'copper', 79, 9, 52, 70, 19.5, 122, 0, 0xffffff, true);
  for (let i = 0; i < 28; i++) {
    const a = i / 28 * Math.PI * 2, x = 70 + Math.cos(a) * 37, z = 122 + Math.sin(a) * 24;
    part('cylinder', 'paving', .45, 14, .45, x, 12, z, 1);
  }
  // Ferry decks project over actual navigable water, supported by piles.
  for (const z of [225, 300]) {
    const x = cityRiverX(z) - 92;
    box('wood', 60, 1.2, 11, x + 15, 4.5, z, 0, 0xffffff, true);
    for (const dx of [-5, 25, 42]) for (const dz of [-4, 4]) part('cylinder', 'wood', 1, 10, 1, x + dx, -.8, z + dz, 1);
    box('paving', 24, .5, 7, x + 6, 9, z, 1);
    for (const dx of [-4, 16]) for (const dz of [-3, 3]) box('metal', .15, 4, .15, x + dx, 6.8, z + dz, 1);
    const bx = x + 26;
    box('paint', 14, 3, 6, bx, 2, z + 14, 0, 0xe8e4d5, true);
    box('glass', 10, 2.5, 5.5, bx, 4.5, z + 14, 1);
    box('paint', 11, .3, 6, bx, 6, z + 14, 1, 0xeae7db);
  }
  // Main bridge with genuinely unequal-height pylons and a clear central underpass.
  const bz = -160, bx = cityRiverX(bz), deck = 27;
  road(bx, bz, 440, true, deck, 18);
  box('paving', 440, 1.8, 20, bx, deck - 1, bz, 0, 0xffffff, true);
  for (const side of [-1, 1]) {
    box('metal', 440, 1.1, .25, bx, deck + .9, bz + side * 10, 1);
    box('coolLamp', 440, .12, .15, bx, deck + 1.4, bz + side * 10, 1);
    for (const [dx, height] of [[-65, 83], [90, 116]]) {
      const x = bx + dx;
      box('paving', 4.5, height, 3.5, x, height / 2 - 3, bz + side * 10, 0, 0xffffff, true);
      for (let i = 1; i <= 7; i++) for (const dir of [-1, 1]) {
        const ex = THREE.MathUtils.clamp(x + dir * i * 17, bx - 214, bx + 214);
        line(new THREE.Vector3(x, height - 4, bz + side * 10), new THREE.Vector3(ex, deck + 1, bz + side * 10), .24, 'paving');
      }
    }
  }
  // Smooth road surfaces, with conservative segmented collision bounds underneath.
  for (const side of [-1, 1]) {
    const from = new THREE.Vector3(bx + side * 220, deck + .12, bz);
    const to = new THREE.Vector3(bx + side * 316, 4.4, bz);
    const mid = from.clone().add(to).multiplyScalar(.5), direction = to.clone().sub(from);
    part('box', 'road', .7, direction.length(), 18, mid.x, mid.y, mid.z, 0, 0xffffff, false, 0, new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize()));
    for (let i = 0; i < 24; i++) {
      const t = i / 23, x = bx + side * (220 + i * 4), y = deck - t * 22.6;
      collider(new THREE.Box3(new THREE.Vector3(x - 2.1, y - .7, bz - 9), new THREE.Vector3(x + 2.1, y + .7, bz + 9))); collisionCount++;
    }
  }
  // A lower pedestrian crossing creates a second river route.
  const sz = 430, sx = cityRiverX(sz);
  box('wood', 260, 1, 6, sx, 12, sz, 0, 0xffffff, true);
  for (const side of [-1, 1]) box('metal', 260, 1, .15, sx, 13, sz + side * 3.1, 1);
  for (const dx of [-80, 80]) box('paving', 2, 18, 5, sx + dx, 3, sz, 0, 0xffffff, true);
  for (const side of [-1, 1]) for (let i = 0; i < 16; i++) {
    const x = sx + side * (130 + i * 4), y = 12 - i / 15 * 7.6;
    box('wood', 4.1, .6, 6, x, y, sz, 0, 0xffffff, true);
  }
  road(431, 390, 160, false);
  // Original lighthouse retained as a familiar navigation anchor.
  const ly = ground(410, 365);
  part('cylinder', 'paving', 12, 30, 12, 410, ly + 15, 365, 0, 0xffffff, true);
  part('cylinder', 'paint', 12.2, 5, 12.2, 410, ly + 21, 365, 1, 0xa8644c);
  part('cylinder', 'metal', 16, 1, 16, 410, ly + 30, 365, 1);
  part('cylinder', 'lamp', 9, 5, 9, 410, ly + 33, 365, 1, 0xffffff, true);
  part('cone', 'copper', 17, 5, 17, 410, ly + 38, 365);

  for (const x of [-482, -394, -306, -218, -130, -42, 46]) for (let z = -300; z < 390; z += 44) {
    if (x === -130 && z > 120 && z < 220) continue;
    tree(x - 12, z, .7 + random() * .25); lamp(x + 10, z + 16);
    box('metal', 3, .08, 3, x - 12, 4.3, z, 2, 0x99978c);
    if (random() > .6) {
      const color = [0xe6e0cf, 0x416778, 0xb2845c, 0x8a4e42][Math.floor(random() * 4)];
      box('paint', 2.1, 1.05, 4.3, x - 3.5, 4.95, z + 8, 1, color, true);
      box('glass', 1.85, .7, 2.4, x - 3.5, 5.8, z + 8, 2);
    }
  }
  for (const x of [-220, -174, -130, -86, -54]) for (const z of [143, 195]) { tree(x, z, .9); bench(x + 5, z); }
  for (const z of [38, 126, 214, 302]) for (let n = 0; n < 7; n++) box('paint', 1, .025, 12, -42 - 7 + n * 2, 4.45, z + 14, 2, 0xe5dfc9);
  // Distant coastal trees beyond the street grid; no buildings on mountain slopes.
  for (let i = 0; i < 125; i++) {
    const x = -580 + random() * 1150, z = -580 + random() * 1150;
    if (z < -365 || x < -525 || (x > 520 && z > -300)) tree(x, z, .8 + random() * .5);
  }

  const extension = addUrbanDistricts({ part, box, building, road, tree, lamp, bench, random, ground, countBuilding: () => { buildingCount++; } });
  const life = createCityLife(scene, lightAnchors);

  const lods: THREE.LOD[] = []; let instances = 0, batches = 0;
  for (const chunk of chunks.values()) {
    const lod = new THREE.LOD(); lod.position.set(chunk.x, 0, chunk.z);
    const groups = [new THREE.Group(), new THREE.Group(), new THREE.Group()];
    for (const batch of chunk.batches.values()) {
      instances += batch.parts.length; batches++;
      const mesh = new THREE.InstancedMesh(geometry[batch.kind], palette.materials[batch.surface], batch.parts.length);
      batch.parts.forEach((p, i) => { mesh.setMatrixAt(i, p.matrix); mesh.setColorAt(i, p.color); });
      mesh.computeBoundingSphere(); mesh.receiveShadow = true;
      mesh.castShadow = batch.tier === 0 && (['brick', 'glass', 'stone', 'bronze', 'copper', 'leaf'].includes(batch.surface) || batch.kind === 'pitched');
      groups[0].add(mesh);
      if (batch.tier <= 1) { const mid = mesh.clone(); mid.instanceMatrix = mesh.instanceMatrix; mid.instanceColor = mesh.instanceColor; groups[1].add(mid); }
      if (batch.tier === 0) { const far = mesh.clone(); far.instanceMatrix = mesh.instanceMatrix; far.instanceColor = mesh.instanceColor; far.material = palette.far.get(batch.surface)!; groups[2].add(far); }
    }
    lod.addLevel(groups[0], 0); lod.addLevel(groups[1], 560, .12); lod.addLevel(groups[2], 1650, .12); scene.add(lod); lods.push(lod);
  }
  return { updateNight: palette.updateNight, update: life.update, life, ...extension, lods, buildingCount, instances, batches, collisionCount, config: cityConfig };
}
