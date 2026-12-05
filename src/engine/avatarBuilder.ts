import * as THREE from 'three';
import { AvatarConfig } from '../types/roblox';
import { createFaceTexture, createShirtTexture } from './threeUtils';

export interface AvatarRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  head: THREE.Group;
  torso: THREE.Mesh;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  dispose: () => void;
}

export function buildRobloxAvatar(
  config: AvatarConfig,
  renderer: THREE.WebGLRenderer
): AvatarRig {
  const disposables: { dispose: () => void }[] = [];
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const skinMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(config.skinColor),
    roughness: 0.45,
    metalness: 0.05,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(config.pantsColor),
    roughness: 0.68,
    metalness: 0.05,
  });
  const shoeMat = new THREE.MeshStandardMaterial({
    color: 0x1e2028,
    roughness: 0.8,
    metalness: 0.1,
  });
  disposables.push(skinMat, pantsMat, shoeMat);

  const shirtTex = createShirtTexture(config.shirtStyle, config.torsoColor, renderer);
  const torsoPlainMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(config.shirtStyle === 'tuxedo' ? '#181A20' : config.shirtStyle === 'cyber' ? '#0F172A' : config.shirtStyle === 'astro' ? '#E2E8F0' : config.shirtStyle === 'builder' ? '#EA580C' : config.torsoColor),
    roughness: 0.62,
    metalness: 0.08,
  });
  const torsoFrontMat = new THREE.MeshStandardMaterial({
    map: shirtTex,
    roughness: 0.58,
    metalness: 0.08,
  });
  disposables.push(shirtTex, torsoPlainMat, torsoFrontMat);

  // R6-proportioned dimensions grounded at y = 0 (legs = 1.4 tall, torso = 1.4 tall, head = 0.85 tall -> total ~3.75 units)
  const legGeo = new THREE.BoxGeometry(0.64, 1.25, 0.68);
  const shoeGeo = new THREE.BoxGeometry(0.66, 0.18, 0.76);
  const armGeo = new THREE.BoxGeometry(0.56, 1.32, 0.64);
  const handGeo = new THREE.BoxGeometry(0.52, 0.22, 0.58);
  const torsoGeo = new THREE.BoxGeometry(1.36, 1.38, 0.72);
  // Beveled-look classic Roblox cylindrical head with rounded top cap
  const headGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.74, 24);
  const headCapGeo = new THREE.SphereGeometry(0.46, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.5);
  const facePlateGeo = new THREE.PlaneGeometry(0.62, 0.58);
  disposables.push(legGeo, shoeGeo, armGeo, handGeo, torsoGeo, headGeo, headCapGeo, facePlateGeo);

  // Left Leg (pivoted at hip y = 1.43)
  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.35, 1.43, 0);
  const lLegMesh = new THREE.Mesh(legGeo, pantsMat);
  lLegMesh.position.y = -0.625;
  lLegMesh.castShadow = true;
  lLegMesh.receiveShadow = true;
  const lShoe = new THREE.Mesh(shoeGeo, shoeMat);
  lShoe.position.set(0, -1.34, 0.03);
  lShoe.castShadow = true;
  leftLeg.add(lLegMesh, lShoe);
  bodyGroup.add(leftLeg);

  // Right Leg
  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.35, 1.43, 0);
  const rLegMesh = new THREE.Mesh(legGeo, pantsMat);
  rLegMesh.position.y = -0.625;
  rLegMesh.castShadow = true;
  rLegMesh.receiveShadow = true;
  const rShoe = new THREE.Mesh(shoeGeo, shoeMat);
  rShoe.position.set(0, -1.34, 0.03);
  rShoe.castShadow = true;
  rightLeg.add(rLegMesh, rShoe);
  bodyGroup.add(rightLeg);

  // Torso (center at y = 2.12, bottom at 1.43, top at 2.81)
  const torso = new THREE.Mesh(torsoGeo, [
    torsoPlainMat, // +x
    torsoPlainMat, // -x
    torsoPlainMat, // +y
    torsoPlainMat, // -y
    torsoFrontMat, // +z front
    torsoPlainMat, // -z back
  ]);
  torso.position.set(0, 2.12, 0);
  torso.castShadow = true;
  torso.receiveShadow = true;
  bodyGroup.add(torso);

  // Left Arm (pivoted at shoulder y = 2.72)
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.98, 2.72, 0);
  const lArmMesh = new THREE.Mesh(armGeo, config.shirtStyle === 'tuxedo' || config.shirtStyle === 'cyber' || config.shirtStyle === 'astro' || config.shirtStyle === 'hoodie' ? torsoPlainMat : skinMat);
  lArmMesh.position.y = -0.58;
  lArmMesh.castShadow = true;
  const lHand = new THREE.Mesh(handGeo, skinMat);
  lHand.position.y = -1.32;
  lHand.castShadow = true;
  leftArm.add(lArmMesh, lHand);
  bodyGroup.add(leftArm);

  // Right Arm
  const rightArm = new THREE.Group();
  rightArm.position.set(0.98, 2.72, 0);
  const rArmMesh = new THREE.Mesh(armGeo, config.shirtStyle === 'tuxedo' || config.shirtStyle === 'cyber' || config.shirtStyle === 'astro' || config.shirtStyle === 'hoodie' ? torsoPlainMat : skinMat);
  rArmMesh.position.y = -0.58;
  rArmMesh.castShadow = true;
  const rHand = new THREE.Mesh(handGeo, skinMat);
  rHand.position.y = -1.32;
  rHand.castShadow = true;
  rightArm.add(rArmMesh, rHand);
  bodyGroup.add(rightArm);

  // Head Group (pivoted at neck y = 2.82)
  const head = new THREE.Group();
  head.position.set(0, 2.82, 0);

  const headCyl = new THREE.Mesh(headGeo, skinMat);
  headCyl.position.y = 0.42;
  headCyl.castShadow = true;
  const headTop = new THREE.Mesh(headCapGeo, skinMat);
  headTop.position.y = 0.78;
  headTop.scale.y = 0.32;
  headTop.castShadow = true;
  const headBot = new THREE.Mesh(headCapGeo, skinMat);
  headBot.position.y = 0.06;
  headBot.rotation.x = Math.PI;
  headBot.scale.y = 0.22;

  const faceTex = createFaceTexture(config.faceStyle, config.skinColor, renderer);
  const faceMat = new THREE.MeshStandardMaterial({
    map: faceTex,
    roughness: 0.42,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  disposables.push(faceTex, faceMat);

  const facePlane = new THREE.Mesh(facePlateGeo, faceMat);
  facePlane.position.set(0, 0.44, 0.462);
  head.add(headCyl, headTop, headBot, facePlane);

  // Composite 3D Hats (3-6 parts with varied roughness/metalness)
  if (config.hatId === 'cap') {
    const capRedMat = new THREE.MeshStandardMaterial({ color: 0xd93829, roughness: 0.55, metalness: 0.05 });
    const capWhiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0.05 });
    const domeGeo = new THREE.SphereGeometry(0.49, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.52);
    const brimGeo = new THREE.BoxGeometry(0.76, 0.07, 0.52);
    const badgeGeo = new THREE.BoxGeometry(0.22, 0.14, 0.06);
    disposables.push(capRedMat, capWhiteMat, domeGeo, brimGeo, badgeGeo);

    const dome = new THREE.Mesh(domeGeo, capRedMat);
    dome.position.y = 0.72;
    dome.castShadow = true;
    const brim = new THREE.Mesh(brimGeo, capRedMat);
    brim.position.set(0, 0.73, 0.44);
    brim.rotation.x = 0.1;
    brim.castShadow = true;
    const badge = new THREE.Mesh(badgeGeo, capWhiteMat);
    badge.position.set(0, 0.88, 0.47);
    head.add(dome, brim, badge);
  } else if (config.hatId === 'tophat') {
    const noirMat = new THREE.MeshStandardMaterial({ color: 0x1a1d24, roughness: 0.35, metalness: 0.15 });
    const ribbonMat = new THREE.MeshStandardMaterial({ color: 0xd93829, roughness: 0.45, metalness: 0.1 });
    const brimGeo = new THREE.CylinderGeometry(0.74, 0.74, 0.07, 24);
    const bandGeo = new THREE.CylinderGeometry(0.48, 0.48, 0.14, 24);
    const crownGeo = new THREE.CylinderGeometry(0.51, 0.46, 0.68, 24);
    disposables.push(noirMat, ribbonMat, brimGeo, bandGeo, crownGeo);

    const brim = new THREE.Mesh(brimGeo, noirMat);
    brim.position.y = 0.84;
    brim.castShadow = true;
    const band = new THREE.Mesh(bandGeo, ribbonMat);
    band.position.y = 0.94;
    const crown = new THREE.Mesh(crownGeo, noirMat);
    crown.position.y = 1.24;
    crown.castShadow = true;
    head.add(brim, band, crown);
  } else if (config.hatId === 'crown') {
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xf2b705, roughness: 0.18, metalness: 0.9 });
    const gemMat = new THREE.MeshStandardMaterial({ color: 0x00b06f, roughness: 0.12, metalness: 0.2, emissive: 0x003d24 });
    const ringGeo = new THREE.CylinderGeometry(0.49, 0.47, 0.2, 16);
    const spikeGeo = new THREE.ConeGeometry(0.11, 0.3, 4);
    const gemGeo = new THREE.OctahedronGeometry(0.08, 0);
    disposables.push(goldMat, gemMat, ringGeo, spikeGeo, gemGeo);

    const ring = new THREE.Mesh(ringGeo, goldMat);
    ring.position.y = 0.88;
    ring.castShadow = true;
    head.add(ring);

    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const spike = new THREE.Mesh(spikeGeo, goldMat);
      spike.position.set(Math.cos(ang) * 0.42, 1.08, Math.sin(ang) * 0.42);
      spike.rotation.y = -ang;
      spike.castShadow = true;
      head.add(spike);
    }
    const frontGem = new THREE.Mesh(gemGeo, gemMat);
    frontGem.position.set(0, 0.9, 0.49);
    head.add(frontGem);
  } else if (config.hatId === 'helmet') {
    const orangeMat = new THREE.MeshStandardMaterial({ color: 0xec6a2c, roughness: 0.32, metalness: 0.15 });
    const ridgeMat = new THREE.MeshStandardMaterial({ color: 0xf5cd30, roughness: 0.35, metalness: 0.3 });
    const shellGeo = new THREE.SphereGeometry(0.51, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.52);
    const brimGeo = new THREE.CylinderGeometry(0.56, 0.56, 0.06, 20);
    const ridgeGeo = new THREE.BoxGeometry(0.14, 0.18, 0.88);
    disposables.push(orangeMat, ridgeMat, shellGeo, brimGeo, ridgeGeo);

    const shell = new THREE.Mesh(shellGeo, orangeMat);
    shell.position.y = 0.74;
    shell.castShadow = true;
    const brim = new THREE.Mesh(brimGeo, orangeMat);
    brim.position.set(0, 0.74, 0.06);
    const ridge = new THREE.Mesh(ridgeGeo, ridgeMat);
    ridge.position.y = 1.18;
    head.add(shell, brim, ridge);
  } else if (config.hatId === 'visor') {
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3, metalness: 0.7 });
    const lensMat = new THREE.MeshStandardMaterial({
      color: 0x06b6d4,
      emissive: 0x0891b2,
      emissiveIntensity: 0.55,
      roughness: 0.15,
      metalness: 0.4,
      transparent: true,
      opacity: 0.85,
    });
    const bandGeo = new THREE.CylinderGeometry(0.5, 0.5, 0.18, 24);
    const lensGeo = new THREE.BoxGeometry(0.84, 0.24, 0.34);
    disposables.push(frameMat, lensMat, bandGeo, lensGeo);

    const band = new THREE.Mesh(bandGeo, frameMat);
    band.position.y = 0.52;
    const lens = new THREE.Mesh(lensGeo, lensMat);
    lens.position.set(0, 0.5, 0.36);
    head.add(band, lens);
  }

  bodyGroup.add(head);

  // Composite 3D Back Accessories (attached to bodyGroup behind torso)
  if (config.backId === 'jetpack') {
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.28, metalness: 0.85 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6, metalness: 0.3 });
    const glowMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.8,
      roughness: 0.2,
    });
    const tankGeo = new THREE.CylinderGeometry(0.22, 0.22, 1.05, 16);
    const plateGeo = new THREE.BoxGeometry(0.92, 0.72, 0.18);
    const nozzleGeo = new THREE.CylinderGeometry(0.14, 0.2, 0.24, 14);
    const coreGeo = new THREE.CylinderGeometry(0.12, 0.08, 0.12, 12);
    disposables.push(metalMat, darkMat, glowMat, tankGeo, plateGeo, nozzleGeo, coreGeo);

    const jp = new THREE.Group();
    jp.position.set(0, 2.15, -0.46);
    const plate = new THREE.Mesh(plateGeo, darkMat);
    plate.castShadow = true;
    jp.add(plate);

    [-0.27, 0.27].forEach((tx) => {
      const tank = new THREE.Mesh(tankGeo, metalMat);
      tank.position.set(tx, 0.05, -0.14);
      tank.castShadow = true;
      const nozzle = new THREE.Mesh(nozzleGeo, darkMat);
      nozzle.position.set(tx, -0.56, -0.14);
      const core = new THREE.Mesh(coreGeo, glowMat);
      core.position.set(tx, -0.68, -0.14);
      jp.add(tank, nozzle, core);
    });
    bodyGroup.add(jp);
  } else if (config.backId === 'cape') {
    const capeMat = new THREE.MeshStandardMaterial({
      color: 0xb91c1c,
      roughness: 0.78,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });
    const claspMat = new THREE.MeshStandardMaterial({ color: 0xf2b705, roughness: 0.2, metalness: 0.9 });
    const capeGeo = new THREE.BoxGeometry(1.18, 1.85, 0.08);
    const claspGeo = new THREE.BoxGeometry(0.2, 0.14, 0.14);
    disposables.push(capeMat, claspMat, capeGeo, claspGeo);

    const cape = new THREE.Mesh(capeGeo, capeMat);
    cape.position.set(0, 1.86, -0.44);
    cape.rotation.x = 0.14;
    cape.castShadow = true;
    const claspL = new THREE.Mesh(claspGeo, claspMat);
    claspL.position.set(-0.46, 2.74, -0.36);
    const claspR = new THREE.Mesh(claspGeo, claspMat);
    claspR.position.set(0.46, 2.74, -0.36);
    bodyGroup.add(cape, claspL, claspR);
  } else if (config.backId === 'swords') {
    const bladeMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.2, metalness: 0.9 });
    const hiltMat = new THREE.MeshStandardMaterial({ color: 0x0074e0, roughness: 0.45, metalness: 0.3 });
    const bladeGeo = new THREE.BoxGeometry(0.11, 1.9, 0.05);
    const guardGeo = new THREE.BoxGeometry(0.28, 0.07, 0.1);
    const gripGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.34, 8);
    disposables.push(bladeMat, hiltMat, bladeGeo, guardGeo, gripGeo);

    [-0.58, 0.58].forEach((rot) => {
      const sword = new THREE.Group();
      sword.position.set(0, 2.25, -0.44);
      sword.rotation.z = rot;
      const blade = new THREE.Mesh(bladeGeo, bladeMat);
      blade.castShadow = true;
      const guard = new THREE.Mesh(guardGeo, hiltMat);
      guard.position.y = 0.72;
      const grip = new THREE.Mesh(gripGeo, hiltMat);
      grip.position.y = 0.92;
      sword.add(blade, guard, grip);
      bodyGroup.add(sword);
    });
  }

  return {
    root,
    bodyGroup,
    head,
    torso,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

export function animateAvatarRig(
  rig: AvatarRig,
  speedRatio: number,
  grounded: boolean,
  elapsed: number,
  dt: number,
  celebrating = false
) {
  const damp = 1 - Math.exp(-14 * dt);

  if (celebrating) {
    rig.leftArm.rotation.x = THREE.MathUtils.lerp(rig.leftArm.rotation.x, -2.7, damp);
    rig.rightArm.rotation.x = THREE.MathUtils.lerp(rig.rightArm.rotation.x, -2.7, damp);
    rig.leftLeg.rotation.x = THREE.MathUtils.lerp(rig.leftLeg.rotation.x, 0, damp);
    rig.rightLeg.rotation.x = THREE.MathUtils.lerp(rig.rightLeg.rotation.x, 0, damp);
    rig.bodyGroup.position.y = Math.abs(Math.sin(elapsed * 7)) * 0.25;
    return;
  }

  if (!grounded) {
    // Classic Roblox jump pose: arms raised slightly forward/up
    rig.leftArm.rotation.x = THREE.MathUtils.lerp(rig.leftArm.rotation.x, -2.1, damp);
    rig.rightArm.rotation.x = THREE.MathUtils.lerp(rig.rightArm.rotation.x, -2.1, damp);
    rig.leftLeg.rotation.x = THREE.MathUtils.lerp(rig.leftLeg.rotation.x, 0.35, damp);
    rig.rightLeg.rotation.x = THREE.MathUtils.lerp(rig.rightLeg.rotation.x, -0.25, damp);
    rig.bodyGroup.position.y = THREE.MathUtils.lerp(rig.bodyGroup.position.y, 0, damp);
    return;
  }

  if (speedRatio > 0.08) {
    const stride = elapsed * (8 + speedRatio * 4);
    const amp = 0.72 * Math.min(speedRatio, 1.2);
    rig.leftLeg.rotation.x = Math.sin(stride) * amp;
    rig.rightLeg.rotation.x = -Math.sin(stride) * amp;
    rig.leftArm.rotation.x = -Math.sin(stride) * amp * 0.85;
    rig.rightArm.rotation.x = Math.sin(stride) * amp * 0.85;
    rig.bodyGroup.position.y = Math.abs(Math.sin(stride)) * 0.08;
    rig.head.rotation.y = THREE.MathUtils.lerp(rig.head.rotation.y, 0, damp);
  } else {
    rig.leftLeg.rotation.x = THREE.MathUtils.lerp(rig.leftLeg.rotation.x, 0, damp);
    rig.rightLeg.rotation.x = THREE.MathUtils.lerp(rig.rightLeg.rotation.x, 0, damp);
    rig.leftArm.rotation.x = THREE.MathUtils.lerp(rig.leftArm.rotation.x, Math.sin(elapsed * 2) * 0.04, damp);
    rig.rightArm.rotation.x = THREE.MathUtils.lerp(rig.rightArm.rotation.x, -Math.sin(elapsed * 2) * 0.04, damp);
    rig.bodyGroup.position.y = THREE.MathUtils.lerp(rig.bodyGroup.position.y, Math.sin(elapsed * 2) * 0.02, damp);
  }
}
