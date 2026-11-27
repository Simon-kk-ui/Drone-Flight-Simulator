import * as THREE from 'three';
import { islands } from './island-layout.ts';
import type { Shape } from './islands.ts';

type Route = { island: number; name: string; points: [number, number][]; width: number; elevations?: number[]; bridgeSegments?: number[] };
export const islandRoutes: Route[] = [
  { island: 0, name: '沿溪公路', width: 10, elevations:[18,18,18,18,39,70,90], points: [[-680,850],[-400,830],[-100,830],[130,780],[270,620],[290,430],[220,290]] },
  { island: 0, name: '云顶盘山路', width: 8, elevations:[18,18,55,100,150,200,245,285,320,365,405,445], points: [[-100,830],[-360,830],[-380,620],[-550,450],[-700,240],[-510,80],[-730,-100],[-540,-230],[-690,-400],[-440,-520],[-230,-420],[-440,-280]] },
  { island: 0, name: '水库检修路', width: 8, bridgeSegments:[4,5], elevations:[55,100,140,154,154,154,154,180,215], points: [[-380,620],[-240,410],[-160,170],[-100,60],[30,70],[220,70],[420,70],[530,-90],[650,-280]] },
  { island: 0, name: '跨谷桥联络线', width: 10, elevations:[100,105,105,80,39],bridgeSegments:[1],points:[[-240,410],[80,410],[350,410],[420,460],[270,620]] },
  { island: 1, name: '环岛生活公路', width: 12, points: [[-700,550],[-600,100],[-680,-220],[-480,-620],[-150,-760],[290,-720],[570,-500],[730,-100],[730,180],[630,500],[270,660],[-180,670],[-700,550]] },
  { island: 1, name: '码头与酒店大道', width: 12, points: [[-600,100],[-400,100],[-100,100],[60,130],[230,130],[480,130],[730,180],[860,180]] },
  { island: 1, name: '小镇生活街', width: 8, points: [[-600,350],[-400,350],[-180,350],[-180,100]] },
  { island: 2, name: '港区主干道', width: 22, points: [[-920,-700],[-640,-700],[-180,-700],[320,-700],[700,-700],[850,-700],[850,-400],[850,0],[850,300],[550,300],[100,300],[-640,300],[-640,-700]] },
  { island: 2, name: '货场联络路', width: 16, points: [[-640,0],[-200,0],[180,0],[550,0],[850,0]] },
];

export function buildIslandScenery(scene: THREE.Scene, shape: Shape, ground: (x: number,z: number)=>number, collider: (bounds: THREE.Box3)=>void) {
  let current=0, buildings=0;
  const anchors: {x:number;y:number;z:number;color:number;size:number}[]=[];
  const waterMaterials: THREE.ShaderMaterial[]=[];
  const surfaces: THREE.Mesh[]=[];
  const xy=(x:number,z:number)=>[islands[current].x+x,islands[current].z+z] as const;
  const height=(x:number,z:number)=>ground(...xy(x,z));
  const part=(kind:Parameters<Shape>[0],w:number,h:number,d:number,x:number,y:number,z:number,color:number,solid=false,rotation=0)=>{
    const [wx,wz]=xy(x,z);shape(kind,w,h,d,wx,y,wz,color,rotation,solid);
  };
  const box=(w:number,h:number,d:number,x:number,y:number,z:number,c:number,solid=false,rotation=0)=>part('box',w,h,d,x,y,z,c,solid,rotation);
  const line=(a:THREE.Vector3,b:THREE.Vector3,width:number,color:number)=>{
    // Upright supports and horizontal railings use shared instances; arbitrary slopes use ribbons below.
    const mid=a.clone().add(b).multiplyScalar(.5), len=Math.hypot(b.x-a.x,b.z-a.z);
    box(width,width,len,mid.x,mid.y,mid.z,color,false,Math.atan2(b.x-a.x,b.z-a.z));
  };
  function lamp(x:number,z:number,tall=8,color=current===2?0xb5dbff:0xffd194){
    const y=Math.max(3,height(x,z));part('cylinder',.35,tall,.35,x,y+tall/2,z,0x49575b);
    box(2.8,.35,1.1,x,y+tall,z,0xe5dfc6);
    const [wx,wz]=xy(x,z);anchors.push({x:wx,y:y+tall,z:wz,color,size:tall*1.8});
  }
  function building(x:number,z:number,w:number,d:number,h:number,color:number,roof=false){
    buildings++;const y=height(x,z);
    // The podium prevents foundations visibly hanging above a small terrain slope.
    const bottom=Math.min(y,height(x-w/2,z-d/2),height(x+w/2,z+d/2));
    box(w,h+y-bottom,d,x,(bottom+y+h)/2,z,color,true);
    box(w+.2,h*.62,d+.2,x,y+h*.53,z,0x729da9);
    for(let floor=0;floor<h/4;floor++)box(w+.7,.35,d+.7,x,y+floor*4+1,z,color);
    box(w+1.8,1.2,d+1.8,x,y+h,z,0xb7b4a4);
    if(roof)part('cone',w*1.3,8,d*1.6,x,y+h+4,z,current===0?0x6b6862:0xa86b50,true,Math.PI/4);
    else {box(w*.22,2.5,d*.3,x+w*.22,y+h+1.8,z,0x8a9595,true);box(w*.24,.5,d*.3,x+w*.22,y+h+3.2,z,0x49575b);}
    box(w*.65,1.2,3,x,y+3,z+d/2+1.5,current===1?0xb17d55:0x49575b);
    lamp(x+w/2+4,z+d/2+4,5);
  }
  function tree(x:number,z:number,seed:number){
    const y=height(x,z);if(y<3||y>345)return;
    const h=8+seed%7;
    part('cylinder',.8,h,.8,x,y+h/2,z,0x78614b);
    if(current===0){part(y<85&&seed%3===0?'crown':'cone',h*.8,h*1.7,h*.8,x,y+h,z,y>200?0x456b64:0x386c53);if(seed%4===0)part('cone',h*.7,h*.8,h*.7,x,y+h*1.35,z,0x386c53);}
    else if(current===1 && z>0){for(let j=0;j<3;j++)part('box',h*1.35,.7,2.2,x,y+h,z,0x477b53,false,j*Math.PI/3);}
    else part('crown',h,h,h,x,y+h,z,0x557c50);
  }
  function bench(x:number,z:number){const y=height(x,z);box(3,.3,1,x,y+.8,z,0x9d7755);for(const dx of [-1,1])box(.18,.8,.8,x+dx,y+.4,z,0x49575b);box(3,.7,.2,x,y+1.3,z-.5,0x9d7755);}
  function person(x:number,z:number,seed:number){const y=Math.max(3,height(x,z));part('crown',.35,.4,.35,x,y+1.6,z,0xd5b796);box(.5,.65,.3,x,y+1.05,z,[0xa86b50,0x577f8d,0xb7a46c][seed%3]);for(const dx of [-.15,.15])box(.14,.75,.2,x+dx,y+.37,z,0x49575b);}
  function car(x:number,z:number,truck=false,rotation=0){const y=Math.max(3,height(x,z));box(truck?3:2,truck?2.8:1.1,truck?9:4.4,x,y+(truck?1.7:1),z,truck?0xb7b4a4:0xa86b50,true,rotation);box(1.8,.8,2,x,y+(truck?3.1:1.8),z,0x658690,false,rotation);}
  function parking(x:number,z:number,n:number){const y=height(x,z);box(n*4+6,.2,18,x,y+.12,z,0x576269);for(let i=0;i<n;i++){box(.12,.05,7,x+(i-n/2)*4,y+.25,z,0xd6ceb3);if(i%3!==1)car(x+(i-n/2)*4+2,z);}}
  function boat(x:number,z:number,large=false){
    const w=large?34:6,d=large?165:17;box(w,large?12:2,d,x,large?5:1.8,z,0x49575b,true);
    box(w*.9,1,d*.95,x,large?11.5:3,z,0xd5d9ce);
    box(w*.65,large?18:3,d*.2,x,large?20:4.5,z-d*.3,0xeee1c7,true);
    box(w*.67,large?3:1,d*.2+.2,x,large?24:5,z-d*.3,0x658690);
    if(!large)part('cylinder',.2,17,.2,x,12,z,0xd5d9ce);
  }
  function ribbon(points:THREE.Vector3[],width:number,color:number,water=false){
    const verts:number[]=[],uvs:number[]=[],indices:number[]=[];let distance=0;
    points.forEach((p,i)=>{
      const prev=points[Math.max(0,i-1)],next=points[Math.min(points.length-1,i+1)];
      const dir=next.clone().sub(prev);dir.y=0;dir.normalize();const side=new THREE.Vector3(-dir.z,0,dir.x).multiplyScalar(width/2);
      for(const sign of [-1,1]){const pos=p.clone().addScaledVector(side,sign);verts.push(pos.x,pos.y,pos.z);uvs.push(sign<0?0:1,distance/30);}
      if(i<points.length-1){const a=i*2;indices.push(a,a+2,a+1,a+1,a+2,a+3);distance+=p.distanceTo(next);}
    });
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));geo.setIndex(indices);geo.computeVertexNormals();
    let material:THREE.Material=new THREE.MeshLambertMaterial({color,side:THREE.DoubleSide});
    if(water){const m=new THREE.ShaderMaterial({side:THREE.DoubleSide,uniforms:{time:{value:0},night:{value:0},tint:{value:new THREE.Color(color)}},vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'varying vec2 v;uniform float time;uniform float night;uniform vec3 tint;void main(){float wave=sin(v.y*32.-time*3.+sin(v.x*25.))*sin(v.x*43.+time);gl_FragColor=vec4((tint+wave*.055)*mix(1.,.22,night),1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}'});waterMaterials.push(m);material=m;}
    const mesh=new THREE.Mesh(geo,material);mesh.position.set(islands[current].x,0,islands[current].z);scene.add(mesh);surfaces.push(mesh);return mesh;
  }
  function route(r:Route){
    current=r.island;const points:THREE.Vector3[]=[];
    for(let i=0;i<r.points.length-1;i++){
      const a=r.points[i],b=r.points[i+1],len=Math.hypot(b[0]-a[0],b[1]-a[1]),steps=Math.ceil(len/12);
      for(let s=0;s<steps;s++){
        const t=s/steps,x=THREE.MathUtils.lerp(a[0],b[0],t),z=THREE.MathUtils.lerp(a[1],b[1],t);
        // Flat ports and towns, terrain-following mountain roads. Half-width samples keep edges above ground.
        const y=r.elevations?THREE.MathUtils.lerp(r.elevations[i],r.elevations[i+1],t)+.35:Math.max(height(x,z),height(x-r.width/2,z),height(x+r.width/2,z),height(x,z-r.width/2),height(x,z+r.width/2),3)+.3;
        points.push(new THREE.Vector3(x,y,z));
      }
    }
    const end=r.points.at(-1)!;points.push(new THREE.Vector3(end[0],(r.elevations?r.elevations.at(-1)!:Math.max(3,height(...end)))+.35,end[1]));
    ribbon(points,r.width,0x576269);
    for(let i=0;i<points.length-1;i++){
      const a=points[i],b=points[i+1],origin=islands[current];
      collider(new THREE.Box3(new THREE.Vector3(origin.x+Math.min(a.x,b.x)-r.width/2,Math.min(a.y,b.y)-.35,origin.z+Math.min(a.z,b.z)-r.width/2),new THREE.Vector3(origin.x+Math.max(a.x,b.x)+r.width/2,Math.max(a.y,b.y)+.1,origin.z+Math.max(a.z,b.z)+r.width/2)));
    }
    points.forEach((p,i)=>{if(i%3===0)box(.18,.05,3,p.x,p.y+.06,p.z,0xd6ceb3,false,Math.atan2((points[Math.min(i+1,points.length-1)].x-p.x),(points[Math.min(i+1,points.length-1)].z-p.z)));if(i%11===0&&current!==0)lamp(p.x+r.width*.7,p.z,9);if(current===0&&i%3===0){part('cylinder',.15,1.5,.15,p.x+r.width*.6,p.y+.7,p.z,0xb7b4a4);box(.15,.18,10,p.x+r.width*.6,p.y+1.2,p.z,0xb7b4a4);}});
  }
  islandRoutes.forEach(route);

  current=0;
  // Alpine: inhabited valley, reservoir, canyon and a darker, sparsely populated summit.
  for(let i=0;i<28;i++){const x=-265+(i%7)*51,z=605+Math.floor(i/7)*48;building(x,z,24,20,9+i%3*3,0xb7b4a4,true);}
  parking(-120,785,13);for(let i=0;i<12;i++)bench(-280+i*29,800);
  for(let i=0;i<20;i++)person(-265+i*15,780+i%3*6,i);
  const mx=-390,mz=-255,my=height(mx,mz);
  part('cylinder',36,5,36,mx,my+2.5,mz,0xb7b4a4,true);part('crown',22,20,22,mx,my+15,mz,0xeee1c7,true);
  part('cylinder',1.6,42,1.6,mx+28,my+21,mz,0x8a9595,true);box(2,2,2,mx+28,my+43,mz,0xe5dfc6);lamp(mx-23,mz,6);
  box(4,1,49,-420,446,-267,0xb7b4a4,true,2.13);
  // Flat water surface over the excavated reservoir; dam includes a spillway opening.
  const lakeGeo=new THREE.CircleGeometry(1,64);lakeGeo.rotateX(-Math.PI/2);lakeGeo.scale(210,1,140);
  const lakeMaterial=new THREE.MeshLambertMaterial({color:0x377e83});const lakeMesh=new THREE.Mesh(lakeGeo,lakeMaterial);lakeMesh.position.set(islands[0].x+220,145,islands[0].z-90);scene.add(lakeMesh);
  for(const [x,w] of [[95,150],[340,140]])box(w,55,22,x,122.5,70,0xb7b4a4,true);
  box(390,3,27,220,151,70,0x8a9595,true);for(let i=0;i<14;i++){box(.3,1.8,3,35+i*28,153,81,0xb7b4a4);if(i%3===0)lamp(35+i*28,84,5);}
  ribbon([new THREE.Vector3(220,145,45),new THREE.Vector3(220,145,82),new THREE.Vector3(220,121,130),new THREE.Vector3(220,112,180)],27,0x82bfca,true);
  const stream:THREE.Vector3[]=[];for(let z=190;z<1030;z+=10){const x=160+95*Math.sin((z-100)/240);stream.push(new THREE.Vector3(x,Math.max(1,height(x,z))+.35,z));}ribbon(stream,12,0x4d9aa2,true);
  // Cross-valley viaduct, supported at the sides so its middle remains flyable.
  box(270,4,15,215,103,410,0xb7b4a4,true);for(const x of [95,335]){const y=height(x,410);box(8,Math.max(2,101-y),10,x,(101+y)/2,410,0x8a9595,true);}
  for(const z of [401,419])box(270,1,.5,215,106,z,0x49575b);
  // Observation platforms, trail shelters and utility corridor.
  for(const [x,z] of [[-670,240],[-680,-400],[530,-90]]){const y=height(x,z);box(30,1,24,x,y+1,z,0x9d7755,true);bench(x,z);lamp(x+12,z,5);}
  for(let i=0;i<6;i++){const x=-780+i*85,z=690-i*155,y=height(x,z);for(const dx of [-3,3])part('cylinder',.5,24,.5,x+dx,y+12,z,0x8a9595);box(12,.5,.6,x,y+22,z,0x49575b);if(i<5){const nx=x+85,nz=z-155,ny=height(nx,nz);line(new THREE.Vector3(x,y+22,z),new THREE.Vector3(nx,ny+22,nz),.2,0x49575b);}}
  // Tunnel mouth silhouettes along a road cut; no hidden traversable tunnel is claimed.
  for(const [x,z] of [[-760,260],[-600,-285]]){const y=height(x,z);box(20,13,3,x,y+6,z-9,0x8a9595,true);box(13,9,.15,x,y+4.6,z-7.4,0x303b40);}
  for(let i=0;i<1750;i++){const a=i*2.399,r=130+Math.sqrt((i*73%1750)/1750)*1020,x=Math.cos(a)*r,z=Math.sin(a)*r,y=height(x,z);if(y<6||y>340||Math.hypot((x-220)/260,(z+90)/190)<1.1||Math.abs(x-(160+95*Math.sin((z-100)/240)))<55&&z>100||Math.abs(x+100)<245&&Math.abs(z-700)<195)continue;if(!nearRoad(0,x,z,20))tree(x,z,i);}

  current=1;
  // Resort: permanent residents west, hotel terraces centre-east, protected hills north.
  for(let i=0;i<40;i++){const x=-585+i%8*51,z=170+Math.floor(i/8)*36;building(x,z,24,22,8+i%3*3,[0xeee1c7,0xb7b4a4,0xd5b796][i%3],true);}
  building(230,65,125,45,38,0xeee1c7);building(145,190,45,85,23,0xeee1c7);building(315,190,45,85,23,0xeee1c7);
  box(115,.3,75,230,7.25,190,0xd5b796);box(88,.2,45,230,7.5,190,0x4ab9c2);
  for(let i=0;i<14;i++){const x=178+i%7*17,z=153+Math.floor(i/7)*76;box(2,.4,5,x,7.7,z,0xeee1c7);part('cylinder',.15,3,.15,x+3,8.5,z,0x9d7755);part('cone',6,1.2,6,x+3,10.2,z,i%2?0xeee1c7:0xb17d55);}
  parking(430,270,18);
  // A boardwalk follows the public beach; restaurants look toward the water.
  for(let i=0;i<20;i++){const x=-400+i*42,z=735-35*Math.sin(i*.25),y=Math.max(2,height(x,z));box(43,.5,7,x,y+.4,z,0x9d7755,true);if(i%3===0){bench(x,z-7);lamp(x,z-10,5);}if(i%4===0){building(x,z+27,28,22,8,0xeee1c7,true);box(30,.3,14,x,height(x,z+9)+.5,z+9,0x9d7755);}}
  for(let i=0;i<45;i++){const x=-470+(i%15)*48,z=800+Math.floor(i/15)*24,y=height(x,z);if(y<.5)continue;part('cylinder',.12,2.5,.12,x,y+1.25,z,0x9d7755);part('cone',5.5,1,5.5,x,y+3,z,i%2?0xd5b796:0xeee1c7);box(2,.25,4,x+3,y+.4,z,0xeee1c7);}
  for(const x of [-280,300]){const z=780,y=Math.max(2,height(x,z));for(const dx of [-2,2])part('cylinder',.25,6,.25,x+dx,y+3,z,0x9d7755);box(6,1,5,x,y+6,z,0xeee1c7,true);part('cone',8,2,8,x,y+8,z,0xb17d55);}
  // Ferry terminal and marina connect to the island road at the same east-coast node.
  box(160,2,18,880,4,180,0xb7b4a4,true);building(740,235,40,24,9,0xeee1c7);
  for(let i=0;i<7;i++){const z=-80+i*65;box(160,1.2,5,930,3,z,0x9d7755,true);for(let j=0;j<3;j++)boat(890+j*45,z+18);lamp(854,z,5);}
  box(6,1.2,450,850,3,115,0x9d7755,true);boat(1010,200,true);
  for(let i=0;i<14;i++){const x=1060+Math.sin(i*2.4)*140,z=-180+i*48;part('cylinder',2.3,2,2.3,x,1.5,z,i%2?0xc46e55:0x739b6d);}
  const lighthouseY=height(510,-710);part('cylinder',10,32,10,510,lighthouseY+16,-710,0xeee1c7,true);part('cylinder',13,4,13,510,lighthouseY+33,-710,0xe5dfc6);part('cone',16,5,16,510,lighthouseY+37,-710,0xb17d55);lamp(510,-700,4);
  for(let i=0;i<850;i++){const a=i*2.399,r=110+Math.sqrt((i*37%850)/850)*820,x=Math.cos(a)*r,z=Math.sin(a)*r;if(nearRoad(1,x,z,25)||Math.abs(x+400)<260&&Math.abs(z-230)<210||Math.abs(x-230)<260&&Math.abs(z-130)<200||z>680)continue;tree(x,z,i);}
  for(let i=0;i<35;i++){const a=i*2.399,x=900*Math.cos(a),z=900*Math.sin(a),y=height(x,z);if(y>-4&&y<5)part('crown',15+i%6*3,8+i%3*3,16,x,Math.max(-1,y)+3,z,0x8a9595,true);}
  // Small residential lanes and garden villas fill the settled south, leaving the northern hills protected.
  const lanes=[[-100,400],[80,400],[260,440]] as const;
  for(const [lx,lz] of lanes){
    route({island:1,name:'花园支路',width:6,points:[[lx,350],[lx,lz+145]]});
    for(let i=0;i<8;i++){const x=lx+(i%2?28:-28),z=lz+Math.floor(i/2)*36;building(x,z,22,18,7+i%2*3,0xeee1c7,true);bench(x,z+13);}
  }
  // Paved hotel forecourt, coastal restaurant terraces and park paths.
  box(145,.25,37,230,7.22,13,0xd5b796);
  for(let i=0;i<28;i++){const x=-50+i*18,z=300+32*Math.sin(i*.25),y=height(x,z);box(20,.16,4,x,y+.18,z,0xd5b796,false,Math.atan2(18,8*Math.cos(i*.25)));if(i%4===0){bench(x,z+5);lamp(x,z-5,5);}}
  for(let i=0;i<95;i++){const x=-720+(i*83%1300),z=450+(i*47%200);if(!nearRoad(1,x,z,18)&&!(x>-150&&x<310))tree(x,z,i);}
  // Marina restaurants and service sheds address the quay instead of standing alone on grass.
  for(let i=0;i<5;i++){const x=620,z=-200+i*65;building(x,z,34,25,7,0xeee1c7,true);const y=height(x,z);box(40,.3,16,x+35,y+.2,z,0x9d7755);bench(x+35,z);}
  // Bicycle silhouettes outside the town shops (wheels and a small frame).
  for(let i=0;i<12;i++){const x=-570+i*30,z=380,y=height(x,z);for(const dx of [-.6,.6])part('wheel',.9,.9,.12,x+dx,y+.5,z,0x49575b);box(1.3,.08,.12,x,y+.9,z,0x739b6d);}
  for(let i=0;i<40;i++)person(-570+i%10*42,365+Math.floor(i/10)*9,i);
  for(let i=0;i<12;i++){const x=600,z=-200+i*23,y=height(x,z);part('cylinder',2.8,.2,2.8,x,y+1,z,0xd5b796);part('cylinder',.15,1,.15,x,y+.5,z,0x49575b);bench(x-3,z);person(x+2,z,i);}

  current=2;
  // Industrial island: west freight railway -> warehouses -> yards -> deep-water eastern quay.
  box(680,.25,890,-180,8.15,-300,0x8a9595);
  box(220,.2,1470,-790,8.13,-30,0x8a9595);
  box(725,.2,360,-240,8.13,695,0xb7b4a4);
  box(630,.25,980,550,8.16,-240,0x576269);
  for(let i=0;i<20;i++)box(590,.04,.2,550,8.32,-680+i*48,0xd6ceb3);
  box(240,.3,1260,640,8.2,-200,0x576269);box(110,7,1270,990,4.5,-200,0x8a9595,true);
  for(let row=0;row<11;row++)for(let col=0;col<12;col++){
    const x=275+col*46,z=-610+row*75,levels=1+(row+col)%3;if(Math.abs(z)<26)continue;
    for(let level=0;level<levels;level++){box(34,7,13,x,11.5+level*7,z,[0xa86b50,0x577f8d,0xb7a46c,0x739b6d][(row*3+col+level)%4],true);for(let rib=0;rib<5;rib++)box(.2,6.4,13.2,x-14+rib*7,11.5+level*7,z,0x8a9595);}
  }
  for(let i=0;i<5;i++){const z=-620+i*180;for(const dx of [-30,30])box(5,68,7,890+dx,42,z,0xc9a24e,true);box(150,5,8,925,78,z,0xc9a24e,true);box(7,10,10,872,66,z,0x729da9,true);box(.6,46,.6,990,53,z,0x49575b);box(13,4,9,990,29,z,0x49575b,true);for(let n=0;n<8;n++)box(5,2,8,860+n*18,83,z,0xc9a24e);lamp(817,z,24);}
  boat(1090,-260,true);for(let i=0;i<28;i++)box(12,6,13,1082+i%2*14,14+Math.floor(i/14)*6,-310+Math.floor(i/2)%7*15,[0xa86b50,0x577f8d,0xb7a46c][i%3],true);
  for(let i=0;i<12;i++){const x=-380+i%4*140,z=-520+Math.floor(i/4)*185;building(x,z,100,110,18+i%2*8,0xb7b4a4);box(105,1,16,x,9,z+68,0x8a9595,true);for(let n=0;n<4;n++){box(13,5,.3,x-35+n*23,11,z+55.3,0x49575b);car(x-35+n*23,z+85,true);}}
  // Rail sidings end at buffer stops instead of running into the shoreline.
  for(let track=0;track<5;track++){const x=-860+track*35;for(const dx of [-2,2])box(.2,.3,1410,x+dx,8.5,-30,0x49575b);for(let n=0;n<150;n++)box(6,.2,.6,x,8.3,-720+n*9.3,0x9d7755);box(7,1.2,2,x,9.1,685,0xa86b50);for(let n=0;n<12-track;n++){box(12,4,27,x,11.3,-610+n*45,0x577f8d,true);box(11,5,25,x,15.8,-610+n*45,0xb7a46c,true);}}
  // Tank farm separated from the loading yard by an embankment and fire lane.
  box(690,2,9,-245,9,490,0xb7b4a4,true);
  for(let i=0;i<12;i++){const x=-480+i%4*135,z=610+Math.floor(i/4)*105;part('cylinder',65,38,65,x,27,z,0xd5d9ce,true);part('cylinder',68,2,68,x,46,z,0xb7b4a4);box(76,.5,1,x,49,z,0x8a9595);lamp(x+42,z,12);}
  for(let i=0;i<4;i++){const x=160+i*54;part('cylinder',28,67,28,x,41.5,665,0xb7b4a4,true);part('cone',28,14,28,x,82,665,0x8a9595,true);}
  for(const z of [420,460]){part('cylinder',16,16,16,-590,16,z,0xa86b50,true);}
  for(let i=0;i<9;i++){const x=-480+i*105;box(3,18,3,x,17,425,0x8a9595,true);box(3,18,3,x,17,445,0x8a9595,true);}
  for(const z of [428,438,448])box(850,1.6,1.6,-60,26,z,0xb7b4a4,true);
  box(80,3,65,430,10,650,0x8a9595,true);for(let i=0;i<12;i++){part('cylinder',2,6,2,400+i%4*18,15,628+Math.floor(i/4)*20,0xb7b4a4);box(8,4,6,400+i%4*18,14,628+Math.floor(i/4)*20,0x49575b,true);}
  // Repair basin has open water, side walkways and a vessel held on keel blocks.
  for(const z of [400,640])box(350,8,28,805,5,z,0xb7b4a4,true);box(25,8,260,625,5,520,0xb7b4a4,true);boat(820,520,true);building(420,540,140,85,32,0xb7b4a4);
  for(const x of [660,980]){for(const z of [398,642])box(5,65,5,x,40,z,0xc9a24e,true);box(5,5,252,x,74,520,0xc9a24e,true);}
  // Main gate, fences and road markings define restricted spaces.
  building(-600,-760,35,22,7,0xb7b4a4);parking(-430,-785,15);
  for(let i=0;i<45;i++){const z=-730+i*32;part('cylinder',.2,3,.2,-930,9.5,z,0x8a9595);box(.15,1.8,31,-930,10,z+16,0x8a9595);}
  for(let i=0;i<18;i++){lamp(220+i%6*125,-660+Math.floor(i/6)*280,24);car(125+i%3*28,-560+Math.floor(i/3)*95,true);}
  for(let i=0;i<12;i++)person(-580+i*8,-738,i);
  // Processing hall, chimneys, conveyor supports and marked service yards.
  building(-170,365,125,55,25,0xb7b4a4);
  for(const x of [-300,-260]){part('cylinder',9,105,9,x,60,350,0xb7b4a4,true);for(const y of [76,88,100])part('cylinder',9.2,5,9.2,x,y,350,0xa86b50);box(1.5,1.5,1.5,x,113,350,0xe5dfc6);}
  box(320,3,8,30,35,350,0x49575b,true);for(let i=0;i<7;i++)box(2,26,6,-115+i*50,21,350,0x8a9595,true);
  for(let i=0;i<28;i++){const x=-540+i%7*105,z=-630+Math.floor(i/7)*230;box(14,.05,1,x,8.4,z,0xd6ceb3);}
  // Navigation beacons and port cranes remain visible from offshore at night.
  for(let i=0;i<12;i++){part('cylinder',2.5,3,2.5,1150,2,-700+i*125,i%2?0xa86b50:0x739b6d);box(1,1,1,1150,4,-700+i*125,0xe5dfc6);}

  // Instanced light pools use their actual terrain elevation, including mountain terraces.
  const lightData=new Uint8Array(32*32*4);for(let y=0;y<32;y++)for(let x=0;x<32;x++){const a=Math.max(0,1-Math.hypot((x-15.5)/15.5,(y-15.5)/15.5));lightData.set([255,255,255,Math.round(a*a*255)],(y*32+x)*4);}
  const tex=new THREE.DataTexture(lightData,32,32);tex.needsUpdate=true;
  const poolMaterial=new THREE.MeshBasicMaterial({map:tex,transparent:true,opacity:0,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false});
  const chunks=new Map<string,typeof anchors>();for(const a of anchors){const key=`${Math.floor(a.x/600)},${Math.floor(a.z/600)}`;if(!chunks.has(key))chunks.set(key,[]);chunks.get(key)!.push(a);}
  const poolGeo=new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2),dummy=new THREE.Object3D(),color=new THREE.Color(),lightMeshes:THREE.InstancedMesh[]=[];
  for(const group of chunks.values()){
    const mesh=new THREE.InstancedMesh(poolGeo,poolMaterial,group.length);
    group.forEach((a,i)=>{dummy.position.set(a.x,Math.max(3,ground(a.x,a.z))+.5,a.z);dummy.scale.set(a.size,1,a.size);dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);mesh.setColorAt(i,color.set(a.color));});mesh.computeBoundingSphere();scene.add(mesh);lightMeshes.push(mesh);
  }
  // Two extra geometry lights are selected only around the island camera; the main city's four remain unchanged.
  const lights=Array.from({length:2},()=>{const light=new THREE.PointLight(0xffd194,0,28,2);light.visible=false;scene.add(light);return light;});
  // Two service trucks share dynamic instance buffers and the existing collision broad phase.
  const vehicleBody=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshLambertMaterial({color:0xc9a24e}),2);
  const vehicleCab=new THREE.InstancedMesh(vehicleBody.geometry,new THREE.MeshLambertMaterial({color:0x577f8d}),2);
  const vehicleWheels=new THREE.InstancedMesh(new THREE.CylinderGeometry(.55,.55,.28,8).rotateZ(Math.PI/2),new THREE.MeshLambertMaterial({color:0x303b40}),8);
  const vehicles=[vehicleBody,vehicleCab,vehicleWheels];for(const mesh of vehicles){mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);mesh.frustumCulled=false;scene.add(mesh);}
  const dynamicBounds=Array.from({length:2},()=>new THREE.Box3());
  function traffic(time:number){
    for(let i=0;i<2;i++){
      const s=(time*(i?7:5)+i*1550)%4980;let x:number,z:number,dx:number,dz:number;
      if(s<1490){x=-640+s;z=-700;dx=1;dz=0;}
      else if(s<2490){x=850;z=-700+s-1490;dx=0;dz=1;}
      else if(s<3980){x=850-(s-2490);z=300;dx=-1;dz=0;}
      else{x=-640;z=300-(s-3980);dx=0;dz=-1;}
      x+=islands[2].x;z+=islands[2].z;dummy.position.set(x,9.7,z);dummy.rotation.set(0,Math.atan2(dx,dz),0);dummy.scale.set(2.8,2.4,8);dummy.updateMatrix();vehicleBody.setMatrixAt(i,dummy.matrix);
      dummy.position.set(x+dx*2.5,11,z+dz*2.5);dummy.scale.set(2.6,1.4,2.5);dummy.updateMatrix();vehicleCab.setMatrixAt(i,dummy.matrix);
      for(let axle=0;axle<2;axle++)for(let side=0;side<2;side++){
        dummy.position.set(x+dx*(axle?2.6:-2.6)+dz*(side?1.4:-1.4),8.65,z+dz*(axle?2.6:-2.6)-dx*(side?1.4:-1.4));dummy.scale.set(1,1,1);dummy.updateMatrix();vehicleWheels.setMatrixAt(i*4+axle*2+side,dummy.matrix);
      }
      const ex=dx?4:1.6,ez=dz?4:1.6;dynamicBounds[i].min.set(x-ex,8.1,z-ez);dynamicBounds[i].max.set(x+ex,11.7,z+ez);
    }
    for(const mesh of vehicles)mesh.instanceMatrix.needsUpdate=true;
  }
  traffic(0);
  let last=-1;
  return {routes:islandRoutes,anchors,buildings,surfaces,dynamicBounds,
    update(time:number,view:THREE.Vector3,night:number){
      traffic(time);
      for(const material of waterMaterials){material.uniforms.time.value=time;material.uniforms.night.value=night;}
      lakeMaterial.color.set(0x377e83).multiplyScalar(1-night*.75);poolMaterial.opacity=night*.5;
      for(const mesh of lightMeshes)mesh.visible=night>.015;
      if(time-last>.3||time<last){last=time;const cx=Math.floor(view.x/600),cz=Math.floor(view.z/600),candidates:typeof anchors=[];for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++)candidates.push(...(chunks.get(`${cx+dx},${cz+dz}`)??[]));const near=candidates.filter(a=>Math.hypot(a.x-view.x,a.z-view.z)<120).sort((a,b)=>(a.x-view.x)**2+(a.z-view.z)**2-(b.x-view.x)**2-(b.z-view.z)**2);
        lights.forEach((light,i)=>{const a=near[i];light.userData.attached=Boolean(a);if(a){light.position.set(a.x,a.y,a.z);light.color.set(a.color);}});
      }
      for(const light of lights){light.visible=night>.015&&Boolean(light.userData.attached);light.intensity=light.visible?night*85:0;}
    },
  };
}

function nearRoad(index:number,x:number,z:number,margin:number){
  for(const road of islandRoutes){if(road.island!==index)continue;for(let i=0;i<road.points.length-1;i++){
    const [ax,az]=road.points[i],[bx,bz]=road.points[i+1],dx=bx-ax,dz=bz-az;
    const t=THREE.MathUtils.clamp(((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz),0,1);
    if(Math.hypot(x-ax-t*dx,z-az-t*dz)<road.width/2+margin)return true;
  }}return false;
}
