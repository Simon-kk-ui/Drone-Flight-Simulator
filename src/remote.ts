import {logFlight} from './flight-log'
import * as T from 'three'
export function connect(on:(live:boolean)=>void){
 const netlify=location.origin===import.meta.env.VITE_PAIR_SITE
 const online=netlify||import.meta.env.MODE==='online'
 const relay=netlify?import.meta.env.VITE_PAIR_RELAY:(location.protocol==='https:'?'wss://':'ws://')+location.host
 let requested=false,alternate=false
 const random=()=>crypto.randomUUID().replaceAll('-','')
 const room=online?random():'',owner=online?random():''
 let pcPing=0,toPC=0,execution=0,arrival=0,offset=0,credits=0
 const remote={live:false,axes:[0,0,0,0],pitch:0,fp:false,dist:1.59,suspend:stop,step,report,video,warm}
 const box=document.createElement('div')
 box.style.cssText='position:fixed;z-index:9999;top:11%;left:12px;background:#102233ee;color:white;padding:9px;border-radius:12px;text-align:center;font:14px sans-serif;pointer-events:auto'
 box.innerHTML='<button id="pair" style="padding:8px;background:#affada;color:#102233;border:none;border-radius:6px">手机遥控 · 生成二维码</button><div id="linkInfo"></div>'
 const button=box.querySelector('button')!,info=box.querySelector('div')!
 const demand=[0,0,0,0], optical=new T.Vector3()
 let s:WebSocket,paired=false,last=0,goal=0,action='',origin=0,seq=-1,stamp=0
 let secret='',attempt=0,neutral=true,beat=0,retries=0,lag:number|null=null,ip=''
 let mobile='未配对',sid='-',late=false,timeouts=0
 function state(next:string,why:string){
 logFlight('relay',sid+' '+mobile+' → '+next+' '+why)
 mobile=next
 }
 const diag=document.createElement('small');box.append(diag)
 if(online||location.port==='5195')setInterval(()=>{
 if(!s)return
 const status=['连接中','已连接','关闭中','断开'][s?.readyState??3]
 const age=beat?Math.floor((Date.now()-beat)/1000):0
 if(beat&&age>=7&&!late&&mobile==='在线'){late=true;logFlight('heartbeat-late',sid+' '+(++timeouts))}
 const fresh=mobile==='在线'&&age<7&&s.readyState===1
 diag.innerText=(alternate?'备用 WS ':'本机 WS ')+status+' · 手机 '+(s.readyState!==1?'未知':mobile)+(directLive()?' · WebRTC 直连':' · 中继')+'\n控制 '+(remote.live?'有效':'未激活')+' · 重试 '+retries+' · '+sid+'\n最后心跳 '+(beat?new Date(beat).toLocaleTimeString()+' ('+age+'秒前)':'—')+' · RTT '+(fresh&&lag!=null?lag+'ms':'—')+(online?'\n'+new URL(alternate?'wss://nuaa-flight-link.pages.dev':relay).hostname+' · '+room.slice(0,6)+' · 电脑 RTT '+(pcPing||'—')+'ms':'')+(ip?'\n地址变更 '+ip:'')
 },1000)
 function stop(){
 neutral=true
 if(remote.live)on(false)
 remote.live=false;remote.axes.fill(0);demand.fill(0);action='';last=0
 }
 let sample=()=>{}
 function open(){
 const gateway=netlify&&alternate?'wss://nuaa-flight-link.pages.dev':relay
 const url=online?gateway+'/ws/'+room+'/host':'ws://'+location.host+'/host'
 const io=new Worker(new URL('./control-io.ts',import.meta.url),{type:'module'})
 const bridge={readyState:0,bufferedAmount:0,send(out:string|Blob){
 if(out instanceof Blob)bridge.bufferedAmount=50000
 io.postMessage({out})
 }}
 s=bridge as unknown as WebSocket
 io.onmessage=({data:m})=>{
 if(s!==bridge as unknown as WebSocket)return
 if(m.event==='open'){bridge.readyState=1;s.onopen?.call(s,new Event('open'))}
 else if(m.event==='sent')bridge.bufferedAmount=0
 else if(m.event==='error')logFlight('host-io-error')
 else if(m.event==='close'){sample=()=>{};bridge.readyState=3;io.terminate();s.onclose?.call(s,new CloseEvent('close',{code:m.code}))}
 else if(m.data){if(m.data.generation)io.postMessage({consumed:true});receive(m.data)}
 }
 const box=!online&&crossOriginIsolated&&typeof SharedArrayBuffer!=='undefined'?new SharedArrayBuffer(104):null
 let epoch=0
 if(box){
 const rev=new Int32Array(box),values=new Float64Array(box,8)
 let consumed=0
 sample=()=>{
 const version=Atomics.load(rev,0)
 if(epoch!==Atomics.load(rev,1)){if(remote.live)stop();return}
 if(version===consumed||version%2)return
 const a=values.slice()
 if(version!==Atomics.load(rev,0)||a[0]!==epoch)return
 consumed=version
 receive({seq:a[1],at:a[2],arrival:a[3],axes:Array.from(a.slice(4,8)),pitch:a[8],dist:a[9],fp:!!a[10],action:a[11]>0?'up':a[11]<0?'down':''})
 }
 }else sample=()=>{}
 io.postMessage({url,online,box,netlify})
 button.disabled=true
 s.onerror=()=>logFlight("host-ws-error")
 s.onopen=()=>{logFlight("host-ws-open");attempt=0;button.disabled=false;if(online)s.send(JSON.stringify({op:"hello",owner,t:Date.now()}));else if(secret)s.send(JSON.stringify({op:'resume',secret}));else info.textContent='等待配对'}
 button.onclick=()=>{requested=false;s.send(JSON.stringify({op:paired?'stop':'pair'}))}
 s.onclose=e=>{closePeer();if(netlify)alternate=!alternate;logFlight("host-ws-close",String(e.code));stop();button.disabled=true;info.textContent='服务断开 · 重试中';setTimeout(open,Math.min(10000,700*2**attempt++))}
 function reset(){secret=ip="";beat=retries=0;lag=null;paired=false;button.textContent='手机遥控 · 生成二维码';info.replaceChildren()}
 let peer:RTCPeerConnection|undefined,dc:RTCDataChannel|undefined
 let directAt=0
 function directLive(){return dc?.readyState==='open'&&performance.now()-directAt<350&&directAt>0}
 function closePeer(){directAt=0;dc=undefined;peer?.close();peer=undefined}
 async function offer(){
   if(!('RTCPeerConnection' in window))return
   const pc=peer=new RTCPeerConnection({iceServers:[]})
   const channel=dc=pc.createDataChannel('flight',{ordered:false,maxRetransmits:0})
   channel.onmessage=e=>{
     if(channel!==dc||!paired||mobile!=='在线'||s.readyState!==1||typeof e.data!=='string'||e.data.length>1024)return
     let v;try{v=JSON.parse(e.data)}catch{return}
     if(!v||!Number.isFinite(v.t))return
     if(v.ping){channel.send(JSON.stringify({echo:v.t,time:Date.now()}));return}
     if(!Number.isSafeInteger(v.seq)||v.seq<=seq||!Number.isFinite(v.at)||Math.abs(Date.now()-v.at)>=350||!Array.isArray(v.axes)||v.axes.length!==4||!v.axes.every(Number.isFinite)||!Number.isFinite(v.pitch)||!Number.isFinite(v.dist))return
     receive({directSample:true,seq:v.seq,at:v.at,axes:v.axes,action:['up','down'].includes(v.action)?v.action:'',pitch:v.pitch,dist:v.dist,fp:v.fp===true})
     if(seq===v.seq)channel.send(JSON.stringify({accepted:v.t}))
   }
   const signal=(rtc:any)=>{if(pc===peer&&s.readyState===1)s.send(JSON.stringify({rtc}))}
   pc.onicecandidate=e=>{if(e.candidate)signal({ice:e.candidate})}
   await pc.setLocalDescription(await pc.createOffer());signal({desc:pc.localDescription})
 }
 function receive(m:any){
 if(m.rtc){const pc=peer;if(pc)(m.rtc.desc?pc.setRemoteDescription(m.rtc.desc):pc.addIceCandidate(m.rtc.ice)).catch(()=>{});return}
 if(m.state){closePeer();if(m.direct&&location.hostname==='simon-kk-ui.github.io')offer().catch(closePeer)}

 if(m.epoch!==undefined)epoch=m.epoch
 if(m.pcPing!==undefined){pcPing=m.pcPing;return}
 if(m.clockOffset!==undefined){offset=m.clockOffset;return}
 if(m.gap){if(directLive())return;stop();info.textContent='控制包中断 · 等待回中';return}
 if(m.window){credits=m.window;return}
 if(m.credit){credits=Math.min(3,credits+1);return}
 if(m.address){ip=m.address;return}
 if(m.beat){logFlight('phone-heartbeat',sid+' relay='+m.beat+' previousRTT='+m.rtt+' retry='+m.retry);late=false;beat=m.beat;lag=m.rtt;retries=m.retry;return}
 if(netlify&&requested&&m.state==='end'){
   requested=false
   s.send(JSON.stringify({op:'pair'}))
   return
 }
 if(m.qr){
 if(online){
   const fragment=new URL(m.url).hash
   if(!fragment.startsWith('#'+room+'.')||!/^#[a-f0-9]{32}\.[a-f0-9]{32}$/.test(fragment))return
   m.url=new URL(import.meta.env.BASE_URL+'remote/'+fragment,location.origin).href
 }
 sid=m.sid;state("等待扫码","pair");secret=m.secret;
 paired=true;button.textContent='取消配对'
 info.innerHTML='<p>同一 Wi-Fi 扫码 · 两分钟有效</p><a><img style="display:block;margin:auto"></a><p>请勿分享配对链接</p>'
 info.querySelector('a')!.href=m.url;if(online){
 info.querySelector('p')!.textContent='手机扫码 · 两分钟有效'
 const img=info.querySelector('img')!
 import('qrcode').then(q=>q.default.toDataURL(m.url,{width:230})).then(url=>img.src=url)
 }else info.querySelector('img')!.src=m.qr
 }else if(m.state){
 state(m.state==="online"?"在线":m.state==="end"?"未配对":"离线",m.state+" "+(m.code??"")+" "+(m.cause??""));lag=null;logFlight("phone-"+m.state);stop();seq=-1
 if(m.state==='end')reset()
 else if(paired){button.textContent=m.state==='online'?'断开手机':'取消配对';info.textContent=m.state==='online'?'正在同步':'手机离线 · 等待重连，点击画面接管'}
 }else if(m.seq>seq&&Math.abs(Date.now()-m.at)<350&&!document.hidden){
 if(!box&&last&&performance.now()-last>360){logFlight('control-stale',sid);stop();info.textContent='控制暂停 · 等待摇杆回中'}
 if(neutral){
 if(m.action||m.axes.some((x:number)=>x!==0)){s.send(JSON.stringify({reset:true}));return}
 neutral=false
 }
 directAt=m.directSample?performance.now():0;arrival=m.arrival??Date.now();toPC=Math.round(arrival-m.at);seq=m.seq;last=performance.now()-Math.max(0,Date.now()-(m.arrival??Date.now()))
 if(!remote.live){on(true);remote.live=true}
 m.axes.forEach((x:number,i:number)=>demand[i]=T.MathUtils.clamp(x,-1,1))
 goal=T.MathUtils.clamp(m.pitch,-Math.PI/2,Math.PI/6)
 remote.fp=m.fp;remote.dist=T.MathUtils.clamp(m.dist,1.1,5)
 if(action!==m.action){action=m.action;origin=NaN}
 
 const label='手机已连接 · '+(remote.fp?'FPV':'TPP');if(info.textContent!==label)info.textContent=label
 }
 }
 }
 if(online||location.host==='127.0.0.1:5195'){
   document.body.append(box)
   if(netlify){
     button.onclick=()=>{requested=true;info.textContent='正在连接公网遥控服务…';open()}
   }else open()
 }
 function step(dt:number,y:number,ground:boolean){
 sample()
 if(!remote.live)return
 if(performance.now()-last>360||document.hidden){logFlight('control-timeout',String(Math.round(performance.now()-last)));stop();info.textContent='控制数据过期 · 悬停中，点击画面接管';return}
 if(arrival){execution=Date.now()-arrival;arrival=0}
 remote.pitch=goal // CameraPitch already damps the physical joint
 for(let i=0;i<4;i++){
 // The physics integrator already damps velocity. Stop feeding stale demand on release.
 const a=demand[i]===0?0:T.MathUtils.damp(remote.axes[i],demand[i],i===0?38:60,dt)
 remote.axes[i]=Math.abs(a)<.001?0:a
 }
 if(Number.isNaN(origin))origin=y
 if(action==='up')remote.axes[1]=y-origin<1.5?-.15:0
 if(action==='down')remote.axes[1]=ground?0:.14
 }
 function report(lens:T.Object3D,y:number,speed:number,ground:boolean){
 if(!remote.live||performance.now()-stamp<(online?75:40))return
 lens.getWorldDirection(optical)
 const pitch=Math.atan2(-optical.y,Math.hypot(optical.x,optical.z))
 if(s.readyState===1){
 stamp=performance.now()
 const direct=directLive()&&dc&&dc.bufferedAmount<2048
 const transport=direct?dc!:s
 transport.send(JSON.stringify({directReport:!!direct,sentAt:Date.now()+(direct?0:offset),toPC,execution,pcPing,y,speed,ground,pitch,fp:remote.fp,done:action==='up'?y-origin>=1.5:action==='down'&&ground}))
 }
 }
 const cam=new T.PerspectiveCamera(62,16/9,.025,5000)
 let width=online?768:960,height=online?432:540,slow=0,fast=0,resize=0
 const rt=new T.WebGLRenderTarget(width,height,{colorSpace:T.SRGBColorSpace})
 const pool=[new Uint8Array(width*height*4),new Uint8Array(width*height*4)]
 let busy=0,sent=0,prev=0,mix=0
 let worker:Worker|undefined
 // Initialize the independent render pass before the first in-flight FPV switch.
 let primed=false
 function warm(renderer:T.WebGLRenderer,scene:T.Scene,camera:T.PerspectiveCamera){
   if(primed||!paired)return
   const previous=renderer.getRenderTarget()
   try{
     renderer.setRenderTarget(rt)
     renderer.render(scene,camera)
     primed=true
   }finally{renderer.setRenderTarget(previous)}
 }
 let copyOK=true
 function encode(t:number,pixels:Uint8Array|ImageBitmap){
 if(!worker){
 worker=new Worker(new URL('./phone-codec.ts',import.meta.url),{type:'module'})
 worker.onmessage=({data})=>{
 if(data.pixels)pool.push(data.pixels);busy--
 const age=Date.now()-data.t
 slow=age>120?slow+1:Math.max(0,slow-1)
 fast=age<65?fast+1:0
 if(width===960&&slow>=5)resize=768
 if(!online&&width===768&&fast>=60)resize=960
 if((!online||credits>0)&&data.jpg&&remote.live&&s.readyState===1&&sent<data.t&&s.bufferedAmount<48000){
 if(online)credits--;sent=data.t
 const header=new ArrayBuffer(8);new DataView(header).setFloat64(0,data.t+offset)
 s.send(new Blob([header,data.jpg]))
 }
 }
 }
 if(pixels instanceof Uint8Array)worker.postMessage({t,pixels,width,height},[pixels.buffer])
 else worker.postMessage({t,bitmap:pixels,width,height},[pixels])
 }
 function video(renderer:T.WebGLRenderer,scene:T.Scene,drone:T.Object3D,lens:T.Object3D,pos:T.Vector3,forward:T.Vector3,update:(cam:T.PerspectiveCamera)=>void,limit:(ray:T.Ray,d:number)=>number,desktop:T.PerspectiveCamera){
 if((online&&credits<=busy)||!remote.live||busy>=1||performance.now()-prev<32||s.bufferedAmount>64000)return
 if(netlify&&!busy){
 const weak=alternate||pcPing>175||(lag!=null&&lag>175)
 if(weak&&width>480)resize=480
 if(!weak&&pcPing<125&&lag!=null&&lag<125&&width<768)resize=768
 }
 if(resize){
 if(busy)return
 width=resize;height=width*9/16
 rt.setSize(width,height)
 pool.splice(0,2,new Uint8Array(width*height*4),new Uint8Array(width*height*4))
 resize=slow=fast=0
 }
 const t=Date.now(),dt=Math.min(.1,(performance.now()-prev)/1000);prev=performance.now()
 mix=T.MathUtils.clamp(mix+(remote.fp?1:-1)*dt*3,0,1)
 const k=mix*mix*(3-2*mix)
 // Independent follow pose, matching the desktop default only when both views agree.
 const look=forward.clone().multiplyScalar(Math.cos(.12));look.y=-Math.sin(.12)
 const dir=look.clone().multiplyScalar(-1.48);dir.y+=.42
 const distance=dir.length()+remote.dist-1.59
 dir.normalize()
 cam.position.copy(pos).addScaledVector(dir,Math.max(.2,limit(new T.Ray(pos,dir),distance+.25)-.25))
 cam.lookAt(pos.clone().addScaledVector(look,.46))
 cam.position.lerp(lens.getWorldPosition(new T.Vector3()),k)
 const orientation=lens.getWorldQuaternion(new T.Quaternion())
 cam.quaternion.slerp(orientation,k)
 if(k===1)cam.quaternion.copy(orientation)
 if(location.search==='?verify')button.dataset.error=String(cam.quaternion.angleTo(orientation))
 // Center crop preserves the phone's 62 degree vertical field of view.
 const canvas=renderer.domElement
 const h=Math.round(canvas.height*Math.tan(cam.fov*Math.PI/360)/Math.tan(desktop.fov*Math.PI/360))
 const w=Math.round(h*cam.aspect)
 if(primed&&copyOK&&k===0&&drone.visible&&w<=canvas.width&&h<=canvas.height&&
    cam.position.distanceToSquared(desktop.position)<1e-8&&cam.quaternion.angleTo(desktop.quaternion)<1e-5&&typeof createImageBitmap==='function'){
   busy++
   createImageBitmap(canvas,Math.floor((canvas.width-w)/2),Math.floor((canvas.height-h)/2),w,h)
     .then(bitmap=>encode(t,bitmap)).catch(()=>{busy--;copyOK=false})
   return
 }
 const visible=drone.visible;drone.visible=cam.position.distanceTo(pos)>.42
 cam.far=24000;cam.updateProjectionMatrix()
 update(cam)
 renderer.setRenderTarget(rt)
 try{
   renderer.render(scene,cam)
   primed=true
 }finally{
   renderer.setRenderTarget(null)
   drone.visible=visible
 }
 const pixels=pool.pop()!
 busy++
 renderer.readRenderTargetPixelsAsync(rt,0,0,width,height,pixels).then(()=>encode(t,pixels)).catch(()=>{pool.push(pixels);busy--})
 }
 return remote
}

