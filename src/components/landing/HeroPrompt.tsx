"use client";

import { type FormEvent, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { HERO_PRESETS, HeroWorkspace, type HeroPreset, type HeroPresetId } from "@/components/landing/HeroWorkspace";
import { FlipPill, useFlipPill } from "@/components/landing/FlipPill";
import { McpBrandIcon } from "@/components/icons/ChannelIcons";
import { Check, Copy, Terminal } from "lucide-react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";

export function HeroPrompt() {
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const { groupRef: presetGroupRef, flipId, updateWithFlip } = useFlipPill();
  const [activePresetId, setActivePresetId] = useState<HeroPresetId>(HERO_PRESETS[0].id);
  const [prompt, setPrompt] = useState(HERO_PRESETS[0].prompt);
  const [copiedCli, setCopiedCli] = useState(false);
  const activePreset = HERO_PRESETS.find((preset) => preset.id === activePresetId) ?? HERO_PRESETS[0];

  const copyCliCommand = () => {
    void navigator.clipboard?.writeText("npx crucible-quant-cli backtest SPY --period 5y --market US");
    setCopiedCli(true);
    setTimeout(() => setCopiedCli(false), 2000);
  };

  useGSAP(() => {
    gsap.registerPlugin(ScrollTrigger);

    const workspace = workspaceRef.current;
    if (!workspace) return;

    const motion = gsap.matchMedia();
    motion.add("(prefers-reduced-motion: no-preference)", () => {
      gsap.fromTo(
        workspace,
        { scale: 0.93, y: 50 },
        {
          scale: 1,
          y: 0,
          ease: "none",
          scrollTrigger: {
            trigger: workspace,
            start: "top bottom",
            end: "bottom center",
            scrub: 0.6,
          },
        },
      );
    });
    motion.add("(prefers-reduced-motion: reduce)", () => {
      gsap.set(workspace, { clearProps: "transform" });
    });

    return () => motion.revert();
  }, { scope: containerRef });

  const selectPreset = (preset: HeroPreset) => {
    if (preset.id === activePresetId) return;
    updateWithFlip(() => {
      setActivePresetId(preset.id);
      setPrompt(preset.prompt);
    });
  };

  const buildStrategy = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanPrompt = prompt.trim();

    if (cleanPrompt) {
      try {
        sessionStorage.setItem("qp_initial_prompt", cleanPrompt);
        localStorage.setItem("crucible_draft_prompt", cleanPrompt);
      } catch {
        // Navigation still works when browser storage is unavailable.
      }
    }

    router.push(
      cleanPrompt
        ? `/builder?prompt=${encodeURIComponent(cleanPrompt)}&autogenerate=true`
        : "/builder",
    );
  };

  return (
    <div ref={containerRef} className="w-full">
      <div data-hero-prompt-bar>
        <form
          onSubmit={buildStrategy}
          className="mx-auto mt-5 flex max-w-2xl items-center rounded-lg border border-white/10 bg-[#111114] p-2 transition-colors focus-within:border-white/[0.16] hover:border-white/[0.16] md:mt-6"
        >
          <label htmlFor="strategy-prompt" className="sr-only">
            Describe a trading strategy or portfolio rule
          </label>
          <input
            id="strategy-prompt"
            type="text"
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            placeholder="e.g. Buy NVDA on 20 EMA pullback with 3% stop loss..."
            className="min-w-0 flex-1 bg-transparent px-3 py-2 text-sm text-white placeholder:text-[#8E8E96] focus:outline-none"
          />
          <button
            type="submit"
            className="shrink-0 rounded-md bg-white px-4 py-2 text-sm font-medium text-[#08080A] transition-colors hover:bg-[#E4E4E7]"
          >
            Build
          </button>
        </form>

        <div ref={presetGroupRef} className="mt-3 flex flex-wrap items-center justify-center gap-2">
          {HERO_PRESETS.map((preset) => {
            const isActive = preset.id === activePresetId;

            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => selectPreset(preset)}
                className={`relative isolate min-h-11 rounded-md border border-white/[0.08] bg-[#111114] px-3 py-2 font-sans text-[10px] tabular-nums transition-colors sm:min-h-9 sm:py-1.5 sm:text-xs ${
                  isActive
                    ? "text-white"
                    : "text-[#A1A1AA] hover:border-white/[0.16] hover:text-white"
                }`}
              >
                {isActive && <FlipPill flipId={flipId} className="rounded-md border border-white/[0.16] bg-white/[0.06]" />}
                <span className="relative z-10">{preset.label}</span>
              </button>
            );
          })}

          <span className="hidden h-4 w-px bg-white/10 sm:inline-block" aria-hidden="true" />

          <Link
            href="/mcp"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-indigo-500/30 bg-indigo-500/10 px-3 py-2 font-sans text-[10px] font-medium text-indigo-300 transition-colors hover:border-indigo-400/50 hover:bg-indigo-500/15 hover:text-white sm:min-h-9 sm:py-1.5 sm:text-xs"
          >
            <McpBrandIcon className="h-3.5 w-3.5 text-[#818CF8]" />
            <span>Zero-Auth MCP</span>
          </Link>

          <button
            type="button"
            onClick={copyCliCommand}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-amber-500/30 bg-[#111114] px-3 py-2 font-mono text-[10px] text-amber-300 transition-colors hover:border-amber-400/60 hover:text-white sm:min-h-9 sm:py-1.5 sm:text-xs cursor-pointer"
            title="Copy Crucible CLI command (zero-auth)"
          >
            <Terminal className="h-3.5 w-3.5 text-amber-400" />
            <span>npx crucible-quant-cli backtest SPY</span>
            {copiedCli ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3 text-zinc-400" />}
          </button>
        </div>
      </div>

      <div ref={workspaceRef} className="mt-6 w-full md:mt-8">
        <HeroWorkspace preset={activePreset} />
      </div>
    </div>
  );
}