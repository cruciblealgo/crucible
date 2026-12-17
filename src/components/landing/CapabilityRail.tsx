"use client";

import { useRef, useState } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";

const capabilities = [
  "Plain-English Strategy Rules",
  "Multi-Year Equity Backtests",
  "Portfolio & Weight Rebalancing",
  "Direct Broker Order Routing",
  "Risk & Drawdown Controls",
  "MCP Tools for Claude, Gemini & Cursor",
];

export function CapabilityRail() {
  const sectionRef = useRef<HTMLElement>(null);
  const contextRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const itemRefs = useRef<Array<HTMLLIElement | null>>([]);
  const [activeIndex, setActiveIndex] = useState(0);

  useGSAP(() => {
    gsap.registerPlugin(ScrollTrigger);

    const section = sectionRef.current;
    const context = contextRef.current;
    const list = listRef.current;
    if (!section || !context || !list) return;

    itemRefs.current.forEach((item, index) => {
      if (!item) return;

      ScrollTrigger.create({
        trigger: item,
        start: "top center",
        end: "bottom center",
        onToggle: (self) => {
          if (self.isActive) setActiveIndex(index);
        },
      });
    });

    const motion = gsap.matchMedia();
    motion.add("(prefers-reduced-motion: no-preference)", () => {
      gsap.from(context, {
        x: -36,
        opacity: 0,
        duration: 0.8,
        ease: "power3.out",
        scrollTrigger: {
          trigger: section,
          start: "top 84%",
          once: true,
        },
      });
      gsap.from(list, {
        x: 36,
        opacity: 0,
        duration: 0.8,
        delay: 0.08,
        ease: "power3.out",
        scrollTrigger: {
          trigger: section,
          start: "top 84%",
          once: true,
        },
      });
      gsap.fromTo(
        context,
        { y: 30 },
        {
          y: -30,
          ease: "none",
          scrollTrigger: {
            trigger: section,
            start: "top bottom",
            end: "bottom top",
            scrub: 0.6,
          },
        },
      );
    });
    motion.add("(prefers-reduced-motion: reduce)", () => {
      gsap.set([context, list], { clearProps: "transform,opacity" });
    });

    return () => motion.revert();
  }, { scope: sectionRef });

  return (
    <section
      ref={sectionRef}
      aria-labelledby="core-capabilities-title"
      className="overflow-x-clip border-t border-white/10 bg-[#08080A] text-white"
    >
      <div className="mx-auto w-full max-w-[1440px] px-6 py-32 md:px-12">
        <div className="grid gap-16 md:grid-cols-[0.8fr_1.2fr] md:gap-20 lg:gap-28">
          <div className="self-start md:sticky md:top-32">
            <div ref={contextRef}>
              <p className="font-sans text-xs font-medium tracking-[0.12em] text-[#8E8E96]">
                CORE CAPABILITIES
              </p>
              <h2
                id="core-capabilities-title"
                className="mt-5 max-w-sm text-3xl font-medium leading-[1.08] tracking-[-0.035em] text-white md:text-4xl"
              >
                One rule set, from research to execution.
              </h2>
              <p className="mt-6 max-w-sm text-base leading-7 text-[#A1A1AA]">
                Turn a trading idea into explicit rules, test it across US and Indian equities, then route the approved strategy to your broker or AI agent through MCP.
              </p>
            </div>
          </div>

          <ol ref={listRef} className="border-t border-white/[0.08]">
            {capabilities.map((capability, index) => {
              const isActive = activeIndex === index;

              return (
                <li
                  key={capability}
                  ref={(item) => {
                    itemRefs.current[index] = item;
                  }}
                  aria-current={isActive ? "step" : undefined}
                  className="relative flex min-h-[32vh] items-center border-b border-white/10 py-6 pl-7 last:border-b-0 md:min-h-[38vh] md:pl-9"
                >
                  <span
                    aria-hidden="true"
                    className={`absolute left-0 top-1/2 h-16 w-[2px] -translate-y-1/2 bg-[#F59E0B] transition-[opacity,transform] duration-300 ease-out motion-reduce:transition-none ${
                      isActive ? "scale-y-100 opacity-100" : "scale-y-50 opacity-0"
                    }`}
                  />
                  <span
                    className={`text-2xl font-medium leading-[1.08] tracking-[-0.03em] transition-colors duration-300 motion-reduce:transition-none md:text-4xl ${
                      isActive ? "text-white" : "text-[#8E8E96]"
                    }`}
                  >
                    {capability}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </section>
  );
}
