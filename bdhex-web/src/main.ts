import * as THREE from 'three';
import { AudioManager } from './core/AudioManager';
import { Engine } from './core/Engine';
import { Loop } from './core/Loop';
import { QualityManager, type QualityTier } from './core/QualityManager';
import { CameraRig } from './entities/CameraRig';
import { MissionManager } from './gameplay/MissionManager';
import { PedestrianManager } from './entities/PedestrianManager';
import { PlayerVehicle } from './entities/PlayerVehicle';
import { TrafficManager } from './entities/TrafficManager';
import { RainSystem } from './rendering/RainSystem';
import { DistrictWorld } from './world/DistrictWorld';
import { RoadNetworkWorld } from './world/RoadNetwork';
import { MobileControls } from './input/MobileControls';
import { Atmosphere, type TimeOfDay } from './rendering/Atmosphere';
import { LightingRig } from './rendering/LightingRig';
import { ProceduralPbrFactory } from './rendering/ProceduralPbrFactory';
import { AssetManager } from './world/AssetManager';
import { DemoStreet } from './world/DemoStreet';
import { DISTRICTS } from './world/districtData';
import { heightAt, latToWorldZ, lonToWorldX, nearestDistrict, riverDistanceAt } from './world/geo';
import { RoadBuilder } from './world/RoadBuilder';
import { GrassSystem } from './world/GrassSystem';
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
  const grass = new GrassSystem(scene);
  const roads = new RoadBuilder(scene, factory, contactTex, {
    asphalt: asphaltSet,
    sidewalk: sidewalkSet,
  });
  const demo = new DemoStreet(scene, factory);

  setStatus('building highway network…');
  await new Promise<void>((r) => setTimeout(r, 30));
  const roadNetwork = new RoadNetworkWorld(scene, factory, asphaltSet);
  await new Promise<void>((r) => setTimeout(r, 30));
  const districtWorld = new DistrictWorld(scene, factory);
  await districtWorld.build((msg) => setStatus(msg));
  const colliders = [...roads.colliders, ...demo.colliders, ...districtWorld.colliders];

  setStatus('loading hero vehicle…');
  const vehicle = new PlayerVehicle(scene, contactTex);
  await vehicle.load(assets);

  setStatus('placing traffic…');
  const traffic = new TrafficManager(scene, assets, contactTex, roadNetwork);
  const pedestrians = new PedestrianManager(scene, assets, contactTex);
  const missions = new MissionManager(scene);
  const rain = new RainSystem(scene);
  let monsoonOn = false;
  const applyMonsoon = (): void => {
    const wet = monsoonOn && quality.tier !== 'low';
    roads.setWet(wet);
    rain.setVisible(wet);
  };


  const applyTime = (tod: TimeOfDay): void => {
    atmosphere.applyPreset(tod, lighting, (v) => engine.setExposure(v));
    lighting.setSunDir(atmosphere.sunDir);
    vehicle.setHeadlights(tod === 'night');
    roads.setNightLights(tod === 'night');
    demo.setNightGlow(tod === 'night');
    districtWorld.setNightGlow(tod === 'night');
    traffic.setNightMode(tod === 'night');
  };

  // On-foot character variants (legacy start-menu picker): three
  // skinned GLB models, persisted choice, walk/run/idle clips each.
  interface FootVariant {
    group: THREE.Group;
    mixer: THREE.AnimationMixer;
    idle: THREE.AnimationAction | null;
    walk: THREE.AnimationAction | null;
    run: THREE.AnimationAction | null;
  }
  const footVariants: FootVariant[] = [];
  for (const key of ['player_biz', 'player_casual', 'player_farmer']) {
    const group = await assets.instantiateCharacter(key);
    AssetManager.setShadowFlags(group, true, true);
    const mixer = new THREE.AnimationMixer(group);
    const clips = await assets.animations(key);
    const clipFor = (name: string): THREE.AnimationAction | null => {
      const clip = clips.find((c) => c.name.toLowerCase().includes(name.toLowerCase()));
      return clip ? mixer.clipAction(clip) : null;
    };
    const idle = clipFor('idle');
    idle?.play();
    group.visible = false;
    scene.add(group);
    const contact = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: contactTex, transparent: true, depthWrite: false }),
    );
    contact.rotation.x = -Math.PI / 2;
    contact.position.y = 0.05;
    contact.renderOrder = 3;
    group.add(contact);
    footVariants.push({ group, mixer, idle, walk: clipFor('walk'), run: clipFor('run') });
  }
  let variantIdx = 0;
  try {
    variantIdx = Math.min(footVariants.length - 1, Math.max(0, Number(localStorage.getItem('bdhex-web-variant') ?? 0) || 0));
  } catch {
    variantIdx = 0;
  }
  let footGroup = footVariants[variantIdx]?.group ?? new THREE.Group();
  let footMixer = footVariants[variantIdx]?.mixer ?? new THREE.AnimationMixer(footGroup);
  let idleAction = footVariants[variantIdx]?.idle ?? null;
  let walkAction = footVariants[variantIdx]?.walk ?? null;
  let runAction = footVariants[variantIdx]?.run ?? null;
  const setVariant = (i: number): void => {
    if (i < 0 || i >= footVariants.length || i === variantIdx) return;
    footGroup.visible = false;
    variantIdx = i;
    try {
      localStorage.setItem('bdhex-web-variant', String(i));
    } catch {
      /* ignore */
    }
    footGroup = footVariants[i].group;
    footMixer = footVariants[i].mixer;
    idleAction = footVariants[i].idle;
    walkAction = footVariants[i].walk;
    runAction = footVariants[i].run;
    currentClip = idleAction;
    footGroup.visible = onFoot;
  };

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
  missions.onEvent = (e) => {
    if (e === 'pickup') audio.pickup();
    if (e === 'deliver') audio.cash();
  };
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
      applyMonsoon();
    },
    onMonsoon: (on) => {
      monsoonOn = on;
      applyMonsoon();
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
  hud.onDistrictJump = (name) => {
    const d = DISTRICTS.find((x) => x.name === name);
    if (!d) return;
    const wx = lonToWorldX(d.lon);
    const wz = latToWorldZ(d.lat);
    vehicle.teleport(wx, wz);
    foot.x = wx;
    foot.z = wz;
    foot.y = Math.max(heightAt(wx, wz), -0.6);
    rig.reset();
    rig.snapBehind(vehicle.pos.x, vehicle.pos.y, vehicle.pos.z, vehicle.yaw, false);
  };
  panel.setTimeOfDay('morning');
  panel.setQuality(quality.tier);

  loading.remove();

  // Legacy start menu: variant picker + start button (also the audio
  // unlock gesture). Gameplay controls stay hidden until start.
  controls.setVisible(false);
  const startOverlay = document.createElement('div');
  startOverlay.className = 'hud-loading';
  startOverlay.innerHTML = `
    <div style="font-size:28px;font-weight:800;letter-spacing:1px">BD HEX</div>
    <div class="sub">বাংলাদেশ ওপেন ওয়ার্ল্ড</div>
    <div style="display:flex;gap:12px;margin:10px 0" id="start-variants"></div>
    <button type="button" id="start-btn" style="background:#ffc53d;color:#0b1d26;border:none;border-radius:24px;padding:12px 34px;font-size:17px;font-weight:800;cursor:pointer;pointer-events:auto">▶ খেলা শুরু</button>
    <div class="sub">🚶 নামা/ওঠা · 🏃 দৌড় · ⤒ লাফ — কীবোর্ডে E / Shift / Space</div>
  `;
  hudRoot.appendChild(startOverlay);
  const variantColors = ['#2b3245', '#6b7a8a', '#5a6b35'];
  const variantsRow = startOverlay.querySelector('#start-variants') as HTMLElement;
  variantColors.forEach((color, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.style.cssText = `width:56px;height:56px;border-radius:50%;background:${color};border:${i === variantIdx ? '3px solid #ffffff' : '3px solid rgba(255,255,255,0.25)'};cursor:pointer;pointer-events:auto`;
    b.setAttribute('aria-label', `character ${i + 1}`);
    b.addEventListener('click', () => {
      setVariant(i);
      variantsRow.querySelectorAll('button').forEach((el, j) => {
        (el as HTMLButtonElement).style.border = j === i ? '3px solid #ffffff' : '3px solid rgba(255,255,255,0.25)';
      });
    });
    variantsRow.appendChild(b);
  });
  (startOverlay.querySelector('#start-btn') as HTMLButtonElement).addEventListener('click', () => {
    startOverlay.remove();
    controls.setVisible(true);
    audio.unlock();
    void audio.loadSamples(assets.sounds);
  });
  applyTime('morning');
  panel.setFogDensity(atmosphere.currentPreset().fogDensity);
  panel.setExposure(atmosphere.currentPreset().exposure);

  const rig = new CameraRig(camera);
  rig.snapBehind(vehicle.pos.x, vehicle.pos.y, vehicle.pos.z, vehicle.yaw, false);
  controls.onCameraReset = () => rig.reset();

  const roadHeightAt = (x: number, z: number): number => roadNetwork.surfaceHeightAt(x, z);
  let elapsed = 0;
  let lastHudAt = 0;
  let districtTimer = 0;
  let districtName = 'Dhaka';
  let prevSwimming = false;
  const targetTmp = new THREE.Vector3();

  const step = (dt: number): void => {
    elapsed += dt;
    const [dragX, dragY] = controls.consumeDrag();
    rig.addDrag(dragX, dragY);

    if (controls.consumeVehicleToggle()) {
      if (onFoot) {
        const d = Math.hypot(foot.x - vehicle.pos.x, foot.z - vehicle.pos.z);
        if (d < 4.5) {
          onFoot = false;
          controls.setVehicleButton('🚕');
          vehicle.yaw = foot.yaw;
          vehicle.speed = 0;
          footGroup.visible = false;
          rig.reset();
          rig.snapBehind(vehicle.pos.x, vehicle.pos.y, vehicle.pos.z, vehicle.yaw, false);
        }
      } else {
        onFoot = true;
        foot.x = vehicle.pos.x + Math.cos(vehicle.yaw) * 2.1;
        foot.z = vehicle.pos.z - Math.sin(vehicle.yaw) * 2.1;
        foot.yaw = vehicle.yaw;
        foot.y = Math.max(heightAt(foot.x, foot.z), -0.6);
        footGroup.visible = true;
        controls.setVehicleButton('🚶');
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

    {
      const hit = traffic.collidePlayer(
        onFoot ? foot.x : vehicle.pos.x,
        onFoot ? foot.z : vehicle.pos.z,
        onFoot ? foot.yaw : vehicle.yaw,
        onFoot ? 0.42 : 1.12,
        onFoot ? 0 : 1.15,
      );
      if (hit) {
        if (onFoot) {
          foot.x += hit.nx * hit.penetration;
          foot.z += hit.nz * hit.penetration;
        } else {
          vehicle.pos.x += hit.nx * hit.penetration;
          vehicle.pos.z += hit.nz * hit.penetration;
          vehicle.speed *= 0.35;
        }
        audio.crash();
      }
    }
    terrain.update(dt);
    grass.update(dt, onFoot ? foot.x : vehicle.pos.x, onFoot ? foot.z : vehicle.pos.z);
    traffic.update(dt, onFoot ? foot.x : vehicle.pos.x, onFoot ? foot.z : vehicle.pos.z);
    pedestrians.update(dt, onFoot ? foot.x : vehicle.pos.x, onFoot ? foot.z : vehicle.pos.z);
    missions.update(onFoot ? foot.x : vehicle.pos.x, onFoot ? foot.z : vehicle.pos.z, elapsed);
    districtWorld.update(onFoot ? foot.x : vehicle.pos.x, onFoot ? foot.z : vehicle.pos.z);
    rain.update(dt, onFoot ? foot.x : vehicle.pos.x, onFoot ? foot.y : vehicle.pos.y, onFoot ? foot.z : vehicle.pos.z);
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
    const groundH = roadHeightAt(foot.x, foot.z);
    const riverD = riverDistanceAt(foot.x, foot.z);
    foot.swimming = (riverD < 9 && groundH < 0.3) || groundH < -0.5;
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
    const groundNow = roadHeightAt(foot.x, foot.z);
    foot.y = foot.swimming ? (riverD < 20 ? -0.55 : -2.45) : Math.max(groundNow, -0.6);
    if (foot.swimming && !prevSwimming) audio.splash();
    prevSwimming = foot.swimming;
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
      terrain.setWaterQuality(quality.tier);
      grass.setQuality(quality.tier);
      hud.update(
        {
          speedKmh: onFoot ? Math.round(Math.abs(foot.speed) * 3.6) : vehicle.speedKmh,
          district: districtName,
          mission: missions.text,
          money: missions.money,
          onFoot,
          qualityLabel: quality.tier.toUpperCase(),
          timeLabel: atmosphere.timeOfDay.toUpperCase(),
          muted: audio.muted,
          avgFrameMs: loop.avgFrameMs,
        },
        entX,
        entZ,
        missions.targetPos(targetTmp).x,
        missions.targetPos(targetTmp).z,
        missions.hasTarget,
      );
      panel.updateFps(loop.avgFrameMs);
    }
  });
  loop.onFps = (avgMs) => quality.evaluate(avgMs);
  loop.start();

  window.addEventListener('error', (e) => {
    console.error('[BDHex step error]', e.message, e.error?.stack ?? '');
  });

  // Debug/QA hook (read-only inspection via console/eval).
  (window as unknown as Record<string, unknown>)['__bdhex'] = {
    scene,
    camera,
    engine,
    vehicle,
    atmosphere,
    lighting,
    terrain,
    grass,
    traffic,
    pedestrians,
    missions,
    districtWorld,
    rain,
    rig,
    controls,
    colliders,
  };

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
