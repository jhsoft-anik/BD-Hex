import * as THREE from 'three';
import type { ProceduralPbrFactory } from '../rendering/ProceduralPbrFactory';
import { AssetManager, type LoadedPbrSet } from './AssetManager';
import { heightAt, riverDistanceAt } from './geo';

export interface WaterTuning {
  waveHeight: number; // metres, vertex displacement amplitude (0..0.25)
  speed: number; // scroll/time multiplier (0.25..2.5)
  scale: number; // normal detail scale (0.3..2)
  clarity: number; // 0 murky .. 1 clear (0..1)
}

export const DEFAULT_WATER_TUNING: WaterTuning = {
  waveHeight: 0.07,
  speed: 1,
  scale: 1,
  clarity: 0.65,
};

const FAR_SIZE = 16000;
const NEAR_WATER_SIZE = 4400;

function shoreColor(x: number, z: number, h: number, out: THREE.Color): THREE.Color {
  const rd = riverDistanceAt(x, z);
  if (h < -0.4 || rd < 7) out.set('#5f6e4e');
  else if (rd < 18) {
    const t = (18 - rd) / 11;
    out.set('#8a9a6a').lerp(new THREE.Color('#b8a678'), Math.min(1, t * 1.4));
  } else if (h < 0.35) out.set('#b8a678').lerp(new THREE.Color('#8a9a6a'), 0.35);
  else out.setRGB(1, 1, 1);
  return out;
}

/**
 * Slope/altitude texture splatting injected into the ground material:
 * base grass map (already multiplied by vertex shore colours) blended
 * with sampled mud (shorelines), rock (steep/high slopes) and urban
 * soil (Dhaka plateau), plus per-cell hash breakup to hide tiling.
 */
function applyTerrainSplat(mat: THREE.MeshStandardMaterial, mud: THREE.Texture, rock: THREE.Texture): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms['uMudMap'] = { value: mud };
    shader.uniforms['uRockMap'] = { value: rock };
    shader.vertexShader =
      'varying vec3 vSplatWorldPos;\nvarying vec3 vSplatWorldNormal;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
         vSplatWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
         vSplatWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
      );
    shader.fragmentShader =
      'varying vec3 vSplatWorldPos;\nvarying vec3 vSplatWorldNormal;\nuniform sampler2D uMudMap;\nuniform sampler2D uRockMap;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          vec3 splatPos = vSplatWorldPos;
          float sNy = clamp(normalize(vSplatWorldNormal).y, 0.0, 1.0);
          float slope = 1.0 - sNy;
          float cellHash = fract(sin(dot(floor(splatPos.xz * 0.8), vec2(127.1, 311.7))) * 43758.5453);
          diffuseColor.rgb *= 0.93 + cellHash * 0.14;
          float shoreF = (1.0 - smoothstep(0.15, 1.1, splatPos.y)) * smoothstep(0.55, 0.85, sNy);
          vec3 mud = texture2D(uMudMap, splatPos.xz * 0.045).rgb;
          diffuseColor.rgb = mix(diffuseColor.rgb, mud, shoreF * 0.8);
          float rockF = smoothstep(0.20, 0.42, slope) * 0.9 + smoothstep(17.0, 30.0, splatPos.y) * 0.4;
          vec3 rock = texture2D(uRockMap, splatPos.xz * 0.055).rgb;
          diffuseColor.rgb = mix(diffuseColor.rgb, rock, clamp(rockF, 0.0, 0.92));
          float urbanF = (1.0 - smoothstep(170.0, 480.0, length(splatPos.xz))) * 0.4;
          diffuseColor.rgb = mix(diffuseColor.rgb, mud * 1.12, urbanF * smoothstep(0.65, 0.95, sNy));
        }`,
      );
  };
  mat.customProgramCacheKey = () => 'terrain-splat-v1';
}

/**
 * Bangladesh terrain (LOD0 central heightfield from geo.heightAt())
 * plus an LOD1 far underlay ring extending to a 16 km horizon so the
 * world edge never cuts off abruptly (the far ring rides 0.8 m below
 * LOD0; both sample the same analytic height function and share the
 * splat material). Rivers/coast: near water plane (4400 m, vertex
 * depth alpha shoreline, dual counter-scroll normal+bump, vertex
 * wave displacement, clearcoat Fresnel sky reflection) over a flat
 * far water disc. Low quality drops normal/bump/displacement.
 */
export class TerrainSystem {
  readonly group = new THREE.Group();
  private readonly normalTex: THREE.Texture;
  private readonly bumpTex: THREE.Texture;
  private readonly nearWaterMat: THREE.MeshPhysicalMaterial;
  private readonly farWaterMat: THREE.MeshPhysicalMaterial;
  private readonly waveUniforms = {
    uTime: { value: 0 },
    uWaveHeight: { value: DEFAULT_WATER_TUNING.waveHeight },
    uWaveScale: { value: DEFAULT_WATER_TUNING.scale },
  };
  private tuning: WaterTuning = { ...DEFAULT_WATER_TUNING };
  private lowWater = false;
  private elapsed = 0;

  constructor(scene: THREE.Scene, factory: ProceduralPbrFactory, groundOverride?: LoadedPbrSet | null) {
    const mudTex = factory.makeMudMap();
    const rockTex = factory.makeRockMap();

    const groundMat = groundOverride
      ? AssetManager.materialFromFiles(groundOverride, 320, 380, { vertexColors: true })
      : (() => {
          const grass = factory.makeGrass(1);
          for (const t of [grass.map, grass.roughnessMap, grass.bumpMap]) t.repeat.set(320, 380);
          return new THREE.MeshStandardMaterial({
            map: grass.map,
            roughnessMap: grass.roughnessMap,
            bumpMap: grass.bumpMap,
            bumpScale: 0.7,
            roughness: 1,
            metalness: 0,
            vertexColors: true,
          });
        })();
    applyTerrainSplat(groundMat, mudTex, rockTex);

    // LOD0: authored central heightfield (3550 x 4150 m).
    const W = 3550;
    const D = 4150;
    const geo = new THREE.PlaneGeometry(W, D, 118, 138);
    geo.rotateX(-Math.PI / 2);
    this.fillHeights(geo, 0);
    const ground = new THREE.Mesh(geo, groundMat);
    ground.receiveShadow = true;
    ground.name = 'terrain-lod0';
    this.group.add(ground);

    // LOD1: far underlay ring to the horizon (static, centred on the
    // country — intentionally not camera-snapped, so there is no
    // texture swimming; fog masks the 0.8 m step at the LOD0 edge).
    const farGeo = new THREE.PlaneGeometry(FAR_SIZE, FAR_SIZE, 56, 56);
    farGeo.rotateX(-Math.PI / 2);
    this.fillHeights(farGeo, -0.8);
    const farGround = new THREE.Mesh(farGeo, groundMat);
    farGround.name = 'terrain-lod1-far';
    this.group.add(farGround);

    // Near water: vertex depth alpha + wave displacement in shader.
    this.normalTex = factory.makeWaterNormalTexture();
    this.normalTex.repeat.set(160, 160);
    this.bumpTex = factory.makeWaterNormalTexture();
    this.bumpTex.repeat.set(300, 300);

    this.nearWaterMat = new THREE.MeshPhysicalMaterial({
      color: '#2b5d6b',
      roughness: 0.12,
      metalness: 0,
      transparent: true,
      opacity: 0.93,
      normalMap: this.normalTex,
      normalScale: new THREE.Vector2(0.85, 0.85),
      bumpMap: this.bumpTex,
      bumpScale: 0.6,
      clearcoat: 0.55,
      clearcoatRoughness: 0.25,
      envMapIntensity: 1.35,
      vertexColors: true,
    });
    this.injectWaves(this.nearWaterMat);
    const nearGeo = new THREE.PlaneGeometry(NEAR_WATER_SIZE, NEAR_WATER_SIZE, 96, 96);
    nearGeo.rotateX(-Math.PI / 2);
    this.fillWaterColors(nearGeo);
    const nearWater = new THREE.Mesh(nearGeo, this.nearWaterMat);
    nearWater.name = 'water-near';
    this.group.add(nearWater);

    // Far water disc under the near plane (horizon sea). Own material
    // instance (no wave injection, no vertex colours) — cloning the
    // injected near material produced an invalid shared program.
    this.farWaterMat = new THREE.MeshPhysicalMaterial({
      color: '#2b5d6b',
      roughness: 0.16,
      metalness: 0,
      transparent: true,
      opacity: 0.94,
      normalMap: this.normalTex,
      normalScale: new THREE.Vector2(0.85, 0.85),
      clearcoat: 0.4,
      clearcoatRoughness: 0.3,
      envMapIntensity: 1.2,
    });
    const farWaterGeo = new THREE.PlaneGeometry(FAR_SIZE, FAR_SIZE);
    farWaterGeo.rotateX(-Math.PI / 2);
    const farWater = new THREE.Mesh(farWaterGeo, this.farWaterMat);
    farWater.position.y = -0.06;
    farWater.name = 'water-far';
    this.group.add(farWater);

    this.applyTuning();
    scene.add(this.group);
  }

  private fillHeights(geo: THREE.PlaneGeometry, yOffset: number): void {
    const pos = geo.attributes['position'] as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const tmp = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const h = heightAt(x, z);
      pos.setY(i, h + yOffset);
      shoreColor(x, z, h, tmp);
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
  }

  private fillWaterColors(geo: THREE.PlaneGeometry): void {
    const pos = geo.attributes['position'] as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 4);
    const shallow = new THREE.Color('#7d9b8a');
    const deep = new THREE.Color('#1a475c');
    const tmp = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const depth = Math.min(3, Math.max(0, -heightAt(x, z)));
      const t = depth / 3;
      tmp.copy(shallow).lerp(deep, Math.min(1, t * 1.6));
      colors[i * 4] = tmp.r;
      colors[i * 4 + 1] = tmp.g;
      colors[i * 4 + 2] = tmp.b;
      colors[i * 4 + 3] = 0.5 + t * 0.46;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 4));
  }

  private injectWaves(mat: THREE.MeshPhysicalMaterial): void {
    const uniforms = this.waveUniforms;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms['uTime'] = uniforms.uTime;
      shader.uniforms['uWaveHeight'] = uniforms.uWaveHeight;
      shader.uniforms['uWaveScale'] = uniforms.uWaveScale;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uWaveHeight;\nuniform float uWaveScale;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           transformed.y += uWaveHeight * (
             sin(position.x * 0.11 * uWaveScale + uTime * 1.25)
             + sin(position.z * 0.09 * uWaveScale - uTime * 1.05)
             + sin((position.x + position.z) * 0.045 * uWaveScale + uTime * 0.7)
           ) * 0.3333;`,
        );
    };
    mat.customProgramCacheKey = () => 'water-waves-v2-near';
  }

  setWaterTuning(tuning: Partial<WaterTuning>): void {
    this.tuning = { ...this.tuning, ...tuning };
    this.applyTuning();
  }

  getWaterTuning(): WaterTuning {
    return { ...this.tuning };
  }

  /** Low preset: drop normal/bump scrolling + displacement (cheap flat water). */
  setWaterQuality(tier: 'low' | 'medium' | 'high'): void {
    const low = tier === 'low';
    if (low === this.lowWater) return;
    this.lowWater = low;
    for (const mat of [this.nearWaterMat, this.farWaterMat]) {
      mat.normalMap = low ? null : this.normalTex;
      mat.bumpMap = low ? null : this.bumpTex;
      mat.clearcoat = low ? 0 : 0.55;
      mat.needsUpdate = true;
    }
    this.waveUniforms.uWaveHeight.value = low ? 0 : this.tuning.waveHeight;
  }

  private applyTuning(): void {
    const t = this.tuning;
    this.waveUniforms.uWaveHeight.value = this.lowWater ? 0 : t.waveHeight;
    this.waveUniforms.uWaveScale.value = t.scale;
    const murky = new THREE.Color('#4a6b5e');
    const clear = new THREE.Color('#2b5d6b');
    const col = murky.lerp(clear, t.clarity);
    for (const mat of [this.nearWaterMat, this.farWaterMat]) {
      mat.color.copy(col);
      mat.opacity = 0.86 + t.clarity * 0.1;
      if (mat.normalScale) mat.normalScale.set(0.85 * t.scale, 0.85 * t.scale);
    }
  }

  update(dt: number): void {
    this.elapsed += dt;
    const speed = this.tuning.speed;
    this.waveUniforms.uTime.value = this.elapsed * speed;
    if (!this.lowWater) {
      this.normalTex.offset.x = (this.normalTex.offset.x + dt * speed * 0.008) % 1;
      this.normalTex.offset.y = (this.normalTex.offset.y + dt * speed * 0.003) % 1;
      this.bumpTex.offset.x = (this.bumpTex.offset.x - dt * speed * 0.005) % 1;
      this.bumpTex.offset.y = (this.bumpTex.offset.y - dt * speed * 0.011) % 1;
    }
  }
}
