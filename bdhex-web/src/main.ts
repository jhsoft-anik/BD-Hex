import * as THREE from 'three';
import { AudioManager } from './core/AudioManager';
import { Engine } from './core/Engine';
import { Loop } from './core/Loop';
import { QualityManager, type QualityTier } from './core/QualityManager';
import { CameraRig } from './entities/CameraRig';
import { PlayerVehicle } from './entities/PlayerVehicle';
import { StreetTraffic } from './entities/StreetTraffic';
import { MobileControls } from './input/MobileControls';
import { Atmosphere, type TimeOfDay } from './rendering/Atmosphere';
import { LightingRig } from './rendering/LightingRig';
import { ProceduralPbrFactory } from './rendering/ProceduralPbrFactory';
import { AssetManager } from './world/AssetManager';
import { DemoStreet } from './world/DemoStreet';
import { heightAt, nearestDistrict } from './world/geo';
import { RoadBuilder } from './world/RoadBuilder';
import { TerrainSystem } from './world/TerrainSystem';
import { DebugPanel } from './ui/DebugPanel';
import { Hud } from './ui/Hud';
import { t } from './ui/i18n';

interface FootState {
  x: number;
  z: number;
  y: number;
  yaw: number;
  speed: number;
  vy: number;
  jumpOffset: number;
  grounded: boolean;
  swimming: boolean;
  phase: number;
}

/**
 * Phase 1 vertical slice boot: physical Sky + PMREM env (optional
 * HDRI override), procedural PBR demo street (300 m), drivable hero
 * car + on-foot character, chase camera, touch/keyboard controls and
 * the collapsible debug panel. Full-map systems (DistrictWorld,
 * TrafficManager highway agents, MissionManager) stay in the repo
 * for the next phase and are intentionally not booted here.
 */
async function main(): Promise<void> {
  const app = document.getElementById('app');
  const hudRoot = document.getElementById('hud-root');
  if (!app || !hudRoot) throw new Error('Missing #app / #hud-root containers');

  const loading = document.createElement('div');
  loading.className = 'hud-loading';
  loading.innerHTML = `<div>${t('loading')}</div><div class="sub">BD Hex · Three.js PBR · Phase 1 Demo Street</div>`;
  hudRoot.appendChild(loading);
  const setStatus = (msg: string): void => {
    const sub = loading.querySelector('.sub');
    if (sub) sub.textContent = msg;
  };

  const quality = new QualityManager();
  let engine: Engine;
  try {
    engine = new Engine(app, quality);
  } catch (err) {
    loading.innerHTML = `<div>⚠️ ${t('webgl2Missing')}</div>`;
    console.error(err);
    return;
  }
  const scene = engine.scene;
  const camera = engine.camera;

  const factory = new ProceduralPbrFactory();
  const contactTex = factory.makeContactShadowTexture();

  const atmosphere = new Atmosphere(scene, engine.renderer);
  const lighting = new LightingRig(scene, quality.settings);

  setStatus('loading sky environment…');
  await atmosphere.tryLoadHdri(); // silent fallback to generated sky PMREM

  setStatus('loading asset manifest…');
  const assets = new AssetManager(engine.renderer);
  await assets.init();

  setStatus('building terrain…');
  const asphaltSet = await assets.loadPbrSet('asphalt');
  const sidewalkSet = await assets.loadPbrSet('concrete');
  const groundSet = await assets.loadPbrSet('grass');
  const terrain = new TerrainSystem(scene, factory, groundSet);
  const roads = new RoadBuilder(scene, factory, contactTex, {
    asphalt: asphaltSet,
    sidewalk: sidewalkSet,
  });
  const demo = new DemoStreet(scene, factory);
  const colliders = [...roads.colliders, ...demo.colliders];

  setStatus('loading hero vehicle…');
  const vehicle = new PlayerVehicle(scene, contactTex);
  await vehicle.load(assets);

  setStatus('placing street traffic…');
  const streetTraffic = new StreetTraffic(scene, assets, contactTex);
  await streetTraffic.build();

  const applyTime = (tod: TimeOfDay): void => {
    atmosphere.applyPreset(tod, lighting, (v) => engine.setExposure(v));
    lighting.setSunDir(atmosphere.sunDir);
    vehicle.setHeadlights(tod === 'night');
    roads.setNightLights(tod === 'night');
  };

  // On-foot character (skinned GLB walk/run/idle when clips exist).
  const footGroup = await assets.instantiateCharacter('player_biz');
  AssetManager.setShadowFlags(footGroup, true, true);
  const footMixer = new THREE.AnimationMixer(footGroup);
  const footClips = await assets.animations('player_biz');
  const clipFor = (name: string): THREE.AnimationAction | null => {
    const clip = footClips.find((c) => c.name.toLowerCase().includes(name.toLowerCase()));
    return clip ? footMixer.clipAction(clip) : null;
  };
  const idleAction = clipFor('idle');
  const walkAction = clipFor('walk');
  const runAction = clipFor('run');
  idleAction?.play();
  footGroup.visible = false;
  scene.add(footGroup);
  const footContact = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: contactTex, transparent: true, depthWrite: false }),
  );
  footContact.rotation.x = -Math.PI / 2;
  footContact.position.y = 0.05;
  footContact.renderOrder = 3;
  footGroup.add(footContact);

  const foot: FootState = {
    x: vehicle.pos.x,
    z: vehicle.pos.z,
    y: vehicle.pos.y,
    yaw: 0,
    speed: 0,
    vy: 0,
    jumpOffset: 0,
    grounded: true,
    swimming: false,
    phase: 0,
  };
  let onFoot = false;
  let currentClip: THREE.AnimationAction | null = idleAction;
  const setClip = (next: THREE.AnimationAction | null): void => {
    if (!next || next === currentClip) return;
    currentClip?.fadeOut(0.12);
    next.reset().fadeIn(0.12).play();
    currentClip = next;
  };

  const audio = new AudioManager();
  const controls = new MobileControls(hudRoot);
  controls.onUnlock = () => {
    audio.unlock();
    void audio.loadSamples(assets.sounds);
  };

  const hud = new Hud(hudRoot);
  const panel = new DebugPanel(hudRoot, {
    onTimeOfDay: (tod) => applyTime(tod),
    onQuality: (tier: QualityTier) => {
      quality.setTier(tier);
      lighting.applySettings(quality.settings);
    },
    onFogDensity: (d) => {
      atmosphere.fog.density = d;
    },
    onExposure: (v) => engine.setExposure(v),
  });
  hud.onQualityCycle = () => {
    const tier = quality.cycle();
    lighting.applySettings(quality.settings);
    panel.setQuality(tier);
  };
  hud.onTimeCycle = () => {
    const tod = atmosphere.nextTimeOfDay();
    applyTime(tod);
    panel.setTimeOfDay(tod);
    panel.setFogDensity(atmosphere.currentPreset().fogDensity);
    panel.setExposure(atmosphere.currentPreset().exposure);
  };
  hud.onSoundToggle = () => audio.setMuted(!audio.muted);
  panel.setTimeOfDay('morning');
  panel.setQuality(quality.tier);

  loading.remove();
  controls.setVisible(true);
  applyTime('morning');
  panel.setFogDensity(atmosphere.currentPreset().fogDensity);
  panel.setExposure(atmosphere.currentPreset().exposure);

  const rig = new CameraRig(camera);
  rig.snapBehind(vehicle.pos.x, vehicle.pos.y, vehicle.pos.z, vehicle.yaw, false);
  controls.onCameraReset = () => rig.reset();

  const roadHeightAt = (x: number, z: number): number => heightAt(x, z);
  let elapsed = 0;
  let lastHudAt = 0;
  let districtTimer = 0;
  let districtName = 'Dhaka';
  const missionLabel = '🏙️ Demo Street · 300m';

  const step = (dt: number): void => {
    elapsed += dt;
    const [dragX, dragY] = controls.consumeDrag();
    rig.addDrag(dragX, dragY);

    if (controls.consumeVehicleToggle()) {
      if (onFoot) {
        const d = Math.hypot(foot.x - vehicle.pos.x, foot.z - vehicle.pos.z);
        if (d < 4.5) {
          onFoot = false;
          vehicle.yaw = foot.yaw;
          vehicle.speed = 0;
          footGroup.visible = false;
          rig.reset();
          rig.snapBehind(vehicle.pos.x, vehicle.pos.y, vehicle.pos.z, vehicle.yaw, false);
        }
      } else {
        onFoot = true;
        foot.x = vehicle.pos.x + Math.sin(vehicle.yaw) * 2.1;
        foot.z = vehicle.pos.z + Math.cos(vehicle.yaw) * 2.1;
        foot.yaw = vehicle.yaw;
        foot.y = Math.max(heightAt(foot.x, foot.z), -0.6);
        footGroup.visible = true;
        rig.reset();
      }
    }
    if (controls.consumeHorn()) audio.horn();

    if (onFoot) {
      updateFoot(dt);
    } else {
      vehicle.update(dt, controls.state.steer, controls.state.throttle, colliders, roadHeightAt);
      audio.setEngine(Math.abs(vehicle.speed) / 21, true);
    }

    terrain.update(dt);
    streetTraffic.update(dt);
    districtTimer += dt;
    if (districtTimer > 0.3) {
      districtTimer = 0;
      districtName = nearestDistrict(onFoot ? foot.x : vehicle.pos.x, onFoot ? foot.z : vehicle.pos.z).name;
    }

    const entX = onFoot ? foot.x : vehicle.pos.x;
    const entY = onFoot ? foot.y : vehicle.pos.y;
    const entZ = onFoot ? foot.z : vehicle.pos.z;
    const entYaw = onFoot ? foot.yaw : vehicle.yaw;
    const speedNorm = onFoot
      ? Math.min(1, Math.abs(foot.speed) / 9.5)
      : Math.min(1, Math.abs(vehicle.speed) / 21);
    rig.update(dt, entX, entY, entZ, entYaw, speedNorm, onFoot);
  };

  function updateFoot(dt: number): void {
    const throttle = THREE.MathUtils.clamp(controls.state.throttle, -1, 1);
    const steer = THREE.MathUtils.clamp(controls.state.steer, -1, 1);
    foot.yaw -= steer * 2.2 * dt;
    const groundH = heightAt(foot.x, foot.z);
    foot.swimming = groundH < -0.5;
    const sprinting = (controls.state.sprintToggle || controls.state.shiftHeld) && !foot.swimming;
    const fwdMax = foot.swimming ? 2.4 : sprinting ? 9.5 : 4.6;
    foot.speed = throttle > 0.05 ? throttle * fwdMax : throttle < -0.05 ? throttle * 2.0 : 0;

    if (controls.consumeJump() && foot.grounded && !foot.swimming) {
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
    const steps = 2;
    const subDt = dt / steps;
    for (let s = 0; s < steps; s++) {
      foot.x += Math.sin(foot.yaw) * foot.speed * subDt;
      foot.z += Math.cos(foot.yaw) * foot.speed * subDt;
      foot.x = THREE.MathUtils.clamp(foot.x, -1680, 1680);
      foot.z = THREE.MathUtils.clamp(foot.z, -1980, 1980);
    }
    const groundNow = heightAt(foot.x, foot.z);
    foot.y = foot.swimming ? -0.55 : Math.max(groundNow, -0.6);
    foot.phase += Math.abs(foot.speed) * dt * 4.4;

    const bob = foot.swimming ? 0 : Math.abs(Math.sin(foot.phase)) * 0.07;
    footGroup.position.set(foot.x, foot.y + bob + foot.jumpOffset, foot.z);
    footGroup.rotation.set(0, foot.yaw, 0);
    if (foot.swimming || !foot.grounded) setClip(walkAction);
    else if (Math.abs(foot.speed) > 6.5) setClip(runAction);
    else if (Math.abs(foot.speed) > 0.1) setClip(walkAction);
    else setClip(idleAction);
    footMixer.update(dt);
    audio.setEngine(0, false);
  }

  const loop = new Loop(1 / 60, step, () => {
    const entX = onFoot ? foot.x : vehicle.pos.x;
    const entY = onFoot ? foot.y : vehicle.pos.y;
    const entZ = onFoot ? foot.z : vehicle.pos.z;
    atmosphere.follow(camera.position);
    lighting.follow(new THREE.Vector3(entX, entY, entZ));
    engine.render();

    const now = performance.now();
    if (now - lastHudAt > 150) {
      lastHudAt = now;
      quality.evaluate(loop.avgFrameMs);
      lighting.applySettings(quality.settings);
      hud.update(
        {
          speedKmh: onFoot ? Math.round(Math.abs(foot.speed) * 3.6) : vehicle.speedKmh,
          district: districtName,
          mission: missionLabel,
          money: 0,
          onFoot,
          qualityLabel: quality.tier.toUpperCase(),
          timeLabel: atmosphere.timeOfDay.toUpperCase(),
          muted: audio.muted,
          avgFrameMs: loop.avgFrameMs,
        },
        entX,
        entZ,
        0,
        0,
        false,
      );
      panel.updateFps(loop.avgFrameMs);
    }
  });
  loop.onFps = (avgMs) => quality.evaluate(avgMs);
  loop.start();

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) audio.setEngine(0, false);
  });
  window.addEventListener('beforeunload', () => {
    loop.stop();
    engine.dispose();
  });
  void elapsed;
}

void main().catch((err: unknown) => {
  console.error('[BDHex] boot failed', err);
  const hudRoot = document.getElementById('hud-root');
  if (hudRoot) {
    const div = document.createElement('div');
    div.className = 'hud-loading';
    div.textContent = `⚠️ Boot failed: ${err instanceof Error ? err.message : String(err)}`;
    hudRoot.appendChild(div);
  }
});
