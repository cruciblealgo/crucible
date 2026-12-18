import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import {
  createMcpApiKey,
  listMcpApiKeys,
  revokeMcpApiKey,
} from '@/lib/mcp/server-auth';

export const dynamic = 'force-dynamic';

async function getAuthenticatedUserId(): Promise<string | null> {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return null;
  }

  return user.id;
}

export async function GET() {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const keys = await listMcpApiKeys(userId);
    return NextResponse.json({ success: true, keys });
  } catch (err: any) {
    console.error('[MCP Keys GET Error]:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to list MCP API keys' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json(
        { success: false, error: 'Invalid JSON request body' },
        { status: 400 }
      );
    }

    const rawName = typeof body.name === 'string' ? body.name.trim() : '';
    if (!rawName || rawName.length > 100) {
      return NextResponse.json(
        { success: false, error: 'Key name must be a non-empty string (max 100 characters)' },
        { status: 400 }
      );
    }

    let scopes: string[] | undefined;
    if (body.scopes !== undefined) {
      if (
        !Array.isArray(body.scopes) ||
        body.scopes.some((s: unknown) => typeof s !== 'string' || !s.trim())
      ) {
        return NextResponse.json(
          { success: false, error: 'scopes must be an array of non-empty strings' },
          { status: 400 }
        );
      }
      scopes = body.scopes.map((s: string) => s.trim());
    }

    const key = await createMcpApiKey(userId, rawName, scopes);
    return NextResponse.json({ success: true, key }, { status: 201 });
  } catch (err: any) {
    console.error('[MCP Keys POST Error]:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to create MCP API key' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      );
    }

    let keyId = req.nextUrl.searchParams.get('id')?.trim() || '';
    if (!keyId) {
      const body = await req.json().catch(() => null);
      if (body && typeof body.id === 'string') {
        keyId = body.id.trim();
      }
    }

    if (!keyId) {
      return NextResponse.json(
        { success: false, error: 'API key id is required' },
        { status: 400 }
      );
    }

    const revoked = await revokeMcpApiKey(userId, keyId);
    if (!revoked) {
      return NextResponse.json(
        { success: false, error: 'API key not found or already revoked' },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true, revoked: true, id: keyId });
  } catch (err: any) {
    console.error('[MCP Keys DELETE Error]:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to revoke MCP API key' },
      { status: 500 }
    );
  }
}
