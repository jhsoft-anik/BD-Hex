import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import type { LightingRig } from './LightingRig';

export type TimeOfDay = 'morning' | 'golden' | 'night';

interface Preset {
  elevation: number;
  azimuth: number;
  turbidity: number;
  rayleigh: number;
  mieCoefficient: number;
  mieDirectionalG: number;
  exposure: number;
  fogColor: string;
  fogDensity: number;
  sunColor: string;
  sunIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
}

const PRESETS: Record<TimeOfDay, Preset> = {
  morning: {
    elevation: 32,
    azimuth: 118,
    turbidity: 5,
    rayleigh: 1.4,
    mieCoefficient: 0.004,
    mieDirectionalG: 0.7,
    exposure: 0.62,
    fogColor: '#cfdff2',
    fogDensity: 0.0013,
    sunColor: '#fff3da',
    sunIntensity: 3.2,
    hemiSky: '#bfd9ff',
    hemiGround: '#a08b6d',
    hemiIntensity: 0.55,
  },
  golden: {
    elevation: 5.5,
    azimuth: 238,
    turbidity: 9,
    rayleigh: 2.6,
    mieCoefficient: 0.009,
    mieDirectionalG: 0.8,
    exposure: 0.66,
    fogColor: '#eec39a',
    fogDensity: 0.0018,
    sunColor: '#ffb066',
    sunIntensity: 2.9,
    hemiSky: '#ffd9b0',
    hemiGround: '#8a6f52',
    hemiIntensity: 0.45,
  },
  night: {
    elevation: -14,
    azimuth: 300,
    turbidity: 2,
    rayleigh: 0.6,
    mieCoefficient: 0.002,
    mieDirectionalG: 0.7,
    exposure: 0.55,
    fogColor: '#26334b',
    fogDensity: 0.0026,
    sunColor: '#9db8ff',
    sunIntensity: 0.55,
    hemiSky: '#54688f',
    hemiGround: '#2e2a22',
    hemiIntensity: 0.32,
  },
};

/**
 * Physical sky (three/addons Sky) + PMREM environment so car paint and
 * glass reflect the real sky. Presets: crisp Morning / Golden Hour /
 * Night (sun below horizon). If `./assets/hdri/env.hdr` exists it
 * replaces the generated PMREM env (sky mesh stays as background);
 * if it is missing the generated sky env is used and no JS error is
 * thrown (load failure is caught; only the browser network log may
 * note the 404). FogExp2 colour tracks each preset's horizon.
 */
export class Atmosphere {
  readonly fog: THREE.FogExp2;
  readonly sunDir = new THREE.Vector3(0.45, 0.85, 0.3).normalize();
  timeOfDay: TimeOfDay = 'morning';
  private readonly sky: Sky;
  private readonly envSky: Sky;
  private readonly envScene = new THREE.Scene();
  private envRt: THREE.WebGLRenderTarget | null = null;
  private hdriActive = false;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly renderer: THREE.WebGLRenderer,
  ) {
    this.fog = new THREE.FogExp2(new THREE.Color(PRESETS.morning.fogColor), PRESETS.morning.fogDensity);
    scene.fog = this.fog;

    const makeSky = (): Sky => {
      const s = new Sky();
      s.scale.setScalar(4500);
      s.frustumCulled = false;
      return s;
    };
    this.sky = makeSky();
    this.envSky = makeSky();
    this.envScene.add(this.envSky);
    scene.add(this.sky);
  }

  /** Optional HDRI env; silently keeps generated sky env when absent. */
  async tryLoadHdri(url = './assets/hdri/env.hdr'): Promise<boolean> {
    try {
      const tex = await new RGBELoader().loadAsync(url);
      tex.mapping = THREE.EquirectangularReflectionMapping;
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const rt = pmrem.fromEquirectangular(tex);
      tex.dispose();
      pmrem.dispose();
      this.setEnvironment(rt);
      this.hdriActive = true;
      return true;
    } catch {
      return false; // missing file is expected until real HDRI lands
    }
  }

  private setEnvironment(rt: THREE.WebGLRenderTarget): void {
    const old = this.envRt;
    this.envRt = rt;
    this.scene.environment = rt.texture;
    old?.dispose();
  }

  private syncSkyUniforms(p: Preset, sunDir: THREE.Vector3): void {
    for (const s of [this.sky, this.envSky]) {
      const u = s.material.uniforms;
      (u['turbidity'] as THREE.IUniform<number>).value = p.turbidity;
      (u['rayleigh'] as THREE.IUniform<number>).value = p.rayleigh;
      (u['mieCoefficient'] as THREE.IUniform<number>).value = p.mieCoefficient;
      (u['mieDirectionalG'] as THREE.IUniform<number>).value = p.mieDirectionalG;
      (u['sunPosition'] as THREE.IUniform<THREE.Vector3>).value.copy(sunDir);
    }
  }

  private regenerateEnv(): void {
    if (this.hdriActive) return;
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    // Blur small so the sun disc stays defined in reflections.
    const rt = pmrem.fromScene(this.envScene, 0.04);
    pmrem.dispose();
    this.setEnvironment(rt);
  }

  applyPreset(
    time: TimeOfDay,
    lighting: LightingRig,
    setExposure: (v: number) => void,
  ): void {
    this.timeOfDay = time;
    const p = PRESETS[time];
    const phi = THREE.MathUtils.degToRad(90 - p.elevation);
    const theta = THREE.MathUtils.degToRad(p.azimuth);
    const skySun = new THREE.Vector3().setFromSphericalCoords(1, phi, theta);

    if (time === 'night') {
      // Moon key light from a fixed high bearing; sky sun stays sunk.
      this.sunDir.set(-0.4, 0.8, -0.3).normalize();
    } else {
      this.sunDir.copy(skySun).normalize();
    }
    this.syncSkyUniforms(p, skySun);
    this.regenerateEnv();

    lighting.sun.color.set(p.sunColor);
    lighting.sun.intensity = p.sunIntensity;
    lighting.hemi.color.set(p.hemiSky);
    lighting.hemi.groundColor.set(p.hemiGround);
    lighting.hemi.intensity = p.hemiIntensity;
    lighting.setSunDir(this.sunDir);

    this.fog.color.set(p.fogColor);
    this.fog.density = p.fogDensity;
    setExposure(p.exposure);
  }

  nextTimeOfDay(): TimeOfDay {
    this.timeOfDay =
      this.timeOfDay === 'morning' ? 'golden' : this.timeOfDay === 'golden' ? 'night' : 'morning';
    return this.timeOfDay;
  }

  currentPreset(): Preset {
    return PRESETS[this.timeOfDay];
  }

  follow(camPos: THREE.Vector3): void {
    this.sky.position.set(camPos.x, 0, camPos.z);
  }
}
