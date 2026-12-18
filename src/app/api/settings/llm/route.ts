import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createServiceClient } from '@/lib/supabase/service';
import { isSelfHosted, LOCAL_USER_ID } from '@/lib/self-hosted';

export const dynamic = 'force-dynamic';

const TABLE_NAME = 'user_llm_settings';

export async function GET() {
  try {
    let userId = LOCAL_USER_ID;
    if (!isSelfHosted()) {
      const supabase = await createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user?.id) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }
      userId = user.id;
    }

    const db = createServiceClient();
    const { data } = await db
      .from(TABLE_NAME)
      .select('provider, base_url, model, api_key, updated_at')
      .eq('user_id', userId)
      .maybeSingle();

    return NextResponse.json({
      success: true,
      config: data
        ? {
            provider: data.provider || 'nvidia',
            baseUrl: data.base_url || 'https://integrate.api.nvidia.com/v1',
            model: data.model || 'meta/llama-3.1-70b-instruct',
            hasApiKey: Boolean(data.api_key && String(data.api_key).trim().length > 0),
            updatedAt: data.updated_at || null,
          }
        : null,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Failed to read LLM settings' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    let userId = LOCAL_USER_ID;
    if (!isSelfHosted()) {
      const supabase = await createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user?.id) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }
      userId = user.id;
    }

    const body = await req.json().catch(() => ({}));
    const provider = String(body.provider || 'nvidia').trim().toLowerCase();
    const apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
    const baseUrl = typeof body.baseUrl === 'string' ? body.baseUrl.trim() : '';
    const model = typeof body.model === 'string' ? body.model.trim() : '';

    const db = createServiceClient();
    const now = new Date().toISOString();

    await db.from(TABLE_NAME).upsert({
      id: `llm_${userId}`,
      user_id: userId,
      provider,
      api_key: apiKey,
      base_url: baseUrl,
      model,
      updated_at: now,
    });

    return NextResponse.json({
      success: true,
      provider,
      baseUrl,
      model,
      hasApiKey: apiKey.length > 0,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Failed to save LLM settings' }, { status: 500 });
  }
}
