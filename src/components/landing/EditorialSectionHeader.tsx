"use client";

import { useRef } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";

export interface EditorialDescriptionLine {
  lead: string;
  emphasis: string;
  tail: string;
}

interface EditorialSectionHeaderProps {
  id: string;
  title: string;
  description: readonly EditorialDescriptionLine[];
  tone?: "dark" | "light";
}

export function EditorialSectionHeader({
  id,
  title,
  description,
  tone = "dark",
}: EditorialSectionHeaderProps) {
  const headerRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const descriptionRef = useRef<HTMLParagraphElement>(null);

  useGSAP(() => {
    gsap.registerPlugin(ScrollTrigger);

    const header = headerRef.current;
    const titleElement = titleRef.current;
    const descriptionElement = descriptionRef.current;
    if (!header || !titleElement || !descriptionElement) return;

    const emphasisWords = gsap.utils.toArray<HTMLElement>("[data-scroll-emphasis]", header);
    const motion = gsap.matchMedia();

    motion.add("(prefers-reduced-motion: no-preference)", () => {
      const revealTrigger = {
        trigger: header,
        start: "top 84%",
        once: true,
      };

      gsap.from(titleElement, {
        x: -36,
        opacity: 0,
        duration: 0.8,
        ease: "power3.out",
        scrollTrigger: revealTrigger,
      });

      gsap.from(descriptionElement, {
        x: 36,
        opacity: 0,
        duration: 0.8,
        delay: 0.08,
        ease: "power3.out",
        scrollTrigger: revealTrigger,
      });

      emphasisWords.forEach((word) => {
        gsap.fromTo(
          word,
          { opacity: 0.35 },
          {
            opacity: 1,
            ease: "none",
            scrollTrigger: {
              trigger: word,
              start: "top 88%",
              end: "top center",
              scrub: 0.4,
            },
          },
        );
      });

    });

    motion.add("(prefers-reduced-motion: reduce)", () => {
      gsap.set([titleElement, descriptionElement, ...emphasisWords], {
        clearProps: "transform,opacity",
      });
    });

    return () => motion.revert();
  }, { scope: headerRef });

  return (
    <div ref={headerRef} className="mb-14 grid grid-cols-1 items-end gap-7 overflow-x-clip lg:grid-cols-12 lg:gap-8">
      <h2
        ref={titleRef}
        id={`${id}-title`}
        className="text-[clamp(3rem,6.5vw,5.75rem)] font-medium leading-none tracking-[-0.04em] lg:col-span-8"
      >
        {title}
      </h2>
      <p
        ref={descriptionRef}
        className={`max-w-md text-base leading-7 lg:col-span-4 lg:col-start-9 lg:justify-self-end ${
          tone === "light" ? "text-[#52525B]" : "text-[#A1A1AA]"
        }`}
      >
        {description.map((line, index) => (
          <span key={`${line.emphasis}-${index}`} className="block">
            {line.lead}
            <span data-scroll-emphasis>{line.emphasis}</span>
            {line.tail}
          </span>
        ))}
      </p>
    </div>
  );
}
