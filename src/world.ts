import * as THREE from 'three';
import { addIslands, archipelagoHeight, islandWaterHeight, terrainMesh } from './islands.ts';
import { windowTextures } from './environment.ts';
import { createCity, cityRiverX, cityConfig } from './city.ts';

const CELL = 10;
export const mainlandBounds = { minX: -2160, maxX: 720, minZ: -1080, maxZ: 1080 };
const riverX = cityRiverX;
const smooth = (a: number, b: number, x: number) => THREE.MathUtils.smoothstep(x, a, b);
function rawHeight(x: number, z: number) {
  const coast = (Math.abs(x / 650) ** 8 + Math.abs(z / 640) ** 8) ** (1 / 8) + .012 * Math.sin(z / 52) * Math.sin(x / 75);
  let h = THREE.MathUtils.lerp(4, -9, smooth(.87, 1.06, coast));
  h -= (1 - smooth(88, 115, Math.abs(x - riverX(z)))) * 13;
  h += 85 * Math.exp(-((x + 340) ** 2 / 19000 + (z + 520) ** 2 / 8000)) * smooth(365, 435, -z);
  h += 60 * Math.exp(-((x + 80) ** 2 / 16000 + (z + 560) ** 2 / 6500)) * smooth(365, 435, -z);
  const peninsula = (Math.abs((x + 1080) / 1030) ** 4 + Math.abs((z - 80) / 940) ** 4) ** .25;
  h = Math.max(h, THREE.MathUtils.lerp(4, -10, smooth(.86, 1.035, peninsula)));
  h += 65 * Math.exp(-((x + 1960) ** 2 / 18000 + (z + 760) ** 2 / 12000)) * smooth(1870, 1950, -x) * smooth(650, 740, -z);
  return h;
}
// Interpolate the same triangles used by the visible terrain.
function mainTerrainHeight(x: number, z: number) {
  if (x < mainlandBounds.minX || x >= mainlandBounds.maxX || z < mainlandBounds.minZ || z >= mainlandBounds.maxZ) return -9;
  const gx = (x - mainlandBounds.minX) / CELL, gz = (z - mainlandBounds.minZ) / CELL;
  const ix = Math.floor(gx), iz = Math.floor(gz), u = gx - ix, v = gz - iz;
  const px = ix * CELL + mainlandBounds.minX, pz = iz * CELL + mainlandBounds.minZ;
  const a = rawHeight(px, pz), b = rawHeight(px + CELL, pz);
  const c = rawHeight(px, pz + CELL), d = rawHeight(px + CELL, pz + CELL);
  return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
}

export function terrainHeight(x: number, z: number) { return Math.max(mainTerrainHeight(x, z), archipelagoHeight(x, z)); }

export function createWorld(scene: THREE.Scene) {
  const windows = windowTextures();
  windows.day.wrapS=windows.day.wrapT=windows.light.wrapS=windows.light.wrapT=THREE.RepeatWrapping;
  const windowMaterials: THREE.MeshLambertMaterial[] = [];
  const materials = new Map<number, THREE.MeshLambertMaterial>();
  const detailLODs: THREE.LOD[] = [];
  const buckets = new Map<string, { geometry: THREE.BufferGeometry; material: THREE.Material; matrices: THREE.Matrix4[]; colors: number[]; cx?: number; cz?: number; detail?: boolean }>();
  const geometries = {
    box: new THREE.BoxGeometry(1, 1, 1),
    wheel: new THREE.TorusGeometry(.43,.07,4,12),
    cone: new THREE.ConeGeometry(.5, 1, 7),
    cylinder: new THREE.CylinderGeometry(.5, .5, 1, 10),
    crown: new THREE.IcosahedronGeometry(.5, 0),
  };
  const spatial = new Map<string, THREE.Box3[]>();
  const obstacles: THREE.Box3[] = [];
  const dummy = new THREE.Object3D();
  function collider(bounds: THREE.Box3) {
    obstacles.push(bounds);
    for (let x = Math.floor(bounds.min.x / 50); x <= Math.floor(bounds.max.x / 50); x++)
      for (let z = Math.floor(bounds.min.z / 50); z <= Math.floor(bounds.max.z / 50); z++) {
        const key = `${x},${z}`;
        if (!spatial.has(key)) spatial.set(key, []);
        spatial.get(key)!.push(bounds);
      }
  }
  function shape(kind: keyof typeof geometries, w: number, h: number, d: number, x: number, y: number, z: number, color: number, rotation = 0, solid = false) {
    const cx = Math.floor(x / 600) * 600 + 300, cz = Math.floor(z / 600) * 600 + 300;
    const windowed = [0x729da9, 0x658690, 0x73969b].includes(color);
    const materialColor = windowed ? 0x729da9 : color === 0xe5dfc6 ? color : 0xffffff;
    const detail = !solid && (windowed || (h < 3 && w < 35 && d < 35) || (w < 4 && d < 4));
    const key = `${kind}:${materialColor}:${cx}:${cz}:${detail}`;
    if (!materials.has(materialColor)) {
      const material = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: false });
      if (windowed) { material.map = windows.day; material.emissiveMap = windows.light; material.emissive.set(0xffffff); material.emissiveIntensity = 0;
        material.onBeforeCompile=shader=>{shader.vertexShader=shader.vertexShader.replace('#include <uv_vertex>',`#include <uv_vertex>
          #ifdef USE_INSTANCING
          vec3 islandScale=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
          float islandWidth=abs(normal.x)>.5?islandScale.z:islandScale.x;
          vMapUv=uv*vec2(max(1.,islandWidth/24.),max(1.,islandScale.y/8.));
          vEmissiveMapUv=vMapUv;
          #endif`);};material.customProgramCacheKey=()=> 'island-facade-v1';windowMaterials.push(material); }
      if (color === 0xe5dfc6) { material.emissive.set(0xffd39a); windowMaterials.push(material); }
      materials.set(materialColor, material);
    }
    if (!buckets.has(key)) buckets.set(key, { geometry: geometries[kind], material: materials.get(materialColor)!, matrices: [], colors: [], cx, cz, detail });
    dummy.position.set(x - cx, y, z - cz); dummy.rotation.set(0, rotation, 0); dummy.scale.set(w, h, d); dummy.updateMatrix();
    buckets.get(key)!.matrices.push(dummy.matrix.clone());
    buckets.get(key)!.colors.push(windowed ? 0xffffff : color);
    if (solid) {
      const ex = (Math.abs(Math.cos(rotation)) * w + Math.abs(Math.sin(rotation)) * d) / 2;
      const ez = (Math.abs(Math.sin(rotation)) * w + Math.abs(Math.cos(rotation)) * d) / 2;
      collider(new THREE.Box3(new THREE.Vector3(x - ex, y - h / 2, z - ez), new THREE.Vector3(x + ex, y + h / 2, z + ez)));
    }
  }
  const mainTerrainLODs: THREE.LOD[] = [];
  for (const x of [-1800, -1080, -360, 360]) for (const z of [-720, 0, 720]) {
    const lod = new THREE.LOD(); lod.position.set(x, 0, z);
    for (const [segments, distance] of [[72, 0], [24, 1050], [12, 2400]]) {
      const mesh = terrainMesh(rawHeight, x, z, 720, segments); mesh.receiveShadow = true; lod.addLevel(mesh, distance, .12);
    }
    scene.add(lod); mainTerrainLODs.push(lod);
  }

  const city = createCity(scene, collider, terrainHeight);
  const archipelago = addIslands(scene, shape, collider);
  let instances = 0;
  for (const batch of buckets.values()) {
    const mesh = new THREE.InstancedMesh(batch.geometry, batch.material, batch.matrices.length);
    batch.matrices.forEach((matrix, i) => { mesh.setMatrixAt(i, matrix); mesh.setColorAt(i, new THREE.Color(batch.colors[i])); });
    mesh.computeBoundingSphere();
    if (batch.detail) {
      const lod = new THREE.LOD(); lod.position.set(batch.cx ?? 0, 0, batch.cz ?? 0);
      lod.addLevel(mesh, 0); lod.addLevel(new THREE.Group(), 1700, .15); scene.add(lod); detailLODs.push(lod);
    } else { mesh.position.set(batch.cx ?? 0, 0, batch.cz ?? 0); scene.add(mesh); }
    instances += batch.matrices.length;
  }
  function nearby(bounds: THREE.Box3) {
    const result = new Set<THREE.Box3>();
    for (let x = Math.floor(bounds.min.x / 50); x <= Math.floor(bounds.max.x / 50); x++)
      for (let z = Math.floor(bounds.min.z / 50); z <= Math.floor(bounds.max.z / 50); z++)
        for (const box of spatial.get(`${x},${z}`) ?? []) result.add(box);
    for (const boundsDynamic of [...city.life.dynamicBounds,...archipelago.dynamicBounds]) if (boundsDynamic.intersectsBox(bounds)) result.add(boundsDynamic);
    return result;
  }
  function groundHeight(x: number, z: number) { return Math.max(0, terrainHeight(x, z), islandWaterHeight(x,z)); }
  function collides(bounds: THREE.Box3) {
    for (const x of [bounds.min.x, bounds.max.x, (bounds.min.x + bounds.max.x) / 2])
      for (const z of [bounds.min.z, bounds.max.z, (bounds.min.z + bounds.max.z) / 2])
        if (bounds.min.y <= groundHeight(x, z)) return true;
    for (const box of nearby(bounds)) if (box.intersectsBox(bounds)) return true;
    return false;
  }
  function updateNight(night: number) { for (const material of windowMaterials) material.emissiveIntensity = night * .85; city.updateNight(night); }
  return { collides, nearby, groundHeight, updateNight, city, mainlandBounds, archipelago, updateScene(time: number, view: THREE.Vector3, night: number) { city.update(time,view,night); archipelago.update(time,view,night); }, terrainLODs: [...mainTerrainLODs, ...archipelago.terrainLODs], summit: archipelago.summit, detailLODs, spawn: cityConfig.spawn.clone(), stats: { buildingCount: city.buildingCount, instances: instances + city.instances, batches: buckets.size + city.batches, colliders: obstacles.length } };
}
