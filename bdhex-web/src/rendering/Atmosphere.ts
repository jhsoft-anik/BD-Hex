import * as THREE from 'three';

export type TimeOfDay = 'day' | 'golden' | 'night';

/**
 * Sky dome (gradient shader, horizon colour shared with FogExp2 and the
 * PMREM environment fallback), fog, and day/golden/night presets that
 * drive sun + hemisphere + exposure together. The dome follows the
 * camera so it never clips at map edges (legacy dome bug). Horizon
 * colour is pale blue in day — never green.
 */
export class Atmosphere {
  readonly fog: THREE.FogExp2;
  private readonly skyMat: THREE.ShaderMaterial;
  private readonly sky: THREE.Mesh;
  readonly sunDir = new THREE.Vector3(0.45, 0.85, 0.3).normalize();
  timeOfDay: TimeOfDay = 'day';

  constructor(scene: THREE.Scene) {
    this.fog = new THREE.FogExp2(new THREE.Color('#c7defa'), 0.0011);
    scene.fog = this.fog;

    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        topColor: { value: new THREE.Color('#2f6fd0') },
        horizonColor: { value: new THREE.Color('#c7defa') },
        groundColor: { value: new THREE.Color('#8fa3b8') },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 topColor;
        uniform vec3 horizonColor;
        uniform vec3 groundColor;
        varying vec3 vDir;
        void main() {
          float h = normalize(vDir).y;
          vec3 col = h >= 0.0
            ? mix(horizonColor, topColor, pow(h, 0.55))
            : mix(horizonColor, groundColor, min(1.0, -h * 3.0));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(4200, 24, 12), this.skyMat);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -10;
    scene.add(this.sky);
  }

  follow(camPos: THREE.Vector3): void {
    this.sky.position.set(camPos.x, 0, camPos.z);
  }

  applyTimeOfDay(
    time: TimeOfDay,
    sun: THREE.DirectionalLight,
    hemi: THREE.HemisphereLight,
    setExposure: (v: number) => void,
  ): void {
    this.timeOfDay = time;
    const top = this.skyMat.uniforms['topColor']?.value as THREE.Color;
    const hor = this.skyMat.uniforms['horizonColor']?.value as THREE.Color;
    if (time === 'day') {
      this.sunDir.set(0.45, 0.85, 0.3).normalize();
      sun.color.set('#fff2d8');
      sun.intensity = 3.0;
      hemi.color.set('#bcd8ff');
      hemi.groundColor.set('#7a8a5f');
      hemi.intensity = 0.85;
      this.fog.color.set('#c7defa');
      this.fog.density = 0.0011;
      top.set('#2f6fd0');
      hor.set('#c7defa');
      setExposure(1.0);
    } else if (time === 'golden') {
      this.sunDir.set(0.85, 0.28, 0.25).normalize();
      sun.color.set('#ffb066');
      sun.intensity = 2.6;
      hemi.color.set('#ffd9b0');
      hemi.groundColor.set('#6a5f4a');
      hemi.intensity = 0.55;
      this.fog.color.set('#e8c9a8');
      this.fog.density = 0.0013;
      top.set('#4a6fae');
      hor.set('#f2c894');
      setExposure(1.05);
    } else {
      this.sunDir.set(-0.4, 0.8, -0.3).normalize();
      sun.color.set('#9db8ff');
      sun.intensity = 0.75;
      hemi.color.set('#5a6f9e');
      hemi.groundColor.set('#22281f');
      hemi.intensity = 0.3;
      this.fog.color.set('#33415e');
      this.fog.density = 0.0016;
      top.set('#0b1730');
      hor.set('#2b3c5e');
      setExposure(0.9);
    }
  }

  nextTimeOfDay(): TimeOfDay {
    this.timeOfDay = this.timeOfDay === 'day' ? 'golden' : this.timeOfDay === 'golden' ? 'night' : 'day';
    return this.timeOfDay;
  }
}
