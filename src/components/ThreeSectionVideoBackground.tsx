import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

interface ThreeSectionVideoBackgroundProps {
  isDark?: boolean;
}

// Pre-allocated scratch helpers (Zero GC inside animation loop)
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _axis = new THREE.Vector3(0, 1, 0);

export const ThreeSectionVideoBackground: React.FC<ThreeSectionVideoBackgroundProps> = ({
  isDark = false,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Probe software WebGL via renderer string
    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param) || '');
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = isDark ? 1.12 : 1.05;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(Math.max(1, container.clientWidth), Math.max(1, container.clientHeight));

    const canvas = renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    container.innerHTML = '';
    container.appendChild(canvas);

    const scene = new THREE.Scene();
    const bgHex = isDark ? 0x0d0f14 : 0xeae6df;
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.FogExp2(bgHex, 0.042);

    // Procedural Studio Reflection Environment
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();

    const camera = new THREE.PerspectiveCamera(
      46,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      60
    );
    camera.position.set(0, 4.4, 12.5);
    camera.lookAt(0, 0, 0);

    // 3-Point Warm/Cool Studio Lighting
    const hemiLight = new THREE.HemisphereLight(
      isDark ? 0xdbeafe : 0xfff8f0,
      isDark ? 0x1a1512 : 0x6b645c,
      isDark ? 0.85 : 1.15
    );
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1de, isDark ? 1.85 : 2.1);
    keyLight.position.set(-7, 10, 6);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xe84d1c, isDark ? 2.4 : 1.85);
    rimLight.position.set(8, 3.5, -7);
    scene.add(rimLight);

    // 1. Undulating 3D Wave Compute Surface (PBR Material extended with onBeforeCompile GLSL)
    const waveGeo = new THREE.PlaneGeometry(34, 24, 96, 68);
    waveGeo.rotateX(-Math.PI / 2);

    const waveMat = new THREE.MeshStandardMaterial({
      color: isDark ? 0x181c24 : 0xd9d3c8,
      metalness: isDark ? 0.72 : 0.35,
      roughness: isDark ? 0.32 : 0.52,
      wireframe: false,
      envMapIntensity: 1.2,
    });

    waveMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = { value: 0 };
      waveMat.userData.shader = shader;

      shader.vertexShader =
        `uniform float uTime;\n` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
          #include <begin_vertex>
          float w1 = sin(position.x * 0.42 + uTime * 0.75) * cos(position.z * 0.36 + uTime * 0.55) * 0.85;
          float w2 = sin(position.x * 0.88 - uTime * 0.95 + position.z * 0.45) * 0.32;
          transformed.y += w1 + w2;
          `
        );
    };

    const waveMesh = new THREE.Mesh(waveGeo, waveMat);
    waveMesh.position.y = -2.2;
    scene.add(waveMesh);

    // Subtle Wireframe Lattice Overlay echoing the compute mesh
    const wireGeo = new THREE.PlaneGeometry(34, 24, 42, 30);
    wireGeo.rotateX(-Math.PI / 2);
    const wireMat = new THREE.MeshBasicMaterial({
      color: isDark ? 0xe84d1c : 0x121417,
      wireframe: true,
      transparent: true,
      opacity: isDark ? 0.16 : 0.085,
    });
    wireMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = { value: 0 };
      wireMat.userData.shader = shader;

      shader.vertexShader =
        `uniform float uTime;\n` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
          #include <begin_vertex>
          float w1 = sin(position.x * 0.42 + uTime * 0.75) * cos(position.z * 0.36 + uTime * 0.55) * 0.85;
          float w2 = sin(position.x * 0.88 - uTime * 0.95 + position.z * 0.45) * 0.32;
          transformed.y += w1 + w2 + 0.03;
          `
        );
    };
    const wireMesh = new THREE.Mesh(wireGeo, wireMat);
    wireMesh.position.y = -2.18;
    scene.add(wireMesh);

    // 2. Multi-Part Architectural Optical Waveguide Sculpture Group
    const sculptureGroup = new THREE.Group();
    scene.add(sculptureGroup);

    const glassRibbonMat = new THREE.MeshPhysicalMaterial({
      color: isDark ? 0x262c38 : 0xf4f1eb,
      metalness: 0.15,
      roughness: 0.18,
      transmission: isSoftwareGl ? 0 : 0.72,
      transparent: true,
      opacity: isSoftwareGl ? 0.45 : 0.92,
      ior: 1.5,
      thickness: 0.6,
      envMapIntensity: 1.35,
    });

    const titaniumRingMat = new THREE.MeshStandardMaterial({
      color: isDark ? 0x4b5563 : 0x2b2e33,
      metalness: 0.88,
      roughness: 0.24,
    });

    const vermilionConduitMat = new THREE.MeshStandardMaterial({
      color: 0xe84d1c,
      emissive: 0xe84d1c,
      emissiveIntensity: isDark ? 1.5 : 1.15,
      roughness: 0.22,
      metalness: 0.25,
    });

    const ribbonCurves: THREE.CatmullRomCurve3[] = [
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-12, 1.2, -3),
        new THREE.Vector3(-4, 2.6, 1.8),
        new THREE.Vector3(4.5, 0.6, -1.6),
        new THREE.Vector3(12, 2.2, 2.4),
      ]),
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-11, -0.4, 3.2),
        new THREE.Vector3(-3, 0.8, -2.5),
        new THREE.Vector3(5, 2.8, 1.6),
        new THREE.Vector3(12.5, 0.4, -2.2),
      ]),
    ];

    const tubeGeos: THREE.BufferGeometry[] = [];
    ribbonCurves.forEach((curve, i) => {
      const tubeGeo = new THREE.TubeGeometry(curve, 90, i === 0 ? 0.11 : 0.065, 16, false);
      tubeGeos.push(tubeGeo);
      const mesh = new THREE.Mesh(tubeGeo, i === 0 ? glassRibbonMat : vermilionConduitMat);
      sculptureGroup.add(mesh);
    });

    // Orbital Precision Rings
    const torusGeoA = new THREE.TorusGeometry(4.2, 0.055, 18, 96);
    const torusGeoB = new THREE.TorusGeometry(5.8, 0.04, 16, 110);
    const ringA = new THREE.Mesh(torusGeoA, titaniumRingMat);
    ringA.position.set(1.8, 1.1, -1.5);
    ringA.rotation.set(Math.PI * 0.34, 0.2, 0);
    sculptureGroup.add(ringA);

    const ringB = new THREE.Mesh(torusGeoB, glassRibbonMat);
    ringB.position.set(-2.2, 0.8, -2.4);
    ringB.rotation.set(Math.PI * 0.42, -0.35, 0.15);
    sculptureGroup.add(ringB);

    // 3. Instanced Optical Packet Nodes flowing across the 3D volume
    const packetCount = 110;
    const packetGeo = new THREE.OctahedronGeometry(0.085, 0);
    const packetMat = new THREE.MeshStandardMaterial({
      color: 0xff6b35,
      emissive: 0xe84d1c,
      emissiveIntensity: 1.4,
      roughness: 0.2,
      metalness: 0.4,
    });
    const instancedPackets = new THREE.InstancedMesh(packetGeo, packetMat, packetCount);
    instancedPackets.frustumCulled = false;

    const packetSeeds = Array.from({ length: packetCount }, (_, idx) => ({
      phase: (idx / packetCount) * Math.PI * 2,
      speed: 0.24 + (idx % 7) * 0.05,
      radiusX: 3.5 + (idx % 9) * 1.15,
      radiusZ: 2.8 + ((idx * 3) % 7) * 0.9,
      baseY: -0.6 + ((idx * 5) % 10) * 0.42,
      scale: 0.65 + (idx % 5) * 0.22,
    }));

    const accentColor = new THREE.Color(0xe84d1c);
    const mutedColor = new THREE.Color(isDark ? 0x94a3b8 : 0x121417);
    for (let i = 0; i < packetCount; i++) {
      instancedPackets.setColorAt(i, i % 3 === 0 ? accentColor : mutedColor);
    }
    if (instancedPackets.instanceColor) instancedPackets.instanceColor.needsUpdate = true;
    scene.add(instancedPackets);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // ResizeObserver
    const ro = new ResizeObserver(() => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    // Track pointer & scroll smoothly
    let targetPointerX = 0;
    let targetPointerY = 0;
    const onPointerMove = (e: PointerEvent) => {
      targetPointerX = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      targetPointerY = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    // Visibility pause when scrolled completely back into Hero
    let isVisible = true;
    const io =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              isVisible = Boolean(entries[0]?.isIntersecting);
            },
            { threshold: 0.01 }
          )
        : null;
    io?.observe(container);

    let frameId = 0;
    let disposed = false;
    let lastTime = performance.now();
    let elapsed = 0;
    let camDriftX = 0;
    let camDriftY = 4.4;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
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

    const updateScene = (dt: number, t: number) => {
      if (waveMat.userData.shader) {
        waveMat.userData.shader.uniforms.uTime.value = t;
      }
      if (wireMat.userData.shader) {
        wireMat.userData.shader.uniforms.uTime.value = t;
      }

      ringA.rotation.z = t * 0.14;
      ringB.rotation.z = -t * 0.11;
      sculptureGroup.rotation.y = Math.sin(t * 0.18) * 0.14;

      for (let i = 0; i < packetCount; i++) {
        const s = packetSeeds[i];
        const angle = s.phase + t * s.speed;
        _pos.set(
          Math.cos(angle) * s.radiusX,
          s.baseY + Math.sin(angle * 1.7 + s.phase) * 0.65,
          Math.sin(angle * 0.85) * s.radiusZ - 1.5
        );
        _quat.setFromAxisAngle(_axis, angle * 1.4);
        _scale.setScalar(s.scale);
        _mat4.compose(_pos, _quat, _scale);
        instancedPackets.setMatrixAt(i, _mat4);
      }
      instancedPackets.instanceMatrix.needsUpdate = true;

      const totalScroll = Math.max(
        1,
        Math.max(document.documentElement.scrollHeight, document.body.scrollHeight) -
          window.innerHeight
      );
      const scrollRatio = Math.min(1, Math.max(0, window.scrollY / totalScroll));
      const goalX = targetPointerX * 0.9 + Math.sin(scrollRatio * Math.PI * 1.5) * 1.4;
      const goalY = 4.4 - scrollRatio * 1.2 - targetPointerY * 0.45;
      camDriftX = THREE.MathUtils.damp(camDriftX, goalX, 3.2, dt);
      camDriftY = THREE.MathUtils.damp(camDriftY, goalY, 3.2, dt);

      camera.position.set(camDriftX, camDriftY, 12.2 - scrollRatio * 1.6);
      camera.lookAt(0, 0.2 - scrollRatio * 0.4, -1.0);
    };

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      if (isVisible) {
        elapsed += dt;
        updateScene(dt, elapsed);
        renderer.render(scene, camera);
      }

      if (prefersReducedMotion) return;

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    // Initial render
    updateScene(0.016, 0.5);
    renderer.render(scene, camera);

    if (!prefersReducedMotion) {
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      io?.disconnect();
      window.removeEventListener('pointermove', onPointerMove);

      waveGeo.dispose();
      wireGeo.dispose();
      torusGeoA.dispose();
      torusGeoB.dispose();
      packetGeo.dispose();
      tubeGeos.forEach((g) => g.dispose());

      waveMat.dispose();
      wireMat.dispose();
      glassRibbonMat.dispose();
      titaniumRingMat.dispose();
      vermilionConduitMat.dispose();
      packetMat.dispose();

      envTarget.dispose();
      pmremGenerator.dispose();
      renderer.dispose();
    };
  }, [isDark]);

  return (
    <div
      ref={mountRef}
      aria-hidden="true"
      className="w-full h-full pointer-events-none"
    />
  );
};
