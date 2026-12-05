import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { AvatarConfig } from '../types/roblox';
import {
  applyStudioEnvironment,
  createStudioRenderer,
  detectSoftwareWebGL,
} from '../engine/threeUtils';
import { AvatarRig, buildRobloxAvatar } from '../engine/avatarBuilder';

interface AvatarViewport3DProps {
  avatar: AvatarConfig;
}

export const AvatarViewport3D: React.FC<AvatarViewport3DProps> = ({ avatar }) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const rigRef = useRef<AvatarRig | null>(null);
  const requestRenderRef = useRef<() => void>(() => {});

  // Initialize studio scene & OrbitControls once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const renderer = createStudioRenderer(container, isSoftwareGl);
    rendererRef.current = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x16181e);
    scene.fog = new THREE.Fog(0x16181e, 14, 34);
    sceneRef.current = scene;

    const envTex = applyStudioEnvironment(renderer, scene);

    // 3-Point Studio Lighting Rig
    const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x1e293b, 0.75);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.55);
    keyLight.position.set(5, 9, 6);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 25;
    keyLight.shadow.camera.left = -4;
    keyLight.shadow.camera.right = 4;
    keyLight.shadow.camera.top = 5;
    keyLight.shadow.camera.bottom = -2;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x60a5fa, 0.75);
    rimLight.position.set(-5, 6, -6);
    scene.add(rimLight);

    // Composite Studio Pedestal Turntable
    const pedGroup = new THREE.Group();
    const pedBaseGeo = new THREE.CylinderGeometry(2.1, 2.35, 0.34, 32);
    const pedRingGeo = new THREE.CylinderGeometry(1.9, 1.9, 0.08, 32);
    const pedMat = new THREE.MeshStandardMaterial({ color: 0x23252b, roughness: 0.42, metalness: 0.35 });
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0x0074e0,
      emissive: 0x00498f,
      emissiveIntensity: 0.45,
      roughness: 0.2,
      metalness: 0.7,
    });
    const pedBase = new THREE.Mesh(pedBaseGeo, pedMat);
    pedBase.position.y = -0.17;
    pedBase.receiveShadow = true;
    const pedRing = new THREE.Mesh(pedRingGeo, ringMat);
    pedRing.position.y = 0.01;
    pedRing.receiveShadow = true;
    pedGroup.add(pedBase, pedRing);
    scene.add(pedGroup);

    const camera = new THREE.PerspectiveCamera(
      42,
      (container.clientWidth || 500) / (container.clientHeight || 500),
      0.1,
      100
    );
    camera.position.set(3.2, 3.1, 6.2);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 2.0, 0);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minDistance = 3.5;
    controls.maxDistance = 10.5;
    controls.minPolarAngle = 0.35;
    controls.maxPolarAngle = Math.PI * 0.52;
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

    // Build initial avatar
    const rig = buildRobloxAvatar(avatar, renderer);
    rig.root.position.y = 0.04;
    scene.add(rig.root);
    rigRef.current = rig;

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
    requestRender();

    const onResize = () => {
      const w = container.clientWidth || 500;
      const h = container.clientHeight || 500;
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
      controls.removeEventListener('change', requestRender);
      controls.dispose();
      window.removeEventListener('resize', onResize);

      rigRef.current?.dispose();
      pedBaseGeo.dispose();
      pedRingGeo.dispose();
      pedMat.dispose();
      ringMat.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Hot-swap avatar rig when customization changes
  useEffect(() => {
    const scene = sceneRef.current;
    const renderer = rendererRef.current;
    if (!scene || !renderer) return;

    if (rigRef.current) {
      scene.remove(rigRef.current.root);
      rigRef.current.dispose();
    }
    const nextRig = buildRobloxAvatar(avatar, renderer);
    nextRig.root.position.y = 0.04;
    scene.add(nextRig.root);
    rigRef.current = nextRig;
    requestRenderRef.current();
  }, [avatar]);

  return (
    <div
      ref={mountRef}
      className="w-full h-full cursor-grab active:cursor-grabbing"
      aria-label="3D Avatar Preview Viewport"
    />
  );
};
