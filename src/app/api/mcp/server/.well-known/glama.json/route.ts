import { NextResponse } from 'next/server';

export async function GET() {
  return NextResponse.json(
    {
      $schema: 'https://glama.ai/mcp/schemas/connector.json',
      claim: 'glama_claim_d8dN8aiDKUQVovlYFVt2iyUdEzi6NQCO',
    },
    {
      status: 200,
      headers: {
        'Cache-Control': 'public, max-age=300',
      },
    }
  );
}
