import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import type { QualitySettings } from '../core/QualityManager';

/**
 * Optional post chain (FXAA only, after OutputPass tone mapping).
 * Enabled on Medium/High presets; Low renders direct — the scene must
 * read well with post off (pack rule). No bloom this phase: it is a
 * measured-cost addition, not a default.
 */
export class PostPipeline {
  private composer: EffectComposer;
  private fxaaPass: ShaderPass;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
  ) {
    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(scene, camera));
    this.composer.addPass(new OutputPass());
    this.fxaaPass = new ShaderPass(FXAAShader);
    this.composer.addPass(this.fxaaPass);
  }

  setSize(width: number, height: number, pixelRatio: number): void {
    this.composer.setSize(width, height);
    this.composer.setPixelRatio(pixelRatio);
    const res = this.fxaaPass.uniforms['resolution']?.value as THREE.Vector2 | undefined;
    if (res) res.set(1 / (width * pixelRatio), 1 / (height * pixelRatio));
  }

  applySettings(settings: QualitySettings): void {
    this.fxaaPass.enabled = settings.fxaa;
  }

  render(): void {
    this.composer.render();
  }

  dispose(): void {
    this.composer.dispose();
  }
}
