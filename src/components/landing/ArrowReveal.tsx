"use client";

import { useRef } from "react";
import { useGSAP } from "@gsap/react";
import { gsap } from "gsap";
import { ArrowRight } from "lucide-react";

export function ArrowReveal({ className = "" }: { className?: string }) {
  const rootRef = useRef<HTMLSpanElement>(null);
  const firstArrowRef = useRef<SVGSVGElement>(null);
  const secondArrowRef = useRef<SVGSVGElement>(null);

  useGSAP(() => {
    const root = rootRef.current;
    const trigger = root?.closest<HTMLElement>("a, button");
    const firstArrow = firstArrowRef.current;
    const secondArrow = secondArrowRef.current;
    if (!root || !trigger || !firstArrow || !secondArrow) return;

    gsap.set(firstArrow, { xPercent: 0 });
    gsap.set(secondArrow, { xPercent: -120 });

    const motion = gsap.matchMedia();
    motion.add("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)", () => {
      const reveal = () => {
        gsap.to(firstArrow, {
          xPercent: 120,
          duration: 0.28,
          ease: "power3.out",
          overwrite: "auto",
        });
        gsap.to(secondArrow, {
          xPercent: 0,
          duration: 0.28,
          ease: "power3.out",
          overwrite: "auto",
        });
      };

      const reset = () => {
        gsap.to(firstArrow, {
          xPercent: 0,
          duration: 0.28,
          ease: "power3.out",
          overwrite: "auto",
        });
        gsap.to(secondArrow, {
          xPercent: -120,
          duration: 0.28,
          ease: "power3.out",
          overwrite: "auto",
        });
      };

      trigger.addEventListener("pointerenter", reveal);
      trigger.addEventListener("pointerleave", reset);

      return () => {
        trigger.removeEventListener("pointerenter", reveal);
        trigger.removeEventListener("pointerleave", reset);
      };
    });

    return () => motion.revert();
  }, { scope: rootRef });

  return (
    <span
      ref={rootRef}
      aria-hidden="true"
      className={`inline-flex relative h-4 w-4 overflow-hidden ${className}`}
    >
      <ArrowRight ref={firstArrowRef} className="absolute inset-0 h-full w-full" strokeWidth={1.75} />
      <ArrowRight ref={secondArrowRef} className="absolute inset-0 h-full w-full -translate-x-[120%]" strokeWidth={1.75} />
    </span>
  );
}
