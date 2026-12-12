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

    // Collect every text and tag element for layered line-mask reveal
    const textAndTagElements = Array.from(
      root.querySelectorAll<HTMLElement>(
        'h2, h3, p, .tag-transparent, [data-reveal-line]'
      )
    );
    const ruleElements = Array.from(
      root.querySelectorAll<HTMLElement>('[data-reveal-rule]')
    );

    if (targets.length === 0 && textAndTagElements.length === 0) return;

    // Sort sequentially by actual vertical position in the viewport
    const sortByViewport = (els: HTMLElement[]) =>
      [...els].sort((a, b) => {
        const rectA = a.getBoundingClientRect();
        const rectB = b.getBoundingClientRect();
        if (Math.abs(rectA.top - rectB.top) > 12) {
          return rectA.top - rectB.top;
        }
        return rectA.left - rectB.left;
      });

    const sortedTargets = sortByViewport(targets);
    const sortedTextLines = sortByViewport(textAndTagElements);

    if (prefersReducedMotion) {
      sortedTargets.forEach((el) => {
        el.style.clipPath = 'inset(0% 0% 0% 0%)';
        el.style.transform = 'scale(1)';
        el.style.opacity = '1';
      });
      sortedTextLines.forEach((el) => {
        el.style.clipPath = 'inset(0% 0% 0% 0%)';
        el.style.transform = 'none';
        el.style.opacity = '1';
      });
      ruleElements.forEach((el) => {
        el.style.transform = 'scaleX(1)';
        el.style.opacity = '1';
      });
      return;
    }

    const ctx = gsap.context(() => {
      // 1. Curtain block transitions
      sortedTargets.forEach((el, idx) => {
        el.classList.add('staggered-reveal-segment');
        el.style.willChange = 'clip-path, transform, opacity, filter';

        const fromVars: gsap.TweenVars = {
          opacity: 0,
          y: 24,
        };

        const toVars: gsap.TweenVars = {
          opacity: 1,
          y: 0,
          duration: 0.82,
          delay: Math.min(idx * staggerStep, 0.34),
          ease: 'power3.out',
          clearProps: 'willChange,transform,clipPath',
          scrollTrigger: {
            trigger: el,
            start: 'top 92%',
            once: true,
          },
        };

        if (variant === 'clip' || variant === 'hybrid') {
          fromVars.clipPath = 'inset(14% 0% 0% 0% round 14px)';
          toVars.clipPath = 'inset(0% 0% 0% 0% round 0px)';
        }

        if (variant === 'scale' || variant === 'hybrid') {
          fromVars.scale = 0.97;
          toVars.scale = 1;
        }

        if (lightUpAccent) {
          fromVars.filter = 'brightness(0.94)';
          toVars.filter = 'brightness(1)';
        }

        gsap.fromTo(el, fromVars, toVars);
      });

      // 2. Layered reveal line-mask transition on every text and tag element
      sortedTextLines.forEach((el, idx) => {
        el.style.willChange = 'clip-path, transform, opacity';
        gsap.fromTo(
          el,
          {
            opacity: 0,
            y: 14,
            clipPath: 'inset(0% 0% 100% 0%)',
          },
          {
            opacity: 1,
            y: 0,
            clipPath: 'inset(0% 0% 0% 0%)',
            duration: 0.72,
            delay: Math.min((idx % 6) * 0.045, 0.24),
            ease: 'power3.out',
            clearProps: 'willChange,transform,clipPath',
            scrollTrigger: {
              trigger: el,
              start: 'top 94%',
              once: true,
            },
          }
        );
      });

      // 3. Expanding reveal rule line beneath centered section headers
      ruleElements.forEach((el) => {
        gsap.fromTo(
          el,
          {
            opacity: 0,
            scaleX: 0,
          },
          {
            opacity: 1,
            scaleX: 1,
            duration: 0.68,
            delay: 0.12,
            ease: 'power3.out',
            clearProps: 'transform',
            scrollTrigger: {
              trigger: el,
              start: 'top 94%',
              once: true,
            },
          }
        );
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
