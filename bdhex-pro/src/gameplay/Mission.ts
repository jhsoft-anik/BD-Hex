import * as THREE from 'three';
import { groundHeight } from '../world/City';

export type MissionEvent = 'pickup' | 'deliver';

interface Spot {
  name: string;
  x: number;
  z: number;
}

const SPOTS: Spot[] = [
  { name: 'ট্যাক্সি স্ট্যান্ড', x: 4, z: 34 },
  { name: 'মার্কেট', x: -52, z: -34 },
  { name: 'হাসপাতাল', x: 52, z: 58 },
  { name: 'বিশ্ববিদ্যালয়', x: -52, z: 92 },
  { name: 'রিভারসাইড', x: 62, z: -72 },
  { name: 'রেলস্টেশন', x: -28, z: -112 },
];

const SAVE_KEY = 'bdhex-pro-save';

/** Compact pickup→deliver loop with distance fare, persisted money. */
export class Mission {
  text = '…';
  money = 0;
  hasTarget = false;
  onEvent: ((e: MissionEvent) => void) | null = null;
  readonly target = new THREE.Vector3();

  private idx = 0;
  private destIdx = 1;
  private stagePickup = true;
  private fare = 0;
  private readonly group = new THREE.Group();
  private readonly diamond: THREE.Mesh;
  private seed = 7;

  constructor(scene: THREE.Scene) {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) this.money = Number(JSON.parse(raw).money ?? 0) || 0;
    } catch {
      /* fresh start */
    }
    const column = new THREE.Mesh(
      new THREE.CylinderGeometry(3.2, 3.2, 30, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: '#ffb02e',
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    column.position.y = 15;
    this.diamond = new THREE.Mesh(
      new THREE.OctahedronGeometry(1.5),
      new THREE.MeshStandardMaterial({
        color: '#3a2000',
        emissive: '#ffb02e',
        emissiveIntensity: 1.5,
        roughness: 0.4,
      }),
    );
    this.group.add(column, this.diamond);
    this.group.visible = false;
    scene.add(this.group);
  }

  targetPos(out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.target);
  }

  private rand(): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return (this.seed - 1) / 2147483646;
  }

  private save(): void {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({ money: this.money }));
    } catch {
      /* ignore */
    }
  }

  private begin(fromIdx: number): void {
    this.idx = fromIdx;
    let dest = fromIdx;
    for (let tries = 0; tries < 20; tries++) {
      const cand = Math.floor(this.rand() * SPOTS.length);
      if (cand === fromIdx) continue;
      const a = SPOTS[fromIdx];
      const b = SPOTS[cand];
      const d = Math.hypot(b.x - a.x, b.z - a.z);
      if (d >= 70) {
        dest = cand;
        break;
      }
      dest = cand;
    }
    this.destIdx = dest;
    const a = SPOTS[this.idx];
    const b = SPOTS[this.destIdx];
    const ride = Math.hypot(b.x - a.x, b.z - a.z);
    this.fare = Math.max(60, Math.round(40 + ride * 0.9));
    this.stagePickup = true;
    this.hasTarget = true;
  }

  update(px: number, pz: number, elapsed: number): void {
    if (!this.hasTarget) {
      let nearest = 0;
      let best = Number.POSITIVE_INFINITY;
      SPOTS.forEach((s, i) => {
        const d = Math.hypot(s.x - px, s.z - pz);
        if (d < best) {
          best = d;
          nearest = i;
        }
      });
      this.begin(nearest);
    }
    const spot = this.stagePickup ? SPOTS[this.idx] : SPOTS[this.destIdx];
    this.target.set(spot.x, groundHeight(spot.x, spot.z), spot.z);
    const dist = Math.hypot(spot.x - px, spot.z - pz);
    if (dist < 9) {
      if (this.stagePickup) {
        this.stagePickup = false;
        this.onEvent?.('pickup');
      } else {
        this.money += this.fare;
        this.save();
        this.onEvent?.('deliver');
        this.begin(this.destIdx);
        return;
      }
    }
    const d = Math.round(dist);
    this.text = this.stagePickup
      ? `📦 যাত্রী তুলুন → ${SPOTS[this.idx].name} · ${d}m`
      : `🚚 পৌঁছে দিন → ${SPOTS[this.destIdx].name} · ${d}m · ৳${this.fare}`;
    this.group.visible = true;
    this.group.position.copy(this.target);
    this.diamond.position.y = 7 + Math.sin(elapsed * 2.2) * 0.8;
    this.diamond.rotation.y = elapsed * 1.5;
  }
}
