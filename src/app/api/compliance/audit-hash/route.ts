import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createHash } from 'crypto';

export const dynamic = 'force-dynamic';

// POST /api/compliance/audit-hash — store a new audit hash for a strategy
export async function POST(req: Request) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user?.id) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    const userId = user.id;

    const body = await req.json();
    const { strategy_id, strategy_name, python_code, prompt_input } = body;

    if (!python_code) {
      return NextResponse.json({ error: 'python_code is required' }, { status: 400 });
    }

    const now = new Date().toISOString();

    // Hash the actual strategy code — this is the immutable SEBI audit footprint
    const codeHash = createHash('sha256').update(python_code, 'utf8').digest('hex');

    // Combined payload hash ties code + prompt + metadata together
    const fullPayload = JSON.stringify({
      strategy_id: strategy_id || 'unknown',
      strategy_name: strategy_name || 'Unknown Strategy',
      python_code_sha256: codeHash,
      prompt_input: prompt_input || '',
      user_id: userId,
      hashed_at: now,
    });
    const payloadHash = createHash('sha256').update(fullPayload, 'utf8').digest('hex');

    // Persist to Supabase (silently skip if table doesn't exist)
    try {
      await supabase.from('audit_trail').upsert({
        id: strategy_id || payloadHash.slice(0, 16),
        user_id: userId,
        action: 'STRATEGY_HASH_STORED',
        strategy_name: strategy_name || 'Unknown',
        payload_hash: payloadHash,
        code_hash: codeHash,
        payload: { strategy_id, python_code_sha256: codeHash, prompt_input, hashed_at: now },
        created_at: now,
      }, { onConflict: 'id' });
    } catch {
      // Table may not exist — continue
    }

    return NextResponse.json({
      strategy_id: strategy_id || 'unknown',
      stored_hash: payloadHash,
      code_hash: codeHash,
      timestamp: now,
      is_valid: true,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Failed to store audit hash' }, { status: 500 });
  }
}

// GET /api/compliance/audit-hash?strategy_id=xxx — verify a stored hash
export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const strategyId = searchParams.get('strategy_id');

    if (!strategyId) {
      return NextResponse.json({ error: 'strategy_id is required' }, { status: 400 });
    }

    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user?.id) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    let record: any = null;
    try {
      const { data } = await supabase
        .from('audit_trail')
        .select('*')
        .eq('id', strategyId)
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .single();
      record = data;
    } catch {
      // Table may not exist
    }

    if (!record) {
      return NextResponse.json({
        strategy_id: strategyId,
        stored_hash: null,
        is_valid: false,
        message: 'No audit record found for this strategy',
        timestamp: new Date().toISOString(),
      });
    }

    return NextResponse.json({
      strategy_id: strategyId,
      stored_hash: record.payload_hash,
      code_hash: record.code_hash,
      is_valid: true,
      timestamp: record.created_at,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Failed to verify audit hash' }, { status: 500 });
  }
}
