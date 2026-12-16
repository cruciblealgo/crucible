"use client";

import React from "react";
import Link from "next/link";
import { ExternalLink, ShieldCheck } from "lucide-react";
import { LEGAL_ENTITY } from "@/config/legalConfig";
import { LinkedInIcon } from "@/components/brand/LinkedInIcon";

interface FounderLeadershipSectionProps {
  id?: string;
  className?: string;
  compact?: boolean;
}

/**
 * Compact governance strip — sits just above the footer.
 * Preserves all statutory data (CIN, founder, entity) without
 * consuming landing-page real estate.
 */
export function FounderLeadershipSection({
  id = "leadership",
  className = "",
}: FounderLeadershipSectionProps) {
  return (
    <section id={id} className={`${className}`}>
      <div className="rounded-2xl border border-[var(--qp-border)] bg-[var(--qp-surface)] px-5 py-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-0 sm:justify-between">
          {/* Left: entity identity */}
          <div className="flex items-center gap-3 min-w-0 flex-wrap">
            <span className="flex items-center gap-1.5 text-xs text-[var(--qp-text-dim)] shrink-0">
              <ShieldCheck className="w-3.5 h-3.5 text-[var(--qp-text-muted)] shrink-0" />
              <span className="text-[var(--qp-text)] font-medium">Registered Entity</span>
            </span>
            <span className="hidden sm:block text-[var(--qp-border)] select-none">·</span>
            <span className="text-xs text-[var(--qp-text-muted)] truncate">
              {LEGAL_ENTITY.name}
            </span>
            <span className="hidden sm:block text-[var(--qp-border)] select-none">·</span>
            <span className="hidden sm:block text-xs text-[var(--qp-text-dim)] tabular-nums">
              CIN <span className="text-[var(--qp-text-muted)] font-semibold">{LEGAL_ENTITY.cin}</span>
            </span>
          </div>

          {/* Right: founder + links */}
          <div className="flex items-center gap-4 shrink-0">
            <span className="text-xs text-[var(--qp-text-dim)] font-sans">
              Engineered by{" "}
              <a
                href={LEGAL_ENTITY.founderLinkedIn}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition-colors inline-flex items-center gap-1"
              >
                <LinkedInIcon className="w-3 h-3 fill-current text-[#0A66C2]" />
                {LEGAL_ENTITY.founder}
                <ExternalLink className="w-2.5 h-2.5 opacity-50" />
              </a>
            </span>
            <Link
              href="/about"
              className="text-xs text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition-colors font-sans whitespace-nowrap font-medium"
            >
              Corporate Dossier
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
