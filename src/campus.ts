/// <reference types="vite/client" />
import { treeLevels, prepareTrees, groupCanopies } from './treeLevels';
import { splitExpressPaint } from './expressPaint';
import { fitExpressGround } from './fitExpressGround';
import { campusLighting } from './night';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshBVH } from 'three-mesh-bvh';

type Entry = { box:T.Box3; mesh:T.Mesh; inverse:T.Matrix4 };
const cell = (n:number)=>Math.floor(n/32);

export async function loadCampus(scene:T.Scene, progress:(s:string)=>void){
  const start=performance.now();
  const loader=new GLTFLoader()
  async function onlineCampus(){
    const list:string[]=await fetch('/campus.json',{cache:'no-cache'}).then(r=>r.json())
    let loaded=0,next=0
    const parts:ArrayBuffer[]=[]
    await Promise.all(Array.from({length:4},async()=>{
      while(next<list.length){
        const i=next++
        const response=await fetch(list[i])
        if(!response.ok)throw Error('Missing campus part '+i)
        parts[i]=await response.arrayBuffer()
        loaded+=parts[i].byteLength
        progress('校园加载中 '+Math.floor(100*loaded/198516080)+'%')
      }
    }))
    return loader.parseAsync(await new Blob(parts).arrayBuffer(),'/models/')
  }
  const {scene:root}=import.meta.env.MODE==='online'?await onlineCampus():await new GLTFLoader().loadAsync(import.meta.env.BASE_URL+'models/nuaa_campus_v016_front2.glb',
    e=>progress('校园加载中 '+Math.floor(100*e.loaded/(e.total||198516080))+'%'));
  fitExpressGround(root);
  root.updateMatrixWorld(true);
  // Separate coincident top faces before building acceleration structures.
  root.traverse(o=>{
    if(!(o instanceof T.Mesh))return
    const label=o.parent===root?o.name:o.parent!.name
    const mat=o.material as T.MeshStandardMaterial
    if(/^ROAD_EXPRESS_[EW]$/.test(label)&&mat.name==='MAT_STRIPE'){
      o.geometry=splitExpressPaint(o.geometry)
    }
    const lift=/^V014[ _]Junction[ _]paint/.test(label) ? .0025 :
      /^V014[ _]Linked/.test(label) ? .001 :
      /^Exhibit11_GrassMargi/.test(label)&&mat.name==='MAT_AIR11SEDGE' ? .002 : 0
    if(lift)o.geometry=o.geometry.clone().translate(0,lift,0)
    if(mat.map&&/GRASS|PITCH|ASPHALT|PAVER|FOOTWAY|TRACK|STRIPE/.test(mat.name))mat.map.anisotropy=8
  })
  const lights=campusLighting(root);
  const grid=new Map<number,Entry[]>(), trees=new Map<T.BufferGeometry,T.Mesh[]>();
  const bounds=new T.Box3(), bvh=new Map<T.BufferGeometry,MeshBVH>();
  function cells(box:T.Box3,fn:(key:number)=>void){
    for(let x=cell(box.min.x);x<=cell(box.max.x);x++)
      for(let z=cell(box.min.z);z<=cell(box.max.z);z++)fn(x*10000+z);
  }
  const map=document.createElement('canvas');map.width=map.height=512;
  const ctx=map.getContext('2d')!;
  ctx.fillStyle='#223b39';ctx.fillRect(0,0,512,512);
  ctx.translate(256,256);ctx.scale(512/1600,512/1600);
  // These two thin panes otherwise force a second opaque pass for the entire campus.
  const panes=new Map<T.MeshPhysicalMaterial,T.MeshPhysicalMaterial>()
  let meshes=0;
  root.traverse(m=>{
    if(!(m instanceof T.Mesh))return;
    meshes++;
    const g=m.geometry as T.BufferGeometry;
    if(!g.boundingBox)g.computeBoundingBox();
    const box=g.boundingBox!.clone().applyMatrix4(m.matrixWorld);
    const pane=m.material
    if(pane instanceof T.MeshPhysicalMaterial && pane.name==='MAT_CLEAR8' && pane.transmission>0){
      if(!panes.has(pane)){
        const thin=pane.clone()
        thin.transmission=0
        thin.transparent=true
        thin.opacity=.22
        thin.depthWrite=false
        thin.forceSinglePass=true
        panes.set(pane,thin)
      }
      m.material=panes.get(pane)!
    }
    bounds.union(box);
    const name=m.parent===root?m.name:m.parent!.name;
    const plant=/^(V013_|TREE[56]_)/.test(name)||/^LIB8_PLANT/.test(m.material.name)&&!m.children.length;
    if(plant){
      if(!trees.has(g))trees.set(g,[]);
      trees.get(g)!.push(m);
    }else{
      m.receiveShadow=true;m.castShadow=box.max.y>1;
      if(/^(WATER_|BLD_|TRACK_)/.test(name)){
        ctx.fillStyle=name.startsWith('WATER')?'#438298':name.startsWith('TRACK')?'#bb8259':'#81958c';
        if(!name.includes('EDGE'))ctx.fillRect(box.min.x,box.min.z,box.max.x-box.min.x,box.max.z-box.min.z);
      }
    }
    const entry={box,mesh:m,inverse:m.matrixWorld.clone().invert()};
    cells(box,k=>{if(!grid.has(k))grid.set(k,[]);grid.get(k)!.push(entry)});
  });
  await prepareTrees()
  groupCanopies(trees)
  const batches=[] as {min:number,max:number,batch:T.InstancedMesh, bounds:T.Box3[], matrices:T.Matrix4[],ids:Int32Array}[]
  for(const [geometry,items] of trees){
    const groups=new Map<T.Material,T.Mesh[]>()
    for(const m of items){
      const mat=m.material as T.Material
      if(!groups.has(mat))groups.set(mat,[])
      groups.get(mat)!.push(m)
    }
    for(const [material,group] of groups){
      const matrices=group.map(m=>m.matrixWorld)
      const bounds=matrices.map(m=>geometry.boundingBox!.clone().applyMatrix4(m).expandByScalar(.6))
      let min=0
      for(const {geo,mat,end} of treeLevels(geometry,material)){
        const batch=new T.InstancedMesh(geo,mat,group.length)
        batch.frustumCulled=false
        batch.name='V016 '+material.name+' from '+min
        batch.instanceMatrix.setUsage(T.DynamicDrawUsage)
        batches.push({min:min*min,max:end*end,batch,bounds,matrices,ids:new Int32Array(group.length).fill(-1)})
        min=end
        scene.add(batch)
      }
      for(const m of group)m.removeFromParent()
    }
  }
  // Batch opaque primitives by compatible vertex layout. Keep original nodes for queries and collision.
  const groups=new Map<string,T.Mesh[]>();
  root.traverse(m=>{
    if(!(m instanceof T.Mesh)||m.material.transparent||!m.geometry.index||m.matrixWorld.determinant()<0)return;
    const key=m.material.uuid+Object.keys(m.geometry.attributes).sort().join();
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key)!.push(m);
  });
  for(const group of groups.values()){
    if(group.length<4)continue;
    const vertices=group.reduce((n,m)=>n+m.geometry.attributes.position.count,0);
    const indices=group.reduce((n,m)=>n+m.geometry.index!.count,0);
    const batch=new T.BatchedMesh(group.length,vertices,indices,group[0].material as T.Material);
    batch.sortObjects=false
    batch.name='Campus '+(group[0].material as T.Material).name;
    for(const m of group){
      const id=batch.addInstance(batch.addGeometry(m.geometry));
      batch.setMatrixAt(id,m.matrixWorld);
      m.layers.disable(0);
      if(!m.children.length)m.removeFromParent()
    }
    batch.castShadow=group.some(m=>m.castShadow);batch.receiveShadow=true;
    scene.add(batch);
  }
  // Campus transforms are immutable. Collision queries keep original world matrices.
  root.traverse(o=>{o.matrixAutoUpdate=false;o.matrixWorldAutoUpdate=false})
  scene.add(root);
  const frustum=new T.Frustum(),vp=new T.Matrix4();
  function update(camera:T.Camera){
    camera.updateMatrixWorld()
    frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    const origin=new T.Vector3(),eye=new T.Vector3().setFromMatrixPosition(camera.matrixWorld)
    for(const {min,max,batch,bounds,matrices,ids} of batches){
      let count=0,changed=false
      for(let i=0;i<bounds.length;i++){
        const d=origin.setFromMatrixPosition(matrices[i]).distanceToSquared(eye)
        if(d<min||d>=max)continue
        if(!frustum.intersectsBox(bounds[i]))continue
        const j=count++
        if(ids[j]!==i){batch.setMatrixAt(j,matrices[i]);ids[j]=i;changed=true}
      }
      batch.count=count;batch.visible=count>0
      if(changed)batch.instanceMatrix.needsUpdate=true
    }
  }
  function candidates(box:T.Box3){
    const set=new Set<Entry>();
    cells(box,k=>{for(const e of grid.get(k)??[])if(e.box.intersectsBox(box))set.add(e)});
    return set;
  }
  function tree(m:T.Mesh){
    if(!bvh.has(m.geometry))bvh.set(m.geometry,new MeshBVH(m.geometry,{indirect:true}));
    return bvh.get(m.geometry)!;
  }
  function collides(box:T.Box3){
    if(box.min.y<0||box.max.y>400||box.min.x<bounds.min.x-10||box.max.x>bounds.max.x+10||
       box.min.z<bounds.min.z-10||box.max.z>bounds.max.z+10)return true;
    for(const e of candidates(box))if(tree(e.mesh).intersectsBox(box,e.inverse))return true;
    return false;
  }
  function obstruction(ray:T.Ray,distance:number){
    const box=new T.Box3().setFromPoints([ray.origin,ray.at(distance,new T.Vector3())]);
    for(const e of candidates(box)){
      const hit=tree(e.mesh).raycastFirst(ray.clone().applyMatrix4(e.inverse),T.DoubleSide);
      if(hit)distance=Math.min(distance,hit.point.applyMatrix4(e.mesh.matrixWorld).distanceTo(ray.origin));
    }
    return distance;
  }
  const spawn=new T.Vector3(143,4,153);
  const floor=(x:number,z:number)=>400-obstruction(new T.Ray(new T.Vector3(x,400,z),new T.Vector3(0,-1,0)),400);
  spawn.y=floor(spawn.x,spawn.z)+2;
  if(collides(new T.Box3().setFromCenterAndSize(spawn,new T.Vector3(2.3,.8,2.3))))throw Error('出生点被占用');
  return {lights,spawn,collides,obstruction,update,map,floor,bounds,meshes,batches:batches.length,loadMs:performance.now()-start};
}
