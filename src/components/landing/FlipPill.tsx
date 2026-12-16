"use client";

import { useCallback, useId, useRef } from "react";
import { flushSync } from "react-dom";
import { useGSAP } from "@gsap/react";
import { gsap } from "gsap";
import { Flip } from "gsap/Flip";

export function FlipPill({ flipId, className }: { flipId: string; className: string }) {
  return (
    <span
      aria-hidden="true"
      data-flip-id={flipId}
      className={`pointer-events-none absolute inset-0 ${className}`}
    />
  );
}

export function useFlipPill() {
  const groupRef = useRef<HTMLDivElement>(null);
  const animationRef = useRef<gsap.core.Timeline | null>(null);
  const flipId = useId();

  useGSAP(() => {
    gsap.registerPlugin(Flip);
    const group = groupRef.current;

    return () => {
      animationRef.current?.kill();
      const pill = group?.querySelector(`[data-flip-id="${flipId}"]`);
      if (pill) Flip.killFlipsOf(pill, false);
    };
  }, { scope: groupRef });

  const updateWithFlip = useCallback((update: () => void) => {
    const group = groupRef.current;
    const currentPill = group?.querySelector<HTMLElement>(`[data-flip-id="${flipId}"]`);

    if (!group || !currentPill || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      update();
      return;
    }

    const state = Flip.getState(currentPill);
    animationRef.current?.kill();
    flushSync(update);

    const nextPill = group.querySelector<HTMLElement>(`[data-flip-id="${flipId}"]`);
    if (!nextPill || nextPill === currentPill) return;

    const animation = Flip.from(state, {
      targets: nextPill,
      duration: 0.35,
      ease: "power3.out",
      absolute: true,
    });
    animationRef.current = animation;
    animation.eventCallback("onComplete", () => {
      if (animationRef.current === animation) animationRef.current = null;
    });
  }, [flipId]);

  return { groupRef, flipId, updateWithFlip };
}
