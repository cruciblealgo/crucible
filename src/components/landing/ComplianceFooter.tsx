import Link from "next/link";
import { Mail, MapPin } from "lucide-react";
import { CrucibleLogo } from "@/components/brand/CrucibleLogo";
import { LEGAL_ENTITY } from "@/config/legalConfig";

export function ComplianceFooter() {
  return (
    <footer className="border-t border-white/[0.08] bg-[#08080A] px-6 pb-12 pt-14 text-[#A1A1AA]">
      <div className="mx-auto mb-12 grid max-w-7xl grid-cols-1 gap-8 text-sm md:grid-cols-4">
        <div className="space-y-3">
          <CrucibleLogo
            href="/"
            size="md"
            tone="dark"
            className="text-white"
          />
          <div className="space-y-1.5 text-xs leading-relaxed text-[#A1A1AA]">
            <p className="text-sm font-semibold text-white">{LEGAL_ENTITY.name}</p>
            <p className="text-xs text-[#A1A1AA]">
              Independent Quantitative Algorithmic Infrastructure
            </p>
            <div className="flex items-center gap-1.5 pt-0.5 text-xs font-medium text-white">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-[#8E8E96]" strokeWidth={1.5} />
              <span>{LEGAL_ENTITY.cityStateCountry}</span>
            </div>
            <p className="font-sans text-[11px] tabular-nums text-[#8E8E96]">
              CIN: <span className="font-medium text-white">{LEGAL_ENTITY.cin}</span>
            </p>
            <p className="text-xs text-[#A1A1AA]">
              Engineered by <strong className="font-semibold text-white">PRIYANKIT RAJ</strong> ({LEGAL_ENTITY.founderTitle})
            </p>
            <div className="space-y-1 pt-2 text-xs">
              <div className="flex items-center gap-1.5">
                <Mail className="h-3.5 w-3.5 shrink-0 text-[#8E8E96]" strokeWidth={1.5} />
                <a href={`mailto:${LEGAL_ENTITY.contactEmail}`} className="text-white hover:underline">
                  Contact Us: {LEGAL_ENTITY.contactEmail}
                </a>
              </div>
              <div className="flex items-center gap-1.5">
                <Mail className="h-3.5 w-3.5 shrink-0 text-[#8E8E96]" strokeWidth={1.5} />
                <a href={`mailto:${LEGAL_ENTITY.supportEmail}`} className="text-white hover:underline">
                  Support: {LEGAL_ENTITY.supportEmail}
                </a>
              </div>
            </div>
          </div>
        </div>

        <div>
          <h3 className="mb-3 text-xs font-semibold uppercase tracking-[0.08em] text-white">
            Navigation
          </h3>
          <ul className="space-y-2 text-xs">
            <li><Link className="text-[#A1A1AA] transition-colors hover:text-white" href="/docs">Platform Docs & Specifications</Link></li>
            <li><Link className="text-[#A1A1AA] transition-colors hover:text-white" href="/about">About Us & Leadership</Link></li>
            <li><Link className="text-[#A1A1AA] transition-colors hover:text-white" href="/deployments">Deployments & Live Bots</Link></li>
            <li><Link className="text-[#A1A1AA] transition-colors hover:text-white" href="/builder">Strategy Builder & Backtest</Link></li>
            <li><Link className="text-[#A1A1AA] transition-colors hover:text-white" href="/mcp">MCP Connector &amp; API Keys</Link></li>
            <li><a className="text-[#A1A1AA] transition-colors hover:text-white" href="#pricing">Open Source (AGPL-3.0)</a></li>
            <li><a className="text-[#A1A1AA] transition-colors hover:text-white" href="https://github.com/cruciblealgo/crucible" target="_blank" rel="noreferrer">GitHub Repository</a></li>
            <li><a className="text-[#A1A1AA] transition-colors hover:text-white" href="https://github.com/cruciblealgo/crucible/releases/latest/download/crucible.mcpb">Download crucible.mcpb</a></li>
          </ul>
        </div>

        <div>
          <h3 className="mb-3 text-xs font-semibold uppercase tracking-[0.08em] text-white">
            Legal & Compliance
          </h3>
          <ul className="space-y-2 text-xs">
            <li><Link className="text-[#A1A1AA] transition-colors hover:text-white" href="/terms">Terms of Service</Link></li>
            <li><Link className="text-[#A1A1AA] transition-colors hover:text-white" href="/privacy">Privacy Policy (DPDP Act 2023)</Link></li>
            <li><Link className="text-[#A1A1AA] transition-colors hover:text-white" href="/cookie-policy">Cookie Policy</Link></li>
            <li><Link className="text-[#A1A1AA] transition-colors hover:text-white" href="/refund-policy">Refund Policy</Link></li>
            <li><Link className="text-[#A1A1AA] transition-colors hover:text-white" href="/cancellation-policy">Cancellation Policy</Link></li>
            <li><Link className="text-[#A1A1AA] transition-colors hover:text-white" href="/security">Security & Vulnerability Disclosure</Link></li>
          </ul>
        </div>

        <div>
          <h3 className="mb-3 text-xs font-semibold uppercase tracking-[0.08em] text-white">
            Statutory Grievance Desk
          </h3>
          <div className="mb-3 space-y-1.5 rounded-xl border border-white/[0.08] bg-[#111114] p-3.5 text-xs">
            <div className="font-semibold text-white">Priyankit Raj</div>
            <div className="text-[11px] text-[#A1A1AA]">
              {LEGAL_ENTITY.founderTitle} · Grievance Contact
            </div>
            <div className="text-[11px] text-[#A1A1AA]">
              <a href={`mailto:${LEGAL_ENTITY.grievanceOfficer.email}`} className="transition-colors hover:text-white">
                {LEGAL_ENTITY.grievanceOfficer.email}
              </a>
            </div>
            <div className="border-t border-white/[0.08] pt-1.5 font-sans text-[11px] tabular-nums tracking-[-0.03em] text-[#8E8E96]">
              Turnaround: Ack &lt; 48h · Resolution &lt; 30d
            </div>
          </div>
          <ul className="space-y-2 text-xs">
            <li><Link href="/compliance" className="text-[#A1A1AA] transition-colors hover:text-white">SEBI Compliance Guidelines</Link></li>
            <li><Link href="/status" className="text-[#A1A1AA] transition-colors hover:text-white">Platform Telemetry Status</Link></li>
          </ul>
        </div>
      </div>

      <div className="mx-auto max-w-7xl space-y-2.5 rounded-xl border border-white/[0.08] bg-[#111114] p-5 text-xs leading-relaxed text-[#A1A1AA]">
        <p>
          <strong className="text-white">Market Risk Notice:</strong> Trading and systematic investing in cash equities and ETFs involves substantial capital and market risk. Past backtest performance does not guarantee future results.
        </p>
        <p>
          <strong className="text-white">Algorithmic & Technology Risk Disclosure:</strong> Automated and algorithmic trading involves distinct technology risks including internet latency, cloud gateway outages, third-party broker API rate limits/downtime, exchange disconnections, and algorithmic logic edge cases. Crucible provides quantitative infrastructure and execution software (vendor subordinate to the broker); it is not a SEBI-registered broker, RIA, or RA. Order execution, margin calls, and trading grievances are handled by your selected stock broker. Past backtest performance does not guarantee future profitability.
        </p>
        <p className="border-t border-white/[0.08] pt-2.5">
          <strong className="text-white">Independent Software Statement:</strong> Crucible provides quantitative research and broker-integration software. Broker and regulatory obligations depend on the user, broker, strategy, and workflow. Crucible does not claim a regulatory safe harbor, certification, or exemption. Review the applicable terms and obtain professional advice for your circumstances.
        </p>
      </div>

      <div className="mx-auto mt-8 flex max-w-7xl flex-col items-center justify-between gap-3 border-t border-white/[0.08] pt-6 text-xs text-[#8E8E96] md:flex-row">
        <div>© 2026 Crucible Technologies Private Limited. All rights reserved. · Mumbai, Maharashtra, India</div>
        <div className="flex flex-wrap items-center gap-4">
          <Link href="/privacy" className="transition-colors hover:text-white">Privacy Policy</Link>
          <Link href="/terms" className="transition-colors hover:text-white">Terms of Service</Link>
          <a href={`mailto:${LEGAL_ENTITY.contactEmail}`} className="text-[#A1A1AA] transition-colors hover:text-white">
            Contact Us ({LEGAL_ENTITY.contactEmail})
          </a>
          <span>Independent Software Vendor</span>
        </div>
      </div>
    </footer>
  );
}