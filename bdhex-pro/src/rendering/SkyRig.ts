import * as THREE from 'three';

export type TimeOfDay = 'morning' | 'golden' | 'night';

interface Preset {
  top: string;
  horizon: string;
  ground: string;
  sunDir: [number, number, number];
  sunColor: string;
  sunIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  fogColor: string;
  fogDensity: number;
  exposure: number;
}

const PRESETS: Record<TimeOfDay, Preset> = {
  morning: {
    top: '#2e6cd2', horizon: '#c8dff5', ground: '#7d8a74',
    sunDir: [0.55, 0.85, 0.35], sunColor: '#fff3da', sunIntensity: 3.1,
    hemiSky: '#bfd9ff', hemiGround: '#9a8a6d', hemiIntensity: 0.6,
    fogColor: '#c8dff5', fogDensity: 0.0016, exposure: 0.66,
  },
  golden: {
    top: '#4a6fae', horizon: '#f0c48d', ground: '#6f6250',
    sunDir: [0.88, 0.24, 0.3], sunColor: '#ffb066', sunIntensity: 2.8,
    hemiSky: '#ffd9b0', hemiGround: '#8a6f52', hemiIntensity: 0.5,
    fogColor: '#eac49c', fogDensity: 0.0021, exposure: 0.7,
  },
  night: {
    top: '#0a1526', horizon: '#2c3e5e', ground: '#14181a',
    sunDir: [-0.4, 0.82, -0.3], sunColor: '#9db8ff', sunIntensity: 0.55,
    hemiSky: '#54688f', hemiGround: '#2e2a22', hemiIntensity: 0.34,
    fogColor: '#2c3a52', fogDensity: 0.0028, exposure: 0.62,
  },
};

/**
 * Cheap physical-feel sky: gradient dome shader with sun disc glow,
 * one directional sun (tight shadow box following the player) +
 * hemisphere fill. Fog colour always matches the horizon colour.
 */
export class SkyRig {
  readonly sun: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  readonly fog: THREE.FogExp2;
  timeOfDay: TimeOfDay = 'morning';
  private readonly dome: THREE.Mesh;
  private readonly uniforms: {
    uTop: { value: THREE.Color };
    uHorizon: { value: THREE.Color };
    uGround: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
  };
  readonly sunDir = new THREE.Vector3(0.55, 0.85, 0.35).normalize();

  constructor(scene: THREE.Scene) {
    this.fog = new THREE.FogExp2(new THREE.Color(PRESETS.morning.fogColor), PRESETS.morning.fogDensity);
    scene.fog = this.fog;

    this.uniforms = {
      uTop: { value: new THREE.Color('#2e6cd2') },
      uHorizon: { value: new THREE.Color('#c8dff5') },
      uGround: { value: new THREE.Color('#7d8a74') },
      uSunDir: { value: this.sunDir },
      uSunColor: { value: new THREE.Color('#fff3da') },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uGround;
        uniform vec3 uSunDir; uniform vec3 uSunColor;
        varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir);
          vec3 col = d.y >= 0.0
            ? mix(uHorizon, uTop, pow(clamp(d.y, 0.0, 1.0), 0.55))
            : mix(uHorizon, uGround, clamp(-d.y * 3.0, 0.0, 1.0));
          float s = max(dot(d, normalize(uSunDir)), 0.0);
          col += uSunColor * (pow(s, 350.0) * 1.4 + pow(s, 8.0) * 0.16);
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(4200, 24, 12), mat);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -10;
    scene.add(this.dome);

    this.hemi = new THREE.HemisphereLight('#bfd9ff', '#9a8a6d', 0.6);
    scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight('#fff3da', 3.1);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    const cam = this.sun.shadow.camera;
    cam.left = -45;
    cam.right = 45;
    cam.top = 45;
    cam.bottom = -45;
    cam.near = 1;
    cam.far = 220;
    cam.updateProjectionMatrix();
    this.sun.shadow.bias = -0.0002;
    this.sun.shadow.normalBias = 0.08;
    scene.add(this.sun, this.sun.target);
  }

  follow(playerPos: THREE.Vector3, camPos: THREE.Vector3): void {
    this.dome.position.set(camPos.x, 0, camPos.z);
    const sx = Math.round(playerPos.x);
    const sz = Math.round(playerPos.z);
    this.sun.target.position.set(sx, playerPos.y, sz);
    this.sun.position.set(
      sx + this.sunDir.x * 100,
      playerPos.y + this.sunDir.y * 100,
      sz + this.sunDir.z * 100,
    );
    this.sun.target.updateMatrixWorld();
  }

  setShadowsEnabled(on: boolean): void {
    this.sun.castShadow = on;
  }

  applyPreset(time: TimeOfDay, setExposure: (v: number) => void): void {
    this.timeOfDay = time;
    const p = PRESETS[time];
    this.sunDir.set(...p.sunDir).normalize();
    this.uniforms.uSunDir.value.copy(this.sunDir);
    this.uniforms.uTop.value.set(p.top);
    this.uniforms.uHorizon.value.set(p.horizon);
    this.uniforms.uGround.value.set(p.ground);
    this.uniforms.uSunColor.value.set(p.sunColor);
    this.sun.color.set(p.sunColor);
    this.sun.intensity = p.sunIntensity;
    this.hemi.color.set(p.hemiSky);
    this.hemi.groundColor.set(p.hemiGround);
    this.hemi.intensity = p.hemiIntensity;
    this.fog.color.set(p.fogColor);
    this.fog.density = p.fogDensity;
    setExposure(p.exposure);
  }

  next(): TimeOfDay {
    this.timeOfDay = this.timeOfDay === 'morning' ? 'golden' : this.timeOfDay === 'golden' ? 'night' : 'morning';
    return this.timeOfDay;
  }

  isNight(): boolean {
    return this.timeOfDay === 'night';
  }
}
