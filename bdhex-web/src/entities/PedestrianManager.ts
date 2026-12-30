import * as THREE from 'three';
import { AssetManager } from '../world/AssetManager';
import { heightAt, mulberry32 } from '../world/geo';
import { AVENUES } from '../world/RoadBuilder';

interface Walker {
  model: THREE.Group;
  mixer: THREE.AnimationMixer | null;
  walkAction: THREE.AnimationAction | null;
  avenueX: number;
  laneOffset: number;
  z: number;
  dirZ: number;
  yaw: number;
  phase: number;
  x: number;
  y: number;
  speed: number;
  contact: THREE.Mesh;
}

/**
 * Port of PedestrianSystem: 22 strollers on sidewalk lanes beside the
 * avenues, ping-pong with smoothed U-turns. Skinned GLB walk clips
 * play via AnimationMixer when present; bob fallback otherwise.
 * Walkers beyond 350 m are hidden (same draw cull as traffic).
 */
export class PedestrianManager {
  readonly group = new THREE.Group();
  private readonly walkers: Walker[] = [];
  private readonly contactTex: THREE.Texture;

  constructor(scene: THREE.Scene, assets: AssetManager, contactTex: THREE.Texture) {
    this.contactTex = contactTex;
    scene.add(this.group);
    void this.build(assets);
  }

  private async build(assets: AssetManager): Promise<void> {
    const rnd = mulberry32(1234);
    const variants = ['pedestrian_1', 'pedestrian_2', 'pedestrian_3'];
    const templates: THREE.Group[] = [];
    const clipLists: THREE.AnimationClip[][] = [];
    for (const id of variants) {
      templates.push((await assets.template(id)).group);
      clipLists.push(await assets.animations(id));
    }
    for (let n = 0; n < 22; n++) {
      const vi = Math.floor(rnd() * variants.length);
      const model = templates[vi].clone(true) as THREE.Group;
      AssetManager.setShadowFlags(model, true, true);
      const mixer = new THREE.AnimationMixer(model);
      let walkAction: THREE.AnimationAction | null = null;
      const clips = clipLists[vi];
      const walkClip =
        clips.find((c) => c.name.toLowerCase().includes('walk')) ??
        clips.find((c) => c.name.toLowerCase().includes('idle')) ??
        clips[0];
      if (walkClip) {
        walkAction = mixer.clipAction(walkClip);
        walkAction.play();
      }
      const contact = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({ map: this.contactTex, transparent: true, depthWrite: false }),
      );
      contact.rotation.x = -Math.PI / 2;
      contact.position.y = 0.05;
      contact.renderOrder = 3;
      model.add(contact);
      this.group.add(model);

      const dirZ = rnd() < 0.5 ? 1 : -1;
      const avenueX = AVENUES[Math.floor(rnd() * AVENUES.length)];
      const laneOffset = rnd() < 0.5 ? 5.4 : -5.4;
      const w: Walker = {
        model,
        mixer,
        walkAction,
        avenueX,
        laneOffset,
        z: -180 + rnd() * 360,
        dirZ,
        yaw: dirZ > 0 ? 0 : Math.PI,
        phase: rnd() * 6.28,
        x: avenueX + laneOffset,
        y: 0,
        speed: 1.3 + rnd() * 0.6,
        contact,
      };
      w.y = heightAt(w.x, w.z);
      if (w.walkAction) w.walkAction.timeScale = w.speed / 1.4;
      this.walkers.push(w);
    }
  }

  update(dt: number, playerX: number, playerZ: number): void {
    const cullD2 = 350 * 350;
    for (const w of this.walkers) {
      w.z += w.dirZ * w.speed * dt;
      if (w.z > 188) {
        w.z = 188;
        w.dirZ = -1;
      }
      if (w.z < -188) {
        w.z = -188;
        w.dirZ = 1;
      }
      w.x = w.avenueX + w.laneOffset;
      const yawT = w.dirZ > 0 ? 0 : Math.PI;
      w.yaw = turnToward(w.yaw, yawT, dt * 2.6);
      w.y = heightAt(w.x, w.z);
      w.phase += w.speed * dt * 4.4;

      const dx = w.x - playerX;
      const dz = w.z - playerZ;
      w.model.visible = dx * dx + dz * dz < cullD2;
      if (!w.model.visible) continue;
      const bob = w.walkAction ? 0 : Math.abs(Math.sin(w.phase)) * 0.05;
      w.model.position.set(w.x, w.y + bob, w.z);
      w.model.rotation.set(0, w.yaw, 0);
      w.mixer?.update(dt);
    }
  }
}

function turnToward(current: number, target: number, maxStep: number): number {
  const twoPi = Math.PI * 2;
  let diff = (target - current) % twoPi;
  if (diff > Math.PI) diff -= twoPi;
  if (diff < -Math.PI) diff += twoPi;
  if (Math.abs(diff) < 1e-6) return current;
  return current + THREE.MathUtils.clamp(diff, -maxStep, maxStep);
}
