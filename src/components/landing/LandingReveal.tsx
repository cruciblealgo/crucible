"use client";

import { useRef, type ReactNode } from "react";
import { useGSAP } from "@gsap/react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

interface LandingRevealProps {
  children: ReactNode;
  className?: string;
  direction: "left" | "right";
}

export function LandingReveal({ children, className, direction }: LandingRevealProps) {
  const elementRef = useRef<HTMLDivElement>(null);

  useGSAP(() => {
    gsap.registerPlugin(ScrollTrigger);

    const element = elementRef.current;
    if (!element) return;

    const fromLeft = direction === "left";
    const motion = gsap.matchMedia();
    motion.add("(prefers-reduced-motion: no-preference)", () => {
      gsap.from(element, {
        x: fromLeft ? -36 : 36,
        opacity: 0,
        duration: 0.8,
        delay: fromLeft ? 0 : 0.08,
        ease: "power3.out",
        scrollTrigger: {
          trigger: element,
          start: "top 88%",
          once: true,
        },
      });
    });
    motion.add("(prefers-reduced-motion: reduce)", () => {
      gsap.set(element, { clearProps: "transform,opacity" });
    });

    return () => motion.revert();
  }, { scope: elementRef, dependencies: [direction] });

  return (
    <div ref={elementRef} data-landing-reveal={direction} className={className}>
      {children}
    </div>
  );
}
