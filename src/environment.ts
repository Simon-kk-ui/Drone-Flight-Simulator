import * as THREE from 'three';
import { islands } from './island-layout.ts';

export function windowTextures() {
  const w = 64, h = 32, day = new Uint8Array(w * h * 4), light = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, pane = x % 8 > 1 && y % 16 > 2 && y % 16 < 13;
    const lit = pane && ((Math.floor(x / 8) * 7 + Math.floor(y / 16) * 3) % 5 !== 0);
    day.set(pane ? [130, 172, 190, 255] : [48, 65, 72, 255], i);
    light.set(lit ? [255, 190, 94, 255] : [0, 0, 0, 255], i);
  }
  const texture = (data: Uint8Array) => { const t = new THREE.DataTexture(data, w, h); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t; };
  return { day: texture(day), light: texture(light) };
}

export function createOcean(scene: THREE.Scene) {
  const material = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, night: { value: 0 }, horizon: { value: new THREE.Color(0xa2d0e8) } },
    vertexShader: `uniform float time;varying vec3 world; void main(){vec4 p=modelMatrix*vec4(position,1.);p.y+=.18*sin(p.x*.10+time*1.3+p.z*.04)+.12*sin(p.z*.15-time*1.1+p.x*.025);world=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}`,
    fragmentShader: `uniform float time;uniform float night;uniform vec3 horizon;varying vec3 world;
      void main(){vec2 p=world.xz;float footprint=max(length(dFdx(p)),length(dFdy(p)));float detail=1.-smoothstep(.3,2.,footprint);
      float swell=sin(p.x*.008+time*.3)*sin(p.y*.007-time*.2);
      float a=sin(p.x*.7+time*1.3+p.y*.3)*detail+swell*.14;float b=sin(p.y*.9-time*1.1+p.x*.21)*detail+swell*.12;
      vec3 n=normalize(vec3(-a*.045,1.,-b*.055));vec3 view=normalize(cameraPosition-world);
      float fresnel=pow(1.-max(dot(view,n),0.),3.);float shine=pow(max(dot(reflect(-normalize(vec3(-.9,.6,.4)),n),view),0.),100.);
      float crest=smoothstep(.91,1.,sin(p.x*.19+sin(p.y*.13)+time*1.5))*.006*detail;
      vec3 base=mix(vec3(.027,.115,.16),vec3(.018,.045,.085),night);
      vec3 color=base+vec3(.09,.14,.15)*(a+b)*.10+crest*(1.-night*.7)+vec3(1.,.76,.43)*shine*.6*(1.-night*.8);
      color=mix(color,horizon,fresnel*.36);float fog=smoothstep(5500.,13500.,length(cameraPosition-world));
      gl_FragColor=vec4(mix(color,horizon,fog),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
  });
  const geometry = new THREE.PlaneGeometry(1, 1, 128, 128);
  const points = geometry.getAttribute('position');
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i) * 2, y = points.getY(i) * 2;
    points.setXY(i, Math.sign(x) * Math.abs(x) ** 3 * 30000, Math.sign(y) * Math.abs(y) ** 3 * 30000);
  }
  const mesh = new THREE.Mesh(geometry, material); mesh.rotation.x = -Math.PI / 2;
  mesh.frustumCulled = false; scene.add(mesh);
  return { update(position: THREE.Vector3, time: number, night: number, horizon: THREE.Color) {
    // Camera-centred coverage grows with altitude; edges always lie beyond the fog and far plane.
    const size = Math.max(60000, Math.abs(position.y) * 30);
    mesh.scale.set(size / 60000, size / 60000, 1); mesh.position.set(position.x, 0, position.z);
    material.uniforms.time.value = time; material.uniforms.night.value = night; material.uniforms.horizon.value.copy(horizon);
  }, mesh };
}

export function createAtmosphere(scene: THREE.Scene, sun: THREE.DirectionalLight, ambient: THREE.HemisphereLight) {
  let targetNight = false, night = 0;
  const sky = new THREE.Color(), daySky = new THREE.Color(0xc8c8c2), nightSky = new THREE.Color(0x081426);
  const skyMaterial = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { night: { value: 0 }, time: { value: 0 }, sunDirection: { value: sun.position.clone().normalize() }, horizon: { value: new THREE.Color(0xe7c5a2) }, zenith: { value: new THREE.Color(0x5b99ce) } },
    vertexShader: 'varying vec3 direction;void main(){direction=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 direction;uniform float night;uniform float time;uniform vec3 sunDirection;uniform vec3 horizon;uniform vec3 zenith;
      float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.)),f.x),f.y);}
      float cloudNoise(vec2 p){return noise(p)*.56+noise(p*2.07+13.1)*.28+noise(p*4.13+7.7)*.16;}
      void main(){vec3 d=normalize(direction);float altitude=smoothstep(-.04,.42,d.y);vec3 day=mix(horizon,zenith,altitude);
      float alignment=max(0.,dot(d,sunDirection));day+=vec3(1.,.45,.12)*pow(alignment,18.)*.22;
      day+=vec3(1.,.8,.46)*smoothstep(.9993,.9998,alignment)*1.6;
      vec2 uv=d.xz/(max(.025,d.y)+.16)*2.4+vec2(time*.008,time*.003);
      float cloud=cloudNoise(uv);float density=smoothstep(.47,.7,cloud)*smoothstep(.02,.12,d.y);
      vec3 sky=mix(day,mix(vec3(.018,.028,.05),vec3(.003,.008,.025),altitude),night);
      vec3 cloudColor=mix(vec3(.46,.46,.44),vec3(1.,.84,.64),smoothstep(.46,.75,cloud));
      sky=mix(sky,mix(cloudColor,vec3(.035,.045,.07),night),density*.9);
      gl_FragColor=vec4(sky,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
  });
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(17000, 24, 12), skyMaterial);
  skyDome.frustumCulled = false; skyDome.renderOrder = -10; scene.add(skyDome);
  const starsGeo = new THREE.BufferGeometry(); const positions = [];
  for (let i = 0; i < 380; i++) { const a = i * 2.399, y = .18 + (i % 101) / 120, r = Math.sqrt(Math.max(0, 1 - y * y)); positions.push(Math.cos(a) * r * 9500, y * 9500, Math.sin(a) * r * 9500); }
  starsGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const stars = new THREE.Points(starsGeo, new THREE.PointsMaterial({ color: 0xdceaff, size: 9, transparent: true, opacity: 0, depthWrite: false })); scene.add(stars);
  return {
    toggle() { targetNight = !targetNight; return targetNight; },
    get isNight() { return targetNight; },
    update(dt: number, time: number, camera: THREE.Camera) {
      night = THREE.MathUtils.damp(night, Number(targetNight), 1.6, dt);
      sky.copy(daySky).lerp(nightSky, night); scene.background = sky;
      skyMaterial.uniforms.night.value = night; skyMaterial.uniforms.time.value = time; skyDome.position.copy(camera.position);
      if (scene.fog instanceof THREE.Fog) { scene.fog.color.copy(sky); scene.fog.near = 1900; scene.fog.far = 10500; }
      sun.intensity = THREE.MathUtils.lerp(3.05, .24, night); sun.color.set(night > .5 ? 0x95b5f5 : 0xffebcf);
      ambient.intensity = THREE.MathUtils.lerp(1.85, .5, night);
      stars.position.copy(camera.position); (stars.material as THREE.PointsMaterial).opacity = night;
      return { night, sky };
    },
  };
}

export function sampleWind(position: THREE.Vector3, time: number, output = new THREE.Vector3()) {
  const mountain = Math.exp(-((position.x - islands[0].x) ** 2 + (position.z - islands[0].z) ** 2) / 1400000);
  const coast = Math.exp(-((position.x - islands[1].x) ** 2 + (position.z - islands[1].z) ** 2) / 1100000);
  const industry = Math.exp(-((position.x - islands[2].x) ** 2 + (position.z - islands[2].z) ** 2) / 1100000);
  const strength = .18 + 2.6 * mountain + .65 * coast + 1.1 * industry;
  return output.set(Math.sin(time * .63 + position.z * .002) * strength, Math.sin(time * .9 + position.x * .003) * strength * .18, Math.cos(time * .47 + position.x * .002) * strength * .7);
}
