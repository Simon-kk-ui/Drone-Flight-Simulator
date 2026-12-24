import * as T from 'three'

// V016 uses one 998 m quad per face of each solid stripe. On Intel D3D11
// the depth interpolation of those thin triangles can put paint behind asphalt.
// Subdivide along the existing edges, sharing section vertices within each face.
export function splitExpressPaint(source:T.BufferGeometry){
  const index=source.index, pos=source.attributes.position
  if(!index||index.count%6)return source
  const attrs=Object.entries(source.attributes).map(([key,a])=>({
    key,a,values:Array.from(a.array,Number)
  }))
  const out:number[]=[]
  let next=pos.count
  function interpolate(i:number,j:number,t:number){
    for(const {a,values} of attrs){
      for(let k=0;k<a.itemSize;k++){
        const x=a.getComponent(i,k),y=a.getComponent(j,k)
        values.push(x+(y-x)*t)
      }
    }
    return next++
  }
  for(let i=0;i<index.count;i+=6){
    const face=Array.from({length:6},(_,k)=>index.getX(i+k))
    let [a,b,c,d,e,f]=face
    const span=(u:number,v:number)=>Math.abs(pos.getZ(u)-pos.getZ(v))
    if(a!==d||c!==e||span(a,c)<900){out.push(...face);continue}
    if(span(a,b)<1)[a,b,c,f]=[b,c,f,a]
    if(span(a,b)<900||span(a,f)>1||span(b,c)>1){out.push(...face);continue}
    let left=a,right=f
    for(let j=1;j<=128;j++){
      const l=j===128?b:interpolate(a,b,j/128)
      const r=j===128?c:interpolate(f,c,j/128)
      out.push(left,l,r,left,r,right)
      left=l;right=r
    }
  }
  if(next===pos.count)return source
  const g=new T.BufferGeometry()
  g.name=source.name
  for(const {key,a,values} of attrs)g.setAttribute(key,new T.Float32BufferAttribute(values,a.itemSize))
  g.setIndex(out)
  g.computeBoundingBox()
  g.computeBoundingSphere()
  return g
}
