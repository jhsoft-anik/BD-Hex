import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import type { QualitySettings } from '../core/QualityManager';

/**
 * Optional post chain: Render -> selective Bloom (threshold >= 1.0, so
 * only sun glints / emissive highlights bloom) -> OutputPass (ACES) ->
 * FXAA. Enabled ONLY on the High preset; Low/Medium bypass entirely
 * for maximum mobile FPS. The scene must read well with post off.
 */
export class PostPipeline {
  private composer: EffectComposer;
  private fxaaPass: ShaderPass;
  private bloomPass: UnrealBloomPass;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
  ) {
    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(scene, camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.32, 0.45, 1.0);
    this.composer.addPass(this.bloomPass);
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
    this.bloomPass.enabled = settings.bloom;
  }

  render(): void {
    this.composer.render();
  }

  dispose(): void {
    this.composer.dispose();
  }
}
