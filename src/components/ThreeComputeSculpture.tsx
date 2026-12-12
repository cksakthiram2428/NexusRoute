import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Eye, Layers, RotateCcw, ChevronUp, ChevronDown } from 'lucide-react';

type CameraPreset = 'isometric' | 'waveguide' | 'overhead';

interface ThreeComputeSculptureProps {
  isDark?: boolean;
  fullBleed?: boolean;
  className?: string;
}

/**
 * Procedural CanvasTexture generator for architectural concrete bump/roughness maps
 * and brushed anodized titanium streaks.
 */
function createConcreteTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#c8c3ba';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const shade = 140 + Math.floor(Math.random() * 75);
    const sz = Math.random() < 0.14 ? 2.4 : 1.1;
    ctx.fillStyle = `rgba(${shade}, ${shade - 4}, ${shade - 9}, 0.32)`;
    ctx.fillRect(x, y, sz, sz);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

function createBrushedMetalTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y++) {
    const v = 105 + Math.floor(Math.random() * 55);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(0, y, 256, 1);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export const ThreeComputeSculpture: React.FC<ThreeComputeSculptureProps> = ({
  isDark = false,
  fullBleed = false,
  className = '',
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const [preset, setPreset] = useState<CameraPreset>('isometric');
  const [exploded, setExploded] = useState(false);
  const [dockOpen, setDockOpen] = useState(true);
  const [contextLost, setContextLost] = useState(false);

  const presetRef = useRef<CameraPreset>('isometric');
  const explodedRef = useRef<boolean>(false);
  const resetFlagRef = useRef<boolean>(false);

  presetRef.current = preset;
  explodedRef.current = exploded;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      setContextLost(true);
      return;
    }

    // Detect software GL / headless fallback to calibrate DPR & shadows cleanly
    const gl = renderer.getContext();
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = debugInfo
      ? String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || '')
      : '';
    const isSoftwareGl = /SwiftShader|llvmpipe|Software Rasterizer/i.test(rendererStr);

    let currentDpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(currentDpr);
    renderer.setSize(container.clientWidth || 640, container.clientHeight || 520);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = isDark ? 1.06 : 1.08;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const canvas = renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    container.innerHTML = '';
    container.appendChild(canvas);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => {
      setContextLost(false);
    };
    canvas.addEventListener('webglcontextlost', onContextLost);
    canvas.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    const bgHex = isDark ? 0x111316 : 0xdfdad1;
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.Fog(bgHex, 9, 22);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();

    const camera = new THREE.PerspectiveCamera(
      38,
      (container.clientWidth || 640) / Math.max(1, container.clientHeight || 520),
      0.1,
      50
    );
    camera.position.set(4.6, 3.3, 4.9);

    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.minDistance = 2.8;
    controls.maxDistance = 10.5;
    controls.maxPolarAngle = Math.PI * 0.48;

    // 3-Point Architectural Daylight Lighting (upper-left warm key + cool hemi + rim)
    const hemi = new THREE.HemisphereLight(0xd9e4f5, 0x3b352e, isDark ? 0.65 : 0.85);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff1de, isDark ? 2.1 : 2.3);
    keyLight.position.set(-4.5, 6.5, 4.2);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 18;
      keyLight.shadow.camera.left = -4;
      keyLight.shadow.camera.right = 4;
      keyLight.shadow.camera.top = 4;
      keyLight.shadow.camera.bottom = -4;
      keyLight.shadow.bias = -0.0005;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xff6b35, 1.15);
    rimLight.position.set(4.5, 2.5, -4.5);
    scene.add(rimLight);

    // Procedural Textures
    const concreteTex = createConcreteTexture();
    const brushedTex = createBrushedMetalTexture();

    // Materials
    const stoneMat = new THREE.MeshStandardMaterial({
      color: isDark ? 0x24262b : 0xd0c9bd,
      roughness: 0.88,
      metalness: 0.04,
      bumpMap: concreteTex,
      bumpScale: 0.035,
      roughnessMap: concreteTex,
    });

    const obsidianSiliconMat = new THREE.MeshStandardMaterial({
      color: 0x16181c,
      roughness: 0.34,
      metalness: 0.72,
      roughnessMap: brushedTex,
      bumpMap: brushedTex,
      bumpScale: 0.012,
    });

    const brushedTitaniumMat = new THREE.MeshStandardMaterial({
      color: 0x626770,
      roughness: 0.28,
      metalness: 0.88,
      roughnessMap: brushedTex,
    });

    const frostedGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0xf4f7fb,
      metalness: 0,
      roughness: 0.14,
      transmission: isSoftwareGl ? 0.45 : 0.82,
      thickness: 0.5,
      ior: 1.52,
      transparent: true,
      opacity: isSoftwareGl ? 0.65 : 1,
      envMapIntensity: 1.25,
    });

    const vermilionBusMat = new THREE.MeshStandardMaterial({
      color: 0xe84d1c,
      emissive: 0xe84d1c,
      emissiveIntensity: 1.55,
      roughness: 0.22,
      metalness: 0.2,
    });

    // Build Procedural CS Monolith Assembly (9 distinct non-cubic parts)
    const monolithGroup = new THREE.Group();
    scene.add(monolithGroup);

    // Part 1: Chamfered Travertine/Concrete Plinth (ExtrudeGeometry)
    const plinthShape = new THREE.Shape();
    const pw = 1.65;
    const pd = 1.65;
    const pr = 0.14;
    plinthShape.moveTo(-pw + pr, -pd);
    plinthShape.lineTo(pw - pr, -pd);
    plinthShape.quadraticCurveTo(pw, -pd, pw, -pd + pr);
    plinthShape.lineTo(pw, pd - pr);
    plinthShape.quadraticCurveTo(pw, pd, pw - pr, pd);
    plinthShape.lineTo(-pw + pr, pd);
    plinthShape.quadraticCurveTo(-pw, pd, -pw, pd - pr);
    plinthShape.lineTo(-pw, -pd + pr);
    plinthShape.quadraticCurveTo(-pw, -pd, -pw + pr, -pd);

    const plinthGeo = new THREE.ExtrudeGeometry(plinthShape, {
      depth: 0.22,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.04,
      bevelSegments: 3,
    });
    plinthGeo.rotateX(-Math.PI / 2);
    const plinthMesh = new THREE.Mesh(plinthGeo, stoneMat);
    plinthMesh.position.y = -0.34;
    plinthMesh.receiveShadow = true;
    plinthMesh.castShadow = true;
    monolithGroup.add(plinthMesh);

    // Part 2: Milled Silicon Wafer Die Plate (Beveled Extrude)
    const waferShape = new THREE.Shape();
    const ww = 1.25;
    waferShape.moveTo(-ww + 0.08, -ww);
    waferShape.lineTo(ww - 0.08, -ww);
    waferShape.lineTo(ww, -ww + 0.08);
    waferShape.lineTo(ww, ww - 0.08);
    waferShape.lineTo(ww - 0.08, ww);
    waferShape.lineTo(-ww + 0.08, ww);
    waferShape.lineTo(-ww, ww - 0.08);
    waferShape.lineTo(-ww, -ww + 0.08);
    waferShape.closePath();

    const waferGeo = new THREE.ExtrudeGeometry(waferShape, {
      depth: 0.1,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.025,
      bevelSegments: 2,
    });
    waferGeo.rotateX(-Math.PI / 2);
    const waferMesh = new THREE.Mesh(waferGeo, obsidianSiliconMat);
    waferMesh.position.y = -0.04;
    waferMesh.castShadow = true;
    waferMesh.receiveShadow = true;
    monolithGroup.add(waferMesh);

    // Part 3: Brushed Titanium Precision Logic Fin Frame (3 slotted ribs)
    const finGeo = new THREE.BoxGeometry(0.06, 0.56, 2.05);
    const finGroup = new THREE.Group();
    [-0.78, 0, 0.78].forEach((xPos) => {
      const fin = new THREE.Mesh(finGeo, brushedTitaniumMat);
      fin.position.set(xPos, 0.34, 0);
      fin.castShadow = true;
      fin.receiveShadow = true;
      finGroup.add(fin);
    });
    monolithGroup.add(finGroup);

    // Parts 4–6: Three Frosted Optical Waveguide Prisms
    const prismGeo = new THREE.BoxGeometry(0.46, 0.34, 1.55);
    const prismGroup = new THREE.Group();
    [-0.4, 0.4].forEach((xOffset, idx) => {
      const prism = new THREE.Mesh(prismGeo, frostedGlassMat);
      prism.position.set(xOffset, 0.36 + idx * 0.04, 0);
      prism.castShadow = true;
      prismGroup.add(prism);
    });
    const crossPrismGeo = new THREE.BoxGeometry(1.72, 0.24, 0.42);
    const crossPrism = new THREE.Mesh(crossPrismGeo, frostedGlassMat);
    crossPrism.position.set(0, 0.62, 0.32);
    prismGroup.add(crossPrism);
    monolithGroup.add(prismGroup);

    // Part 7: Vermilion Optical Routing Conduit (Curved TubeGeometry)
    const busCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.35, 0.16, 0.75),
      new THREE.Vector3(-0.48, 0.38, 0.24),
      new THREE.Vector3(0.42, 0.46, -0.22),
      new THREE.Vector3(1.35, 0.62, -0.78),
    ]);
    const busGeo = new THREE.TubeGeometry(busCurve, 44, 0.045, 14, false);
    const busMesh = new THREE.Mesh(busGeo, vermilionBusMat);
    monolithGroup.add(busMesh);

    // Part 8: Machined Aluminum Signal Coupler Ring (LatheGeometry)
    const lathePts = [
      new THREE.Vector2(0.16, 0),
      new THREE.Vector2(0.28, 0.02),
      new THREE.Vector2(0.32, 0.14),
      new THREE.Vector2(0.24, 0.18),
      new THREE.Vector2(0.16, 0.18),
    ];
    const couplerGeo = new THREE.LatheGeometry(lathePts, 32);
    const couplerMesh = new THREE.Mesh(couplerGeo, brushedTitaniumMat);
    couplerMesh.position.set(-0.48, 0.08, 0.24);
    couplerMesh.castShadow = true;
    monolithGroup.add(couplerMesh);

    // Part 9: Signal Packet Node orbiting/traveling along the waveguide curve
    const packetGeo = new THREE.SphereGeometry(0.085, 24, 24);
    const packetMesh = new THREE.Mesh(packetGeo, vermilionBusMat);
    monolithGroup.add(packetMesh);

    // ResizeObserver for crisp container fitting
    const ro = new ResizeObserver(() => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    // Pointer hover parallax
    let pointerX = 0;
    let pointerY = 0;
    const onPointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointerX = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2;
      pointerY = ((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 2;
    };
    canvas.addEventListener('pointermove', onPointerMove);

    let lastTime = performance.now();
    let explodeFactor = 0;
    let slowFrameCount = 0;
    let rafId = 0;

    const presetCoords: Record<CameraPreset, THREE.Vector3> = {
      isometric: new THREE.Vector3(4.6, 3.3, 4.9),
      waveguide: new THREE.Vector3(0.4, 1.35, 4.4),
      overhead: new THREE.Vector3(0.05, 6.2, 1.4),
    };

    let activePresetTrack: CameraPreset = presetRef.current;

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      const frameStart = performance.now();

      // Smooth damped explode animation
      const targetExplode = explodedRef.current ? 1 : 0;
      explodeFactor = THREE.MathUtils.damp(explodeFactor, targetExplode, 6, dt);

      waferMesh.position.y = -0.04 + explodeFactor * 0.25;
      finGroup.position.y = explodeFactor * 0.62;
      prismGroup.position.y = explodeFactor * 0.98;
      busMesh.position.y = explodeFactor * 0.72;
      couplerMesh.position.y = 0.08 + explodeFactor * 0.48;

      // Subtle architectural idle rotation + pointer parallax
      if (!prefersReducedMotion) {
        const targetRotY = pointerX * 0.14 + Math.sin(now * 0.00035) * 0.12;
        const targetRotX = pointerY * 0.06;
        monolithGroup.rotation.y = THREE.MathUtils.damp(monolithGroup.rotation.y, targetRotY, 4, dt);
        monolithGroup.rotation.x = THREE.MathUtils.damp(monolithGroup.rotation.x, targetRotX, 4, dt);

        // Travel pulse along optical bus
        const curveT = (now * 0.00032) % 1;
        const packetPos = busCurve.getPointAt(curveT);
        packetMesh.position.copy(packetPos);
        packetMesh.position.y += explodeFactor * 0.72;
      }

      // Smooth camera transition when preset or reset changes
      if (activePresetTrack !== presetRef.current || resetFlagRef.current) {
        activePresetTrack = presetRef.current;
        const goal = presetCoords[activePresetTrack];
        camera.position.x = THREE.MathUtils.damp(camera.position.x, goal.x, 7, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, goal.y, 7, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, goal.z, 7, dt);
        if (camera.position.distanceTo(goal) < 0.08) {
          resetFlagRef.current = false;
        }
      }

      controls.update();
      renderer.render(scene, camera);

      // Adaptive afterDraw frame pacing guard
      const renderMs = performance.now() - frameStart;
      if (renderMs > 24 && currentDpr > 1) {
        slowFrameCount++;
        if (slowFrameCount > 6) {
          currentDpr = 1;
          renderer.setPixelRatio(1);
          slowFrameCount = 0;
        }
      } else {
        slowFrameCount = 0;
      }
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      controls.dispose();
      plinthGeo.dispose();
      waferGeo.dispose();
      finGeo.dispose();
      prismGeo.dispose();
      crossPrismGeo.dispose();
      busGeo.dispose();
      couplerGeo.dispose();
      packetGeo.dispose();
      stoneMat.dispose();
      obsidianSiliconMat.dispose();
      brushedTitaniumMat.dispose();
      frostedGlassMat.dispose();
      vermilionBusMat.dispose();
      concreteTex.dispose();
      brushedTex.dispose();
      envTarget.dispose();
      pmrem.dispose();
      renderer.dispose();
    };
  }, [isDark]);

  if (contextLost) {
    return (
      <div
        className={`w-full h-full flex items-center justify-center surface-concrete p-8 text-center ${
          fullBleed ? '' : 'rounded-[28px]'
        } ${className}`}
      >
        <div className="space-y-2 max-w-xs">
          <p className="text-sm font-medium text-[var(--ink)]">3D WebGL context unavailable</p>
          <p className="text-xs text-[var(--muted)]">
            Switch back to Physical Photography mode above to inspect the monolith hardware view.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`relative w-full h-full overflow-hidden ${
        fullBleed
          ? ''
          : 'rounded-[28px] shadow-[28px_36px_72px_rgba(18,20,23,0.22)] dark:shadow-[28px_36px_72px_rgba(0,0,0,0.65)]'
      } ${className}`}
    >
      {/* Isolated WebGL mount container — NO backdrop-filter overlaid over canvas */}
      <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {/* Compact Collapsible Control Dock (right-aligned, clear of header & hero controls, no backdrop-filter over WebGL) */}
      <div
        className={`absolute z-30 flex items-end pointer-events-none ${
          fullBleed
            ? 'bottom-4 left-5 right-5 sm:left-auto sm:right-8 lg:top-24 lg:bottom-auto lg:right-[max(3rem,calc((100%-1440px)/2+3rem))] justify-end'
            : 'bottom-3 left-3 right-3 justify-between'
        }`}
      >
        {dockOpen ? (
          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 px-3 py-2 rounded-2xl bg-[#FAF8F5]/95 dark:bg-[#1C2028]/95 text-[#121417] dark:text-[#F3EFEA] border border-[#121417]/18 dark:border-[#F3EFEA]/22 text-[11px] font-mono shadow-[0_14px_36px_rgba(18,20,23,0.18)] dark:shadow-[0_14px_38px_rgba(0,0,0,0.65)]">
            {(['isometric', 'waveguide', 'overhead'] as CameraPreset[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => {
                  resetFlagRef.current = true;
                  setPreset(mode);
                }}
                className={`px-2.5 py-1 rounded-lg capitalize transition-colors cursor-pointer ${
                  preset === mode
                    ? 'bg-[#E84D1C] dark:bg-[#FF5C28] text-white font-semibold'
                    : 'text-[#3B3E45] dark:text-[#D6D2CC] hover:text-[#121417] dark:hover:text-white hover:bg-[#121417]/6 dark:hover:bg-white/10'
                }`}
              >
                {mode}
              </button>
            ))}

            <span className="h-3.5 w-px bg-[#121417]/15 dark:bg-white/20 mx-1" aria-hidden="true" />

            <button
              type="button"
              onClick={() => setExploded((v) => !v)}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                exploded
                  ? 'bg-[#121417] dark:bg-[#F3EFEA] text-[#F3EFEA] dark:text-[#121417] font-semibold'
                  : 'text-[#3B3E45] dark:text-[#D6D2CC] hover:text-[#121417] dark:hover:text-white hover:bg-[#121417]/6 dark:hover:bg-white/10'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>{exploded ? 'Collapse Layers' : 'Explode Stack'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setExploded(false);
                resetFlagRef.current = true;
                setPreset('isometric');
              }}
              aria-label="Reset 3D camera"
              className="p-1.5 rounded-lg text-[#3B3E45] dark:text-[#D6D2CC] hover:text-[#121417] dark:hover:text-white hover:bg-[#121417]/6 dark:hover:bg-white/10 cursor-pointer transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setDockOpen(false)}
              aria-label="Hide 3D dock"
              className="p-1.5 rounded-lg text-[#3B3E45] dark:text-[#D6D2CC] hover:text-[#121417] dark:hover:text-white hover:bg-[#121417]/6 dark:hover:bg-white/10 cursor-pointer transition-colors"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setDockOpen(true)}
            className="pointer-events-auto flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FAF8F5]/95 dark:bg-[#1C2028]/95 text-[#121417] dark:text-[#F3EFEA] border border-[#121417]/18 dark:border-[#F3EFEA]/22 text-[11px] font-mono font-medium shadow-[0_12px_30px_rgba(18,20,23,0.16)] dark:shadow-[0_12px_32px_rgba(0,0,0,0.6)] cursor-pointer hover:border-[#E84D1C] dark:hover:border-[#FF5C28] transition-colors"
          >
            <Eye className="w-3.5 h-3.5 text-[#E84D1C] dark:text-[#FF5C28]" />
            <span>3D Controls</span>
            <ChevronUp className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
};
