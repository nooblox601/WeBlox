import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { ArrowLeft, ChevronDown, ChevronUp, Pause, Play, RotateCcw, Trophy, Volume2, VolumeX } from 'lucide-react';
import { AvatarConfig, Experience, StudioBlock } from '../types/roblox';
import {
  applyStudioEnvironment,
  createStudioRenderer,
  detectSoftwareWebGL,
} from '../engine/threeUtils';
import { animateAvatarRig, buildRobloxAvatar } from '../engine/avatarBuilder';
import { buildExperienceWorld, ColliderBox } from '../engine/worldBuilders';
import { sfx } from '../audio/sfx';

interface GameViewport3DProps {
  experience: Experience;
  avatar: AvatarConfig;
  studioBlocks?: StudioBlock[];
  onExit: () => void;
  onEarnRobux: (amount: number) => void;
}

type GamePhase = 'title' | 'playing' | 'paused';

interface ParticleSlot {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

const _camTarget = new THREE.Vector3();
const _desiredCam = new THREE.Vector3();
const _moveDir = new THREE.Vector3();

export const GameViewport3D: React.FC<GameViewport3DProps> = ({
  experience,
  avatar,
  studioBlocks = [],
  onExit,
  onEarnRobux,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const avatarRef = useRef(avatar);
  avatarRef.current = avatar;
  const studioBlocksRef = useRef(studioBlocks);
  studioBlocksRef.current = studioBlocks;
  const earnRobuxRef = useRef(onEarnRobux);
  earnRobuxRef.current = onEarnRobux;

  const [phase, setPhase] = useState<GamePhase>('title');
  const phaseRef = useRef<GamePhase>('title');
  phaseRef.current = phase;

  const [coins, setCoins] = useState(0);
  const [checkpoint, setCheckpoint] = useState(0);
  const [tycoonCash, setTycoonCash] = useState(25);
  const [statusText, setStatusText] = useState(experience.objective);
  const [wonGame, setWonGame] = useState(false);
  const [muted, setMuted] = useState(sfx.muted);
  const [hudExpanded, setHudExpanded] = useState(true);
  const [contextLost, setContextLost] = useState(false);

  const respawnTriggerRef = useRef<() => void>(() => {});
  const virtualInputRef = useRef({
    forward: false,
    backward: false,
    left: false,
    right: false,
    jumpJustPressed: false,
  });

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const renderer = createStudioRenderer(container, isSoftwareGl);
    const scene = new THREE.Scene();
    const envTex = applyStudioEnvironment(renderer, scene);

    const world = buildExperienceWorld(
      experience.id,
      renderer,
      studioBlocksRef.current
    );
    scene.add(world.group);
    scene.background = new THREE.Color(world.skyColor);
    scene.fog = new THREE.Fog(world.fogColor, world.fogNear, world.fogFar);

    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x334155, 0.72);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfffbeb, 1.45);
    sun.position.set(28, 48, 26);
    sun.castShadow = !isSoftwareGl;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 140;
    const d = 48;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.02;
    scene.add(sun);
    scene.add(sun.target);

    const rim = new THREE.DirectionalLight(0x93c5fd, 0.45);
    rim.position.set(-24, 18, -32);
    scene.add(rim);

    const rig = buildRobloxAvatar(avatarRef.current, renderer);
    scene.add(rig.root);

    // Pooled 3D particle burst system (zero GC in loop)
    const particleGeo = new THREE.BoxGeometry(0.28, 0.28, 0.28);
    const particles: ParticleSlot[] = Array.from({ length: 28 }, () => {
      const mat = new THREE.MeshStandardMaterial({ color: 0xf2b705, roughness: 0.3 });
      const mesh = new THREE.Mesh(particleGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      return { mesh, vel: new THREE.Vector3(), life: 0, maxLife: 0.5 };
    });

    const spawnBurst = (origin: THREE.Vector3, colorHex: number, count = 10) => {
      let spawned = 0;
      for (const p of particles) {
        if (p.life <= 0) {
          p.mesh.position.copy(origin);
          p.mesh.position.y += 1.2;
          (p.mesh.material as THREE.MeshStandardMaterial).color.setHex(colorHex);
          p.vel.set(
            (Math.random() - 0.5) * 11,
            4 + Math.random() * 7,
            (Math.random() - 0.5) * 11
          );
          p.maxLife = 0.42 + Math.random() * 0.22;
          p.life = p.maxLife;
          p.mesh.scale.setScalar(1);
          p.mesh.visible = true;
          spawned++;
          if (spawned >= count) break;
        }
      }
    };

    const shadowGeo = new THREE.CircleGeometry(0.95, 20);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    });
    const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
    contactShadow.rotation.x = -Math.PI / 2;
    scene.add(contactShadow);

    const camera = new THREE.PerspectiveCamera(
      62,
      (container.clientWidth || 800) / (container.clientHeight || 600),
      0.2,
      400
    );

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Physics & Feel State
    const playerPos = world.spawnPoint.clone();
    const respawnPos = world.spawnPoint.clone();
    const playerVel = new THREE.Vector3();
    let playerYaw = 0;
    let camYaw = 0;
    let camPitch = 0.38;
    let camDist = 14;
    let grounded = false;
    let wasGrounded = false;
    let coyoteTimer = 0;
    let jumpBufferTimer = 0;
    let boostTimer = 0;
    let hitstopTimer = 0;
    let shakeIntensity = 0;
    let squashY = 1;
    let highestCheckpoint = 0;
    let localTycoonCash = 25;
    let victoryTriggered = false;
    let hazardCooldown = 0;

    rig.root.position.copy(playerPos);

    const respawn = () => {
      sfx.playOof();
      hitstopTimer = 0.05;
      shakeIntensity = 0.55;
      spawnBurst(playerPos, 0xef4444, 14);
      playerPos.copy(respawnPos);
      playerVel.set(0, 0, 0);
      boostTimer = 0;
      squashY = 0.72;
    };
    respawnTriggerRef.current = respawn;

    const held: Record<string, boolean> = {};
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        if (phaseRef.current === 'playing') setPhase('paused');
        else if (phaseRef.current === 'paused') setPhase('playing');
        return;
      }

      if (phaseRef.current === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        sfx.playClick();
        setPhase('playing');
        return;
      }

      if (!e.repeat) {
        if (e.code === 'Space') jumpBufferTimer = 0.13;
        if (e.code === 'KeyR' && phaseRef.current === 'playing') respawn();
        if (e.code === 'KeyH' && phaseRef.current === 'playing') setHudExpanded((v) => !v);
      }
      held[e.code] = true;
      if (e.code === 'Space') e.preventDefault();
    };
    const onKeyUp = (e: KeyboardEvent) => {
      held[e.code] = false;
    };
    const onWindowBlur = () => {
      for (const k of Object.keys(held)) held[k] = false;
    };

    let dragging = false;
    let lastMouseX = 0;
    let lastMouseY = 0;
    const canvas = renderer.domElement;

    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastMouseX;
      const dy = e.clientY - lastMouseY;
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;
      camYaw -= dx * 0.0065;
      camPitch = THREE.MathUtils.clamp(camPitch + dy * 0.0055, 0.08, 1.25);
    };
    const onPointerUp = () => {
      dragging = false;
    };
    const onWheel = (e: WheelEvent) => {
      camDist = THREE.MathUtils.clamp(camDist + e.deltaY * 0.01, 6, 28);
    };

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => {
      setContextLost(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);
    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('wheel', onWheel, { passive: true });
    canvas.addEventListener('webglcontextlost', onContextLost);
    canvas.addEventListener('webglcontextrestored', onContextRestored);

    const onResize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const resolveCollisions = (dt: number) => {
      const halfW = 0.65;
      const height = 3.6;

      const elapsed = clock.elapsedTime;
      world.update(
        dt,
        elapsed,
        playerPos,
        () => {
          if (hazardCooldown <= 0) {
            hazardCooldown = 0.5;
            respawn();
          }
        },
        (patch) => {
          if (patch.statusText) setStatusText(patch.statusText);
          if (patch.tycoonCashDelta) {
            localTycoonCash += patch.tycoonCashDelta;
            setTycoonCash(localTycoonCash);
          }
          if (patch.lapCompleted) {
            sfx.playCheckpoint();
            spawnBurst(playerPos, 0x06b6d4, 14);
            earnRobuxRef.current(15);
          }
        }
      );

      playerPos.x += playerVel.x * dt;
      playerPos.z += playerVel.z * dt;

      playerVel.y -= 42 * dt;
      const prevY = playerPos.y;
      playerPos.y += playerVel.y * dt;
      wasGrounded = grounded;
      grounded = false;

      let standingCollider: ColliderBox | null = null;
      let highestFloor = -Infinity;

      for (const box of world.colliders) {
        const overlapX = playerPos.x + halfW > box.minX && playerPos.x - halfW < box.maxX;
        const overlapZ = playerPos.z + halfW > box.minZ && playerPos.z - halfW < box.maxZ;
        if (!overlapX || !overlapZ) continue;

        if (
          playerVel.y <= 0 &&
          prevY >= box.maxY - 0.55 &&
          playerPos.y <= box.maxY + 0.08 &&
          box.maxY > highestFloor
        ) {
          highestFloor = box.maxY;
          standingCollider = box;
        } else if (
          playerPos.y < box.maxY - 0.35 &&
          playerPos.y + height > box.minY + 0.2
        ) {
          const pushL = box.minX - (playerPos.x + halfW);
          const pushR = box.maxX - (playerPos.x - halfW);
          const pushF = box.minZ - (playerPos.z + halfW);
          const pushB = box.maxZ - (playerPos.z - halfW);
          const absMin = Math.min(
            Math.abs(pushL),
            Math.abs(pushR),
            Math.abs(pushF),
            Math.abs(pushB)
          );
          if (absMin === Math.abs(pushL)) playerPos.x += pushL;
          else if (absMin === Math.abs(pushR)) playerPos.x += pushR;
          else if (absMin === Math.abs(pushF)) playerPos.z += pushF;
          else playerPos.z += pushB;
        }
      }

      if (standingCollider) {
        playerPos.y = highestFloor;
        if (!wasGrounded && playerVel.y < -12) {
          squashY = 0.78;
        }
        playerVel.y = 0;
        grounded = true;
        coyoteTimer = 0.11;

        if (standingCollider.deltaX) playerPos.x += standingCollider.deltaX;
        if (standingCollider.deltaZ) playerPos.z += standingCollider.deltaZ;

        if (standingCollider.kind === 'hazard' && hazardCooldown <= 0) {
          hazardCooldown = 0.5;
          respawn();
        } else if (standingCollider.kind === 'bounce') {
          playerVel.y = 26.5;
          grounded = false;
          coyoteTimer = 0;
          squashY = 1.28;
          sfx.playBounce();
          spawnBurst(playerPos, 0x00b06f, 12);
        } else if (standingCollider.kind === 'boost') {
          boostTimer = 0.75;
        } else if (standingCollider.kind === 'checkpoint') {
          const cpIdx = standingCollider.checkpointIndex ?? 1;
          if (cpIdx > highestCheckpoint) {
            highestCheckpoint = cpIdx;
            setCheckpoint(cpIdx);
            respawnPos.set(
              (standingCollider.minX + standingCollider.maxX) * 0.5,
              standingCollider.maxY + 1.0,
              (standingCollider.minZ + standingCollider.maxZ) * 0.5
            );
            if (standingCollider.checkpointMesh) {
              const mat = standingCollider.checkpointMesh.material as THREE.MeshStandardMaterial;
              mat.color.setHex(0x00b06f);
              mat.emissive.setHex(0x059669);
            }
            sfx.playCheckpoint();
            spawnBurst(playerPos, 0x00b06f, 16);
            setStatusText(`Checkpoint ${cpIdx} Reached!`);
            earnRobuxRef.current(10);
          }
        } else if (standingCollider.kind === 'finish' && !victoryTriggered) {
          victoryTriggered = true;
          setWonGame(true);
          setStatusText('Course Completed! +25 R$ Awarded');
          sfx.playCheckpoint();
          spawnBurst(playerPos, 0xf2b705, 22);
          earnRobuxRef.current(25);
        }
      }

      for (const col of world.collectibles) {
        if (!col.collected && col.position.distanceTo(playerPos) < 2.2) {
          col.collected = true;
          col.mesh.visible = false;
          sfx.playCoin();
          spawnBurst(col.position, 0xf2b705, 10);
          setCoins((c) => c + 1);
          earnRobuxRef.current(5);
        }
      }

      for (const pad of world.tycoonPads) {
        if (!pad.purchased && pad.position.distanceTo(playerPos) < pad.radius) {
          if (localTycoonCash >= pad.cost) {
            localTycoonCash -= pad.cost;
            setTycoonCash(localTycoonCash);
            pad.purchased = true;
            pad.padMesh.visible = false;
            pad.onPurchase();
            sfx.playPurchase();
            spawnBurst(pad.position, 0x10b981, 14);
            setStatusText(`Unlocked ${pad.label}!`);
            earnRobuxRef.current(10);
          } else {
            setStatusText(`Need $${pad.cost} for ${pad.label}`);
          }
        }
      }

      if (playerPos.y < world.voidY) {
        respawn();
      }
    };

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.elapsedTime;

      // Update pooled particles even during hitstop/title
      for (const p of particles) {
        if (p.life > 0) {
          p.life -= dt;
          p.vel.y -= 24 * dt;
          p.mesh.position.addScaledVector(p.vel, dt);
          p.mesh.rotation.x += dt * 6;
          p.mesh.rotation.y += dt * 6;
          const s = Math.max(0, p.life / p.maxLife);
          p.mesh.scale.setScalar(s);
          if (p.life <= 0) p.mesh.visible = false;
        }
      }

      if (phaseRef.current === 'title') {
        // Atmospheric live-world camera orbit on Title Screen
        const titleAngle = elapsed * 0.25;
        _camTarget.set(playerPos.x, playerPos.y + 2.6, playerPos.z);
        _desiredCam.set(
          _camTarget.x + Math.sin(titleAngle) * 16,
          _camTarget.y + 6.5,
          _camTarget.z + Math.cos(titleAngle) * 16
        );
        camera.position.lerp(_desiredCam, 1 - Math.exp(-5 * dt));
        camera.lookAt(_camTarget);
        animateAvatarRig(rig, 0, true, elapsed, dt, false);
        renderer.render(scene, camera);
        if (isSoftwareGl) afterDraw(tick);
        else frameId = requestAnimationFrame(tick);
        return;
      }

      if (phaseRef.current === 'paused') {
        renderer.render(scene, camera);
        if (isSoftwareGl) afterDraw(tick);
        else frameId = requestAnimationFrame(tick);
        return;
      }

      if (hitstopTimer > 0) {
        hitstopTimer -= dt;
        renderer.render(scene, camera);
        if (isSoftwareGl) afterDraw(tick);
        else frameId = requestAnimationFrame(tick);
        return;
      }

      if (hazardCooldown > 0) hazardCooldown -= dt;
      if (boostTimer > 0) boostTimer -= dt;
      if (coyoteTimer > 0) coyoteTimer -= dt;
      if (jumpBufferTimer > 0) jumpBufferTimer -= dt;
      if (shakeIntensity > 0) shakeIntensity = Math.max(0, shakeIntensity - dt * 2.5);

      if (held['KeyQ']) camYaw += 2.2 * dt;
      if (held['KeyE']) camYaw -= 2.2 * dt;

      const vIn = virtualInputRef.current;
      if (vIn.jumpJustPressed) {
        jumpBufferTimer = 0.13;
        vIn.jumpJustPressed = false;
      }

      const fwd =
        (held['KeyW'] || held['ArrowUp'] || vIn.forward ? 1 : 0) -
        (held['KeyS'] || held['ArrowDown'] || vIn.backward ? 1 : 0);
      const strafe =
        (held['KeyD'] || held['ArrowRight'] || vIn.right ? 1 : 0) -
        (held['KeyA'] || held['ArrowLeft'] || vIn.left ? 1 : 0);

      _moveDir.set(0, 0, 0);
      if (fwd !== 0 || strafe !== 0) {
        const sinY = Math.sin(camYaw);
        const cosY = Math.cos(camYaw);
        _moveDir.x = -sinY * fwd + cosY * strafe;
        _moveDir.z = -cosY * fwd - sinY * strafe;
        _moveDir.normalize();
      }

      const baseSpeed =
        experience.id === 'speed-run-neon' || experience.id === 'blocky-kart-circuit' ? 18 : 13.5;
      const targetSpeed = boostTimer > 0 ? baseSpeed * 1.75 : baseSpeed;

      const accel = grounded ? 14 : 6;
      const damp = 1 - Math.exp(-accel * dt);
      playerVel.x = THREE.MathUtils.lerp(playerVel.x, _moveDir.x * targetSpeed, damp);
      playerVel.z = THREE.MathUtils.lerp(playerVel.z, _moveDir.z * targetSpeed, damp);

      if (_moveDir.lengthSq() > 0.01) {
        const targetYaw = Math.atan2(_moveDir.x, _moveDir.z);
        let diff = targetYaw - playerYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        playerYaw += diff * (1 - Math.exp(-12 * dt));
      }

      // Edge-triggered jump with input buffering + coyote time
      if (jumpBufferTimer > 0 && (grounded || coyoteTimer > 0)) {
        playerVel.y = 17.5;
        grounded = false;
        coyoteTimer = 0;
        jumpBufferTimer = 0;
        squashY = 1.18;
        sfx.playJump();
      }

      resolveCollisions(dt);

      // Squash-and-stretch recovery
      squashY = THREE.MathUtils.lerp(squashY, 1, 1 - Math.exp(-14 * dt));
      const invSqrt = 1 / Math.sqrt(Math.max(0.5, squashY));
      rig.bodyGroup.scale.set(invSqrt, squashY, invSqrt);

      rig.root.position.copy(playerPos);
      rig.root.rotation.y = playerYaw;
      const horizSpeed = Math.hypot(playerVel.x, playerVel.z);
      animateAvatarRig(rig, horizSpeed / baseSpeed, grounded, elapsed, dt, victoryTriggered);

      contactShadow.position.set(playerPos.x, playerPos.y + 0.04, playerPos.z);
      contactShadow.visible = grounded;

      sun.position.set(playerPos.x + 28, playerPos.y + 46, playerPos.z + 26);
      sun.target.position.copy(playerPos);

      _camTarget.set(playerPos.x, playerPos.y + 2.4, playerPos.z);
      _desiredCam.set(
        _camTarget.x + Math.sin(camYaw) * Math.cos(camPitch) * camDist,
        _camTarget.y + Math.sin(camPitch) * camDist,
        _camTarget.z + Math.cos(camYaw) * Math.cos(camPitch) * camDist
      );
      camera.position.lerp(_desiredCam, 1 - Math.exp(-10 * dt));
      if (shakeIntensity > 0) {
        camera.position.x += (Math.random() - 0.5) * shakeIntensity;
        camera.position.y += (Math.random() - 0.5) * shakeIntensity;
      }
      camera.lookAt(_camTarget);

      renderer.render(scene, camera);
      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      window.removeEventListener('resize', onResize);

      rig.dispose();
      world.dispose();
      envTex.dispose();
      particleGeo.dispose();
      particles.forEach((p) => (p.mesh.material as THREE.Material).dispose());
      shadowGeo.dispose();
      shadowMat.dispose();
      renderer.dispose();
      if (canvas.parentElement === container) {
        container.removeChild(canvas);
      }
    };
  }, [experience.id]);

  const toggleMute = () => {
    sfx.muted = !sfx.muted;
    setMuted(sfx.muted);
  };

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#111216] select-none">
      {/* Isolated WebGL Container */}
      <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {contextLost && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-[#111216]/95 p-6">
          <div className="max-w-sm rounded-xl bg-[#1B1D22] border border-[#2E3138] p-6 text-center">
            <h3 className="text-lg font-bold text-white mb-2">3D Context Interrupted</h3>
            <p className="text-sm text-[#9CA3AF] mb-4">
              Your graphics driver paused WebGL rendering. Return to Discover or reload.
            </p>
            <button
              onClick={onExit}
              className="px-4 py-2 rounded-lg bg-[#0074E0] text-white text-sm font-semibold hover:bg-[#0063C2] transition-colors"
            >
              Leave Experience
            </button>
          </div>
        </div>
      )}

      {/* Atmospheric Title Screen Overlay */}
      {phase === 'title' && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#111216]/65 p-6">
          <div className="max-w-lg w-full rounded-2xl bg-[#1B1D22]/96 border border-[#2E3138] p-8 text-center space-y-6 shadow-2xl">
            <div className="flex items-center justify-center gap-3">
              <svg width="34" height="34" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <g transform="rotate(14 12 12)">
                  <rect x="3" y="3" width="18" height="18" rx="3" fill="#0074E0" />
                  <rect x="9.5" y="9.5" width="5" height="5" fill="#1B1D22" />
                </g>
              </svg>
              <span className="text-xs font-semibold tracking-wide text-[#9CA3AF]">
                WeBlox · {experience.genre}
              </span>
            </div>

            <div>
              <h1 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight">
                {experience.title}
              </h1>
              <p className="mt-2 text-sm text-[#CBD5E1]">{experience.objective}</p>
            </div>

            <div className="flex items-center justify-center gap-3">
              <button
                onClick={() => {
                  sfx.playClick();
                  setPhase('playing');
                }}
                className="flex items-center gap-2 px-8 py-3.5 rounded-xl bg-[#00B06F] hover:bg-[#009A61] text-white text-sm font-bold transition-colors cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Start Game</span>
              </button>
              <button
                onClick={onExit}
                className="px-5 py-3.5 rounded-xl bg-[#23252B] hover:bg-[#2C2F37] text-[#E5E7EB] text-sm font-semibold transition-colors cursor-pointer"
              >
                Back
              </button>
            </div>

            <p className="text-xs text-[#9CA3AF] font-mono-num">
              WASD Move · Space Jump · Drag Orbit · Esc Pause
            </p>
          </div>
        </div>
      )}

      {/* Pause Modal */}
      {phase === 'paused' && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#111216]/75 p-6">
          <div className="max-w-sm w-full rounded-2xl bg-[#1B1D22] border border-[#2E3138] p-6 space-y-5 text-center shadow-2xl">
            <h2 className="text-xl font-extrabold text-white">Game Paused</h2>
            <p className="text-xs text-[#9CA3AF]">{experience.title} · {avatar.displayName}</p>
            <div className="flex flex-col gap-2.5">
              <button
                onClick={() => setPhase('playing')}
                className="w-full py-2.5 rounded-lg bg-[#00B06F] hover:bg-[#009A61] text-white text-sm font-bold transition-colors"
              >
                Resume
              </button>
              <button
                onClick={() => {
                  respawnTriggerRef.current();
                  setPhase('playing');
                }}
                className="w-full py-2.5 rounded-lg bg-[#23252B] hover:bg-[#2C2F37] text-white text-sm font-semibold transition-colors"
              >
                Respawn Character
              </button>
              <button
                onClick={onExit}
                className="w-full py-2.5 rounded-lg bg-[#D93829] hover:bg-[#B92B1E] text-white text-sm font-semibold transition-colors"
              >
                Leave Experience
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Low-Occlusion Gameplay HUD (pointer-events-none wrapper) */}
      {phase === 'playing' && (
        <div className="absolute inset-0 z-20 pointer-events-none">
          {/* Top-Left Controls */}
          <div className="absolute top-4 left-4 flex items-center gap-2 pointer-events-auto">
            <button
              onClick={onExit}
              className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#1B1D22]/92 border border-[#2E3138] text-white text-sm font-semibold hover:bg-[#23252B] transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Leave</span>
            </button>

            <button
              onClick={() => setPhase('paused')}
              title="Pause (Esc)"
              className="p-2 rounded-lg bg-[#1B1D22]/92 border border-[#2E3138] text-[#E5E7EB] hover:bg-[#23252B] transition-colors"
            >
              <Pause className="w-4 h-4" />
            </button>

            <button
              onClick={() => respawnTriggerRef.current()}
              title="Reset Character (R)"
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#1B1D22]/92 border border-[#2E3138] text-[#E5E7EB] text-xs font-semibold hover:bg-[#23252B] transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>

            <button
              onClick={toggleMute}
              title={muted ? 'Unmute Audio' : 'Mute Audio'}
              className="p-2 rounded-lg bg-[#1B1D22]/92 border border-[#2E3138] text-[#E5E7EB] hover:bg-[#23252B] transition-colors"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>

          {/* Top-Right Compact Leaderboard */}
          <div className="absolute top-4 right-4 flex flex-col items-end gap-2 pointer-events-auto">
            <div className="min-w-[210px] rounded-lg bg-[#1B1D22]/92 border border-[#2E3138] px-4 py-3">
              <div className="flex items-center justify-between gap-4 pb-2 mb-2 border-b border-[#2E3138]">
                <span className="text-xs font-semibold text-[#9CA3AF]">Player</span>
                <span className="text-xs font-semibold text-[#9CA3AF]">Stats</span>
              </div>
              <div className="flex items-center justify-between gap-4 text-sm">
                <span className="font-semibold text-white truncate max-w-[110px]">
                  {avatar.displayName}
                </span>
                <span className="font-mono-num text-xs font-semibold text-[#F2B705]">
                  {coins} Coins
                  {experience.id === 'mega-sky-obby' ? ` · CP ${checkpoint}/4` : ''}
                  {experience.id === 'tycoon-factory' ? ` · $${tycoonCash}` : ''}
                </span>
              </div>
              <div className="mt-2 pt-2 border-t border-[#2E3138]/70 text-xs text-[#CBD5E1] max-w-[230px]">
                {statusText}
              </div>
            </div>

            {wonGame && (
              <div className="flex items-center gap-2.5 rounded-lg bg-[#00B06F] px-4 py-2.5 text-white shadow-lg">
                <Trophy className="w-4 h-4 shrink-0" />
                <span className="text-xs font-bold whitespace-nowrap">Course Complete · +25 R$</span>
              </div>
            )}
          </div>

          {/* Bottom-Center Collapsible Controls Dock */}
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex flex-col items-center pointer-events-auto max-w-[94vw]">
            <button
              onClick={() => setHudExpanded((v) => !v)}
              className="mb-1.5 flex items-center gap-1.5 px-3 py-1 rounded-md bg-[#1B1D22]/92 border border-[#2E3138] text-xs font-medium text-[#CBD5E1] hover:text-white transition-colors whitespace-nowrap"
            >
              {hudExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
              <span>{hudExpanded ? 'Hide Controls' : 'Show Controls'}</span>
            </button>

            {hudExpanded && (
              <div className="flex flex-wrap items-center justify-center gap-4 px-5 py-3 rounded-xl bg-[#1B1D22]/92 border border-[#2E3138]">
                <span className="text-xs text-[#CBD5E1] whitespace-nowrap">{experience.controlsHint}</span>

                <div className="flex items-center gap-1.5 border-l border-[#2E3138] pl-4">
                  {(
                    [
                      { label: 'W', key: 'forward' },
                      { label: 'A', key: 'left' },
                      { label: 'S', key: 'backward' },
                      { label: 'D', key: 'right' },
                    ] as const
                  ).map((btn) => (
                    <button
                      key={btn.key}
                      onPointerDown={() => {
                        virtualInputRef.current[btn.key] = true;
                      }}
                      onPointerUp={() => {
                        virtualInputRef.current[btn.key] = false;
                      }}
                      onPointerLeave={() => {
                        virtualInputRef.current[btn.key] = false;
                      }}
                      className="w-8 h-8 rounded-md bg-[#23252B] border border-[#2E3138] text-xs font-bold text-white active:bg-[#0074E0] transition-colors"
                    >
                      {btn.label}
                    </button>
                  ))}
                  <button
                    onPointerDown={() => {
                      virtualInputRef.current.jumpJustPressed = true;
                    }}
                    className="px-3 h-8 rounded-md bg-[#0074E0] text-xs font-bold text-white active:bg-[#005BB5] transition-colors whitespace-nowrap"
                  >
                    Jump
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
