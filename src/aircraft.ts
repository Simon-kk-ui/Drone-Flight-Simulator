import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

export async function loadKestrel(){
 const gltf=await new GLTFLoader().loadAsync(import.meta.env.BASE_URL+'models/Kestrel_S4.glb');
 const drone=gltf.scene;
 function part(name:string){
  const o=drone.getObjectByName(name);
  if(!o)throw Error('Missing aircraft node '+name);
  return o;
 }
 const pan=part('GimbalYaw'),roll=part('GimbalRoll'),cam=part('CameraPitch'),lens=part('OpticalCenter');
 const diskGeo=new T.RingGeometry(.009,.111,56);
 diskGeo.rotateX(-Math.PI/2);
 const blur=new T.MeshBasicMaterial({color:0x384452,side:T.DoubleSide,transparent:true,depthWrite:false});
 const bladeMaterials=new Set<T.Material>();
 const rotors=['FL','FR','RL','RR'].map((id,i)=>{
   const shaft=part('Rotor_'+id);
   shaft.traverse(o=>{
     if(o instanceof T.Mesh && ['Carbon','Safety amber'].includes(o.material.name)){
       o.material=o.material.clone();o.material.transparent=true;bladeMaterials.add(o.material);
     }
   });
   shaft.add(new T.Mesh(diskGeo,blur));
   return {shaft,dir:[-1,1,1,-1][i],rpm:0};
 });
 const damp=T.MathUtils.damp,clamp=T.MathUtils.clamp;
 let bank=0,nose=0,tilt=0,lastYaw=-.35,spool=0;
 const previous=new T.Vector3(),acc=new T.Vector3();
 function update(dt:number,yaw:number,pitch:number,v:T.Vector3,f:T.Vector3,r:T.Vector3,power:number,air:boolean){
   const turn=clamp((yaw-lastYaw)/Math.max(dt,.001),-2,2);lastYaw=yaw;
   acc.subVectors(v,previous).divideScalar(Math.max(.001,dt));previous.copy(v);
   const demand=(axis:T.Vector3)=>clamp(v.dot(axis)*.009+acc.dot(axis)*.004,-.36,.36);
   nose=damp(nose,air?-demand(f):0,8,dt);
   bank=damp(bank,air?clamp(-demand(r)+turn*.065,-.38,.38):0,8,dt);
   drone.rotation.set(nose,yaw,bank,'YXZ');
   // Undo body attitude before applying the stabilised lens tilt.
   pan.rotation.y=0;roll.quaternion.copy(drone.quaternion).invert().multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),yaw));
   tilt=damp(tilt,pitch,14,dt);cam.rotation.x=tilt;
   spool=damp(spool,power,air?6:3.6,dt);
   if(!power&&spool<.006)spool=0;
   const mix=T.MathUtils.smoothstep(spool,.07,.42);
   blur.opacity=mix*.145;
   for(const m of bladeMaterials){m.opacity=1-.955*mix;m.depthWrite=mix<.4}
   rotors.forEach(({shaft,dir},i)=>{
     const load=air?1+turn*.026*dir+(i<2?1:-1)*nose*.12+(i%2?1:-1)*bank*.13:1;
     const rpm=spool*9200*load;rotors[i].rpm=rpm;
     shaft.rotation.y=(shaft.rotation.y+dir*dt*rpm*Math.PI/30)%(2*Math.PI);
   });
   return spool;
 }
 return {drone,lens,rotors,update};
}
