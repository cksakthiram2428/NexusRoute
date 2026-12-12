import React, { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

interface LayeredRevealCurtainProps {
  children: React.ReactNode;
  className?: string;
  variant?: 'clip' | 'scale' | 'hybrid';
  staggerStep?: number;
  lightUpAccent?: boolean;
}

/**
 * LayeredRevealCurtain
 * Applies a GSAP-driven 'staggered-reveal' across child elements ordered by vertical viewport position,
 * dynamically injecting CSS clip-path and scale transitions directly onto child segments.
 */
export const LayeredRevealCurtain: React.FC<LayeredRevealCurtainProps> = ({
  children,
  className = '',
  variant = 'hybrid',
  staggerStep = 0.085,
  lightUpAccent = true,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = containerRef.current;
    if (!root) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Collect explicit reveal segments or direct child blocks
    const rawTargets = Array.from(
      root.querySelectorAll<HTMLElement>('[data-curtain-item]')
    );
    const targets =
      rawTargets.length > 0
        ? rawTargets
        : (Array.from(root.children) as HTMLElement[]);

    if (targets.length === 0) return;

    // Sort sequentially by actual vertical position in the viewport
    const sortedTargets = [...targets].sort((a, b) => {
      const rectA = a.getBoundingClientRect();
      const rectB = b.getBoundingClientRect();
      if (Math.abs(rectA.top - rectB.top) > 12) {
        return rectA.top - rectB.top;
      }
      return rectA.left - rectB.left;
    });

    if (prefersReducedMotion) {
      sortedTargets.forEach((el) => {
        el.style.clipPath = 'inset(0% 0% 0% 0%)';
        el.style.transform = 'scale(1)';
        el.style.opacity = '1';
      });
      return;
    }

    const ctx = gsap.context(() => {
      // Dynamically inject CSS clip-path & scale baseline transitions onto child components
      sortedTargets.forEach((el, idx) => {
        el.classList.add('staggered-reveal-segment');
        el.style.willChange = 'clip-path, transform, opacity, filter';

        const fromVars: gsap.TweenVars = {
          opacity: 0,
          y: 26,
        };

        const toVars: gsap.TweenVars = {
          opacity: 1,
          y: 0,
          duration: 0.85,
          delay: Math.min(idx * staggerStep, 0.36),
          ease: 'power3.out',
          clearProps: 'willChange',
          scrollTrigger: {
            trigger: el,
            start: 'top 90%',
            once: true,
          },
        };

        if (variant === 'clip' || variant === 'hybrid') {
          fromVars.clipPath = 'inset(14% 0% 0% 0% round 14px)';
          toVars.clipPath = 'inset(0% 0% 0% 0% round 0px)';
        }

        if (variant === 'scale' || variant === 'hybrid') {
          fromVars.scale = 0.965;
          toVars.scale = 1;
        }

        if (lightUpAccent) {
          fromVars.filter = 'brightness(0.92)';
          toVars.filter = 'brightness(1)';
        }

        gsap.fromTo(el, fromVars, toVars);
      });
    }, root);

    return () => {
      ctx.revert();
    };
  }, [variant, staggerStep, lightUpAccent]);

  return (
    <div ref={containerRef} className={`layered-reveal-curtain ${className}`}>
      {children}
    </div>
  );
};
