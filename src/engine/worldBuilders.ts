import * as THREE from 'three';
import { StudioBlock } from '../types/roblox';
import { createStudTexture } from './threeUtils';

export type PlatformKind =
  | 'solid'
  | 'hazard'
  | 'bounce'
  | 'boost'
  | 'checkpoint'
  | 'finish';

export interface ColliderBox {
  id: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  kind: PlatformKind;
  checkpointIndex?: number;
  checkpointMesh?: THREE.Mesh;
  deltaX?: number;
  deltaZ?: number;
  mesh?: THREE.Object3D;
}

export interface Collectible {
  id: string;
  mesh: THREE.Group;
  position: THREE.Vector3;
  collected: boolean;
}

export interface TycoonPad {
  id: string;
  label: string;
  cost: number;
  position: THREE.Vector3;
  radius: number;
  purchased: boolean;
  padMesh: THREE.Mesh;
  onPurchase: () => void;
}

export interface BuiltWorld {
  group: THREE.Group;
  colliders: ColliderBox[];
  collectibles: Collectible[];
  tycoonPads: TycoonPad[];
  spawnPoint: THREE.Vector3;
  skyColor: number;
  fogColor: number;
  fogNear: number;
  fogFar: number;
  voidY: number;
  update: (
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    onHazardHit: () => void,
    onStatsTick: (patch: { statusText?: string; tycoonCashDelta?: number; lapCompleted?: number }) => void
  ) => void;
  dispose: () => void;
}

export function buildExperienceWorld(
  experienceId: string,
  renderer: THREE.WebGLRenderer,
  studioBlocks: StudioBlock[] = []
): BuiltWorld {
  const group = new THREE.Group();
  const colliders: ColliderBox[] = [];
  const collectibles: Collectible[] = [];
  const tycoonPads: TycoonPad[] = [];
  const disposables: { dispose: () => void }[] = [];
  const updaters: ((
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    onHazardHit: () => void,
    onStatsTick: (patch: { statusText?: string; tycoonCashDelta?: number; lapCompleted?: number }) => void
  ) => void)[] = [];

  const trackDisp = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const addBox = (
    id: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    colorHex: string,
    kind: PlatformKind = 'solid',
    opts?: {
      studs?: boolean;
      emissive?: boolean;
      metalness?: number;
      roughness?: number;
      checkpointIndex?: number;
    }
  ): THREE.Mesh => {
    const geo = trackDisp(new THREE.BoxGeometry(w, h, d));
    const useStuds = opts?.studs !== false && !opts?.emissive;
    let mat: THREE.MeshStandardMaterial;
    if (useStuds) {
      const tex = trackDisp(
        createStudTexture(colorHex, renderer, Math.max(1, Math.round(w / 2)), Math.max(1, Math.round(d / 2)))
      );
      mat = trackDisp(
        new THREE.MeshStandardMaterial({
          map: tex,
          roughness: opts?.roughness ?? 0.52,
          metalness: opts?.metalness ?? 0.08,
        })
      );
    } else {
      mat = trackDisp(
        new THREE.MeshStandardMaterial({
          color: new THREE.Color(colorHex),
          roughness: opts?.roughness ?? (opts?.emissive ? 0.25 : 0.48),
          metalness: opts?.metalness ?? 0.15,
          emissive: opts?.emissive ? new THREE.Color(colorHex) : new THREE.Color(0x000000),
          emissiveIntensity: opts?.emissive ? 0.48 : 0,
        })
      );
    }

    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);

    colliders.push({
      id,
      minX: x - w / 2,
      maxX: x + w / 2,
      minY: y - h / 2,
      maxY: y + h / 2,
      minZ: z - d / 2,
      maxZ: z + d / 2,
      kind,
      checkpointIndex: opts?.checkpointIndex,
      mesh,
    });
    return mesh;
  };

  const addCoin = (id: string, x: number, y: number, z: number, colorHex = 0xf2b705) => {
    const coinGroup = new THREE.Group();
    coinGroup.position.set(x, y, z);
    const coinMat = trackDisp(
      new THREE.MeshStandardMaterial({
        color: colorHex,
        roughness: 0.18,
        metalness: 0.88,
        emissive: 0x6b4f00,
        emissiveIntensity: 0.25,
      })
    );
    const rimMat = trackDisp(
      new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.22, metalness: 0.9 })
    );
    const discGeo = trackDisp(new THREE.CylinderGeometry(0.65, 0.65, 0.18, 20));
    const studGeo = trackDisp(new THREE.BoxGeometry(0.36, 0.24, 0.36));

    const disc = new THREE.Mesh(discGeo, coinMat);
    disc.rotation.x = Math.PI / 2;
    disc.castShadow = true;
    const center = new THREE.Mesh(studGeo, rimMat);
    center.rotation.x = Math.PI / 2;
    center.rotation.z = 0.25;
    coinGroup.add(disc, center);
    group.add(coinGroup);

    collectibles.push({
      id,
      mesh: coinGroup,
      position: new THREE.Vector3(x, y, z),
      collected: false,
    });
  };

  const addCheckpointFlag = (
    id: string,
    x: number,
    y: number,
    z: number,
    cpIndex: number
  ) => {
    // Pad base
    addBox(`${id}-pad`, x, y + 0.15, z, 3.6, 0.3, 3.6, '#E2E8F0', 'checkpoint', {
      studs: false,
      checkpointIndex: cpIndex,
    });
    const poleGeo = trackDisp(new THREE.CylinderGeometry(0.1, 0.1, 3.4, 10));
    const poleMat = trackDisp(new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.7, roughness: 0.25 }));
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.set(x + 1.4, y + 1.8, z - 1.4);
    pole.castShadow = true;

    const flagGeo = trackDisp(new THREE.BoxGeometry(1.1, 0.7, 0.12));
    const flagMat = trackDisp(
      new THREE.MeshStandardMaterial({
        color: 0xd93829,
        emissive: 0x7f1d1d,
        emissiveIntensity: 0.3,
        roughness: 0.4,
      })
    );
    const flag = new THREE.Mesh(flagGeo, flagMat);
    flag.position.set(x + 1.95, y + 3.0, z - 1.4);
    group.add(pole, flag);

    // Attach flag reference to the checkpoint collider
    const col = colliders.find((c) => c.id === `${id}-pad`);
    if (col) col.checkpointMesh = flag;
  };

  const addTree = (x: number, y: number, z: number, scale = 1) => {
    const tree = new THREE.Group();
    tree.position.set(x, y, z);
    const trunkMat = trackDisp(new THREE.MeshStandardMaterial({ color: 0x7c4a2d, roughness: 0.85 }));
    const leafMat = trackDisp(new THREE.MeshStandardMaterial({ color: 0x2f8540, roughness: 0.65 }));
    const trunkGeo = trackDisp(new THREE.BoxGeometry(0.9 * scale, 2.8 * scale, 0.9 * scale));
    const crown1Geo = trackDisp(new THREE.BoxGeometry(3.2 * scale, 2.2 * scale, 3.2 * scale));
    const crown2Geo = trackDisp(new THREE.BoxGeometry(2.1 * scale, 1.4 * scale, 2.1 * scale));

    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.position.y = 1.4 * scale;
    trunk.castShadow = true;
    const crown1 = new THREE.Mesh(crown1Geo, leafMat);
    crown1.position.y = 3.5 * scale;
    crown1.castShadow = true;
    const crown2 = new THREE.Mesh(crown2Geo, leafMat);
    crown2.position.y = 5.0 * scale;
    crown2.castShadow = true;
    tree.add(trunk, crown1, crown2);
    group.add(tree);
  };

  let spawnPoint = new THREE.Vector3(0, 1.2, 8);
  let skyColor = 0x7ec8f8;
  let fogColor = 0x9dd8fb;
  let fogNear = 45;
  let fogFar = 190;
  let voidY = -20;

  if (experienceId === 'mega-sky-obby') {
    skyColor = 0x73c2fb;
    fogColor = 0xa9dcff;
    spawnPoint = new THREE.Vector3(0, 1.5, 10);

    // Instanced sky clouds
    const cloudGeo = trackDisp(new THREE.BoxGeometry(10, 2.6, 7));
    const cloudMat = trackDisp(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92 }));
    const clouds = new THREE.InstancedMesh(cloudGeo, cloudMat, 28);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 28; i++) {
      const angle = (i / 28) * Math.PI * 2;
      const dist = 42 + (i % 4) * 24;
      dummy.position.set(Math.cos(angle) * dist, -6 + (i % 5) * 7, Math.sin(angle) * dist - 40);
      dummy.scale.set(0.8 + (i % 3) * 0.4, 0.8 + (i % 2) * 0.5, 0.9 + (i % 3) * 0.35);
      dummy.updateMatrix();
      clouds.setMatrixAt(i, dummy.matrix);
    }
    clouds.computeBoundingSphere();
    group.add(clouds);

    // Start island
    addBox('start', 0, 0, 10, 12, 1.5, 12, '#3B9E4E');
    addBox('start-arch-l', -4.5, 2.5, 5, 1.2, 4.5, 1.2, '#0074E0');
    addBox('start-arch-r', 4.5, 2.5, 5, 1.2, 4.5, 1.2, '#0074E0');
    addBox('start-arch-top', 0, 5.1, 5, 10.5, 1.2, 1.4, '#F2B705');

    // Stage 1: Rainbow stepping blocks
    const rainbow = ['#D93829', '#EC6A2C', '#F2B705', '#3B9E4E', '#0074E0', '#7C3AED'];
    rainbow.forEach((col, i) => {
      addBox(`step-${i}`, (i % 2 === 0 ? -1.4 : 1.4), 0.4 + i * 0.5, 0 - i * 4.2, 3.6, 1.0, 3.2, col);
      if (i % 2 === 1) addCoin(`c-obby-${i}`, (i % 2 === 0 ? -1.4 : 1.4), 2.3 + i * 0.5, 0 - i * 4.2);
    });

    // Checkpoint 1
    addBox('cp1-plat', 0, 3.0, -27, 9, 1.4, 9, '#CBD5E1');
    addCheckpointFlag('cp1', 0, 3.7, -27, 1);

    // Stage 2: Spinning neon kill-bar bridge
    addBox('bridge-1', 0, 3.0, -39, 5.5, 1.2, 15, '#2563EB');
    const spinnerPivot = new THREE.Group();
    spinnerPivot.position.set(0, 4.2, -39);
    const barMesh = trackDisp(new THREE.BoxGeometry(7.2, 0.55, 0.55));
    const barMat = trackDisp(
      new THREE.MeshStandardMaterial({
        color: 0xef4444,
        emissive: 0xdc2626,
        emissiveIntensity: 0.75,
        roughness: 0.25,
      })
    );
    const spinnerBar = new THREE.Mesh(barMesh, barMat);
    spinnerBar.castShadow = true;
    spinnerPivot.add(spinnerBar);
    group.add(spinnerPivot);

    updaters.push((_dt, elapsed, playerPos, onHazardHit) => {
      spinnerPivot.rotation.y = elapsed * 1.9;
      // Check proximity to rotating bar
      const dx = playerPos.x - spinnerPivot.position.x;
      const dz = playerPos.z - spinnerPivot.position.z;
      const dy = Math.abs(playerPos.y - (spinnerPivot.position.y - 0.5));
      if (dy < 1.25 && Math.hypot(dx, dz) < 3.6) {
        const ang = -spinnerPivot.rotation.y;
        const lx = dx * Math.cos(ang) - dz * Math.sin(ang);
        const lz = dx * Math.sin(ang) + dz * Math.cos(ang);
        if (Math.abs(lx) < 3.5 && Math.abs(lz) < 0.65) {
          onHazardHit();
        }
      }
    });

    // Checkpoint 2 + Bounce pad climb
    addBox('cp2-plat', 0, 3.0, -52, 9, 1.4, 9, '#CBD5E1');
    addCheckpointFlag('cp2', 0, 3.7, -52, 2);
    addBox('bounce-1', 0, 3.9, -55, 3.4, 0.5, 3.4, '#00B06F', 'bounce', { emissive: true });
    addCoin('c-obby-high', 0, 8.8, -61);

    // High sky platform + moving platform
    addBox('high-1', 0, 8.5, -66, 8, 1.4, 8, '#F2B705');
    const moverMesh = addBox('mover-1', 0, 8.5, -77, 5, 1.2, 5, '#06B6D4');
    const moverCol = colliders.find((c) => c.id === 'mover-1')!;
    let prevMoverX = 0;
    updaters.push((_dt, elapsed) => {
      const nextX = Math.sin(elapsed * 1.4) * 5.5;
      const dx = nextX - prevMoverX;
      prevMoverX = nextX;
      moverMesh.position.x = nextX;
      moverCol.minX = nextX - 2.5;
      moverCol.maxX = nextX + 2.5;
      moverCol.deltaX = dx;
    });

    // Checkpoint 3 + Lava jump tiles
    addBox('cp3-plat', 0, 8.5, -88, 9, 1.4, 9, '#CBD5E1');
    addCheckpointFlag('cp3', 0, 9.2, -88, 3);
    addBox('lava-base', 0, 8.2, -101, 7, 1.0, 14, '#1F2229');
    addBox('lava-strip-1', 0, 8.85, -97.5, 6.6, 0.35, 2.2, '#EF4444', 'hazard', { emissive: true });
    addBox('lava-strip-2', 0, 8.85, -104.5, 6.6, 0.35, 2.2, '#EF4444', 'hazard', { emissive: true });
    addCoin('c-obby-lava', 0, 10.6, -101);

    // Finish Trophy Citadel
    addBox('finish-plat', 0, 9.0, -118, 14, 1.6, 14, '#F2B705', 'finish');
    addCheckpointFlag('cp4', -4, 9.8, -114, 4);
    // Trophy monument
    const trophyMat = trackDisp(new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.16, metalness: 0.92 }));
    const pedGeo = trackDisp(new THREE.BoxGeometry(3.2, 1.4, 3.2));
    const cupGeo = trackDisp(new THREE.CylinderGeometry(1.4, 0.7, 2.2, 16));
    const ped = new THREE.Mesh(pedGeo, trophyMat);
    ped.position.set(0, 10.5, -120);
    const cup = new THREE.Mesh(cupGeo, trophyMat);
    cup.position.set(0, 12.2, -120);
    cup.castShadow = true;
    group.add(ped, cup);
    addCoin('c-obby-win', 0, 14.2, -120);
  } else if (experienceId === 'natural-disaster-island') {
    skyColor = 0x475569;
    fogColor = 0x64748b;
    fogFar = 160;
    spawnPoint = new THREE.Vector3(0, 2.2, 14);

    // Ocean floor & rising water plane
    addBox('ocean-bed', 0, -4.5, 0, 260, 1, 260, '#0F4C5C', 'solid', { studs: false, roughness: 0.9 });
    const waterGeo = trackDisp(new THREE.PlaneGeometry(260, 260));
    const waterMat = trackDisp(
      new THREE.MeshStandardMaterial({
        color: 0x0ea5e9,
        transparent: true,
        opacity: 0.76,
        roughness: 0.14,
        metalness: 0.25,
      })
    );
    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.rotation.x = -Math.PI / 2;
    waterMesh.position.y = -1.2;
    group.add(waterMesh);

    // Island tiers
    addBox('island-sand', 0, 0, 0, 44, 1.6, 44, '#EAB308');
    addBox('island-grass', 0, 1.1, 0, 32, 1.4, 32, '#3B9E4E');

    // Trees on island
    [
      [-11, 1.8, -10],
      [11, 1.8, -11],
      [-12, 1.8, 10],
      [12, 1.8, 9],
      [-7, 1.8, -13],
      [9, 1.8, 12],
    ].forEach(([tx, ty, tz], i) => addTree(tx, ty, tz, 0.9 + (i % 2) * 0.25));

    // Central Lookout Tower with climbable stepped shelves
    addBox('tower-base', 0, 2.2, -2, 8, 1.2, 8, '#78716C');
    addBox('tower-step-1', 5.2, 3.0, -2, 3.2, 0.8, 3.6, '#92400E');
    addBox('tower-step-2', 5.2, 4.4, 2.2, 3.2, 0.8, 3.6, '#92400E');
    addBox('tower-step-3', 1.2, 5.8, 4.2, 4.2, 0.8, 3.2, '#92400E');
    addBox('tower-deck', 0, 7.2, -2, 8.6, 1.0, 8.6, '#B45309');
    // Pillars + Roof
    [-3.5, 3.5].forEach((px) =>
      [-5.5, 1.5].forEach((pz) => {
        addBox(`tp-${px}-${pz}`, px, 9.8, pz, 0.8, 4.4, 0.8, '#78350F');
      })
    );
    addBox('tower-roof', 0, 12.4, -2, 10, 1.0, 10, '#D93829');
    addCoin('c-tower-top', 0, 9.0, -2);
    addCoin('c-island-1', -10, 3.0, 5);
    addCoin('c-island-2', 10, 3.0, -6);

    // Active Meteors + Flood Tide cycle
    const meteorGeo = trackDisp(new THREE.DodecahedronGeometry(1.4, 0));
    const meteorMat = trackDisp(
      new THREE.MeshStandardMaterial({
        color: 0xf97316,
        emissive: 0xea580c,
        emissiveIntensity: 0.7,
        roughness: 0.45,
      })
    );
    const meteors = Array.from({ length: 4 }, (_, i) => {
      const m = new THREE.Mesh(meteorGeo, meteorMat);
      m.position.set((i - 1.5) * 8, 28 + i * 9, (i % 2 === 0 ? -1 : 1) * 7);
      m.castShadow = true;
      group.add(m);
      return { mesh: m, speed: 12 + i * 2.2 };
    });

    let lastStatusSecond = -1;
    updaters.push((dt, elapsed, playerPos, onHazardHit, onStatsTick) => {
      // Flood wave oscillates between -1.2 and +3.4
      const cycle = Math.sin(elapsed * 0.25);
      const waterY = 0.8 + cycle * 2.2;
      waterMesh.position.y = waterY;

      if (playerPos.y < waterY - 0.35) {
        onHazardHit();
      }

      // Falling meteors
      for (const met of meteors) {
        met.mesh.position.y -= met.speed * dt;
        met.mesh.rotation.x += dt * 2;
        met.mesh.rotation.z += dt * 1.5;
        if (met.mesh.position.distanceTo(playerPos) < 2.2) {
          onHazardHit();
        }
        if (met.mesh.position.y < -1) {
          met.mesh.position.set(
            (Math.random() - 0.5) * 32,
            32 + Math.random() * 14,
            (Math.random() - 0.5) * 32
          );
        }
      }

      const sec = Math.floor(elapsed);
      if (sec !== lastStatusSecond) {
        lastStatusSecond = sec;
        const tideMsg = waterY > 2.0 ? 'Flood Surge — Climb Tower!' : 'Meteor Shower Active';
        onStatsTick({ statusText: `${tideMsg} · ${sec}s survived` });
      }
    });
  } else if (experienceId === 'bloxburg-town-plaza') {
    skyColor = 0x87ceeb;
    fogColor = 0xc2e7ff;
    spawnPoint = new THREE.Vector3(0, 1.2, 16);

    // Wide grass & road baseplate
    addBox('town-ground', 0, -0.5, 0, 140, 1, 140, '#4ADE80');
    addBox('road-ns', 0, 0.04, 0, 9, 0.1, 110, '#334155', 'solid', { studs: false });
    addBox('road-ew', 0, 0.05, 0, 110, 0.1, 9, '#334155', 'solid', { studs: false });
    addBox('plaza-tile', 0, 0.1, 0, 22, 0.14, 22, '#CBD5E1', 'solid', { studs: false });

    // Central Composite Stone Fountain
    addBox('fountain-rim', 0, 0.5, 0, 7.5, 0.9, 7.5, '#94A3B8', 'solid', { studs: false });
    addBox('fountain-water', 0, 0.82, 0, 6.2, 0.4, 6.2, '#38BDF8', 'solid', { studs: false, roughness: 0.1 });
    addBox('fountain-col', 0, 1.9, 0, 1.8, 2.2, 1.8, '#CBD5E1', 'solid', { studs: false });
    addBox('fountain-top', 0, 3.1, 0, 3.2, 0.5, 3.2, '#E2E8F0', 'solid', { studs: false });

    // 4 Colorful Voxel Houses
    const houseConfigs = [
      { x: -18, z: -18, wall: '#93C5FD', roof: '#1E40AF' },
      { x: 18, z: -18, wall: '#86EFAC', roof: '#15803D' },
      { x: -18, z: 18, wall: '#FDE047', roof: '#B45309' },
      { x: 18, z: 18, wall: '#F9A8D4', roof: '#9D174D' },
    ];
    houseConfigs.forEach((h, idx) => {
      addBox(`h-floor-${idx}`, h.x, 0.25, h.z, 12, 0.5, 12, '#E2E8F0');
      addBox(`h-back-${idx}`, h.x, 3.2, h.z - 5, 12, 5.4, 1.2, h.wall);
      addBox(`h-left-${idx}`, h.x - 5.4, 3.2, h.z, 1.2, 5.4, 10, h.wall);
      addBox(`h-right-${idx}`, h.x + 5.4, 3.2, h.z, 1.2, 5.4, 10, h.wall);
      addBox(`h-roof-${idx}`, h.x, 6.4, h.z, 13.4, 1.2, 13.4, h.roof);
      addCoin(`c-house-${idx}`, h.x, 1.8, h.z);
    });

    // Park Trampoline Bounce Pads
    addBox('park-bounce-1', -10, 0.3, 0, 3.6, 0.5, 3.6, '#00B06F', 'bounce', { emissive: true });
    addBox('park-bounce-2', 10, 0.3, 0, 3.6, 0.5, 3.6, '#00B06F', 'bounce', { emissive: true });
    addCoin('c-park-high-1', -10, 6.2, 0);
    addCoin('c-park-high-2', 10, 6.2, 0);
    addCoin('c-fountain-top', 0, 4.6, 0);

    // Park Trees
    [
      [-10, 0, -10],
      [10, 0, -10],
      [-10, 0, 10],
      [10, 0, 10],
      [-28, 0, 0],
      [28, 0, 0],
    ].forEach(([tx, ty, tz]) => addTree(tx, ty, tz, 1.1));
  } else if (experienceId === 'speed-run-neon') {
    skyColor = 0x0b0f19;
    fogColor = 0x0f172a;
    fogNear = 35;
    fogFar = 165;
    spawnPoint = new THREE.Vector3(0, 1.5, 10);

    addBox('neon-start', 0, 0, 10, 10, 1.4, 12, '#1E293B', 'solid', { studs: false });
    // Long boost runway
    addBox('neon-track-1', 0, 0, -14, 7.5, 1.2, 34, '#1E293B', 'solid', { studs: false });
    addBox('boost-1', 0, 0.68, -6, 3.2, 0.18, 6, '#06B6D4', 'boost', { emissive: true });
    addBox('boost-2', 0, 0.68, -22, 3.2, 0.18, 6, '#06B6D4', 'boost', { emissive: true });

    // Glowing arches
    [-4, -18, -32, -58, -80].forEach((az, i) => {
      const archMat = trackDisp(
        new THREE.MeshStandardMaterial({
          color: i % 2 === 0 ? 0x06b6d4 : 0xf59e0b,
          emissive: i % 2 === 0 ? 0x0891b2 : 0xd97706,
          emissiveIntensity: 0.7,
          roughness: 0.2,
        })
      );
      const torusGeo = trackDisp(new THREE.TorusGeometry(4.4, 0.28, 8, 24, Math.PI));
      const arch = new THREE.Mesh(torusGeo, archMat);
      arch.position.set(0, 1.2, az);
      group.add(arch);
    });

    // Chasm jump pads
    addBox('neon-leap-1', 0, 0.6, -40, 6.5, 1.2, 8, '#334155', 'solid', { studs: false });
    addBox('neon-bounce', 0, 1.3, -43, 3.6, 0.35, 3.2, '#F59E0B', 'bounce', { emissive: true });
    addCoin('c-neon-1', 0, 6.5, -50);

    addBox('neon-track-2', 0, 4.5, -66, 7.5, 1.2, 28, '#1E293B', 'solid', { studs: false });
    addBox('boost-3', 0, 5.18, -62, 3.2, 0.18, 8, '#06B6D4', 'boost', { emissive: true });
    addCoin('c-neon-2', 0, 6.4, -74);

    // Final speed dash to Finish
    addBox('neon-finish', 0, 4.5, -94, 12, 1.5, 14, '#00B06F', 'finish', { studs: false });
    addCheckpointFlag('neon-win', 0, 5.25, -94, 1);

    let lastSec = -1;
    updaters.push((_dt, elapsed, _p, _h, onStatsTick) => {
      const sec = Math.floor(elapsed * 10) / 10;
      if (Math.floor(sec) !== lastSec) {
        lastSec = Math.floor(sec);
        onStatsTick({ statusText: `Run Time: ${lastSec}s` });
      }
    });
  } else if (experienceId === 'tycoon-factory') {
    skyColor = 0x1e293b;
    fogColor = 0x334155;
    spawnPoint = new THREE.Vector3(0, 1.2, 16);

    // Baseplate floor
    addBox('tycoon-floor', 0, -0.5, 0, 90, 1, 90, '#475569');
    addBox('plot-pad', 0, 0.08, 0, 32, 0.2, 32, '#CBD5E1');

    // Conveyor Belt
    addBox('conveyor', 0, 0.55, -2, 4.2, 0.7, 22, '#1F2229', 'solid', { studs: false });
    addBox('collector-box', 0, 1.1, 10.5, 5, 1.8, 3.4, '#00B06F', 'solid', { studs: false });

    // Starter Dropper #1
    addBox('dropper-1-col', -3.2, 2.5, -11, 1.4, 4.6, 1.4, '#D93829');
    addBox('dropper-1-head', -1.4, 4.4, -11, 4.4, 1.6, 2.2, '#D93829');

    // Animated Ore Cubes sliding down conveyor
    const oreGeo = trackDisp(new THREE.BoxGeometry(0.9, 0.9, 0.9));
    const oreMat = trackDisp(
      new THREE.MeshStandardMaterial({
        color: 0x10b981,
        emissive: 0x059669,
        emissiveIntensity: 0.65,
        roughness: 0.2,
      })
    );
    const ores = Array.from({ length: 6 }, (_, i) => {
      const m = new THREE.Mesh(oreGeo, oreMat);
      m.position.set(0, 1.35, -10 + i * 3.5);
      m.castShadow = true;
      group.add(m);
      return m;
    });

    let incomePerSecond = 8;
    let cashAccum = 0;

    // 4 Interactive Green Tycoon Purchase Pads!
    const createPad = (
      id: string,
      label: string,
      cost: number,
      x: number,
      z: number,
      onPurchase: () => void
    ) => {
      const padGeo = trackDisp(new THREE.CylinderGeometry(2.1, 2.2, 0.3, 24));
      const padMat = trackDisp(
        new THREE.MeshStandardMaterial({
          color: 0x00b06f,
          emissive: 0x059669,
          emissiveIntensity: 0.55,
          roughness: 0.25,
        })
      );
      const padMesh = new THREE.Mesh(padGeo, padMat);
      padMesh.position.set(x, 0.3, z);
      group.add(padMesh);

      tycoonPads.push({
        id,
        label,
        cost,
        position: new THREE.Vector3(x, 0.3, z),
        radius: 2.3,
        purchased: false,
        padMesh,
        onPurchase,
      });
    };

    createPad('tycoon-dropper2', 'Dropper #2', 40, -9, 6, () => {
      addBox('dropper-2-col', 3.2, 2.5, -6, 1.4, 4.6, 1.4, '#0074E0');
      addBox('dropper-2-head', 1.4, 4.4, -6, 4.4, 1.6, 2.2, '#0074E0');
      incomePerSecond += 12;
    });

    createPad('tycoon-upgrader', 'Ore Laser Upgrader', 80, -9, -1, () => {
      addBox('upgrader-l', -2.4, 2.1, 1, 0.8, 3.2, 2.4, '#F59E0B');
      addBox('upgrader-r', 2.4, 2.1, 1, 0.8, 3.2, 2.4, '#F59E0B');
      addBox('upgrader-beam', 0, 3.5, 1, 5.6, 0.7, 2.4, '#06B6D4', 'solid', { emissive: true });
      incomePerSecond += 20;
    });

    createPad('tycoon-walls', 'Steel Factory Walls', 120, 9, 6, () => {
      addBox('f-wall-l', -15.5, 3.5, 0, 1.2, 7, 32, '#64748B', 'solid', { metalness: 0.6 });
      addBox('f-wall-r', 15.5, 3.5, 0, 1.2, 7, 32, '#64748B', 'solid', { metalness: 0.6 });
      addBox('f-wall-b', 0, 3.5, -15.5, 32, 7, 1.2, '#64748B', 'solid', { metalness: 0.6 });
      incomePerSecond += 25;
    });

    createPad('tycoon-vault', 'Emerald Mega Vault', 200, 9, -1, () => {
      addBox('vault-base', 9, 2.4, -9, 7, 4.8, 7, '#F2B705', 'solid', { metalness: 0.75 });
      addCoin('c-vault-1', 9, 6.2, -9);
      incomePerSecond += 50;
    });

    updaters.push((dt, _elapsed, _p, _h, onStatsTick) => {
      for (const ore of ores) {
        ore.position.z += dt * 4.8;
        ore.rotation.y += dt * 2;
        if (ore.position.z > 9.5) {
          ore.position.z = -11;
        }
      }
      cashAccum += incomePerSecond * dt;
      if (cashAccum >= 1) {
        const whole = Math.floor(cashAccum);
        cashAccum -= whole;
        onStatsTick({ tycoonCashDelta: whole, statusText: `Factory Output: $${incomePerSecond}/s` });
      }
    });
  } else if (experienceId === 'blocky-kart-circuit') {
    skyColor = 0x60a5fa;
    fogColor = 0x93c5fd;
    spawnPoint = new THREE.Vector3(0, 1.2, 22);

    // Grass stadium ground
    addBox('stadium-ground', 0, -0.5, 0, 180, 1, 180, '#3B9E4E');

    // Rectangular Race Circuit Loop (Center 0,0, track width 12)
    addBox('track-south', 0, 0.08, 22, 56, 0.2, 11, '#334155', 'solid', { studs: false });
    addBox('track-north', 0, 0.08, -22, 56, 0.2, 11, '#334155', 'solid', { studs: false });
    addBox('track-east', 22.5, 0.08, 0, 11, 0.2, 44, '#334155', 'solid', { studs: false });
    addBox('track-west', -22.5, 0.08, 0, 11, 0.2, 44, '#334155', 'solid', { studs: false });

    // Red/White Stud Curbs
    addBox('curb-in-s', 0, 0.35, 16, 34, 0.5, 1.2, '#D93829');
    addBox('curb-in-n', 0, 0.35, -16, 34, 0.5, 1.2, '#FFFFFF');
    addBox('curb-in-e', 16.5, 0.35, 0, 1.2, 0.5, 32, '#D93829');
    addBox('curb-in-w', -16.5, 0.35, 0, 1.2, 0.5, 32, '#FFFFFF');

    // Grandstand bleachers
    addBox('stand-n', 0, 2.5, -34, 46, 5, 6, '#D93829');
    addBox('stand-s', 0, 2.5, 34, 46, 5, 6, '#0074E0');

    // Checkered Start Arch
    addBox('gp-pillar-l', 0, 3.5, 16.5, 1.4, 7, 1.4, '#FFFFFF');
    addBox('gp-pillar-r', 0, 3.5, 27.5, 1.4, 7, 1.4, '#181A20');
    addBox('gp-banner', 0, 7.2, 22, 1.8, 1.8, 12.6, '#F2B705');

    // Speed Boost Strips around the loop
    addBox('kart-boost-1', -10, 0.22, 22, 6, 0.14, 4, '#06B6D4', 'boost', { emissive: true });
    addBox('kart-boost-2', -22.5, 0.22, 0, 4, 0.14, 6, '#06B6D4', 'boost', { emissive: true });
    addBox('kart-boost-3', 0, 0.22, -22, 6, 0.14, 4, '#06B6D4', 'boost', { emissive: true });
    addBox('kart-boost-4', 22.5, 0.22, 0, 4, 0.14, 6, '#06B6D4', 'boost', { emissive: true });

    // Coins along corners
    addCoin('c-gp-1', -22.5, 1.8, 22);
    addCoin('c-gp-2', -22.5, 1.8, -22);
    addCoin('c-gp-3', 22.5, 1.8, -22);
    addCoin('c-gp-4', 22.5, 1.8, 22);

    // Gate progress for laps
    let nextGate = 0; // 0: West, 1: North, 2: East, 3: South Finish
    let laps = 0;
    const gateChecks = [
      { x: -22.5, z: 0 },
      { x: 0, z: -22 },
      { x: 22.5, z: 0 },
      { x: 0, z: 22 },
    ];
    updaters.push((_dt, _elapsed, playerPos, _h, onStatsTick) => {
      const target = gateChecks[nextGate];
      if (Math.hypot(playerPos.x - target.x, playerPos.z - target.z) < 6.5) {
        nextGate++;
        if (nextGate >= gateChecks.length) {
          nextGate = 0;
          laps++;
          onStatsTick({ lapCompleted: laps, statusText: `Lap ${laps} Completed!` });
        } else {
          onStatsTick({ statusText: `Lap ${laps + 1} · Gate ${nextGate}/4` });
        }
      }
    });
  } else {
    // Custom Studio Playtest World
    skyColor = 0x7ec8f8;
    fogColor = 0xa9dcff;
    addBox('studio-baseplate', 0, -0.5, 0, 96, 1, 96, '#4B5563');

    const spawnBlock = studioBlocks.find((b) => b.type === 'spawn');
    if (spawnBlock) {
      spawnPoint = new THREE.Vector3(spawnBlock.x, spawnBlock.y + 1.5, spawnBlock.z);
    }

    studioBlocks.forEach((b) => {
      const studs = b.material === 'studs';
      const emissive = b.material === 'neon';
      const metalness = b.material === 'metal' ? 0.85 : 0.1;
      const roughness = b.material === 'metal' ? 0.2 : 0.55;

      if (b.type === 'brick') {
        addBox(b.id, b.x, b.y + 1, b.z, 2.5, 2, 2.5, b.color, 'solid', { studs, emissive, metalness, roughness });
      } else if (b.type === 'platform') {
        addBox(b.id, b.x, b.y + 0.5, b.z, 5.5, 1, 5.5, b.color, 'solid', { studs, emissive, metalness, roughness });
      } else if (b.type === 'pillar') {
        addBox(b.id, b.x, b.y + 2.5, b.z, 1.8, 5, 1.8, b.color, 'solid', { studs, emissive, metalness, roughness });
      } else if (b.type === 'hazard') {
        addBox(b.id, b.x, b.y + 0.3, b.z, 3.5, 0.6, 3.5, '#EF4444', 'hazard', { emissive: true });
      } else if (b.type === 'bounce') {
        addBox(b.id, b.x, b.y + 0.25, b.z, 3.4, 0.5, 3.4, '#00B06F', 'bounce', { emissive: true });
      } else if (b.type === 'checkpoint') {
        addCheckpointFlag(b.id, b.x, b.y, b.z, 1);
      } else if (b.type === 'coin') {
        addCoin(b.id, b.x, b.y + 1.4, b.z);
      } else if (b.type === 'tree') {
        addTree(b.x, b.y, b.z, 1);
      } else if (b.type === 'spawn') {
        addBox(b.id, b.x, b.y + 0.15, b.z, 4, 0.3, 4, '#0074E0', 'solid', { studs: false });
      }
    });
  }

  return {
    group,
    colliders,
    collectibles,
    tycoonPads,
    spawnPoint,
    skyColor,
    fogColor,
    fogNear,
    fogFar,
    voidY,
    update: (dt, elapsed, playerPos, onHazardHit, onStatsTick) => {
      // Spin collectibles smoothly
      for (const c of collectibles) {
        if (!c.collected) {
          c.mesh.rotation.y = elapsed * 2.4;
          c.mesh.position.y = c.position.y + Math.sin(elapsed * 3 + c.position.x) * 0.2;
        }
      }
      for (const fn of updaters) {
        fn(dt, elapsed, playerPos, onHazardHit, onStatsTick);
      }
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
