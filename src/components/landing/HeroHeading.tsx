"use client";

import { useRef } from "react";
import { gsap } from "gsap";
import { useGSAP } from "@gsap/react";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { CrucibleIcon } from "@/components/brand/CrucibleLogo";

export function HeroHeading() {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const markRef = useRef<HTMLSpanElement>(null);

  useGSAP(() => {
    gsap.registerPlugin(ScrollTrigger);

    const heading = headingRef.current;
    const mark = markRef.current;
    const section = heading?.closest("section");
    const subcopy = section?.querySelector<HTMLElement>("[data-hero-subcopy]");
    const promptBar = section?.querySelector<HTMLElement>("[data-hero-prompt-bar]");
    if (!heading || !mark || !section || !subcopy || !promptBar) return;

    const titleLines = gsap.utils.toArray<HTMLElement>("[data-hero-title-line]", heading);
    const motion = gsap.matchMedia();

    motion.add("(prefers-reduced-motion: no-preference)", () => {
      const intro = gsap.timeline();
      intro
        .fromTo(
          titleLines,
          { yPercent: 105, opacity: 0 },
          { yPercent: 0, opacity: 1, duration: 0.9, stagger: 0.12, ease: "power4.out" },
        )
        .fromTo(
          mark,
          { scale: 0.7 },
          { scale: 1, duration: 0.6, ease: "back.out(1.4)" },
          "-=0.45",
        )
        .fromTo(
          [subcopy, promptBar],
          { y: 20, opacity: 0 },
          { y: 0, opacity: 1, duration: 0.75, stagger: 0.08, delay: 0.25, ease: "power3.out" },
        );

      gsap.to(heading, {
        scale: 0.94,
        opacity: 0.35,
        transformOrigin: "left top",
        ease: "none",
        scrollTrigger: {
          trigger: section,
          start: "top top",
          end: "60% top",
          scrub: 0.6,
        },
      });
    });

    motion.add("(prefers-reduced-motion: reduce)", () => {
      gsap.set([...titleLines, mark, subcopy, promptBar, heading], {
        clearProps: "transform,opacity,transformOrigin",
      });
    });

    return () => motion.revert();
  }, { scope: headingRef });

  return (
    <h1
      ref={headingRef}
      id="hero-title"
      className="max-w-[1320px] text-[clamp(3.25rem,7.8vw,7.25rem)] font-medium leading-[0.98] tracking-[-0.045em] text-white"
    >
      <span className="block overflow-hidden pb-[0.08em] -mb-[0.08em]">
        <span data-hero-title-line className="block">Describe a trade. </span>
      </span>
      <span className="mt-2 block overflow-hidden pb-[0.08em] -mb-[0.08em]">
        <span data-hero-title-line className="block">
          Forge{" "}
          <span ref={markRef} className="inline-block">
            <CrucibleIcon tone="dark" className="mx-[0.08em] inline-block h-[0.74em] w-[0.74em] -translate-y-[0.04em]" />
          </span>{" "}
          the strategy.
        </span>
      </span>
    </h1>
  );
}
