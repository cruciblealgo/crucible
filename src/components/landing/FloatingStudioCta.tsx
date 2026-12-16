"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowReveal } from "@/components/landing/ArrowReveal";
import { CrucibleIcon } from "@/components/brand/CrucibleLogo";

export function FloatingStudioCta() {
  const shouldReduceMotion = useReducedMotion();
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    let animationFrame = 0;

    const updateVisibility = () => {
      animationFrame = 0;
      if (window.scrollY <= 450) {
        setIsVisible(false);
        return;
      }

      const pillWidth = Math.min(360, window.innerWidth - 32);
      const pillBounds = {
        left: (window.innerWidth - pillWidth) / 2,
        right: (window.innerWidth + pillWidth) / 2,
        top: window.innerHeight - 68,
        bottom: window.innerHeight - 24,
      };
      const coversControl = Array.from(document.querySelectorAll(
        'a, button, input, select, textarea, [role="button"], [tabindex]:not([tabindex="-1"])',
      )).some((element) => {
        if (element.closest("[data-floating-studio-cta]")) return false;
        const bounds = element.getBoundingClientRect();
        const overlaps = Math.min(pillBounds.right, bounds.right) - Math.max(pillBounds.left, bounds.left) > 2
          && Math.min(pillBounds.bottom, bounds.bottom) - Math.max(pillBounds.top, bounds.top) > 2;
        if (!overlaps) return false;
        const style = getComputedStyle(element);
        return style.display !== "none" && style.visibility !== "hidden" && Number(style.opacity) > 0.05;
      });

      setIsVisible(!coversControl);
    };

    const requestUpdate = () => {
      if (!animationFrame) animationFrame = requestAnimationFrame(updateVisibility);
    };

    updateVisibility();
    window.addEventListener("scroll", requestUpdate, { passive: true });
    window.addEventListener("resize", requestUpdate);

    return () => {
      window.removeEventListener("scroll", requestUpdate);
      window.removeEventListener("resize", requestUpdate);
      if (animationFrame) cancelAnimationFrame(animationFrame);
    };
  }, []);

  return (
    <AnimatePresence>
      {isVisible && (
        <motion.div
          data-floating-studio-cta
          initial={{ opacity: 0, y: shouldReduceMotion ? 0 : 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: shouldReduceMotion ? 0 : 24 }}
          transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
          style={{ x: "-50%" }}
          className="fixed bottom-6 left-1/2 z-50 flex max-w-[calc(100vw-2rem)] items-center gap-3 whitespace-nowrap rounded-full border border-white/15 bg-[#111114]/90 py-1.5 pl-4 pr-1.5 shadow-2xl backdrop-blur-md sm:gap-4"
        >
          <CrucibleIcon tone="dark" className="h-5 w-5" />
          <span className="font-sans text-[9px] font-medium tracking-[0.08em] text-[#D4D4D8] sm:text-[10px]">
            CRUCIBLE STUDIO
          </span>
          <Link
            href="/builder"
            className="flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[11px] font-medium text-[#08080A] transition-colors hover:bg-white/90 sm:px-4 sm:text-xs"
          >
            Launch Studio
            <ArrowReveal className="h-3.5 w-3.5" />
          </Link>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
