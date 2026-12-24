import * as T from 'three';

// Static light footprints in campus metres. One shared light map instead of hundreds of point lights.
export function campusLighting(root:T.Object3D){
 const night={value:0}, N=2048, scale=N/1536;
 const pixels=new Uint8Array(N*N),sources=new Set<string>();
 function spot(x:number,z:number,r:number){
   const key=Math.round(x)+','+Math.round(z);
   if(sources.has(key))return;
   sources.add(key);
   const u=x*scale+N/2,v=z*scale+N/2,d=r*scale;
   for(let j=Math.floor(v-d);j<=v+d;j++)for(let i=Math.floor(u-d);i<=u+d;i++){
     const q=Math.max(0,1-((i-u)**2+(j-v)**2)/(d*d));
     pixels[j*N+i]=Math.max(pixels[j*N+i],Math.round(255*q*q));
   }
 }
 const map=new T.DataTexture(pixels,N,N,T.RedFormat);
 map.magFilter=map.minFilter=T.LinearFilter;
 const materials=new Set<T.MeshStandardMaterial>();
 const pos=new T.Vector3();
 root.traverse(o=>{
   if(!(o instanceof T.Mesh)||!(o.material instanceof T.MeshStandardMaterial))return;
   const m=o.material;materials.add(m);
   if(m.name==='V016_Lantern'){
     const a=o.geometry.attributes.position;
     for(let i=0;i<a.count;i++){
       pos.fromBufferAttribute(a,i).applyMatrix4(o.matrixWorld);
       if(pos.y>2.8||pos.y<.6)spot(pos.x,pos.z,pos.y>4?12:6);
     }
   }
 });
 for(const [x,z] of [[-465,-581],[308,-515],[-536,38],[-263,18],[-261,18],[-345,200],[-345,232],[239,-14]])spot(x,z,15);
 map.needsUpdate=true;
 for(const m of materials){
   const name=m.name;
   const pane=/^((V010_)?MAT_(VISION|CURTAIN|OCEAN|BLUEPANE|TINT|GL8|G8[ABC]?))$/.test(name);
   const sign=name==='MAT_VERMILLION';
   const lamp=/^(V016_Lantern|MAT_LAMP8|MAT_WASH8)$/.test(name);
   const ground=/GRASS|ASPHALT|FOOTWAY|PAVER|STONE|PATH|GRANITE|HIGHWAY|PARK|WALL|BASE|Base|YellowStone|YANHU/.test(name);
   if(!pane&&!sign&&!lamp&&!ground)continue;
   const original=m.emissiveIntensity;
   m.customProgramCacheKey=()=> 'campus16-'+[pane,sign,lamp,ground].join();
   m.onBeforeCompile=shader=>{
     shader.uniforms.uNight=night;shader.uniforms.uCampus={value:map};
     shader.fragmentShader='uniform float uNight; uniform sampler2D uCampus;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
       vec3 wp=cameraPosition-(vec4(vViewPosition,0.)*viewMatrix).xyz;
       ${lamp?'totalEmissiveRadiance=uNight*vec3(2.2,1.68,.96);':''}
       ${sign?'if(wp.y>74.0 && abs(wp.x+223.)<32.) totalEmissiveRadiance+=uNight*vec3(3.4,.015,.005);':''}
       ${pane?`if(wp.y>1.3 && abs((vec4(normal,0.)*viewMatrix).y)<.55){
         vec3 cell=floor(wp/vec3(3.35,3.23,3.35));
         float building=fract(sin(dot(floor(wp.xz/55.),vec2(13.3,57.1)))*459.4);
         float lit=fract(sin(dot(cell,vec3(12.98,78.23,37.1)))*4387.3);
         float band=fract((wp.y-.48)/3.23);
         float mask=step(.15,band)*(1.-step(.86,band));
         totalEmissiveRadiance+=uNight*mask*step(lit,.23+.26*building)*mix(vec3(.68,.35,.12),vec3(.58,.49,.32),building);
       }`:''}
       ${ground?`float pool=texture2D(uCampus,wp.xz/1536.+.5).r;
       totalEmissiveRadiance+=uNight*pool*(1.-smoothstep(1.,7.,wp.y))*vec3(1.,.77,.46)*(diffuseColor.rgb*.74+.075);`:''}
     `);
   };
   if(lamp&&original)m.emissiveIntensity=0;
 }
 return {get intensity(){return night.value},sources:sources.size,update:(value:number)=>{night.value=value}};
}
