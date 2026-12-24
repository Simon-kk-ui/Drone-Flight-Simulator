import * as T from 'three'

// V016: three closed terrain slabs overlap at y=0. Keep the north end caps
// and share the campus edges exactly, without a depth offset or a cover mesh.
export function fitExpressGround(root:T.Object3D){
  const meshes=new Map<string,T.Mesh>()
  root.traverse(m=>{
    if(m instanceof T.Mesh && ['SITE_CORRIDOR','SITE_WEST','SITE_EAST'].includes(m.name))meshes.set(m.name,m)
  })
  const strip=meshes.get('SITE_CORRIDOR')
  if(!strip||meshes.size!==3)return
  const corners=(name:string)=>{
    const p=meshes.get(name)!.geometry.attributes.position
    const points:T.Vector2[]=[]
    for(let i=0;i<p.count;i++)if(p.getY(i)===0){
      const v=new T.Vector2(p.getX(i),p.getZ(i))
      if(!points.some(q=>q.equals(v)))points.push(v)
    }
    return points.sort((a,b)=>a.x-b.x)
  }
  const [nw,ne,sw,se]=corners('SITE_CORRIDOR')
  const [wSide,,,,wNorth,wSouth]=corners('SITE_WEST')
  const [eNorth,eSouth,,eSide]=corners('SITE_EAST')
  const cross=(a:T.Vector2,b:T.Vector2,c:T.Vector2,d:T.Vector2)=>{
    const v=b.clone().sub(a),w=d.clone().sub(c)
    return a.clone().addScaledVector(v,c.clone().sub(a).cross(w)/v.cross(w))
  }
  const boundary=[nw,ne,cross(ne,se,eNorth,eSide),eNorth,eSouth,
    cross(sw,se,wNorth,wSouth),wNorth,cross(nw,sw,wNorth,wSide)]
  if(!strip.geometry.boundingBox)strip.geometry.computeBoundingBox()
  const slab=new T.ExtrudeGeometry(new T.Shape(boundary),{
    depth:-strip.geometry.boundingBox!.min.y,bevelEnabled:false
  })
  // Local XY maps to world XZ. Reversing Z maps extrusion depth down.
  slab.rotateX(Math.PI/2)
  const p=slab.attributes.position,uv=slab.attributes.uv
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=p.getZ(i)
    if(Math.abs(p.getY(i))<1e-6)p.setY(i,0)
    uv.setXY(i,x/29,1+z/29)
  }
  slab.computeBoundingBox()
  strip.geometry=slab
}
