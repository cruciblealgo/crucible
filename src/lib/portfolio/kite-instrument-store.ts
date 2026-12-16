import { createServiceClient } from '@/lib/supabase/service';
import { fetchKiteInstrumentMaster, parseKiteInstrumentMaster, type KiteInstrumentMasterSnapshot } from './kite-instrument-master';

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return '"' + str.replaceAll('"', '""') + '"';
  }
  return str;
}

export async function refreshKiteInstrumentMaster(exchange: 'NSE' | 'BSE') {
  const snapshot = await fetchKiteInstrumentMaster(exchange);
  const { data, error } = await createServiceClient().from('india_instrument_master_snapshots')
    .insert(snapshot).select('id,exchange,content_hash,fetched_at').maybeSingle();
  if (error) {
    // A duplicate content hash is a valid replay of the same official file.
    const { data: existing, error: readError } = await createServiceClient().from('india_instrument_master_snapshots')
      .select('id,exchange,content_hash,fetched_at').eq('exchange', exchange).eq('content_hash', snapshot.content_hash).maybeSingle();
    if (readError || !existing) throw new Error('KITE_INSTRUMENT_STORE_UNAVAILABLE: official evidence was not persisted.');
    return { snapshot, record: existing, replayed: true };
  }
  if (!data?.id) throw new Error('KITE_INSTRUMENT_STORE_UNAVAILABLE: no confirmed snapshot was returned.');
  return { snapshot, record: data, replayed: false };
}

export async function latestKiteInstrumentMaster(exchange: 'NSE' | 'BSE'): Promise<KiteInstrumentMasterSnapshot> {
  const { data, error } = await createServiceClient().from('india_instrument_master_snapshots')
    .select('*').eq('exchange', exchange).order('fetched_at', { ascending: false }).limit(1).maybeSingle();
  if (error || !data) throw new Error('KITE_INSTRUMENT_MASTER_REQUIRED: sync the official instrument master before basket review.');
  // Database roundtrip is validated against the strict CSV contract again.
  const header = 'instrument_token,exchange_token,tradingsymbol,name,last_price,expiry,strike,tick_size,lot_size,instrument_type,segment,exchange';
  const rows = (data.instruments || []).map((item: any) => {
    const fields = [
      item.instrument_token,
      item.exchange_token,
      item.tradingsymbol,
      item.name,
      '0',
      '',
      '',
      item.tick_size,
      item.lot_size,
      item.instrument_type,
      item.segment,
      item.exchange,
    ];
    return fields.map(escapeCsvCell).join(',');
  });

  return parseKiteInstrumentMaster(
    [header, ...rows].join('\n'),
    exchange,
    data.fetched_at,
    data.source_url,
  );
}
