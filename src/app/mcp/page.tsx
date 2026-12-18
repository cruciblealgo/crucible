import type { Metadata } from 'next';
import { McpPageClient } from '@/components/mcp/McpPageClient';
import { CANONICAL_BASE_URL } from '@/lib/canonical-url';

export const dynamic = 'force-dynamic';

const BASE_URL = CANONICAL_BASE_URL;

export const metadata: Metadata = {
  title: 'MCP Connector & API Keys',
  description:
    'Connect ChatGPT, Claude, Gemini, Cursor, Antigravity, or any MCP-compatible AI to Crucible via Streamable HTTP (/api/mcp/server) for live India & US market snapshots, portfolio summaries, daily cash-equity backtests, and read-only rebalance previews.',
  alternates: {
    canonical: `${BASE_URL}/mcp`,
  },
  robots: {
    index: true,
    follow: true,
  },
  openGraph: {
    title: 'Crucible Remote MCP Connector & API Keys',
    description:
      'Give Claude, ChatGPT, Gemini, and Cursor approved quantitative tools for India (NSE) & US (NYSE/NASDAQ) market snapshots, portfolio summaries, backtests, and staged rebalance previews.',
    url: `${BASE_URL}/mcp`,
    siteName: 'Crucible',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Crucible Remote MCP Connector & API Keys',
    description:
      'Connect any MCP-compatible AI agent to Crucible market data, portfolio summaries, daily cash-equity backtests, and staged rebalance previews.',
  },
};

export default function McpPage() {
  const mcpSchema = {
    '@context': 'https://schema.org',
    '@type': 'WebAPI',
    name: 'Crucible Remote MCP Server',
    description:
      'Model Context Protocol (MCP) Streamable HTTP JSON-RPC 2.0 server exposing read-only market snapshots, portfolio summaries, daily cash-equity backtests, and staged rebalance previews.',
    documentation: `${BASE_URL}/mcp`,
    termsOfService: `${BASE_URL}/terms`,
    provider: {
      '@type': 'Organization',
      name: 'Crucible Technologies Private Limited',
      url: BASE_URL,
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(mcpSchema) }}
      />
      <McpPageClient />
    </>
  );
}
