import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { spawn } from 'node:child_process';
import { mkdir, writeFile, readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

// Local QA only: inject observability at the Vite boundary, never into production builds.
const root = process.cwd(), output = path.join(root, '.qa');
await mkdir(path.join(output, 'downloads'), { recursive: true });
const server = await createServer({
  server: { host: '127.0.0.1', port: 5180, strictPort: true },
  plugins: [{ name: 'urban-flight-browser-qa', enforce: 'pre', transform(code, id) {
    if (!id.replaceAll('\\', '/').endsWith('/src/main.ts')) return;
    return `${code}\nwindow.__urbanQA = { scene, world, camera, renderer, drone, position, velocity, keys, explorer, rotorAudio, atmosphere, ocean, wind,
      get active(){return active}, setActive(value){active=value}, get firstPerson(){return firstPerson}, get elapsed(){return elapsed}, get screenshotBusy(){return screenshotBusy} };`;
  } }],
});
await server.listen();
const browser = process.env.URBAN_BROWSER ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const edge = spawn(browser, ['--headless', '--disable-gpu', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--remote-debugging-port=9334', `--user-data-dir=${path.join(output, 'edge-archipelago')}`, '--no-first-run', 'http://127.0.0.1:5180/'], { windowsHide: true, stdio: 'ignore' });
let ws;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const watchdog = setTimeout(() => { edge.kill(); process.exit(1); }, 360000);
try {
  let targets;
  for (let i = 0; i < 60; i++) {
    try { targets = await (await fetch('http://127.0.0.1:9334/json')).json(); if (targets.some(t => t.type === 'page')) break; } catch {}
    await delay(250);
  }
  ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
  await new Promise(resolve => ws.addEventListener('open', resolve, { once: true }));
  let id = 0; const pending = new Map(), errors = [];
  ws.addEventListener('message', event => {
    const m = JSON.parse(event.data);
    if (m.id) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(m.error) : p.resolve(m.result); }
    if (m.method === 'Runtime.exceptionThrown') errors.push(JSON.stringify(m.params.exceptionDetails));
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map(arg => arg.value ?? arg.description).join(' '));
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => { const n = ++id; const timer=setTimeout(()=>{pending.delete(n);reject(new Error('CDP timeout: '+method));},45000);pending.set(n, { resolve:value=>{clearTimeout(timer);resolve(value)}, reject:error=>{clearTimeout(timer);reject(error)} }); ws.send(JSON.stringify({ id: n, method, params })); });
  const evaluate = async expression => {
    const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  };
  const waitSimulation = async seconds => {
    const start = await evaluate('window.__urbanQA.elapsed'), deadline = Date.now() + 45000;
    while (Date.now() < deadline) { await delay(100); if (await evaluate('window.__urbanQA.elapsed') - start >= seconds) return; }
    throw new Error('Software-rendering test did not advance simulation in time');
  };
  const screenshot = async name => { const result = await send('Page.captureScreenshot', { format: 'png' }); await writeFile(path.join(output, name), Buffer.from(result.data, 'base64')); };
  await send('Runtime.enable');
  await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: path.join(output, 'downloads') });
  await send('Emulation.setDeviceMetricsOverride', { width: 960, height: 600, deviceScaleFactor: 1, mobile: false });
  for (let i = 0; i < 60; i++) { if (await evaluate('Boolean(window.__urbanQA)')) break; await delay(250); }
  assert(await evaluate('Boolean(window.__urbanQA)'), 'main application must initialize');
  await delay(1500);
  console.log('Initialized: HUD, map and WebGL scene');
  assert.equal(await evaluate('document.querySelectorAll(".poi-row").length'), await evaluate('window.__urbanQA.explorer.pois.length'));
  assert.equal(await evaluate('document.querySelectorAll("#instruments b").length'), 8);
  console.log('Initial render status:',await evaluate('({calls:window.__urbanQA.renderer.info.render.calls,errors:'+JSON.stringify(errors)+'})'));
  if(errors.length)console.log('Initial browser errors:',errors);
  await screenshot('archipelago-menu.png');
  console.log('Menu screenshot saved');

  // Start through the real pointer-lock handler; V and Esc use the original handlers.
  await evaluate('document.querySelector("#start").click()'); await delay(700);
  const lockSupported = await evaluate('Boolean(document.pointerLockElement)');
  if (!lockSupported) await evaluate('window.__urbanQA.setActive(true);document.querySelector("#panel").hidden=true');
  const key = async (code, type = 'keydown') => evaluate(`document.dispatchEvent(new KeyboardEvent(${JSON.stringify(type)}, {code:${JSON.stringify(code)},bubbles:true}))`);
  await key('KeyV'); assert.equal(await evaluate('window.__urbanQA.firstPerson'), true); await key('KeyV', 'keyup');
  await key('KeyV'); assert.equal(await evaluate('window.__urbanQA.firstPerson'), false); await key('KeyV', 'keyup');
  await evaluate('window.__urbanQA.position.copy(window.__urbanQA.world.spawn);window.__urbanQA.position.y+=18;window.__urbanQA.velocity.set(0,0,0)');
  await key('KeyW'); await waitSimulation(.25);
  assert(await evaluate('window.__urbanQA.velocity.length()') > 1, 'W must accelerate');
  await key('KeyW', 'keyup');
  const beforeBraking = await evaluate('window.__urbanQA.velocity.length()'); await waitSimulation(.5);
  assert(await evaluate('window.__urbanQA.velocity.length()') < beforeBraking * .65, 'release must smoothly decelerate');
  await evaluate('window.__urbanQA.velocity.set(0,0,0);window.__urbanQA.keys.clear();window.__urbanQA.position.copy(window.__urbanQA.world.spawn)');
  if (lockSupported) { await evaluate('document.exitPointerLock()'); await delay(200); assert.equal(await evaluate('window.__urbanQA.active'), false); assert.equal(await evaluate('document.querySelector("#panel").hidden'), false); }
  await evaluate('window.__urbanQA.setActive(false);document.querySelector("#panel").hidden=true');
  await screenshot('archipelago-flight.png');
  console.log(`Flight regression passed; actual pointer lock: ${lockSupported}`);

  // Exercise audio activation and thrust response without depending on a speaker device.
  await evaluate('document.querySelector("#audio-toggle").click()'); await delay(200);
  assert.equal(await evaluate('window.__urbanQA.rotorAudio.enabled'), true);
  const low = await evaluate('window.__urbanQA.rotorAudio.update(.2,true);window.__urbanQA.rotorAudio.motors[0].frequency.value');
  await evaluate('window.__urbanQA.rotorAudio.update(.95,true)'); await delay(150);
  assert(await evaluate('window.__urbanQA.rotorAudio.motors[0].frequency.value') >= low);
  await evaluate('document.querySelector("#audio-toggle").click()');

  // Place above the unobstructed lighthouse target and use the real F action.
  await evaluate(`(()=>{const q=window.__urbanQA;const poi=q.explorer.pois.find(p=>p.id==='lighthouse');q.position.copy(poi.position).add({x:0,y:30,z:90});q.camera.position.copy(q.position);q.camera.lookAt(poi.position);q.explorer.visited.delete(poi.id);document.querySelector('#check-in').click();})()`);
  assert(await evaluate('window.__urbanQA.explorer.visited.has("lighthouse")'), 'F action must record a visible nearby landmark');
  assert(await evaluate('JSON.parse(localStorage.getItem("urban-flight.visits.v1")).includes("lighthouse")'), 'collection must persist');
  const existingDownloads = new Set(await readdir(path.join(output, 'downloads')));
  await evaluate('document.querySelector("#photo").click()');
  let files = [];
  for (let i = 0; i < 120; i++) { await delay(250); files = (await readdir(path.join(output, 'downloads'))).filter(name => name.endsWith('.png') && !existingDownloads.has(name)); if (files.length) break; }
  assert(files.length > 0, 'P action must download a PNG');
  const png = await readFile(path.join(output, 'downloads', files.at(-1))); assert.equal(png.subarray(1, 4).toString(), 'PNG'); assert(png.length > 10000);
  console.log('Audio, persisted check-in and PNG download passed');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });

  await evaluate(`(async()=>{const q=window.__urbanQA;const T=await import('/node_modules/.vite/deps/three.js');const camera=new T.PerspectiveCamera(51,1440/900,1,24000);camera.position.set(650,1200,1850);camera.lookAt(-800,20,0);const render=q.renderer.render.bind(q.renderer);q.renderer.setPixelRatio(1);q.originalRender=render;q.captureCamera=camera;q.renderer.render=(scene)=>{const visible=q.drone.visible;q.drone.visible=false;render(scene,camera);q.drone.visible=visible;};document.querySelector('#app').style.visibility='hidden';})()`);
  await delay(700); await screenshot('city-aerial.png');
  const cityAerial = await evaluate('({calls:window.__urbanQA.renderer.info.render.calls,triangles:window.__urbanQA.renderer.info.render.triangles})');
  console.log('City aerial render:', cityAerial);
  await evaluate('window.__urbanQA.captureCamera.position.set(-795,35,270);window.__urbanQA.captureCamera.lookAt(-800,15,-80);window.__urbanQA.position.set(-795,35,270)');
  await delay(400); await screenshot('city-flight.png');
  await evaluate('window.__urbanQA.captureCamera.position.set(-720,38,780);window.__urbanQA.captureCamera.lookAt(-820,16,680);window.__urbanQA.position.set(-720,38,780)');
  await delay(400); await screenshot('city-detail.png');
  const cityDetail = await evaluate('({calls:window.__urbanQA.renderer.info.render.calls,triangles:window.__urbanQA.renderer.info.render.triangles})');
  await evaluate('window.__urbanQA.captureCamera.position.set(-1350,90,-210);window.__urbanQA.captureCamera.lookAt(-1550,10,-430);window.__urbanQA.position.set(-1350,90,-210)');
  await delay(400); await screenshot('city-campus.png');
  const islandViews = [
    {name:'alpine',eye:[-700,1250,-1450],target:[-2200,170,-3020]},
    {name:'resort',eye:[4030,1050,3670],target:[2600,10,2200]},
    {name:'industry',eye:[4300,1120,-450],target:[2600,15,-1750]},
    {name:'alpine-valley',eye:[-2060,160,-2330],target:[-1980,150,-2900]},
    {name:'resort-marina',eye:[3650,100,2630],target:[3380,12,2330]},
    {name:'industry-quay',eye:[3750,140,-2070],target:[3350,35,-2000]},
  ];
  const islandRenders=[];
  for(const view of islandViews){
    await evaluate(`(()=>{const q=window.__urbanQA;q.captureCamera.position.set(${view.eye.join(',')});q.captureCamera.lookAt(${view.target.join(',')});q.position.set(${view.eye.join(',')});})()`);
    await delay(500);await screenshot(`island-${view.name}.png`);
    islandRenders.push({name:view.name,...await evaluate('({calls:window.__urbanQA.renderer.info.render.calls,triangles:window.__urbanQA.renderer.info.render.triangles})')});
  }
  console.log('Island render budgets:',islandRenders);
  await evaluate('window.__urbanQA.renderer.render=window.__urbanQA.originalRender;document.querySelector("#app").style.visibility=""');

  // Override only the renderer camera in QA to inspect the actual animated application world.
  await evaluate(`(async()=>{const q=window.__urbanQA;const T=await import('/node_modules/.vite/deps/three.js');const camera=new T.PerspectiveCamera(43,1440/900,1,24000);camera.position.set(6500,6200,7500);camera.lookAt(0,0,-600);const render=q.renderer.render.bind(q.renderer);q.originalRender=render;q.renderer.render=(scene)=>render(scene,camera);q.overviewCamera=camera;document.querySelector('#toast').classList.remove('show');})()`);
  await delay(500); await screenshot('archipelago-day.png');
  const dayCalls = await evaluate('window.__urbanQA.renderer.info.render.calls');
  await evaluate('document.querySelector("#day-toggle").click()');
  for (let i = 0; i < 50; i++) { await delay(100); if (await evaluate('window.__urbanQA.ocean.mesh.material.uniforms.night.value') > .9) break; }
  assert(await evaluate('window.__urbanQA.ocean.mesh.material.uniforms.night.value') > .8);
  await screenshot('archipelago-night.png');
  await evaluate('window.__urbanQA.renderer.render=(scene)=>{window.__urbanQA.drone.visible=false;window.__urbanQA.originalRender(scene,window.__urbanQA.captureCamera)};window.__urbanQA.captureCamera.position.set(-795,15,135);window.__urbanQA.captureCamera.lookAt(-800,11,-80);window.__urbanQA.position.set(-795,15,135);document.querySelector("#app").style.visibility="hidden"');
  await delay(1000); await screenshot('city-night-street.png');
  const nightLighting = await evaluate('({fixtures:window.__urbanQA.world.city.life.anchors.length,pointLights:window.__urbanQA.world.city.life.localLights.length,calls:window.__urbanQA.renderer.info.render.calls})');
  assert(nightLighting.fixtures>600 && nightLighting.pointLights===4);
  for(const [name,eye,target] of [
    ['resort',[2930,65,2550],[2820,15,2350]],
    ['industry',[3440,100,-1970],[3100,15,-1970]],
    ['alpine',[-2250,70,-2070],[-2290,25,-2250]],
  ]){
    await evaluate(`(()=>{const q=window.__urbanQA;q.captureCamera.position.set(${eye.join(',')});q.captureCamera.lookAt(${target.join(',')});q.position.set(${eye.join(',')});})()`);
    await delay(500);await screenshot(`island-${name}-night.png`);
  }
  await evaluate('document.querySelector("#app").style.visibility=""');

  await evaluate('window.__urbanQA.renderer.render=window.__urbanQA.originalRender;window.__urbanQA.position.copy(window.__urbanQA.world.spawn)');
  await delay(900); await screenshot('archipelago-night-flight.png');
  console.log('Day/night and overview rendered:', { dayCalls, errors });
  assert.equal(errors.length, 0, 'browser must report no WebGL shader or JavaScript errors');
  const report = { softwareRenderer: true, viewport: [1280, 800], pointerLock: lockSupported, cityAerial, cityDetail, nightLighting, islandRenders, world: await evaluate('window.__urbanQA.world.stats'), browserErrors: errors, checks: ['original views and pointer lock', 'movement and smooth braking', 'audio thrust response', 'persisted landmark check-in', 'new PNG download', 'day and night WebGL render'] };
  await writeFile(path.join(output, 'city-validation.json'), JSON.stringify(report, null, 2));
  console.log('Browser checks passed. Software rendering is not a target-hardware FPS benchmark.');
} finally { clearTimeout(watchdog); ws?.close(); edge.kill(); await server.close(); }
