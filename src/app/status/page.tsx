"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Activity, ArrowLeft, Clock, RefreshCw, Server } from "lucide-react";

type ProbeState = "loading" | "healthy" | "unhealthy" | "unavailable";

interface HealthComponent {
  status?: "UP" | "DOWN" | "DEGRADED";
  latencyMs?: number;
  details?: string;
}

interface HealthPayload {
  status?: "HEALTHY" | "UNHEALTHY";
  service?: string;
  timestamp?: string;
  latencyMs?: number;
  components?: Record<string, HealthComponent>;
}

const COMPONENT_LABELS: Record<string, string> = {
  database: "Database connectivity",
  email: "Email configuration",
  system: "Application runtime",
};

const UNMONITORED_COMPONENTS = [
  "Furnace compiler and backtesting services",
  "Market data feeds",
  "Broker API connectivity and order routing",
  "Incident and maintenance history",
  "Historical uptime and service-level objectives",
];

export default function StatusPage() {
  const [probeState, setProbeState] = useState<ProbeState>("loading");
  const [health, setHealth] = useState<HealthPayload | null>(null);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  const [displayTime, setDisplayTime] = useState("");
  const requestSequence = useRef(0);

  const refreshHealth = useCallback(async () => {
    const sequence = ++requestSequence.current;
    setProbeState("loading");
    try {
      const response = await fetch("/api/health", {
        cache: "no-store",
        headers: { Accept: "application/json" },
      });
      const payload = (await response.json()) as HealthPayload;
      if (sequence !== requestSequence.current) return;
      setHealth(payload);
      setCheckedAt(new Date().toISOString());
      if (!response.ok || payload.status === "UNHEALTHY") {
        setProbeState("unhealthy");
      } else if (payload.status === "HEALTHY") {
        setProbeState("healthy");
      } else {
        setProbeState("unavailable");
      }
    } catch {
      if (sequence !== requestSequence.current) return;
      setHealth(null);
      setCheckedAt(new Date().toISOString());
      setProbeState("unavailable");
    }
  }, []);

  useEffect(() => {
    void refreshHealth();
    const timer = window.setInterval(() => {
      setDisplayTime(
        new Date().toLocaleTimeString("en-US", {
          timeZone: "UTC",
          hour12: false,
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        }) + " UTC"
      );
    }, 1000);
    return () => {
      requestSequence.current += 1;
      window.clearInterval(timer);
    };
  }, [refreshHealth]);

  const banner =
    probeState === "healthy"
      ? {
          title: "Application health probe returned HEALTHY",
          detail: "This result covers only the checks implemented by /api/health. It is not a platform-wide availability claim.",
          color: "text-emerald-500",
          dot: "bg-emerald-500",
        }
      : probeState === "unhealthy"
        ? {
            title: "Application health probe reported a problem",
            detail: "One or more implemented health checks failed or the endpoint returned an unhealthy response.",
            color: "text-rose-500",
            dot: "bg-rose-500",
          }
        : probeState === "loading"
          ? {
              title: "Checking application health",
              detail: "Waiting for the current /api/health response. Other services remain unmonitored.",
              color: "text-[var(--qp-text-muted)]",
              dot: "bg-[var(--qp-text-dim)]",
            }
          : {
              title: "Application health status unavailable",
              detail: "The current probe could not be interpreted or reached. No operational status is inferred for other services.",
              color: "text-amber-500",
              dot: "bg-amber-500",
            };

  return (
    <div className="min-h-screen bg-[var(--qp-bg)] text-[var(--qp-text)] font-sans p-6 sm:p-10 max-w-5xl mx-auto space-y-8 transition-colors">
      <header className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-[var(--qp-border)] pb-6">
        <div className="flex items-center gap-4">
          <Link
            className="p-2 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] hover:border-[var(--qp-border-hover)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] transition-colors apple-press"
            href="/"
            title="Return to Home"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-[var(--qp-text-muted)]" />
              <h1 className="text-xl font-bold tracking-tight">Application Health</h1>
            </div>
            <p className="text-xs text-[var(--qp-text-muted)] mt-1">
              A point-in-time report from the implemented <code>/api/health</code> probe.
            </p>
          </div>
        </div>
        <button
          onClick={() => void refreshHealth()}
          disabled={probeState === "loading"}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--qp-surface)] border border-[var(--qp-border)] hover:border-[var(--qp-border-hover)] text-[var(--qp-text-muted)] hover:text-[var(--qp-text)] text-xs transition-colors cursor-pointer apple-press disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${probeState === "loading" ? "animate-spin" : ""}`} />
          <span>Refresh health probe</span>
        </button>
      </header>

      <section className="p-6 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className={`w-2.5 h-2.5 rounded-full mt-1.5 shrink-0 ${banner.dot}`} />
          <div>
            <h2 className={`text-base font-bold ${banner.color}`}>{banner.title}</h2>
            <p className="text-xs text-[var(--qp-text-muted)] mt-1 max-w-2xl leading-relaxed">{banner.detail}</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 text-xs font-sans text-[var(--qp-text-dim)] shrink-0">
          <Clock className="w-3.5 h-3.5" />
          <span>{displayTime || "UTC clock loading…"}</span>
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex items-center gap-2 border-b border-[var(--qp-border)] pb-3">
          <Server className="w-4 h-4 text-[var(--qp-text-muted)]" />
          <h3 className="text-xs font-bold">Checks returned by this probe</h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {health?.components && Object.keys(health.components).length > 0 ? (
            Object.entries(health.components).map(([id, component]) => (
              <div key={id} className="p-4 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <h4 className="text-xs font-bold">{COMPONENT_LABELS[id] || id}</h4>
                  <span className="text-[10px] px-2 py-0.5 rounded bg-[var(--qp-bg-secondary)] border border-[var(--qp-border)] font-semibold uppercase font-sans">
                    {component.status || "UNKNOWN"}
                  </span>
                </div>
                <p className="text-[11px] text-[var(--qp-text-muted)]">
                  {component.details || "The probe returned no additional details."}
                </p>
                <p className="text-[10px] text-[var(--qp-text-dim)] font-sans border-t border-[var(--qp-border)] pt-2">
                  {typeof component.latencyMs === "number"
                    ? `Observed by this probe: ${component.latencyMs} ms`
                    : "No component latency was returned."}
                </p>
              </div>
            ))
          ) : (
            <div className="md:col-span-2 p-4 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] text-xs text-[var(--qp-text-muted)]">
              Component details are not available from the latest response. Their status is unknown, not operational.
            </div>
          )}
        </div>
        <div className="p-4 rounded-xl bg-[var(--qp-surface)] border border-[var(--qp-border)] text-[11px] font-sans text-[var(--qp-text-muted)] space-y-1">
          <p>Probe result: <strong className="text-[var(--qp-text)]">{health?.status || "UNKNOWN"}</strong></p>
          <p>Reported service: {health?.service || "Not returned"}</p>
          <p>Endpoint-reported latency: {typeof health?.latencyMs === "number" ? `${health.latencyMs} ms` : "Not returned"}</p>
          <p>Last browser refresh: {checkedAt || "Not completed"}</p>
          <p>Endpoint timestamp: {health?.timestamp || "Not returned"}</p>
        </div>
      </section>

      <section className="p-5 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] space-y-3">
        <h3 className="text-xs font-bold">Not monitored by this page</h3>
        <p className="text-xs text-[var(--qp-text-muted)] leading-relaxed">
          The application health endpoint does not establish the status of the following areas. No uptime, incident, latency, execution, or readiness claim is made for them.
        </p>
        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-[var(--qp-text-muted)]">
          {UNMONITORED_COMPONENTS.map((component) => (
            <li key={component} className="flex items-start justify-between gap-3 p-3 rounded-lg border border-[var(--qp-border)]">
              <span>{component}</span>
              <span className="font-sans text-[10px] uppercase shrink-0">Unknown</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="p-5 rounded-2xl bg-[var(--qp-surface)] border border-[var(--qp-border)] text-xs text-[var(--qp-text-muted)] leading-relaxed">
        <h3 className="text-[var(--qp-text)] font-semibold mb-2">Scope and limitations</h3>
        <p>
          Values on this page are copied from the latest health response and are not independent measurements of broker or exchange performance. This page does not publish historical uptime, active incidents, maintenance history, or regulatory verification because those records are not connected to a monitored source here.
        </p>
      </section>

      <div className="text-center text-[11px] text-[var(--qp-text-dim)] font-sans pt-4 flex flex-wrap items-center justify-center gap-4">
        <Link href="/" className="hover:text-[var(--qp-text)] transition-colors">Crucible Home</Link>
        <span>•</span>
        <Link href="/about" className="hover:text-[var(--qp-text)] transition-colors">About Crucible</Link>
        <span>•</span>
        <Link href="/terms" className="hover:text-[var(--qp-text)] transition-colors">Terms of Service</Link>
        <span>•</span>
        <Link href="/privacy" className="hover:text-[var(--qp-text)] transition-colors">Privacy Policy</Link>
        <span>•</span>
        <Link href="/security" className="hover:text-[var(--qp-text)] transition-colors">Security Architecture</Link>
      </div>
    </div>
  );
}
