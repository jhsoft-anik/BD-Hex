import * as THREE from 'three';
import { DISTRICTS, RIVERS } from '../world/districtData';
import { heightAt, latToWorldZ, lonToWorldX, mulberry32, nearestDistrict } from '../world/geo';

export type MissionEvent = 'pickup' | 'deliver';

interface SaveData {
  money: number;
  missions: number;
}

/**
 * Port of legacy MissionSystem.kt: drive to a pickup point (3rd
 * mission is a flood rescue at a river point), then deliver to another
 * district 400–1800 m away for a distance-based reward. Chains forever.
 * State/money persist in localStorage (Kotlin: SharedPreferences).
 */
export class MissionManager {
  text = '';
  money = 0;
  missionsDone = 0;
  hasTarget = false;
  onEvent: ((e: MissionEvent) => void) | null = null;

  private readonly rnd = mulberry32(99);
  private stagePickup = true;
  private fromName = '';
  private toName = '';
  private pickup = new THREE.Vector2();
  private deliver = new THREE.Vector2();
  private reward = 0;
  private rescue = false;
  private readonly beacon: THREE.Group;
  private readonly diamond: THREE.Mesh;

  constructor(scene: THREE.Scene) {
    const save = MissionManager.load();
    this.money = save.money;
    this.missionsDone = save.missions;

    this.beacon = new THREE.Group();
    const column = new THREE.Mesh(
      new THREE.CylinderGeometry(4, 4, 34, 18, 1, true),
      new THREE.MeshBasicMaterial({
        color: '#ff9a1f',
        transparent: true,
        opacity: 0.15,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    column.position.y = 17;
    this.diamond = new THREE.Mesh(
      new THREE.OctahedronGeometry(1.7),
      new THREE.MeshStandardMaterial({
        color: '#3a2000',
        emissive: '#ff9a1f',
        emissiveIntensity: 1.4,
        roughness: 0.4,
      }),
    );
    this.beacon.add(column, this.diamond);
    this.beacon.visible = false;
    scene.add(this.beacon);
  }

  private static load(): SaveData {
    try {
      const raw = localStorage.getItem('bdhex-web-save');
      if (raw) {
        const p = JSON.parse(raw) as Partial<SaveData>;
        return { money: p.money ?? 0, missions: p.missions ?? 0 };
      }
    } catch {
      /* storage unavailable (private mode) — start fresh */
    }
    return { money: 0, missions: 0 };
  }

  private save(): void {
    try {
      localStorage.setItem(
        'bdhex-web-save',
        JSON.stringify({ money: this.money, missions: this.missionsDone } satisfies SaveData),
      );
    } catch {
      /* ignore */
    }
  }

  targetPos(out: THREE.Vector3): THREE.Vector3 {
    const t = this.stagePickup ? this.pickup : this.deliver;
    return out.set(t.x, 0, t.y);
  }

  update(px: number, pz: number, elapsedSec: number): void {
    if (!this.hasTarget) {
      const d = nearestDistrict(px, pz);
      this.beginPickup(d.name, lonToWorldX(d.lon) + 10, latToWorldZ(d.lat) + 16);
    }
    const tx = this.stagePickup ? this.pickup.x : this.deliver.x;
    const tz = this.stagePickup ? this.pickup.y : this.deliver.y;
    const dist = Math.hypot(tx - px, tz - pz);
    if (dist < 22) {
      if (this.stagePickup) {
        this.stagePickup = false;
        this.onEvent?.('pickup');
      } else {
        this.money += this.reward;
        this.missionsDone++;
        this.save();
        this.onEvent?.('deliver');
        const d = nearestDistrict(px, pz);
        this.beginPickup(d.name, lonToWorldX(d.lon) + 10, latToWorldZ(d.lat) + 16);
        return;
      }
    }
    const dRounded = Math.round(dist);
    this.text = this.stagePickup
      ? this.rescue
        ? `🆘 Rescue → ${this.fromName} · ${dRounded}m`
        : `📦 Pickup → ${this.fromName} · ${dRounded}m`
      : `🚚 Deliver → ${this.toName} · ${dRounded}m · ৳${this.reward}`;

    // Marker follows the current target.
    this.beacon.visible = this.hasTarget;
    this.beacon.position.set(tx, heightAt(tx, tz), tz);
    this.diamond.position.y = 8 + Math.sin(elapsedSec * 2.2) * 0.9;
    this.diamond.rotation.y = elapsedSec * 1.6;
  }

  private riverPoint(): [number, number] {
    const all = RIVERS.flatMap((r) => r.points);
    const [lat, lon] = all[Math.floor(this.rnd() * all.length)];
    return [lonToWorldX(lon) + 8, latToWorldZ(lat) + 8];
  }

  private beginPickup(fromName: string, fromX: number, fromZ: number): void {
    this.rescue = this.missionsDone % 3 === 2;
    if (this.rescue) {
      const [x, z] = this.riverPoint();
      this.pickup.set(x, z);
      this.fromName = nearestDistrict(x, z).name;
    } else {
      this.pickup.set(fromX, fromZ);
      this.fromName = fromName;
    }
    const fp = this.pickup;

    let dest = DISTRICTS.find((d) => d.name === fromName) ?? DISTRICTS[0];
    let foundInRange = false;
    for (let tries = 0; tries < 40 && !foundInRange; tries++) {
      const cand = DISTRICTS[Math.floor(this.rnd() * DISTRICTS.length)];
      if (cand.name === fromName) continue;
      const cp = { x: lonToWorldX(cand.lon) + 10, y: latToWorldZ(cand.lat) + 16 };
      const d = Math.hypot(cp.x - fp.x, cp.y - fp.y);
      if (d >= 400 && d <= 1800) {
        dest = cand;
        foundInRange = true;
      }
    }
    if (!foundInRange) {
      // Legacy fallback: farthest district overall from the pickup point.
      let farthest = -1;
      for (const cand of DISTRICTS) {
        const cp = { x: lonToWorldX(cand.lon) + 10, y: latToWorldZ(cand.lat) + 16 };
        const d = Math.hypot(cp.x - fp.x, cp.y - fp.y);
        if (d > farthest) {
          farthest = d;
          dest = cand;
        }
      }
    }
    this.toName = dest.name;
    this.deliver.set(lonToWorldX(dest.lon) + 10, latToWorldZ(dest.lat) + 16);
    const rideDist = Math.hypot(this.deliver.x - fp.x, this.deliver.y - fp.y);
    this.reward = this.rescue
      ? Math.max(250, Math.round(80 + rideDist * 1.8))
      : Math.max(150, Math.round(80 + rideDist * 1.2));
    this.stagePickup = true;
    this.hasTarget = true;
    this.text = this.rescue ? `🆘 Rescue → ${fromName}` : `📦 Pickup → ${fromName}`;
  }
}
