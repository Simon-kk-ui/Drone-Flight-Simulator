export function logFlight(event:string,detail=''){
 const entry={time:new Date().toISOString(),event,detail:detail.replace(/#[a-f0-9]{48}/gi,'#hidden').slice(0,240)}
 console.info('[flight]',entry.time,event,entry.detail)
 try{
 const key='flight.events'
 const list=JSON.parse(sessionStorage.getItem(key)||'[]')
 sessionStorage.setItem(key,JSON.stringify([...list.slice(-99),entry]))
 }catch{}
}
logFlight('navigation',(performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming)?.type)
window.addEventListener('pagehide',()=>logFlight('pagehide'))
window.addEventListener('error',e=>logFlight('error',e.message||'resource'))
window.addEventListener('unhandledrejection',e=>logFlight('rejection',String(e.reason)))
