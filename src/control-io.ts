// Relay protocol lives outside the WebGL event loop.
export {}
let upload:WebSocket|undefined,ready=false,owner="",hostUrl=""
let ws:WebSocket,offset=0,best=Infinity,epoch=0,last=0,waiting=false,latest:any,seen=0
const emit=(data:unknown)=>self.postMessage(data)
function flush(){
 if(waiting||!latest)return
 if(Date.now()-latest.at<350){waiting=true;emit({data:latest})}
 latest=null
}
self.onmessage=({data})=>{
 if(data.url){
 // Single writer. Odd revision means a write is in progress.
 const box=data.box?new Int32Array(data.box):null
 const values=box?new Float64Array(box.buffer,8):null
 let generation=0
 function invalidate(){if(box){Atomics.add(box,1,1);generation++}}
 const url=data.url;hostUrl=url
 ws=new WebSocket(url)
 const handshake=data.netlify?setTimeout(()=>{
   if(ws.readyState===0){ws.close();emit({event:'close',code:1006})}
 },4500):undefined
 ws.onopen=()=>{clearTimeout(handshake);seen=Date.now();emit({event:'open'})}
 ws.onerror=()=>emit({event:'error'})
 ws.onclose=e=>{invalidate();emit({event:'close',code:e.code})}
 ws.onmessage=e=>{
 const m=JSON.parse(e.data),now=Date.now()
 seen=now
 if(m.clock){
 const rtt=now-m.echo
 if(now-epoch>30000){epoch=now;best=Infinity}
 emit({data:{pcPing:rtt}})
 if(rtt>=0&&rtt<best){offset=m.clock-(m.echo+now)/2;best=rtt;emit({data:{clockOffset:offset}})}
 return
 }
 if(m.window&&owner&&!upload){
   const v=upload=new WebSocket(hostUrl.replace(/host$/,'upload'))
   v.onopen=()=>v.send(owner)
   v.onmessage=e=>{if(upload===v&&JSON.parse(e.data).ready)ready=true}
   v.onclose=()=>{if(upload===v){ready=false;upload=undefined}}
 }
 if(m.state){invalidate();m.epoch=generation;last=0;latest=null}
 if(m.beat)m.beat-=offset
 if(m.generation){
 ws.send(JSON.stringify({op:'processed',generation:m.generation,seq:m.seq}))
 m.at-=offset
 if(Math.abs(now-m.at)>=350)return
 if(last&&now-last>360){invalidate();emit({data:{gap:true,epoch:generation}})}
 if(box&&values){
 last=now
 Atomics.add(box,0,1)
 values.set([generation,m.seq,m.at,now,...m.axes,m.pitch,m.dist,+m.fp,m.action==='up'?1:m.action==='down'?-1:0])
 Atomics.add(box,0,1)
 return
 }
 m.arrival=now;last=now;latest=m;flush();return
 }
 emit({data:m})
 }
 if(data.online)setInterval(()=>{
 if(ws.readyState===2){emit({event:"close",code:1006});return}
 if(ws.readyState!==1)return
 if(Date.now()-seen>12000){ws.close(4010,'relay silence');emit({event:'close',code:4010});return}
 ws.send(JSON.stringify({op:'clock',t:Date.now()}))
 },2000)
 return
 }
 if(data.consumed){waiting=false;flush();return}
 if(ws.readyState===1){
 if(typeof data.out==='string'&&hostUrl.endsWith('/host')&&hostUrl.includes('/ws/')&&!owner){
   const hello=JSON.parse(data.out)
   if(hello.op==='hello')owner=hello.owner
 }
 const transport=data.out instanceof Blob&&ready&&upload?.readyState===1?upload:ws
 if(!(data.out instanceof Blob)||transport.bufferedAmount<48000)transport.send(data.out)
 else emit({data:{credit:true}})
 if(data.out instanceof Blob)emit({event:'sent'})
 }
}
