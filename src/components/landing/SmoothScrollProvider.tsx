"use client";

import type { ReactNode } from "react";
import Lenis from "lenis";
import { useGSAP } from "@gsap/react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

export function SmoothScrollProvider({ children }: { children: ReactNode }) {
  useGSAP(() => {
    gsap.registerPlugin(ScrollTrigger);

    const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
    let lenis: Lenis | null = null;
    let tickerCallback: ((time: number) => void) | null = null;

    const stopSmoothScroll = () => {
      if (lenis) {
        lenis.off("scroll", ScrollTrigger.update);
        lenis.destroy();
      }
      if (tickerCallback) gsap.ticker.remove(tickerCallback);
      lenis = null;
      tickerCallback = null;
    };

    const syncSmoothScroll = () => {
      stopSmoothScroll();
      if (motionPreference.matches) {
        ScrollTrigger.refresh();
        return;
      }

      const lenisInstance = new Lenis({
        lerp: 0.08,
        smoothWheel: true,
        anchors: true,
        respectReducedMotion: true,
        stopInertiaOnNavigate: true,
      });
      const updateLenis = (time: number) => lenisInstance.raf(time * 1000);

      lenis = lenisInstance;
      tickerCallback = updateLenis;
      lenisInstance.on("scroll", ScrollTrigger.update);
      gsap.ticker.add(updateLenis);
      gsap.ticker.lagSmoothing(0);
      ScrollTrigger.refresh();
    };

    syncSmoothScroll();
    motionPreference.addEventListener("change", syncSmoothScroll);

    return () => {
      motionPreference.removeEventListener("change", syncSmoothScroll);
      stopSmoothScroll();
    };
  }, { dependencies: [] });

  return children;
}
