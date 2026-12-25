import { DurableObject } from 'cloudflare:workers'
const send=(s,m)=>{if(s?.readyState===1)s.send(JSON.stringify(m))}
const key=()=>crypto.randomUUID().replaceAll('-','')
export default {
 async fetch(req,env){
 const u=new URL(req.url)
 const origin=req.headers.get('Origin')
 const pages=!!env.PAGES_ORIGIN&&origin===env.PAGES_ORIGIN
 const poll=u.pathname.match(/^\/link\/([a-f0-9]{32})$/)
 if(poll&&pages){
   const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'Content-Type','Access-Control-Max-Age':'600','Vary':'Origin'}
   if(req.method==='OPTIONS')return new Response(null,{status:204,headers})
   if(req.method!=='POST'||req.headers.get('content-type')!=='application/json'||Number(req.headers.get('content-length'))>2048)return new Response(null,{status:400,headers})
   const res=await env.ROOMS.getByName('pages:'+poll[1],{locationHint:'apac'}).fetch(req)
   const out=new Response(res.body,res)
   for(const [k,v] of Object.entries(headers))out.headers.set(k,v)
   return out
 }
 if(poll&&env.SECOND_ORIGIN&&req.method==='POST'&&origin===env.SECOND_ORIGIN&&req.headers.get('content-type')==='application/json'&&Number(req.headers.get('content-length'))<=2048)
   return env.ROOMS.getByName('second:'+poll[1],{locationHint:'apac'}).fetch(req)
 if(!origin||![(env.PUBLIC_ORIGIN||u.origin),env.SECOND_ORIGIN,env.PAGES_ORIGIN].includes(origin)||req.headers.get('Upgrade')!=='websocket')return new Response('Forbidden',{status:403})
 const match=u.pathname.match(/^\/ws\/([a-f0-9]{32})\/(host|control|video|upload)$/)
 if(!match)return new Response(null,{status:404})
 return env.ROOMS.getByName(pages?"pages:"+match[1]:origin===env.SECOND_ORIGIN?"second:"+match[1]:match[1],{locationHint:'apac'}).fetch(req)
 }
}
export class Room extends DurableObject{
 fetch(req){
 if(req.method==='POST')return this.poll(req)
 const [,,room,role]=new URL(req.url).pathname.split('/')
 const [client,s]=Object.values(new WebSocketPair())
 s.accept()
 s.edge=req.cf?.colo||'unknown'
 const timeout=setTimeout(()=>s.close(4003,'Authentication required'),10000)
 s.addEventListener('close',e=>{
 if(s.readyState===2)s.close(1000,'closed')
 console.log('close',role,this.sid,e.code);
 clearTimeout(timeout)
 if(this.upload===s){this.upload=null;if(this.video){this.frames=0;send(this.host,{window:1})}}
 if(this.host===s){this.upload?.close();this.upload=null;this.host=null;this.pending=[];this.latest=null;send(this.phone,{reset:true});this.grace=setTimeout(()=>this.end(),90000)}
 if(this.phone===s){this.phone=null;this.release();send(this.host,{state:'offline'})}
 if(this.video===s)this.video=null
 })
 s.addEventListener('message',({data})=>{
 if(role==='upload'&&this.upload!==s){
   if(!this.host||!this.owner||data!==this.owner)return s.close(4003)
   clearTimeout(timeout);this.upload?.close();this.upload=s;send(s,{ready:true});return
 }
 if((s===this.host||s===this.upload)&&typeof data!=='string'){
 if(data.byteLength<=262144&&this.video?.readyState===1&&this.frames<1){
 this.frames++;this.video.send(data)
 }
 return
 }
 if(typeof data!=='string'||data.length>8192)return s.close(4003)
 if(role==='video'){
 if(this.video===s){if(data==='ok'){this.frames=Math.max(0,this.frames-1);send(this.host,{credit:true})};return}
 if(!this.phone||data!==this.ticket)return s.close(4003)
 clearTimeout(timeout);this.video?.close();this.video=s;this.frames=0;send(this.host,{window:1});return
 }
 let m;try{m=JSON.parse(data)}catch{return s.close(4003)}
 if(!m)return
 if(role==='host'){
 if(m.op==='clock'&&s===this.host){send(s,{clock:Date.now(),echo:m.t});return}
 if(m.op==='hello'){
 if(this.owner&&m.owner!==this.owner)return s.close(4003)
 if(!/^[a-f0-9]{32}$/.test(m.owner))return s.close(4003)
 clearTimeout(timeout);clearTimeout(this.grace)
 this.pending=[];this.latest=null;this.owner=m.owner;this.host?.close();this.host=s
 send(s,{clock:Date.now(),echo:m.t})
 if(this.token){if(this.video){this.frames=0;send(s,{window:1})}send(s,{state:this.phone?'online':'offline'});send(this.phone,{reset:true})}
 else send(s,{state:'end'})
 return
 }
 if(s!==this.host)return s.close(4003)
 if(m.rtc){if(!this.phone?.queue)send(this.phone,{rtc:m.rtc});return}
 if(m.op==='pair'||m.op==='stop'){
 this.end()
 if(m.op==='pair'){
 this.token=key();this.sid=key().slice(0,12)
 this.expiry=setTimeout(()=>this.end(),120000)
 send(s,{sid:this.sid,url:req.headers.get('Origin')+'/remote/#'+room+'.'+this.token,qr:true})
 }
 }else if(m.op==='processed'){
 if(m.generation===this.ticket&&this.pending.includes(m.seq)){this.pending=this.pending.filter(n=>n>m.seq);this.flush()}
 }else if(m.reset||Number.isFinite(m.y))send(this.phone,m)
 return
 }
 this.control(s,m,timeout)
 })
 return new Response(null,{status:101,webSocket:client})
 }
 control(s,m,timeout){
 if(s!==this.phone){
 if(s.bound)return s.close(4001)
 s.bound=true
 if(!this.token)return s.close(4011,'Room unavailable')
 if(m.token!==this.token||!/^([a-f0-9]{32})$/.test(m.id)||this.pilot&&this.pilot!==m.id)return s.close(4003)
 clearTimeout(timeout)
 if(!this.pilot){this.pilot=m.id;clearTimeout(this.expiry);this.expiry=setTimeout(()=>this.end(),7200000)}
 this.release();this.phone?.close();this.phone=s;this.ticket=key();this.seq=-1;this.peak=this.drops=this.stale=this.replaced=0;this.beatSeq=-1
 send(s,{sid:this.sid,reset:true,key:this.ticket});send(this.host,{state:'online',direct:!s.queue});return
 }
 if(m.rtc){send(this.host,{rtc:m.rtc});return}
 if(m.beat&&Number.isSafeInteger(m.seq)&&m.seq>this.beatSeq&&Number.isFinite(m.t)){
 this.beatSeq=m.seq
 const diag={pending:this.pending.length,stale:this.stale,replaced:this.replaced,peak:this.peak,drops:this.drops,colo:s.edge||'https',hostEdge:this.host?.edge}
 send(s,{pong:m.t,time:Date.now(),...diag})
 send(this.host,{beat:Date.now(),rtt:Number(m.rtt)||null,retry:Number(m.retry)||0,...diag});return
 }
 if(m.beat)return
 if(!Number.isSafeInteger(m.seq)||m.seq<=this.seq||!Number.isFinite(m.t))return
 this.seq=m.seq

 if(m.sync)send(s,{sync:m.t,time:Date.now()})
 if(Number.isFinite(m.at)&&Math.abs(m.at-Date.now())>350){this.stale++;this.drops++;return}
 if(!Number.isFinite(m.at)||!Array.isArray(m.axes)||m.axes.length!==4||!m.axes.every(Number.isFinite))return
 send(s,{ack:m.t,received:Date.now(),host:!!this.host})
 if(!this.host)return
 if(this.latest){this.replaced++;this.drops++}
 this.latest={queued:Date.now(),seq:m.seq,at:m.at,generation:this.ticket,axes:m.axes,action:['up','down'].includes(m.action)?m.action:'',dist:Number(m.dist)||2,pitch:Number(m.pitch)||0,fp:m.fp===true}
 this.flush()
 }
 async poll(req){
 const raw=await req.text()
 if(raw.length>2048)return new Response(null,{status:413})
 let m;try{m=JSON.parse(raw)}catch{return new Response(null,{status:400})}
 const reply=x=>Response.json(x,{headers:{'Cache-Control':'no-store'}})
 if(!m||!this.token||m.token!==this.token||!(/^[a-f0-9]{32}$/.test(m.id)))return reply({code:4003})
 let s=this.phone
 if(m.join){
   if(this.pilot&&this.pilot!==m.id)return reply({code:4003})
   s={readyState:1,queue:[],send(data){
     if(typeof data==='string'){const v=JSON.parse(data);if(v.y!=null)this.telemetry=v;else if(this.queue.length<12)this.queue.push(v)}
     else this.frame=data
   },close(){this.readyState=3;clearTimeout(this.watch)}}
   this.control(s,m)
   if(this.phone!==s)return reply({code:4003})
   this.video=s;this.frames=0;send(this.host,{window:1})
   console.log('https-paired',this.sid)
 }else if(!s?.queue||m.key!==this.ticket||m.id!==this.pilot)return reply({code:4001})
 if(m.video){
   if(!s.frame)return new Response(null,{status:204})
   const data=s.frame;s.frame=null;this.frames=0;send(this.host,{credit:true})
   return new Response(data,{headers:{'Cache-Control':'no-store','Content-Type':'application/octet-stream'}})
 }
 clearTimeout(s.watch)
 s.watch=setTimeout(()=>{if(this.phone===s){this.phone=null;this.release();send(this.host,{state:'offline'})}},8000)
 if(!m.join)this.control(s,m)
 const messages=s.queue.splice(0)
 if(s.telemetry){messages.push(s.telemetry);s.telemetry=null}
 return reply({messages})
 }
 flush(){
 // Ordered WSS: cumulative acknowledgements bound in-flight work.
 // Keep only the newest unsent sample while the window is full.
 if(!this.latest||!this.host||this.pending.length>=7)return
 const m=this.latest;this.latest=null
 if(Date.now()-m.at>=350){this.stale++;this.drops++;return}
 m.queueMs=Date.now()-m.queued;this.pending.push(m.seq);this.peak=Math.max(this.peak,this.pending.length);send(this.host,m)
 }
 release(){this.pending=[];this.latest=this.ticket=null;this.video?.close();this.video=null}
 end(){clearTimeout(this.expiry);this.release();this.token=this.pilot=null;this.phone?.close(4003);this.phone=null;send(this.host,{state:'end'})}
}
