import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { PostPipeline } from '../rendering/PostPipeline';
import type { QualityManager, QualitySettings } from './QualityManager';

/**
 * Renderer owner: WebGL2 check, ACES filmic tone mapping, sRGB output,
 * PCF soft shadows, PMREM environment (RoomEnvironment fallback until a
 * real .hdr lands in public/assets/hdri/), DPR clamped by the active
 * quality preset, resize via ResizeObserver. Exposure is intentional
 * and set per time-of-day by Atmosphere presets.
 */
export class Engine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  private post: PostPipeline | null = null;
  private resizeObs: ResizeObserver;
  private width = 1;
  private height = 1;
  private pixelRatio = 1;
  private settings: QualitySettings;

  constructor(
    private readonly container: HTMLElement,
    quality: QualityManager,
  ) {
    const probe = document.createElement('canvas');
    if (!probe.getContext('webgl2')) {
      throw new Error('WebGL2 is not available on this device/browser.');
    }
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.type = THREE.PCFShadowMap; // PCFSoft removed in three r188

    this.camera = new THREE.PerspectiveCamera(62, 1, 0.5, 6000);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.5;
    pmrem.dispose();

    // GPU process timeouts (weak/mobile GPUs) lose the context; allow
    // restore instead of staying permanently black.
    this.renderer.domElement.addEventListener('webglcontextlost', (ev) => {
      ev.preventDefault();
      console.warn('[Engine] WebGL context lost — restoring…');
      setTimeout(() => this.renderer.forceContextRestore(), 600);
    });
    this.settings = quality.settings;
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.className = 'gl-canvas';

    this.resizeObs = new ResizeObserver(() => this.handleResize());
    this.resizeObs.observe(container);
    this.handleResize();
    this.applySettings(this.settings);
    quality.onChange = (_tier, settings) => this.applySettings(settings);
  }

  private handleResize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.post?.setSize(w, h, this.pixelRatio);
  }

  applySettings(settings: QualitySettings): void {
    this.settings = settings;
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, settings.maxDpr);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(this.width, this.height, false);
    const shadowsWanted = true; // one controlled sun shadow (LightingRig)
    const needsMaterialUpdate = shadowsWanted !== this.renderer.shadowMap.enabled;
    this.renderer.shadowMap.enabled = shadowsWanted;
    if (needsMaterialUpdate) {
      this.scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) m.needsUpdate = true;
        }
      });
    }
    if ((settings.fxaa || settings.bloom) && !this.post) {
      this.post = new PostPipeline(this.renderer, this.scene, this.camera);
      this.post.setSize(this.width, this.height, this.pixelRatio);
    }
    this.post?.applySettings(settings);
    this.post?.setSize(this.width, this.height, this.pixelRatio);
  }

  setExposure(v: number): void {
    this.renderer.toneMappingExposure = v;
  }

  render(): void {
    if (this.post && (this.settings.fxaa || this.settings.bloom)) {
      this.post.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  dispose(): void {
    this.resizeObs.disconnect();
    this.post?.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
