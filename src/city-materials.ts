import * as THREE from 'three';

export type CitySurface = 'brick' | 'stone' | 'glass' | 'bronze' | 'copper' | 'roof' | 'paving' | 'road' | 'wood' | 'metal' | 'leaf' | 'paint' | 'lamp' | 'shop' | 'coolLamp';

// One repeat represents one 3.6 m window bay / floor. No fetched textures.
function facade(style: 'brick' | 'stone' | 'glass' | 'bronze') {
  const size = 128, diffuse = new Uint8Array(size * size * 4), emissive = new Uint8Array(diffuse.length);
  const tint = style === 'brick' ? [153, 88, 60] : style === 'stone' ? [196, 186, 157] : style === 'bronze' ? [154, 116, 72] : [87, 117, 127];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const row = Math.floor(y / 8), mortar = y % 8 === 0 || (x + row % 2 * 16) % 32 === 0;
    const noise = ((x * 13 + y * 23 + (x * y) % 17) % 13) - 6;
    let c = tint.map(v => v + noise);
    if (style === 'brick' && mortar) c = [119, 106, 87];
    if (style === 'stone' && (y % 32 === 0 || x % 64 === 0)) c = [153, 148, 133];
    const modern = style === 'glass' || style === 'bronze';
    const opening = style === 'bronze' ? x > 18 && x < 110 && y > 18 && y < 110 : modern ? x > 5 && x < 121 && y > 7 && y < 117 : x > 26 && x < 101 && y > 20 && y < 110;
    const frame = modern ? x < 9 || x > 118 || y < 11 || y > 114 || Math.abs(x - 64) < 2 : Math.abs(x - 64) < 2 || Math.abs(y - 68) < 2;
    if (opening) {
      const reflected = Math.round(y * .2);
      c = frame ? [46, 52, 52] : [84 + reflected, 109 + reflected, 123 + reflected];
      if (!frame) emissive.set([255, 177 + (x % 3) * 8, 82, 255], (y * size + x) * 4);
    }
    if (!modern && y >= 16 && y <= 20 && x > 22 && x < 105) c = [196, 181, 152];
    diffuse.set([...c, 255], (y * size + x) * 4);
  }
  const texture = (data: Uint8Array) => {
    const t = new THREE.DataTexture(data, size, size); t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
  };
  const material = new THREE.MeshLambertMaterial({ map: texture(diffuse), emissiveMap: texture(emissive), emissive: 0xffffff, emissiveIntensity: 0 });
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'varying float citySeed;\n' + shader.vertexShader;
    shader.fragmentShader = 'varying float citySeed;\n' + shader.fragmentShader;
    shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `
      #include <uv_vertex>
      citySeed=0.;
      #ifdef USE_INSTANCING
        citySeed=floor(fract(dot(instanceMatrix[3].xz,vec2(.0137,.0191)))*64.);
        vec3 buildingSize=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
        float width=abs(normal.z)>.5?buildingSize.x:buildingSize.z;
        vMapUv=uv*vec2(max(1.,floor(width/3.6+.5)),max(1.,floor(buildingSize.y/3.6+.5)));
        vEmissiveMapUv=vMapUv;
      #endif
    `);
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `
      #include <emissivemap_fragment>
      float seed=floor(citySeed+.1);
      float room=fract(sin(dot(floor(vMapUv)+seed*7.,vec2(12.9898,78.233)))*43758.5453);
      totalEmissiveRadiance*=step(${style === 'brick' ? '.57' : '.42'},room)*mix(.13,.72,room);
      totalEmissiveRadiance*=mix(vec3(1.,.85,.7),vec3(.65,.85,1.35),step(.9,room));
    `);
  };
  material.customProgramCacheKey = () => `urban-scaled-facade-v2-${style}`;
  return material;
}

function surfaceTexture(material: THREE.MeshLambertMaterial, paving = false) {
  const data = new Uint8Array(64 * 64 * 4);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    const hash = Math.imul(x ^ Math.imul(y, 374761393), 668265263);
    const noise = ((hash ^ (hash >>> 13)) >>> 0) % 17 - 8;
    const shade = paving && (x % 16 === 0 || y % 16 === 0) ? 170 : 232 + noise;
    data.set([shade, shade, shade, 255], (y * 64 + x) * 4);
  }
  const t = new THREE.DataTexture(data, 64, 64); t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  material.map = t;
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `
      #include <uv_vertex>
      #ifdef USE_INSTANCING
        vec3 scale=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
        vMapUv=uv*(abs(normal.y)>.5?scale.xz:vec2(abs(normal.z)>.5?scale.x:scale.z,scale.y))/3.6;
      #endif
    `);
  };
  material.customProgramCacheKey = () => 'urban-ground-uv-v1';
}

export function createCityMaterials() {
  const materials: Record<CitySurface, THREE.MeshLambertMaterial> = {
    brick: facade('brick'), stone: facade('stone'), glass: facade('glass'), bronze: facade('bronze'),
    copper: new THREE.MeshLambertMaterial({ color: 0x73978c }),
    roof: new THREE.MeshLambertMaterial({ color: 0xa59d88 }),
    paving: new THREE.MeshLambertMaterial({ color: 0xc5b8a0 }),
    road: new THREE.MeshLambertMaterial({ color: 0x4f5355 }),
    wood: new THREE.MeshLambertMaterial({ color: 0x987652 }),
    metal: new THREE.MeshLambertMaterial({ color: 0x34444b }),
    leaf: new THREE.MeshLambertMaterial({ color: 0x60844d }),
    paint: new THREE.MeshLambertMaterial({ color: 0xffffff }),
    lamp: new THREE.MeshLambertMaterial({ color: 0xeee1bb, emissive: 0xffce80, emissiveIntensity: 0 }),
    shop: new THREE.MeshLambertMaterial({ color: 0xd6b087, emissive: 0xffbf79, emissiveIntensity: 0 }),
    coolLamp: new THREE.MeshLambertMaterial({ color: 0xb6cbd5, emissive: 0xaad9ff, emissiveIntensity: 0 }),
  };
  surfaceTexture(materials.paving, true); surfaceTexture(materials.road); surfaceTexture(materials.roof);
  const far = new Map<CitySurface, THREE.MeshLambertMaterial>();
  for (const [name, material] of Object.entries(materials)) {
    const color = name === 'brick' ? 0x9f6e50 : name === 'glass' ? 0x7c959b : name === 'stone' ? 0xcbc3ab : name === 'bronze' ? 0x796650 : material.color;
    far.set(name as CitySurface, new THREE.MeshLambertMaterial({ color }));
  }
  return { materials, far, updateNight(night: number) {
    for (const surface of ['brick', 'stone', 'glass', 'bronze', 'lamp', 'shop', 'coolLamp'] as const) materials[surface].emissiveIntensity = night * 1.35;
  } };
}
