import React, { useEffect, useRef, useState } from 'react';
import heroMonolithSrc from '../assets/images/hero_cs_monolith_1797048798365.jpg';

interface Particle {
  x: number;
  y: number;
  nx: number;
  ny: number;
  r: number;
  g: number;
  b: number;
  a: number;
  vx: number;
  vy: number;
  size: number;
  threshold: number;
  phase: number;
  waveAmp: number;
  waveFreq: number;
}

interface ParticleDisintegrationHeroProps {
  scrollProgress: number;
  fullBleed?: boolean;
  className?: string;
}

/**
 * Renders the architectural computer-science monolith photograph either full-bleed across
 * the entire hero section or framed as a studio plate, performing a 60fps wavy fluid
 * particle disintegration pass as the visitor scrolls downward.
 */
export const ParticleDisintegrationHero: React.FC<ParticleDisintegrationHeroProps> = ({
  scrollProgress,
  fullBleed = true,
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const particlesRef = useRef<Particle[]>([]);
  const progressRef = useRef<number>(0);
  const [imageReady, setImageReady] = useState(false);

  progressRef.current = Math.max(0, Math.min(1, scrollProgress));

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let isDisposed = false;

    const img = new Image();
    img.src = heroMonolithSrc;

    const buildParticles = () => {
      if (!img.complete || img.naturalWidth === 0 || !container || !canvas) return;

      const width = container.clientWidth || 1280;
      const height = container.clientHeight || 720;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);

      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);

      const offscreen = document.createElement('canvas');
      const cols = fullBleed ? 82 : 66;
      const rows = Math.max(40, Math.round((height / Math.max(1, width)) * cols));
      offscreen.width = cols;
      offscreen.height = rows;

      const offCtx = offscreen.getContext('2d');
      if (!offCtx) return;

      // Mirror CSS object-cover object-[70%_center] framing so particles spawn from exact pixels
      const imgAspect = img.naturalWidth / img.naturalHeight;
      const boxAspect = cols / rows;
      let sx = 0;
      let sy = 0;
      let sw = img.naturalWidth;
      let sh = img.naturalHeight;

      if (imgAspect > boxAspect) {
        sw = img.naturalHeight * boxAspect;
        sx = (img.naturalWidth - sw) * (fullBleed ? 0.65 : 0.5);
      } else {
        sh = img.naturalWidth / boxAspect;
        sy = (img.naturalHeight - sh) * 0.5;
      }

      offCtx.drawImage(img, sx, sy, sw, sh, 0, 0, cols, rows);
      const data = offCtx.getImageData(0, 0, cols, rows).data;

      const nextParticles: Particle[] = [];
      const cellW = width / cols;
      const cellH = height / rows;

      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          const idx = (row * cols + col) * 4;
          const r = data[idx];
          const g = data[idx + 1];
          const b = data[idx + 2];
          const a = data[idx + 3] / 255;

          const nx = col / cols;
          const ny = row / rows;
          const jitter =
            (((Math.sin(col * 12.9898 + row * 78.233) * 43758.5453) % 1) + 1) % 1;

          // Undulating sinusoidal wave front across the plate
          const waveOffset =
            Math.sin(ny * Math.PI * 3.4 + nx * 2.1) * 0.11 +
            Math.cos(nx * Math.PI * 2.6 - ny * 1.9) * 0.08;
          const sweep = (1 - nx) * 0.34 + ny * 0.24 + waveOffset;
          const threshold = Math.max(0.02, Math.min(0.86, sweep * 0.78 + jitter * 0.22));

          const isAccent = r > 180 && g < 130 && b < 90;

          nextParticles.push({
            x: col * cellW + cellW * 0.5,
            y: row * cellH + cellH * 0.5,
            nx,
            ny,
            r,
            g,
            b,
            a,
            vx: (nx - 0.36) * (isAccent ? 195 : 135) + Math.sin(ny * 6.0) * 55,
            vy: -130 - jitter * 155 - (isAccent ? 55 : 0),
            size: Math.max(cellW, cellH) * (isAccent ? 0.62 : 0.52),
            threshold,
            phase: nx * 6.2 + ny * 4.8 + jitter * 2.2,
            waveAmp: 24 + jitter * 34 + (isAccent ? 16 : 0),
            waveFreq: 3.2 + jitter * 2.6,
          });
        }
      }

      particlesRef.current = nextParticles;
      setImageReady(true);
    };

    img.onload = () => {
      if (!isDisposed) buildParticles();
    };
    if (img.complete) buildParticles();

    const ro = new ResizeObserver(() => {
      if (!isDisposed) buildParticles();
    });
    ro.observe(container);

    const drawFrame = () => {
      if (isDisposed) return;
      const ctx = canvas.getContext('2d');
      const containerEl = containerRef.current;
      if (ctx && containerEl) {
        const width = containerEl.clientWidth || 1280;
        const height = containerEl.clientHeight || 720;
        const dpr = canvas.width / Math.max(1, width);
        const p = progressRef.current;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, width, height);

        if (p > 0.015 && !prefersReducedMotion && particlesRef.current.length > 0) {
          const list = particlesRef.current;
          for (let i = 0; i < list.length; i++) {
            const pt = list[i];
            if (p <= pt.threshold) continue;
            const life = Math.min(1, (p - pt.threshold) / 0.48);
            if (life >= 0.98) continue;

            const easeOut = 1 - Math.pow(1 - life, 2.1);
            const wavePhase = pt.phase + life * pt.waveFreq + p * 7.5;
            const sinWave = Math.sin(wavePhase);
            const cosWave = Math.cos(wavePhase * 0.85 + pt.nx * 3.0);

            const waveEnvelope = Math.sin(life * Math.PI);
            const px = pt.x + pt.vx * easeOut + sinWave * pt.waveAmp * waveEnvelope;
            const py =
              pt.y +
              pt.vy * easeOut +
              cosWave * (pt.waveAmp * 0.52) * easeOut;

            const alpha = (1 - life) * pt.a * 0.9;
            const radius = Math.max(0.8, pt.size * (1 - life * 0.42));

            // Tangent angle aligns the fluid droplet smoothly along the wave curl
            const dx = pt.vx * 0.35 + cosWave * pt.waveAmp * 0.65;
            const dy = pt.vy * 0.35 - sinWave * pt.waveAmp * 0.35;
            const angle = Math.atan2(dy, dx);

            ctx.fillStyle = `rgba(${pt.r}, ${pt.g}, ${pt.b}, ${alpha.toFixed(3)})`;
            ctx.beginPath();
            ctx.ellipse(px, py, radius * 1.48, radius * 0.72, angle, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      rafId = requestAnimationFrame(drawFrame);
    };

    rafId = requestAnimationFrame(drawFrame);

    return () => {
      isDisposed = true;
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [fullBleed]);

  const clamped = Math.max(0, Math.min(1, scrollProgress));
  const photoOpacity = Math.max(0, 1 - clamped * 1.32);

  // Build smooth sinusoidal wave crest clip-path as scroll dissolves the plate
  const waveClipPath = (() => {
    if (clamped <= 0.015) return 'none';
    const baseTop = Math.min(44, clamped * 28);
    const amp = Math.sin(Math.min(1, clamped * 1.4) * Math.PI) * 7.5;
    const pts: string[] = [];
    const steps = 10;
    for (let i = 0; i <= steps; i++) {
      const xPct = (i / steps) * 100;
      const yPct = Math.max(
        0,
        baseTop + Math.sin((i / steps) * Math.PI * 2.5 + clamped * 9.0) * amp
      );
      pts.push(`${xPct.toFixed(1)}% ${yPct.toFixed(1)}%`);
    }
    pts.push('100% 100%', '0% 100%');
    return `polygon(${pts.join(', ')})`;
  })();

  return (
    <div
      ref={containerRef}
      className={`relative w-full h-full select-none ${
        fullBleed ? 'overflow-hidden' : 'overflow-visible'
      } ${className}`}
    >
      {/* Underlying crisp photographic plate with wavy scroll dissolve */}
      <div
        className={`w-full h-full overflow-hidden transition-opacity duration-75 ${
          fullBleed
            ? ''
            : 'rounded-[28px] shadow-[28px_36px_72px_rgba(18,20,23,0.22)] dark:shadow-[28px_36px_72px_rgba(0,0,0,0.65)]'
        }`}
        style={{
          opacity: imageReady ? photoOpacity : 1,
          clipPath: waveClipPath,
          transform: `translate3d(0, ${(-clamped * 24).toFixed(1)}px, 0) scale(${(
            1 +
            clamped * 0.04
          ).toFixed(4)})`,
        }}
      >
        <img
          src={heroMonolithSrc}
          alt="Precision-milled silicon wafer and frosted glass waveguide routing monolith on poured architectural concrete"
          referrerPolicy="no-referrer"
          className={`w-full h-full object-cover brightness-[1.01] contrast-[1.04] ${
            fullBleed ? 'object-[70%_center]' : 'object-center'
          }`}
          loading="eager"
          decoding="async"
        />
      </div>

      {/* Scroll-driven wavy particle disintegration layer */}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="absolute inset-0 w-full h-full pointer-events-none"
      />
    </div>
  );
};
