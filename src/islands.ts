import * as THREE from 'three';

import { islands } from './island-layout.ts';
import { buildIslandScenery, islandRoutes } from './island-scenery.ts';
export { islands } from './island-layout.ts';
export const ISLAND_SEGMENTS = 192;
export type Shape = (kind: 'box' | 'cone' | 'cylinder' | 'crown' | 'wheel', w: number, h: number, d: number, x: number, y: number, z: number, color: number, rotation?: number, solid?: boolean) => void;
const smooth = THREE.MathUtils.smoothstep;
function naturalHeight(index: number, x: number, z: number) {
  const island = islands[index], lx = x-island.x, lz = z-island.z, u=lx/island.radius, v=lz/island.radius;
  const angle=Math.atan2(v,u), r=Math.hypot(u,v)*(1+.065*Math.sin(angle*5)+.035*Math.sin(angle*9));
  const shore=1-smooth(r,.79,1.025);
  if(index===0){
    const ridge=490*Math.exp(-((lx+380)**2/170000+(lz+240)**2/500000))
      +350*Math.exp(-((lx-510)**2/90000+(lz+390)**2/220000));
    let h=-12+shore*(30+ridge+18*Math.sin(lx/115)*Math.sin(lz/170)*(1-smooth(r,.6,.9)));
    // The reservoir has an excavated bed and an earthen shoulder above its water level.
    const lake=Math.hypot((lx-220)/225,(lz+90)/155);
    h=THREE.MathUtils.lerp(h,137,1-smooth(lake,.83,1.22));
    const valley=160+95*Math.sin((lz-100)/240);
    const cut=(1-smooth(Math.abs(lx-valley),25,115))*smooth(lz,105,260)*(1-smooth(lz,900,1100));
    h=THREE.MathUtils.lerp(h,Math.max(4,110-(lz-180)*.17),cut);
    const village=Math.max(Math.abs((lx+100)/225),Math.abs((lz-700)/170));
    h=THREE.MathUtils.lerp(h,18,1-smooth(village,.88,1.25));
    return h;
  }
  if(index===1){
    let h=-12+shore*(19+95*Math.exp(-((lx+350)**2/170000+(lz+420)**2/100000)));
    // Two sandy bays separated by a headland; offshore reefs remain separate islands.
    h-=21*Math.exp(-((lx+340)**2/90000+(lz-950)**2/25000));
    h-=18*Math.exp(-((lx-980)**2/18000+(lz-350)**2/70000));
    for(const [cx,cz,rad] of [[1060,650,100],[-1000,-500,90],[920,-680,85]])
      h=Math.max(h,-12+22*(1-smooth(Math.hypot(lx-cx,lz-cz)/rad,.35,1)));
    // Settlement terraces preserve slopes on the protected northern hills.
    for(const [cx,cz,rx,rz] of [[230,130,220,170],[-400,230,250,210]]){
      const q=Math.max(Math.abs((lx-cx)/rx),Math.abs((lz-cz)/rz));h=THREE.MathUtils.lerp(h,7,1-smooth(q,1,1.2));
    }
    return h;
  }
  const coast=(Math.abs(lx/1050)**6+Math.abs(lz/920)**6)**(1/6);
  let h=-12+20*(1-smooth(coast,.91,1.04));
  // A water-filled repair dock cut into the east quay, with a clear sea entrance.
  const dock=Math.max(Math.abs((lx-970)/310),Math.abs((lz-520)/105));
  h=THREE.MathUtils.lerp(h,-8,1-smooth(dock,.92,1.03));
  return h;
}
// Grade a narrow road bed into the landscape; bridge spans leave the canyon intact.
export function islandRawHeight(index:number,x:number,z:number){
  let h=naturalHeight(index,x,z);const island=islands[index],lx=x-island.x,lz=z-island.z;
  let nearest=Infinity,target=h,weight=0;
  for(const route of islandRoutes){if(route.island!==index)continue;
    for(let i=0;i<route.points.length-1;i++){
      if(route.bridgeSegments?.includes(i))continue;
      const [ax,az]=route.points[i],[bx,bz]=route.points[i+1],dx=bx-ax,dz=bz-az;
      const t=THREE.MathUtils.clamp(((lx-ax)*dx+(lz-az)*dz)/(dx*dx+dz*dz),0,1),distance=Math.hypot(lx-ax-t*dx,lz-az-t*dz);
      const blend=1-smooth(distance,route.width/2+22,route.width/2+(index===0?85:45));
      if(blend>0&&distance<nearest){nearest=distance;weight=blend;
        const a=route.elevations?.[i]??Math.max(3,naturalHeight(index,island.x+ax,island.z+az));
        const b=route.elevations?.[i+1]??Math.max(3,naturalHeight(index,island.x+bx,island.z+bz));
        target=THREE.MathUtils.lerp(a,b,t);
      }
    }
  }
  h=THREE.MathUtils.lerp(h,target,weight);
  if(index===0){const station=Math.hypot(lx+390,lz+255);h=THREE.MathUtils.lerp(h,445,1-smooth(station,35,65));}
  return h;
}
export function islandWaterHeight(x:number,z:number){
  const lx=x-islands[0].x,lz=z-islands[0].z;
  return Math.hypot((lx-220)/210,(lz+90)/140)<1?145:0;
}
// Bake the finest terrain once. Physics queries then read four samples, independent of scenery density.
const heightGrids=new Map<number,Float64Array>();
export function archipelagoHeight(x:number,z:number){
  for(let index=0;index<islands.length;index++){
    const island=islands[index],size=island.radius*2.3,half=size/2,cell=size/ISLAND_SEGMENTS;
    if(Math.abs(x-island.x)>=half||Math.abs(z-island.z)>=half)continue;
    let grid=heightGrids.get(index);
    if(!grid){grid=new Float64Array((ISLAND_SEGMENTS+1)**2);for(let iz=0;iz<=ISLAND_SEGMENTS;iz++)for(let ix=0;ix<=ISLAND_SEGMENTS;ix++)grid[iz*(ISLAND_SEGMENTS+1)+ix]=islandRawHeight(index,island.x-half+ix*cell,island.z-half+iz*cell);heightGrids.set(index,grid);}
    const gx=(x-island.x+half)/cell,gz=(z-island.z+half)/cell,ix=Math.floor(gx),iz=Math.floor(gz),u=gx-ix,v=gz-iz,stride=ISLAND_SEGMENTS+1,n=iz*stride+ix;
    const a=grid[n],b=grid[n+1],c=grid[n+stride],d=grid[n+stride+1];
    return u+v<=1?a+(b-a)*u+(c-a)*v:d+(c-d)*(1-u)+(b-d)*(1-v);
  }return -10;
}

export function terrainMesh(height: (x: number, z: number) => number, cx: number, cz: number, size: number, segments: number, biome?: number) {
  const geometry = new THREE.BufferGeometry(), positions = [], normals = [], colors = [], indices = [];
  const normal = new THREE.Vector3(), color = new THREE.Color();
  for (let iz = 0; iz <= segments; iz++) for (let ix = 0; ix <= segments; ix++) {
    const x = cx + (ix / segments - .5) * size, z = cz + (iz / segments - .5) * size, y = height(x, z);
    positions.push(x - cx, y, z - cz);
    normal.set(height(x - 1, z) - height(x + 1, z), 2, height(x, z - 1) - height(x, z + 1)).normalize();
    normals.push(normal.x, normal.y, normal.z);
    color.set(y < 2.7 ? 0xe4ce96 : 0x74995b);
    if (y >= 2.7) color.lerp(new THREE.Color(0x8e9690), smooth(y, 35, 220));
    if (y > 270) color.lerp(new THREE.Color(0xe5eceb), smooth(y, 270, 350));
    if(biome===1 && y<9 && z>islands[1].z+675)color.set(0xe4ce96);
    if(biome===2 && y>2.7)color.set(0x8f9988);
    color.multiplyScalar(.98 + .02 * Math.sin(x * .03) * Math.sin(z * .04)); colors.push(color.r, color.g, color.b);
  }
  for (let z = 0; z < segments; z++) for (let x = 0; x < segments; x++) {
    const a = z * (segments + 1) + x, b = a + 1, c = a + segments + 1, d = c + 1;
    indices.push(a, c, b, b, c, d);
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3)); geometry.setIndex(indices);
  return new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true }));
}

export function addIslands(scene: THREE.Scene, shape: Shape, collider: (bounds: THREE.Box3)=>void) {
  const terrainLODs: THREE.LOD[]=[];
  // Independent tiles keep close-range mountain detail from submitting a whole island.
  islands.forEach((island,index)=>{
    const size=island.radius*2.3, tile=size/4;
    for(let iz=0;iz<4;iz++) for(let ix=0;ix<4;ix++){
      const x=island.x-size/2+(ix+.5)*tile,z=island.z-size/2+(iz+.5)*tile;
      const lod=new THREE.LOD();lod.position.set(x,0,z);
      for(const [segments,distance] of [[48,0],[16,1400],[8,3200]])
        lod.addLevel(terrainMesh((px,pz)=>islandRawHeight(index,px,pz),x,z,tile,segments,index),distance,.12);
      scene.add(lod);terrainLODs.push(lod);
    }
  });
  const scenery=buildIslandScenery(scene,shape,archipelagoHeight,collider);
  const mx=islands[0].x-390,mz=islands[0].z-255,my=archipelagoHeight(mx,mz);
  return {terrainLODs,summit:new THREE.Vector3(mx,my+20,mz),...scenery};
}
