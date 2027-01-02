import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { Quality, TierSettings } from './Quality';

/**
 * Renderer owner (pro build): WebGL2 probe, ACES tone mapping, sRGB
 * output, one PMREM environment for paint/glass reflections, DPR and
 * shadow sizing driven entirely by the active quality tier.
 */
export class Engine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  private width = 1;
  private height = 1;
  private container: HTMLElement;

  constructor(container: HTMLElement, quality: Quality) {
    this.container = container;
    // Probe without leaking a context: browsers cap live WebGL contexts
    // (~16), and an unreleased probe can make the real renderer fail.
    const probe = document.createElement('canvas');
    const probeGl = probe.getContext('webgl2');
    if (!probeGl) throw new Error('WebGL2 unavailable');
    probeGl.getExtension('WEBGL_lose_context')?.loseContext();
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.65;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.domElement.className = 'gl-canvas';
    this.renderer.domElement.addEventListener('webglcontextlost', (ev) => {
      ev.preventDefault();
      console.warn('[Engine] context lost, restoring…');
      setTimeout(() => this.renderer.forceContextRestore(), 600);
    });
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(62, 1, 0.5, 5000);

    // PMREM generation is heavy synchronous GPU work at boot (a known
    // first-frame timeout trigger on weak/software GPUs). Defer it
    // until after first frames via initEnvironmentSoon().

    new ResizeObserver(() => this.resize()).observe(container);
    this.resize();
    this.applySettings(quality.settings);
    quality.onChange = (_t, s) => this.applySettings(s);
  }

  private resize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  applySettings(s: TierSettings): void {
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, s.dpr));
    this.renderer.setSize(this.width, this.height, false);
  }

  setExposure(v: number): void {
    this.renderer.toneMappingExposure = v;
  }

  /** Build the PMREM environment once, off the boot critical path. */
  initEnvironmentSoon(): void {
    setTimeout(() => {
      try {
        const pmrem = new THREE.PMREMGenerator(this.renderer);
        this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
        this.scene.environmentIntensity = 0.45;
        pmrem.dispose();
      } catch {
        /* environment is decorative; renderer keeps working without it */
      }
    }, 1200);
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  info(): { calls: number; tris: number } {
    const r = this.renderer.info.render;
    return { calls: r.calls, tris: r.triangles };
  }
}
