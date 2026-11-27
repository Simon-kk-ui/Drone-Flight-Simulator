import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createWorld, terrainHeight } from '../src/world.ts';
import { islands, archipelagoHeight } from '../src/islands.ts';
import { sampleWind, createOcean } from '../src/environment.ts';
import { photoCandidate, pointsOfInterest } from '../src/explorer.ts';
import { cityConfig, cityRiverX } from '../src/city.ts';
import { urbanDistricts, urbanRoads } from '../src/urban-districts.ts';
import { islandRoutes } from '../src/island-scenery.ts';

const scene = new THREE.Scene();
const world = createWorld(scene);
const at = (x, y, z) => new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(x, y, z), new THREE.Vector3(2.3, .8, 2.3));
assert.equal(world.collides(at(...world.spawn.toArray())), false, 'spawn must be unobstructed');
assert.equal(world.collides(at(world.spawn.x, 4, world.spawn.z)), true, 'ground and helipad must collide');
assert.equal(world.collides(at(800, 0, 800)), true, 'ocean surface must collide');
assert.equal(world.collides(at(-457, 20, 63)), true, 'brick buildings must collide');
assert(terrainHeight(-340, -520) > 75, 'coastal hills must retain elevation');
assert.equal(world.collides(at(-340, 40, -520)), true, 'mountain slopes must collide');
assert.equal(world.collides(at(cityRiverX(-160), 8, -160)), false, 'bridge opening must permit flight');
assert.equal(world.collides(at(cityRiverX(-160), 27, -160)), true, 'bridge deck must collide');
for (let z = -450; z <= 450; z += 15) assert.equal(world.collides(at(cityRiverX(z), 8, z)), false, 'central river route must stay navigable');
assert.equal(world.collides(at(-174, 100, -182)), true, 'stepped landmark tower must collide');
assert.equal(world.collides(at(70, 12, 122)), true, 'cultural pavilion must collide');
assert.equal(world.collides(at(70, 22, 122)), true, 'pavilion dome must block flight through the roof');
assert.equal(world.collides(at(120, 8, 122)), false, 'waterfront corridor must stay open');
assert.equal(world.collides(at(-130, 15, 82)), false, 'street flight corridor must stay open');
assert(world.stats.buildingCount >= 300);
assert(world.stats.batches < 1100, 'expanded city and islands must remain spatially batched');
assert(world.stats.instances / world.stats.batches > 18, 'instancing must amortize repeated details');
assert.equal(world.terrainLODs.length, 60, 'mainland needs twelve independently culled terrain tiles plus forty-eight island tiles');
assert(world.mainlandBounds.maxX - world.mainlandBounds.minX >= 2800);
assert.equal(world.city.districts.length, 8);
assert(world.city.life.anchors.length > 600, 'street and entrance lighting must cover the city');
assert.equal(world.city.life.localLights.length, 4, 'real point-light count must stay bounded');
for (const district of urbanDistricts) assert(terrainHeight(district.x, district.z) >= 3, `${district.name} must be on land`);
for (const road of urbanRoads) for (let n = -road.length/2+8; n < road.length/2; n += 16) {
  const x = road.x+(road.alongX?n:0), z = road.z+(road.alongX?0:n);
  assert.equal(world.collides(at(x,9,z)), false, `road corridor must not intersect buildings at ${x},${z}`);
}
const originalTraffic = world.city.life.dynamicBounds.map(bounds => bounds.getCenter(new THREE.Vector3()));
world.updateScene(17, world.spawn, 1);
assert(world.city.life.dynamicBounds.some((bounds,i) => bounds.getCenter(new THREE.Vector3()).distanceTo(originalTraffic[i])>20), 'traffic must advance');
for (const bounds of world.city.life.dynamicBounds) {
  assert(world.nearby(bounds).has(bounds), 'moving collider must be discoverable at its current location');
  assert(world.collides(bounds), 'moving vehicles must collide');
}
world.updateScene(18, world.spawn, 0);
assert(world.city.life.localLights.every(light => light.intensity===0), 'local lights must turn off in daytime');
const servicePositions=world.archipelago.dynamicBounds.map(bounds=>bounds.getCenter(new THREE.Vector3()));
world.updateScene(40, new THREE.Vector3(islands[2].x+817,80,islands[2].z-620),1);
assert(world.archipelago.dynamicBounds.some((bounds,i)=>bounds.getCenter(new THREE.Vector3()).distanceTo(servicePositions[i])>20),'port service trucks must move');
for(const bounds of world.archipelago.dynamicBounds){assert(world.nearby(bounds).has(bounds),'port truck collider must follow current position');assert(world.collides(bounds));}
const islandLights=scene.children.filter(object=>object.isPointLight&&!world.city.life.localLights.includes(object));
assert(islandLights.some(light=>light.intensity>0),'nearby island fixtures must illuminate at night');
world.updateScene(41,world.spawn,0);assert(islandLights.every(light=>light.intensity===0),'island lights must turn off during the day');
assert(world.detailLODs.length > 0);
assert(world.city.lods.length >= 9);
// Buildings must stand on the new flat city plateau, not penetrate foothills.
for (const [x, z] of [[-457,63],[-370,-270],[-174,-182],[384,-265],[70,122]]) assert(Math.abs(terrainHeight(x,z)-4)<.01);
for (const island of islands) {
  assert(archipelagoHeight(island.x, island.z) > 4, `${island.name} must be above water`);
  assert(world.collides(at(island.x, 1, island.z)), `${island.name} must block flight below its surface`);
  assert.equal(world.collides(at(island.x, 900, island.z)), false, `${island.name} airspace must be clear`);
}
assert(terrainHeight(world.summit.x, world.summit.z) > 350, 'alpine island must have a high summit');
assert.equal(world.collides(at(islands[2].x+890, 78, islands[2].z-620)), true, 'industrial crane must collide');
assert.equal(world.collides(at(islands[1].x+230, 20, islands[1].z+65)), true, 'resort hotel must collide');
// Expansion regression: mainland buildings stay fixed, island routes remain flyable and water collides.
assert.equal(world.stats.buildingCount,306,'main city building layout must remain unchanged');
assert(islands.every(island=>island.radius>=1000),'secondary islands must be at least two kilometres across');
assert(world.archipelago.buildings>=120,'islands need settlements and service buildings');
assert(world.archipelago.anchors.length>=300,'night lighting must cover settlements and working areas');
assert.equal(scene.children.filter(object=>object.isPointLight).length,6,'mainland four plus island two lights must stay bounded');
const alpine=islands[0],resort=islands[1],industry=islands[2];
assert.equal(world.collides(at(alpine.x+220,143,alpine.z-90)),true,'reservoir surface must prevent underwater flight');
assert.equal(world.collides(at(alpine.x+220,160,alpine.z-90)),false,'reservoir airspace must remain clear');
assert.equal(world.collides(at(alpine.x+215,90,alpine.z+410)),false,'viaduct must allow canyon flight underneath');
assert.equal(world.collides(at(alpine.x+215,104,alpine.z+410)),true,'viaduct deck must collide');
assert(archipelagoHeight(industry.x+920,industry.z+520)<0,'repair basin must be open water');
assert.equal(world.collides(at(industry.x+890,40,industry.z-620)),false,'crane centre must remain flyable between the legs');
assert.equal(world.collides(at(industry.x+860,40,industry.z-620)),true,'crane legs must collide');
assert(archipelagoHeight(resort.x+1060,resort.z+650)>0,'offshore islet must rise above the sea');
for(const route of islandRoutes)for(let i=0;i<route.points.length-1;i++){
  const a=route.points[i],b=route.points[i+1],steps=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/16),island=islands[route.island];
  for(let s=0;s<=steps;s++){
    const t=s/steps,x=island.x+a[0]+(b[0]-a[0])*t,z=island.z+a[1]+(b[1]-a[1])*t;
    const road=route.elevations?route.elevations[i]+(route.elevations[i+1]-route.elevations[i])*t:Math.max(3,world.groundHeight(x,z));
    assert.equal(world.collides(at(x,road+8,z)),false,`${route.name} flight corridor blocked at ${Math.round(x-island.x)},${Math.round(z-island.z)}`);
  }
}
const camera = new THREE.PerspectiveCamera();
scene.updateMatrixWorld(true);
for (const lod of world.terrainLODs) {
  camera.position.copy(lod.position).add(new THREE.Vector3(0, 30, 0)); camera.updateMatrixWorld(); lod.update(camera); assert.equal(lod.getCurrentLevel(), 0);
  camera.position.copy(lod.position).add(new THREE.Vector3(7000, 0, 0)); camera.updateMatrixWorld(); lod.update(camera); assert.equal(lod.getCurrentLevel(), 2);
  assert(lod.levels[2].object.geometry.getAttribute('position').count < lod.levels[0].object.geometry.getAttribute('position').count / 8);
}
world.updateNight(1);
assert([...new Set(scene.children.flatMap(obj => obj.isLOD ? obj.levels.flatMap(level => level.object.material ? [level.object.material] : []) : obj.material ? [obj.material] : []))].some(material => material.emissiveMap && material.emissiveIntensity > .8));
const cityFacades = new Set();
for (const lod of world.city.lods) lod.levels[0].object.traverse(object => { if (object.material?.emissiveMap) cityFacades.add(object.material); });
assert.equal(cityFacades.size, 4, 'all four city facade families must support night windows');
for (const material of cityFacades) assert(material.emissiveIntensity > 1);
world.updateNight(0);
for (const material of cityFacades) assert.equal(material.emissiveIntensity, 0);
for (const lod of world.city.lods) {
  const nearCount = lod.levels[0].object.children.length, farCount = lod.levels[2].object.children.length;
  assert(farCount <= nearCount, 'far city LOD must remove details');
  camera.position.copy(lod.position).add(new THREE.Vector3(0, 30, 0)); camera.updateMatrixWorld(); lod.update(camera); assert.equal(lod.getCurrentLevel(), 0);
  camera.position.copy(lod.position).add(new THREE.Vector3(2500, 0, 0)); camera.updateMatrixWorld(); lod.update(camera); assert.equal(lod.getCurrentLevel(), 2);
}
assert.equal(world.collides(at(-174, 100, -182)), true, 'city LOD changes must not disable collisions');
const mainWind = sampleWind(world.spawn, 8), mountainWind = sampleWind(new THREE.Vector3(islands[0].x, 200, islands[0].z), 8);
assert(mountainWind.length() > mainWind.length() * 2);
assert.deepEqual(sampleWind(world.spawn, 8), mainWind);
for (let t = 0; t < 100; t++) assert(sampleWind(new THREE.Vector3(islands[0].x, 200, islands[0].z), t).length() < 4);
const ocean = createOcean(scene), horizon = new THREE.Color(0x123456);
ocean.update(new THREE.Vector3(1e6, 100, -1e6), 12, 1, horizon);
assert.equal(ocean.mesh.position.x, 1e6); assert.equal(ocean.mesh.position.z, -1e6);
assert.equal(ocean.mesh.material.uniforms.time.value, 12);
const pois = pointsOfInterest(world.summit), candidate = pois[0];
assert.equal(pois.length,21);
const photoPosition = candidate.position.clone().add(new THREE.Vector3(0, 20, 100));
const direction = candidate.position.clone().sub(photoPosition).normalize();
assert.equal(photoCandidate(photoPosition, direction, pois, new Set())?.id, candidate.id);
assert.equal(photoCandidate(photoPosition, direction.clone().negate(), pois, new Set()), undefined);
assert.equal(photoCandidate(photoPosition, direction, pois, new Set([candidate.id])), undefined);
// Compare the broad-phase grid with an exhaustive scan for many positions.
const all = [...world.nearby(new THREE.Box3(new THREE.Vector3(-5000, -100, -5000), new THREE.Vector3(5000, 1000, 5000)))];
for (let i = 0; i < 1200; i++) {
  const x = (i * 127 % 10000) - 5000, z = (i * 233 % 10000) - 5000, y = 5 + i % 450;
  const bounds = at(x, y, z);
  const expected = all.some(box => box.intersectsBox(bounds));
  const actual = [...world.nearby(bounds)].some(box => box.intersectsBox(bounds));
  assert.equal(actual, expected, `spatial lookup at ${x},${y},${z}`);
}
console.log('World checks passed:', world.stats, 'Island buildings:',world.archipelago.buildings,'lights:',world.archipelago.anchors.length);
