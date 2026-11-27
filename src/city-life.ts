import * as THREE from 'three';

export type LightAnchor = { x: number; z: number; color: number; size: number; height: number };
function radialTexture() {
  const data = new Uint8Array(64 * 64 * 4);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    const r = Math.hypot((x - 31.5) / 31.5, (y - 31.5) / 31.5);
    data.set([255, 255, 255, Math.round(Math.max(0, 1 - r) ** 2 * 255)], (y * 64 + x) * 4);
  }
  const texture = new THREE.DataTexture(data, 64, 64); texture.needsUpdate = true; return texture;
}

export function createCityLife(scene: THREE.Scene, anchors: LightAnchor[]) {
  const texture = radialTexture();
  const poolsMaterial = new THREE.MeshBasicMaterial({ map: texture, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const glowMaterial = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { night: { value: 0 } },
    vertexShader: `varying vec2 uvGlow;varying vec3 colorGlow;
      void main(){uvGlow=uv;colorGlow=instanceColor;vec4 center=modelViewMatrix*instanceMatrix*vec4(0.,0.,0.,1.);center.xy+=position.xy*2.8;gl_Position=projectionMatrix*center;}`,
    fragmentShader: `uniform float night;varying vec2 uvGlow;varying vec3 colorGlow;void main(){float r=length(uvGlow-.5)*2.;float a=pow(max(0.,1.-r),3.);gl_FragColor=vec4(colorGlow, a*night*.65);}`,
  });
  const cells = new Map<string, LightAnchor[]>(), chunks: THREE.InstancedMesh[] = [];
  const dummy = new THREE.Object3D(), color = new THREE.Color();
  for (const anchor of anchors) {
    const key = `${Math.floor(anchor.x / 400)},${Math.floor(anchor.z / 400)}`;
    if (!cells.has(key)) cells.set(key, []); cells.get(key)!.push(anchor);
  }
  const plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  for (const group of cells.values()) {
    const pools = new THREE.InstancedMesh(plane, poolsMaterial, group.length);
    const glows = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), glowMaterial, group.length);
    group.forEach((anchor, i) => {
      dummy.position.set(anchor.x, 4.49, anchor.z); dummy.rotation.set(0, 0, 0); dummy.scale.set(anchor.size, 1, anchor.size * 1.25); dummy.updateMatrix(); pools.setMatrixAt(i, dummy.matrix);
      dummy.position.y = anchor.height; dummy.scale.set(1, 1, 1); dummy.updateMatrix(); glows.setMatrixAt(i, dummy.matrix);
      pools.setColorAt(i, color.set(anchor.color)); glows.setColorAt(i, color);
    });
    pools.computeBoundingSphere(); glows.computeBoundingSphere(); pools.renderOrder = 2; glows.renderOrder = 3;
    scene.add(pools, glows); chunks.push(pools, glows);
  }
  // Only four nearby lights illuminate actual geometry. All other fixtures use instanced pools / halos.
  const localLights = Array.from({ length: 4 }, () => { const light = new THREE.PointLight(0xffd29b, 0, 22, 2); light.visible = false; scene.add(light); return light; });
  let lastLights = -1;
  const trafficCount = 36;
  const body = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color: 0xffffff }), trafficCount);
  const cabin = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color: 0x536a73 }), trafficCount);
  const lamps = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffe5a6, toneMapped: false }), trafficCount * 2);
  const wheels = new THREE.InstancedMesh(new THREE.CylinderGeometry(.38, .38, .22, 8).rotateZ(Math.PI/2), new THREE.MeshLambertMaterial({color:0x252c2c}), trafficCount*4);
  body.instanceMatrix.setUsage(THREE.DynamicDrawUsage); cabin.instanceMatrix.setUsage(THREE.DynamicDrawUsage); lamps.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  body.frustumCulled = cabin.frustumCulled = lamps.frustumCulled = wheels.frustumCulled = false;
  wheels.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(body, cabin, lamps, wheels);
  const dynamicBounds = Array.from({ length: trafficCount }, () => new THREE.Box3());
  const paths = [
    { minX: -997, maxX: -603, minZ: -147, maxZ: 287 },
    { minX: -1047, maxX: -603, minZ: 353, maxZ: 797 },
    { minX: -1797, maxX: -1283, minZ: -597, maxZ: 597 },
  ];
  const vehicles = Array.from({ length: trafficCount }, (_, i) => ({ path: paths[i % 3], speed: 5 + i % 5 * 1.2, offset: i * 107, bus: i % 11 === 0 }));
  const actual = new THREE.Vector3(), direction = new THREE.Vector3();
  function traffic(time: number, night: number) {
    vehicles.forEach((vehicle, i) => {
      const p = vehicle.path, width = p.maxX - p.minX, depth = p.maxZ - p.minZ, perimeter = 2 * (width + depth);
      const s = (time * vehicle.speed + vehicle.offset) % perimeter;
      if (s < width) { actual.set(p.minX + s, 5, p.minZ); direction.set(1, 0, 0); }
      else if (s < width + depth) { actual.set(p.maxX, 5, p.minZ + s - width); direction.set(0, 0, 1); }
      else if (s < width * 2 + depth) { actual.set(p.maxX - s + width + depth, 5, p.maxZ); direction.set(-1, 0, 0); }
      else { actual.set(p.minX, 5, p.maxZ - s + width * 2 + depth); direction.set(0, 0, -1); }
      const length = vehicle.bus ? 10 : 4.5, h = vehicle.bus ? 2.5 : 1.1;
      actual.y = 4.8 + h / 2;
      dummy.position.copy(actual); dummy.rotation.set(0, Math.atan2(direction.x, direction.z), 0); dummy.scale.set(2.2, h, length); dummy.updateMatrix(); body.setMatrixAt(i, dummy.matrix);
      body.setColorAt(i, color.set(vehicle.bus ? 0xc5b58a : [0xd7d7cf, 0x6e8892, 0x9b6d52, 0x7b4140, 0x5d6963][i % 5]));
      dummy.position.y += h * .6; dummy.scale.set(1.9, vehicle.bus ? .9 : .7, length * .58); dummy.updateMatrix(); cabin.setMatrixAt(i, dummy.matrix);
      for (let axle=0;axle<2;axle++) for (let side=0;side<2;side++) {
        dummy.position.copy(actual).addScaledVector(direction,(axle?1:-1)*length*.29);
        dummy.position.x+=direction.z*(side?1:-1)*1.12;dummy.position.z-=direction.x*(side?1:-1)*1.12;
        dummy.position.y=4.8;dummy.scale.set(1,1,1);dummy.updateMatrix();wheels.setMatrixAt(i*4+axle*2+side,dummy.matrix);
      }
      for (const side of [-1, 1]) {
        dummy.position.copy(actual).addScaledVector(direction, length / 2 + .04);
        dummy.position.x += direction.z * side * .7; dummy.position.z -= direction.x * side * .7;
        dummy.scale.set(.5, .2, .12); dummy.updateMatrix(); lamps.setMatrixAt(i * 2 + Number(side > 0), dummy.matrix);
      }
      const ex = Math.abs(direction.x) > .5 ? length / 2 : 1.3, ez = Math.abs(direction.z) > .5 ? length / 2 : 1.3;
      dynamicBounds[i].min.set(actual.x - ex, 4.4, actual.z - ez); dynamicBounds[i].max.set(actual.x + ex, 4.8 + h + (vehicle.bus ? 1 : .8), actual.z + ez);
    });
    body.instanceMatrix.needsUpdate = cabin.instanceMatrix.needsUpdate = lamps.instanceMatrix.needsUpdate = true; body.instanceColor!.needsUpdate = true;
    wheels.instanceMatrix.needsUpdate=true;
    lamps.visible = night > .1;
  }
  traffic(0, 0);
  return {
    dynamicBounds, anchors, localLights,
    update(time: number, view: THREE.Vector3, night: number) {
      poolsMaterial.opacity = night * .42; glowMaterial.uniforms.night.value = night;
      for (const chunk of chunks) chunk.visible = night > .015;
      traffic(time, night);
      if (time - lastLights > .2 || time < lastLights) {
        lastLights = time;
        const nearby: LightAnchor[] = [], cx = Math.floor(view.x / 400), cz = Math.floor(view.z / 400);
        for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) nearby.push(...(cells.get(`${cx + dx},${cz + dz}`) ?? []));
        nearby.sort((a, b) => (a.x - view.x) ** 2 + (a.z - view.z) ** 2 - (b.x - view.x) ** 2 - (b.z - view.z) ** 2);
        localLights.forEach((light, i) => { const anchor = nearby[i]; light.userData.attached = Boolean(anchor); if (anchor) { light.position.set(anchor.x, anchor.height, anchor.z); light.color.set(anchor.color); } });
      }
      for (const light of localLights) { light.visible = night > .015; light.intensity = light.userData.attached ? night * 65 : 0; }
    },
  };
}
