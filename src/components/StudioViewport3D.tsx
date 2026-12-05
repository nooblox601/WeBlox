import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { StudioBlock, StudioBlockType, StudioMaterialFinish } from '../types/roblox';
import {
  applyStudioEnvironment,
  createStudTexture,
  createStudioRenderer,
  detectSoftwareWebGL,
} from '../engine/threeUtils';
import { sfx } from '../audio/sfx';

interface StudioViewport3DProps {
  blocks: StudioBlock[];
  selectedType: StudioBlockType;
  selectedColor: string;
  selectedMaterial: StudioMaterialFinish;
  toolMode: 'place' | 'delete';
  onAddBlock: (block: StudioBlock) => void;
  onRemoveBlock: (id: string) => void;
}

export const StudioViewport3D: React.FC<StudioViewport3DProps> = ({
  blocks,
  selectedType,
  selectedColor,
  selectedMaterial,
  toolMode,
  onAddBlock,
  onRemoveBlock,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const blocksGroupRef = useRef<THREE.Group | null>(null);
  const requestRenderRef = useRef<() => void>(() => {});
  const blockMeshesRef = useRef<THREE.Object3D[]>([]);

  const propsRef = useRef({
    selectedType,
    selectedColor,
    selectedMaterial,
    toolMode,
    onAddBlock,
    onRemoveBlock,
  });
  propsRef.current = {
    selectedType,
    selectedColor,
    selectedMaterial,
    toolMode,
    onAddBlock,
    onRemoveBlock,
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const renderer = createStudioRenderer(container, isSoftwareGl);
    rendererRef.current = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x7ec8f8);
    scene.fog = new THREE.Fog(0xa9dcff, 50, 175);
    sceneRef.current = scene;

    const envTex = applyStudioEnvironment(renderer, scene);

    const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x334155, 0.72);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfffbeb, 1.45);
    sun.position.set(30, 50, 28);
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

    // Baseplate with stud texture + subtle grid helper
    const baseTex = createStudTexture('#4B5563', renderer, 48, 48);
    const baseGeo = new THREE.BoxGeometry(96, 1, 96);
    const baseMat = new THREE.MeshStandardMaterial({
      map: baseTex,
      roughness: 0.6,
      metalness: 0.08,
    });
    const baseplate = new THREE.Mesh(baseGeo, baseMat);
    baseplate.position.set(0, -0.5, 0);
    baseplate.receiveShadow = true;
    baseplate.userData.isBaseplate = true;
    scene.add(baseplate);

    const grid = new THREE.GridHelper(96, 48, 0x94a3b8, 0x334155);
    grid.position.y = 0.02;
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.35;
    scene.add(grid);

    const blocksGroup = new THREE.Group();
    scene.add(blocksGroup);
    blocksGroupRef.current = blocksGroup;

    // Ghost Snap Preview Cursor
    const ghostGeo = new THREE.BoxGeometry(2.5, 2, 2.5);
    const ghostMat = new THREE.MeshBasicMaterial({
      color: 0x00a2ff,
      wireframe: true,
      transparent: true,
      opacity: 0.7,
    });
    const ghostCursor = new THREE.Mesh(ghostGeo, ghostMat);
    ghostCursor.visible = false;
    scene.add(ghostCursor);

    const camera = new THREE.PerspectiveCamera(
      55,
      (container.clientWidth || 800) / (container.clientHeight || 600),
      0.2,
      300
    );
    camera.position.set(22, 20, 28);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 1, 0);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.maxPolarAngle = Math.PI * 0.48;
    controls.minDistance = 8;
    controls.maxDistance = 85;
    controls.update();

    let disposed = false;
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;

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

    const requestRender = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;
        const needsMore = controls.update();
        renderer.render(scene, camera);
        const done = () => {
          renderBusy = false;
          if (renderDirty || needsMore) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };
    requestRenderRef.current = requestRender;
    controls.addEventListener('change', requestRender);

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downPos = { x: 0, y: 0 };
    let lastMoveCheck = 0;

    const updatePointer = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const onPointerDown = (e: PointerEvent) => {
      downPos = { x: e.clientX, y: e.clientY };
    };

    const onPointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastMoveCheck < 32) return;
      lastMoveCheck = now;

      if (propsRef.current.toolMode === 'delete') {
        if (ghostCursor.visible) {
          ghostCursor.visible = false;
          requestRender();
        }
        return;
      }

      updatePointer(e);
      raycaster.setFromCamera(pointer, camera);
      const targets = [baseplate, ...blockMeshesRef.current];
      const hits = raycaster.intersectObjects(targets, true);
      if (hits.length > 0) {
        const hit = hits[0];
        const normal = hit.face?.normal ?? new THREE.Vector3(0, 1, 0);
        const worldNormal = normal.clone().transformDirection(hit.object.matrixWorld);
        const pt = hit.point.clone().addScaledVector(worldNormal, 0.5);
        const gx = Math.round(pt.x / 2) * 2;
        const gz = Math.round(pt.z / 2) * 2;
        const gy = Math.max(0, Math.floor(Math.max(0, pt.y) / 2) * 2);
        ghostCursor.position.set(gx, gy + 1, gz);
        ghostCursor.visible = true;
        requestRender();
      } else if (ghostCursor.visible) {
        ghostCursor.visible = false;
        requestRender();
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
      if (dist > 6 || e.button !== 0) return;

      updatePointer(e);
      raycaster.setFromCamera(pointer, camera);

      const {
        toolMode: mode,
        selectedType: type,
        selectedColor: color,
        selectedMaterial: mat,
        onAddBlock: addFn,
        onRemoveBlock: removeFn,
      } = propsRef.current;

      if (mode === 'delete') {
        const hits = raycaster.intersectObjects(blockMeshesRef.current, true);
        if (hits.length > 0) {
          let obj: THREE.Object3D | null = hits[0].object;
          while (obj && !obj.userData.blockId) {
            obj = obj.parent;
          }
          if (obj?.userData.blockId) {
            sfx.playClick();
            removeFn(obj.userData.blockId);
          }
        }
        return;
      }

      const targets = [baseplate, ...blockMeshesRef.current];
      const hits = raycaster.intersectObjects(targets, true);
      if (hits.length > 0) {
        const hit = hits[0];
        const normal = hit.face?.normal ?? new THREE.Vector3(0, 1, 0);
        const worldNormal = normal.clone().transformDirection(hit.object.matrixWorld);
        const pt = hit.point.clone().addScaledVector(worldNormal, 0.5);
        const gx = Math.round(pt.x / 2) * 2;
        const gz = Math.round(pt.z / 2) * 2;
        const gy = Math.max(0, Math.floor(Math.max(0, pt.y) / 2) * 2);

        sfx.playClick();
        addFn({
          id: `blk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          type,
          x: gx,
          y: gy,
          z: gz,
          color,
          material: mat,
          rotationY: 0,
        });
      }
    };

    const canvas = renderer.domElement;
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
    requestRender();

    const onResize = () => {
      const w = container.clientWidth || 800;
      const h = container.clientHeight || 600;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    };
    window.addEventListener('resize', onResize);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      controls.removeEventListener('change', requestRender);
      controls.dispose();
      window.removeEventListener('resize', onResize);

      baseTex.dispose();
      baseGeo.dispose();
      baseMat.dispose();
      ghostGeo.dispose();
      ghostMat.dispose();
      envTex.dispose();
      renderer.dispose();
      if (canvas.parentElement === container) {
        container.removeChild(canvas);
      }
    };
  }, []);

  // Re-sync StudioBlock meshes whenever blocks list changes
  useEffect(() => {
    const group = blocksGroupRef.current;
    const renderer = rendererRef.current;
    if (!group || !renderer) return;

    // Clear old meshes & dispose resources
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mm) => mm.dispose());
          else m.material.dispose();
        }
      });
    }
    blockMeshesRef.current = [];

    for (const b of blocks) {
      const makeMat = (hex: string, finish: StudioMaterialFinish) => {
        if (finish === 'studs') {
          const tex = createStudTexture(hex, renderer, 1, 1);
          return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, metalness: 0.08 });
        }
        return new THREE.MeshStandardMaterial({
          color: new THREE.Color(hex),
          roughness: finish === 'metal' ? 0.22 : finish === 'neon' ? 0.25 : 0.48,
          metalness: finish === 'metal' ? 0.85 : 0.1,
          emissive: finish === 'neon' ? new THREE.Color(hex) : new THREE.Color(0x000000),
          emissiveIntensity: finish === 'neon' ? 0.55 : 0,
        });
      };

      let node: THREE.Object3D;

      if (b.type === 'tree') {
        const tree = new THREE.Group();
        tree.position.set(b.x, b.y, b.z);
        const trunk = new THREE.Mesh(
          new THREE.BoxGeometry(0.9, 2.8, 0.9),
          new THREE.MeshStandardMaterial({ color: 0x7c4a2d, roughness: 0.85 })
        );
        trunk.position.y = 1.4;
        trunk.castShadow = true;
        const crown = new THREE.Mesh(
          new THREE.BoxGeometry(3.2, 2.4, 3.2),
          new THREE.MeshStandardMaterial({ color: 0x2f8540, roughness: 0.65 })
        );
        crown.position.y = 3.6;
        crown.castShadow = true;
        tree.add(trunk, crown);
        node = tree;
      } else if (b.type === 'coin') {
        const coin = new THREE.Mesh(
          new THREE.CylinderGeometry(0.65, 0.65, 0.2, 20),
          new THREE.MeshStandardMaterial({ color: 0xf2b705, roughness: 0.2, metalness: 0.88 })
        );
        coin.rotation.x = Math.PI / 2;
        coin.position.set(b.x, b.y + 1.4, b.z);
        coin.castShadow = true;
        node = coin;
      } else if (b.type === 'checkpoint') {
        const cp = new THREE.Group();
        cp.position.set(b.x, b.y, b.z);
        const pad = new THREE.Mesh(
          new THREE.BoxGeometry(3.6, 0.3, 3.6),
          new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.45 })
        );
        pad.position.y = 0.15;
        const pole = new THREE.Mesh(
          new THREE.CylinderGeometry(0.1, 0.1, 3.2, 10),
          new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.7, roughness: 0.25 })
        );
        pole.position.set(1.3, 1.7, -1.3);
        const flag = new THREE.Mesh(
          new THREE.BoxGeometry(1.1, 0.7, 0.12),
          new THREE.MeshStandardMaterial({ color: 0x00b06f, emissive: 0x059669, emissiveIntensity: 0.4 })
        );
        flag.position.set(1.85, 2.8, -1.3);
        cp.add(pad, pole, flag);
        node = cp;
      } else {
        const dims: Record<string, [number, number, number]> = {
          brick: [2.5, 2, 2.5],
          platform: [5.5, 1, 5.5],
          pillar: [1.8, 5, 1.8],
          hazard: [3.5, 0.6, 3.5],
          bounce: [3.4, 0.5, 3.4],
          spawn: [4, 0.3, 4],
        };
        const [w, h, d] = dims[b.type] ?? [2.5, 2, 2.5];
        const col =
          b.type === 'hazard'
            ? '#EF4444'
            : b.type === 'bounce'
            ? '#00B06F'
            : b.type === 'spawn'
            ? '#0074E0'
            : b.color;
        const fin: StudioMaterialFinish =
          b.type === 'hazard' || b.type === 'bounce' ? 'neon' : b.material;
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), makeMat(col, fin));
        mesh.position.set(b.x, b.y + h / 2, b.z);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        node = mesh;
      }

      node.userData.blockId = b.id;
      group.add(node);
      blockMeshesRef.current.push(node);
    }

    requestRenderRef.current();
  }, [blocks]);

  return (
    <div
      ref={mountRef}
      className="w-full h-full cursor-crosshair"
      aria-label="3D Studio World Editor Viewport"
    />
  );
};
