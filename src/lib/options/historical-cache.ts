/**
 * Local SQLite Historical Options Cache (`options_bars_cache`)
 * ============================================================
 * Persistent SQLite cache keyed by (provider, market, contract_symbol, timeframe, timestamp)
 * so repeat multi-leg options backtests execute in milliseconds without re-fetching
 * already-cached date ranges.
 *
 * Gracefully falls back to an in-memory cache on runtimes (e.g. AWS Node 20
 * or read-only containers) where `node:sqlite` is unavailable.
 */

import fs from 'node:fs';
import path from 'node:path';

export interface CachedOptionBar {
  provider: string;
  market: 'US' | 'INDIA';
  contract_symbol: string;
  underlying: string;
  timeframe: string;
  timestamp: string;
  open: number;
  high: number;
  low: number;
  close: number;
  bid?: number | null;
  ask?: number | null;
  iv?: number | null;
  oi?: number | null;
  volume?: number | null;
  spot?: number | null;
  strike: number;
  expiry: string;
  option_type: 'CE' | 'PE';
  provenance?: 'REAL_HISTORICAL_BARS' | 'MODELLED_IV_SURFACE';
}

let _db: any = null;
let _dbPathLoaded: string | null = null;
let _sqliteUnavailable = false;
const _memoryCache = new Map<string, CachedOptionBar>();

function memoryKey(b: CachedOptionBar): string {
  return `${b.provider}|${b.market}|${b.contract_symbol}|${b.timeframe}|${b.timestamp}`;
}

export function getOptionsSqliteDb(): any | null {
  if (_sqliteUnavailable) return null;

  const dbPath =
    process.env.SQLITE_DB_PATH?.trim() ||
    path.join(process.cwd(), 'data', 'crucible-local.db');
  if (_db && _dbPathLoaded === dbPath) return _db;

  try {
    const dir = path.dirname(dbPath);
    if (dbPath !== ':memory:' && !fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    const sqliteModuleName = 'node:' + 'sqlite';
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { DatabaseSync } = require(sqliteModuleName);
    _db = new DatabaseSync(dbPath);
    _dbPathLoaded = dbPath;

    _db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS options_bars_cache (
        provider TEXT NOT NULL,
        market TEXT NOT NULL,
        contract_symbol TEXT NOT NULL,
        underlying TEXT NOT NULL,
        timeframe TEXT NOT NULL,
        timestamp TEXT NOT NULL,
        open REAL NOT NULL,
        high REAL NOT NULL,
        low REAL NOT NULL,
        close REAL NOT NULL,
        bid REAL,
        ask REAL,
        iv REAL,
        oi REAL,
        volume REAL,
        spot REAL,
        strike REAL NOT NULL,
        expiry TEXT NOT NULL,
        option_type TEXT NOT NULL,
        provenance TEXT NOT NULL DEFAULT 'REAL_HISTORICAL_BARS',
        updated_at TEXT NOT NULL,
        PRIMARY KEY (provider, market, contract_symbol, timeframe, timestamp)
      );
      CREATE INDEX IF NOT EXISTS idx_opt_cache_lookup
        ON options_bars_cache (provider, market, underlying, expiry, timeframe, timestamp);
    `);

    return _db;
  } catch {
    _sqliteUnavailable = true;
    _db = null;
    return null;
  }
}

export function upsertCachedOptionBars(bars: CachedOptionBar[]): number {
  if (!bars.length) return 0;
  const db = getOptionsSqliteDb();
  if (!db) {
    for (const b of bars) {
      _memoryCache.set(memoryKey(b), {
        ...b,
        provenance: b.provenance || 'REAL_HISTORICAL_BARS',
      });
    }
    return bars.length;
  }

  const now = new Date().toISOString();
  const stmt = db.prepare(`
    INSERT INTO options_bars_cache (
      provider, market, contract_symbol, underlying, timeframe, timestamp,
      open, high, low, close, bid, ask, iv, oi, volume, spot,
      strike, expiry, option_type, provenance, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (provider, market, contract_symbol, timeframe, timestamp)
    DO UPDATE SET
      open = excluded.open,
      high = excluded.high,
      low = excluded.low,
      close = excluded.close,
      bid = excluded.bid,
      ask = excluded.ask,
      iv = excluded.iv,
      oi = excluded.oi,
      volume = excluded.volume,
      spot = excluded.spot,
      provenance = excluded.provenance,
      updated_at = excluded.updated_at
  `);

  db.exec('BEGIN');
  try {
    for (const b of bars) {
      stmt.run(
        b.provider,
        b.market,
        b.contract_symbol,
        b.underlying,
        b.timeframe,
        b.timestamp,
        b.open,
        b.high,
        b.low,
        b.close,
        b.bid ?? null,
        b.ask ?? null,
        b.iv ?? null,
        b.oi ?? null,
        b.volume ?? null,
        b.spot ?? null,
        b.strike,
        b.expiry,
        b.option_type,
        b.provenance || 'REAL_HISTORICAL_BARS',
        now
      );
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return bars.length;
}

export function getCachedOptionBars(query: {
  provider?: string;
  market: 'US' | 'INDIA';
  underlying?: string;
  contractSymbol?: string;
  expiry?: string;
  timeframe: string;
  startTs?: string;
  endTs?: string;
}): CachedOptionBar[] {
  const db = getOptionsSqliteDb();
  if (!db) {
    const out: CachedOptionBar[] = [];
    const upperUnderlying = query.underlying ? query.underlying.toUpperCase() : null;
    for (const b of _memoryCache.values()) {
      if (b.market !== query.market || b.timeframe !== query.timeframe) continue;
      if (query.provider && b.provider !== query.provider) continue;
      if (upperUnderlying && b.underlying.toUpperCase() !== upperUnderlying) continue;
      if (query.contractSymbol && b.contract_symbol !== query.contractSymbol) continue;
      if (query.expiry && b.expiry !== query.expiry) continue;
      if (query.startTs && b.timestamp < query.startTs) continue;
      if (query.endTs && b.timestamp > query.endTs) continue;
      out.push(b);
    }
    return out.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  }

  const clauses: string[] = ['market = ?', 'timeframe = ?'];
  const params: any[] = [query.market, query.timeframe];

  if (query.provider) {
    clauses.push('provider = ?');
    params.push(query.provider);
  }
  if (query.underlying) {
    clauses.push('underlying = ?');
    params.push(query.underlying.toUpperCase());
  }
  if (query.contractSymbol) {
    clauses.push('contract_symbol = ?');
    params.push(query.contractSymbol);
  }
  if (query.expiry) {
    clauses.push('expiry = ?');
    params.push(query.expiry);
  }
  if (query.startTs) {
    clauses.push('timestamp >= ?');
    params.push(query.startTs);
  }
  if (query.endTs) {
    clauses.push('timestamp <= ?');
    params.push(query.endTs);
  }

  const sql = `SELECT * FROM options_bars_cache WHERE ${clauses.join(' AND ')} ORDER BY timestamp ASC`;
  return db.prepare(sql).all(...params) as CachedOptionBar[];
}

export function clearOptionsBarsCache(): void {
  const db = getOptionsSqliteDb();
  if (!db) {
    _memoryCache.clear();
    return;
  }
  db.exec('DELETE FROM options_bars_cache');
}
