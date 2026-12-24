import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// Combine only matching sets of instances. Original meshes remain in the
// collision grid. Preserve linear glTF base colors on the shared vertex stream.
export function groupCanopies(trees:Map<T.BufferGeometry,T.Mesh[]>){
  const buckets=new Map<string,T.Mesh[][]>()
  for(const [g,items] of trees){
    const first=items[0], mat=first.material
    if(!(mat instanceof T.MeshStandardMaterial)||!/^LIB8_PLANT_[0-7]$/.test(mat.name)||
       !g.index||g.index.count*2!==g.attributes.position.count*3||mat.map||
       items.some(m=>m.material!==mat))continue
    const key=[first.parent?.uuid,items.length,mat.roughness,mat.metalness,mat.side].join('/')
    if(!buckets.has(key))buckets.set(key,[])
    buckets.get(key)!.push(items)
  }
  for(const lists of buckets.values()){
    const first=lists[0]
    if(lists.length<2||lists.some(list=>list.some((m,i)=>!m.matrixWorld.equals(first[i].matrixWorld))))continue
    const geo=mergeGeometries(lists.map(([m])=>{
      const g=new T.BufferGeometry()
      g.setIndex(m.geometry.index)
      for(const key of ['position','normal'])g.setAttribute(key,m.geometry.attributes[key])
      const color=new Float32Array(g.attributes.position.count*3)
      for(let i=0;i<color.length;i+=3)(m.material as T.MeshStandardMaterial).color.toArray(color,i)
      return g.setAttribute('color',new T.BufferAttribute(color,3))
    }))
    if(!geo)continue
    geo.computeBoundingBox()
    const mat=(first[0].material as T.MeshStandardMaterial).clone()
    mat.color.set(0xffffff)
    mat.vertexColors=true
    const copies=first.map(m=>{
      const copy=new T.Mesh(geo,mat)
      copy.matrixWorld.copy(m.matrixWorld)
      return copy
    })
    for(const list of lists){
      trees.delete(list[0].geometry)
      for(const m of list)m.removeFromParent()
    }
    trees.set(geo,copies)
  }
}

import * as T from 'three'
import { MeshoptSimplifier as reducer } from 'meshoptimizer'

export const prepareTrees = async () => {
  if (reducer.supported) await reducer.ready
}

// Adjacent batches draw overlapping prefixes. Every discarded leaf has already
// shrunk to zero before crossing a batch boundary, in either camera.
export function treeLevels(g:T.BufferGeometry, material:T.Material){
  const ix=g.index, p=g.attributes.position
  const original={geo:g,mat:material,end:Infinity}
  if(!ix || ix.count<900 || !(p.array instanceof Float32Array) || p instanceof T.InterleavedBufferAttribute)return [original]
  const prefix=(indices:Uint32Array)=>{
    const geo=new T.BufferGeometry()
    for(const [name,a] of Object.entries(g.attributes))geo.setAttribute(name,a)
    geo.setIndex(new T.BufferAttribute(indices,1))
    geo.boundingBox=g.boundingBox
    return geo
  }
  if(/Bark/i.test(material.name)&&reducer.supported){
    const source=Uint32Array.from(ix.array)
    return [43,128,Infinity].map((end,i)=>{
      if(!i)return {...original,end}
      const [indices]=reducer.simplify(source,p.array as Float32Array,3,
        3*Math.floor(source.length*(i === 1 ? .19 : .04)/3),i === 1 ? .006 : .021)
      return {...original,end,geo:indices.length?prefix(indices):g}
    })
  }
  if(!/^(LIB8_PLANT_\d|MAT_BOT)/.test(material.name)||ix.count%6||p.count*3!==ix.count*2)return [original]

  // Only process independent quads. Keep the two halves of folded leaves together.
  const quads=ix.count/6
  const data=new Float32Array(p.count*4), seen=new Int32Array(p.count).fill(-1)
  const leaves:number[][]=[]
  for(let q=0;q<quads;q++){
    const verts=new Set<number>()
    for(let k=0;k<6;k++){
      const v=ix.getX(q*6+k)
      if(seen[v]>=0&&seen[v]!==q)return [original]
      seen[v]=q
      verts.add(v)
    }
    if(verts.size!==4)return [original]
    const prev=leaves.at(-1)
    if(q%2&&prev&&prev.some(v=>[...verts].some(w=>p.getX(v)===p.getX(w)&&p.getY(v)===p.getY(w)&&p.getZ(v)===p.getZ(w))))prev.push(...verts)
    else leaves.push([...verts])
  }
  let seed=1234567
  for(let i=leaves.length-1;i>0;i--){
    seed=Math.imul(1664525,seed)+1013904223>>>0
    const j=Math.floor(seed/4294967296*(i+1))
    ;[leaves[i],leaves[j]]=[leaves[j],leaves[i]]
  }
  const sorted=new Uint32Array(ix.count), offsets=[0]
  let n=0
  leaves.forEach((verts,i)=>{
    const c=new T.Vector3()
    for(const v of verts){c.x+=p.getX(v);c.y+=p.getY(v);c.z+=p.getZ(v)}
    c.divideScalar(verts.length)
    for(const v of verts)data.set([c.x,c.y,c.z,(i+.5)/leaves.length],4*v)
    for(let j=0;j<verts.length;j+=4)
      for(let k=0;k<6;k++)sorted[n++]=ix.getX(seen[verts[j]]*6+k)
    offsets.push(n)
  })
  const anchor=new T.BufferAttribute(data,4)
  const mat=material.clone()
  mat.customProgramCacheKey=()=> 'campus-foliage-v1'
  mat.onBeforeCompile=s=>{
    s.vertexShader='attribute vec4 leafAnchor;\n'+s.vertexShader.replace('#include <begin_vertex>',`
      float distTree=distance(cameraPosition,instanceMatrix[3].xyz);
      float tTree=max(0.,distTree-16.)/34.;
      float density=max(.019,1./(1.+tTree*tTree));
      float coverage=1.-smoothstep(.75,1.,leafAnchor.w/density)*smoothstep(16.,30.,distTree);
      float sizeTree=coverage*inversesqrt(density*(.875+.125*density));
      vec3 transformed=leafAnchor.xyz+(position-leafAnchor.xyz)*sizeTree;
    `)
  }
  let start=0
  return [53,108,205,265,Infinity].map(end=>{
    const density=Math.max(.019,1/(1+(Math.max(0,start-16)/34)**2))
    const geo=prefix(sorted.subarray(0,offsets[Math.ceil(leaves.length*density)]))
    geo.setAttribute('leafAnchor',anchor)
    start=end
    return {geo,mat,end}
  })
}

