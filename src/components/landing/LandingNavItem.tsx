"use client";

import Link from "next/link";
import { Tooltip as TooltipPrimitive } from "radix-ui";
import {
  ArrowUpRight,
  BookOpen,
  ChartPie,
  CreditCard,
  PencilLine,
} from "lucide-react";
import { McpBrandIcon, WhatsAppIcon } from "@/components/icons/ChannelIcons";
import styles from "./LandingNavItem.module.css";

type NavigationKind = "studio" | "portfolio" | "mcp" | "whatsapp" | "docs" | "pricing";

export type LandingNavItemProps = {
  label: string;
  href: string;
  kind: NavigationKind;
  tooltipTitle: string;
  description: string;
};

const navigationIcons = {
  studio: PencilLine,
  portfolio: ChartPie,
  mcp: McpBrandIcon,
  whatsapp: WhatsAppIcon,
  docs: BookOpen,
  pricing: CreditCard,
};

export function LandingNavItem({
  label,
  href,
  kind,
  tooltipTitle,
  description,
}: LandingNavItemProps) {
  const Icon = navigationIcons[kind];
  const isChannelLink = kind === "mcp" || kind === "whatsapp";

  return (
    <TooltipPrimitive.Root>
      <TooltipPrimitive.Trigger asChild>
        <Link
          href={href}
          className="inline-flex items-center gap-1.5 rounded-sm text-sm text-[#A1A1AA] outline-none transition-colors hover:text-white focus-visible:text-white focus-visible:ring-2 focus-visible:ring-white/40 focus-visible:ring-offset-4 focus-visible:ring-offset-[#08080A]"
        >
          {isChannelLink && (
            <Icon
              className={`h-3.5 w-3.5 ${kind === "mcp" ? "text-[#818CF8]" : ""}`}
            />
          )}
          <span>{label}</span>
        </Link>
      </TooltipPrimitive.Trigger>

      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          side="bottom"
          align="center"
          sideOffset={12}
          collisionPadding={16}
          className={styles.tooltip}
        >
          <div className={styles.header}>
            <span
              aria-hidden="true"
              className={`${styles.icon} ${kind === "mcp" ? styles.mcpIcon : ""}`}
            >
              <Icon className="h-4 w-4" />
            </span>
            <p className={styles.title}>{tooltipTitle}</p>
            <ArrowUpRight aria-hidden="true" className={styles.arrow} />
          </div>
          <p className={styles.description}>{description}</p>
          <TooltipPrimitive.Arrow className={styles.tooltipArrow} />
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}
