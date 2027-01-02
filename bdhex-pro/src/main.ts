import * as THREE from 'three';
import { AudioFx } from './core/Audio';
import { Engine } from './core/Engine';
import { Loop } from './core/Loop';
import { Quality, type Tier } from './core/Quality';
import { CameraRig } from './entities/CameraRig';
import { DustTrail, PlayerCar } from './entities/PlayerCar';
import { StreetLife } from './entities/StreetLife';
import { Mission } from './gameplay/Mission';
import { Controls } from './input/Controls';
import { SkyRig, type TimeOfDay } from './rendering/SkyRig';
import { City, groundHeight } from './world/City';
import { GrassSystem } from './world/GrassSystem';
import { VehicleFactory } from './world/Vehicles';
import { Hud, zoneName } from './ui/Hud';
import './ui/styles.css';

interface FootState {
  x: number;
  z: number;
  y: number;
  yaw: number;
  speed: number;
  vy: number;
  jumpOffset: number;
  grounded: boolean;
  phase: number;
}

/**
 * BD Hex Pro boot: light city slice, shared GLB templates, instanced
 * street furniture, tiered quality with auto-degrade. Boot loads only
 * ~0.5 MB of vehicle/pedestrian GLBs — the phone-hang path of the
 * previous build (hundreds of canvas texture sets, whole-map meshes,
 * 27+ AI agents) is deliberately absent here.
 */
async function main(): Promise<void> {
  const app = document.getElementById('app');
  const hudRoot = document.getElementById('hud-root');
  if (!app || !hudRoot) throw new Error('Missing containers');

  const loading = document.createElement('div');
  loading.className = 'hud-loading';
  loading.innerHTML = '<div>লোড হচ্ছে…</div><div class="sub">BD Hex Pro</div>';
  hudRoot.appendChild(loading);
  const setStatus = (msg: string): void => {
    const sub = loading.querySelector('.sub');
    if (sub) sub.textContent = msg;
  };
  const yieldFrame = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

  const quality = new Quality();
  let engine: Engine | null = null;
  for (let attempt = 0; attempt < 3 && !engine; attempt++) {
    try {
      engine = new Engine(app, quality);
    } catch {
      // GPU contexts can be temporarily exhausted (other tabs, a just-
      // lost context) — wait for GC/reset and retry before giving up.
      setStatus('GPU ব্যস্ত… আবার চেষ্টা হচ্ছে…');
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
  if (!engine) {
    loading.innerHTML = `
      <div>⚠️ GPU এখন WebGL2 দিতে পারছে না।</div>
      <div class="sub">অন্য ট্যাব/গেম বন্ধ করে আবার চেষ্টা করো।</div>
      <button type="button" class="start-btn" id="gpu-retry">🔄 আবার চেষ্টা</button>`;
    const retryBtn = loading.querySelector('#gpu-retry');
    retryBtn?.addEventListener('click', () => location.reload());
    return;
  }
  engine.initEnvironmentSoon();
  const scene = engine.scene;
  const camera = engine.camera;

  setStatus('শহর তৈরি হচ্ছে…');
  await yieldFrame();
  const sky = new SkyRig(scene);
  const city = new City(scene);
  const grass = new GrassSystem(scene);

  setStatus('গাড়ি লোড হচ্ছে…');
  const factory = new VehicleFactory();
  const car = new PlayerCar(scene);
  await car.load(factory);
  const dust = new DustTrail(scene);

  setStatus('ট্রাফিক ও লোকজন…');
  const life = new StreetLife(scene);
  await life.build(factory);

  const person = await factory.loadPerson('./assets/models/characters/person2.glb');
  person.group.visible = false;
  scene.add(person.group);

  const mission = new Mission(scene);
  const audio = new AudioFx();
  mission.onEvent = (e) => {
    if (e === 'pickup') audio.pickup();
    if (e === 'deliver') audio.cash();
  };

  const foot: FootState = {
    x: car.pos.x, z: car.pos.z, y: car.pos.y, yaw: 0,
    speed: 0, vy: 0, jumpOffset: 0, grounded: true, phase: 0,
  };
  let onFoot = false;
  let wasInWater = false;

  const controls = new Controls(hudRoot);
  controls.onUnlock = () => audio.unlock();
  const rig = new CameraRig(camera);
  controls.onCameraReset = () => rig.reset();
  rig.snapBehind(car.pos.x, car.pos.y, car.pos.z, car.yaw, false);

  const hud = new Hud(hudRoot);
  const applyTier = (tier: Tier): void => {
    const s = quality.settings;
    engine.applySettings(s);
    sky.setShadowsEnabled(s.shadowSize > 0);
    if (sky.sun.castShadow && sky.sun.shadow.mapSize.x !== s.shadowSize) {
      sky.sun.shadow.mapSize.set(s.shadowSize, s.shadowSize);
      if (sky.sun.shadow.map) {
        sky.sun.shadow.map.dispose();
        sky.sun.shadow.map = null;
      }
    }
    grass.setQuality(tier === 'low' ? 'low' : tier === 'medium' ? 'medium' : 'high');
    life.setMaxAgents(s.trafficAgents);
    hud.setTier(tier);
  };
  quality.onChange = (tier) => applyTier(tier);
  const applyTime = (tod: TimeOfDay): void => {
    sky.applyPreset(tod, (v) => engine.setExposure(v));
    const night = tod === 'night';
    car.setNight(night);
    city.setNight(night);
    life.setNight(night);
    hud.setTime(tod);
  };
  hud.onQuality = (tier) => quality.setTier(tier);
  hud.onTime = (tod) => applyTime(tod);
  hud.onSoundToggle = () => audio.setMuted(!audio.muted);
  applyTier(quality.tier);
  hud.setTier(quality.tier);

  loading.remove();

  // Start overlay doubles as the audio-unlock gesture.
  controls.setVisible(false);
  const startOverlay = document.createElement('div');
  startOverlay.className = 'hud-loading';
  startOverlay.innerHTML = `
    <div style="font-size:30px;font-weight:800;letter-spacing:1px">BD HEX <span style="color:#ffc53d">PRO</span></div>
    <div class="sub">ঢাকা ওপেন ওয়ার্ল্ড · ওয়েব সংস্করণ</div>
    <button type="button" class="start-btn" id="start-btn">▶ খেলা শুরু</button>
    <div class="sub">🚶 নামা/ওঠা (E) · 🏃 দৌড় (Shift) · ⤒ লাফ (Space) · 🔊 হর্ন (H)</div>
  `;
  hudRoot.appendChild(startOverlay);
  (startOverlay.querySelector('#start-btn') as HTMLButtonElement).addEventListener('click', () => {
    startOverlay.remove();
    controls.setVisible(true);
    audio.unlock();
  });
  applyTime('morning');

  let elapsed = 0;
  let hudAt = 0;
  let zoneTimer = 0;
  let zone = 'ঢাকা সিটি';
  const colliders = city.colliders;
  const tmpTarget = new THREE.Vector3();
  const tmpPos = new THREE.Vector3();

  const setClipBob = (dt: number): void => {
    void dt;
  };
  void setClipBob;

  const step = (dt: number): void => {
    elapsed += dt;
    const [dx, dy] = controls.consumeDrag();
    rig.addDrag(dx, dy);

    if (controls.consumeVehicleToggle()) {
      if (onFoot) {
        const d = Math.hypot(foot.x - car.pos.x, foot.z - car.pos.z);
        if (d < 4.5) {
          onFoot = false;
          car.yaw = foot.yaw;
          car.speed = 0;
          person.group.visible = false;
          controls.setVehicleIcon('🚶');
          rig.reset();
          rig.snapBehind(car.pos.x, car.pos.y, car.pos.z, car.yaw, false);
        }
      } else {
        onFoot = true;
        foot.x = car.pos.x + Math.cos(car.yaw) * 2.1;
        foot.z = car.pos.z - Math.sin(car.yaw) * 2.1;
        foot.yaw = car.yaw;
        foot.y = Math.max(groundHeight(foot.x, foot.z), -1.6);
        person.group.visible = true;
        controls.setVehicleIcon('🚕');
        rig.reset();
      }
    }
    if (controls.consumeHorn()) audio.horn();

    const entX = onFoot ? foot.x : car.pos.x;
    const entZ = onFoot ? foot.z : car.pos.z;

    if (onFoot) {
      const throttle = THREE.MathUtils.clamp(controls.state.throttle, -1, 1);
      const steer = THREE.MathUtils.clamp(controls.state.steer, -1, 1);
      foot.yaw -= steer * 2.2 * dt;
      const sprinting = controls.state.sprintToggle || controls.state.shiftHeld;
      const fwdMax = sprinting ? 9.5 : 4.6;
      foot.speed = throttle > 0.05 ? throttle * fwdMax : throttle < -0.05 ? throttle * 2.0 : 0;
      if (controls.consumeJump() && foot.grounded) {
        foot.vy = 7.2;
        foot.grounded = false;
      }
      if (!foot.grounded) {
        foot.vy -= 22 * dt;
        foot.jumpOffset += foot.vy * dt;
        if (foot.jumpOffset <= 0) {
          foot.jumpOffset = 0;
          foot.vy = 0;
          foot.grounded = true;
        }
      }
      foot.x = THREE.MathUtils.clamp(foot.x + Math.sin(foot.yaw) * foot.speed * dt, -360, 360);
      foot.z = THREE.MathUtils.clamp(foot.z + Math.cos(foot.yaw) * foot.speed * dt, -360, 360);
      foot.y = Math.max(groundHeight(foot.x, foot.z), -1.6);
      foot.phase += Math.abs(foot.speed) * dt * 4.4;
      const bob = Math.abs(Math.sin(foot.phase)) * 0.05;
      person.group.position.set(foot.x, foot.y + bob + foot.jumpOffset, foot.z);
      person.group.rotation.set(0, foot.yaw, 0);
      const swing = Math.sin(foot.phase) * 0.5;
      const limb = (n: string, v: number): void => {
        const o = person.limbs[n];
        if (o) o.rotation.x = v;
      };
      const moving = Math.abs(foot.speed) > 0.1;
      limb('leg_l', moving ? swing : 0);
      limb('leg_r', moving ? -swing : 0);
      limb('arm_l', moving ? -swing * 0.7 : 0);
      limb('arm_r', moving ? swing * 0.7 : 0);
      audio.setEngine(0, false);
    } else {
      controls.consumeJump();
      car.update(dt, controls.state.steer, controls.state.throttle, colliders, quality.settings.dust ? dust : null);
      audio.setEngine(Math.abs(car.speed) / 21, true);
      if (car.inWater && !wasInWater) audio.splash();
      wasInWater = car.inWater;
    }

    dust.update(dt);
    city.update(dt);
    life.update(dt, entX, entZ, onFoot ? foot.yaw : car.yaw);
    grass.update(dt, entX, entZ);
    mission.update(entX, entZ, elapsed);

    zoneTimer += dt;
    if (zoneTimer > 0.3) {
      zoneTimer = 0;
      zone = zoneName(entX, entZ);
    }

    const entY = onFoot ? foot.y : car.pos.y;
    const entYaw = onFoot ? foot.yaw : car.yaw;
    const speedNorm = onFoot ? Math.min(1, Math.abs(foot.speed) / 9.5) : Math.min(1, Math.abs(car.speed) / 21);
    rig.update(dt, entX, entY, entZ, entYaw, speedNorm, onFoot);
  };

  const loop = new Loop(1 / 60, step, () => {
    tmpPos.set(onFoot ? foot.x : car.pos.x, onFoot ? foot.y : car.pos.y, onFoot ? foot.z : car.pos.z);
    sky.follow(tmpPos, camera.position);
    engine.render();
    const now = performance.now();
    if (now - hudAt > 150) {
      hudAt = now;
      quality.evaluate(loop.avgFrameMs);
      const info = engine.info();
      mission.targetPos(tmpTarget);
      hud.update(
        {
          speedKmh: onFoot ? Math.round(Math.abs(foot.speed) * 3.6) : car.speedKmh,
          zone,
          mission: mission.text,
          money: mission.money,
          onFoot,
          tier: quality.tier,
          timeOfDay: sky.timeOfDay,
          muted: audio.muted,
          avgFrameMs: loop.avgFrameMs,
          calls: info.calls,
          tris: info.tris,
        },
        tmpPos.x,
        tmpPos.z,
        onFoot ? foot.yaw : car.yaw,
        tmpTarget.x,
        tmpTarget.z,
        mission.hasTarget,
      );
    }
  });
  loop.onFps = (avgMs) => quality.evaluate(avgMs);
  loop.start();

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) audio.setEngine(0, false);
  });

  // Debug/QA hook.
  (window as unknown as Record<string, unknown>)['__bdhexPro'] = {
    engine, scene, camera, car, city, sky, grass, life, mission, quality, controls,
  };
}

void main().catch((err: unknown) => {
  console.error('[BDHexPro] boot failed', err);
  const root = document.getElementById('hud-root');
  if (root) {
    const d = document.createElement('div');
    d.className = 'hud-loading';
    d.textContent = `⚠️ শুরু হয়নি: ${err instanceof Error ? err.message : String(err)}`;
    root.appendChild(d);
  }
});
