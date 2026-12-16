import assert from 'node:assert/strict';
import { parseKiteCsv, parseKiteInstrumentMaster, findKiteCashInstrument, validateKitePriceAndQuantity } from '../src/lib/portfolio/kite-instrument-master';

const header = 'instrument_token,exchange_token,tradingsymbol,name,last_price,expiry,strike,tick_size,lot_size,instrument_type,segment,exchange';
const snapshot = parseKiteInstrumentMaster(`${header}\n256265,1001,NIFTY 50,"NIFTY 50",0,,0,0,0,EQ,INDICES,NSE\n408065,1594,INFY,"INFOSYS, LIMITED",0,,0,0.1,1,EQ,NSE,NSE\n595969,2328,CPSEETF,CPSE ETF,0,,0,0.01,1,EQ,NSE,NSE\n506625,1979,LMW,LMW,0,,0,1,1,EQ,NSE,NSE\n`, 'NSE', '2026-11-20T06:00:00.000Z');
assert.equal(snapshot.instruments.length, 3, 'Indices are not cash tradables');
assert.equal(snapshot.instruments[0].tradingsymbol, 'CPSEETF');
assert.equal(snapshot.instruments[1].name, 'INFOSYS, LIMITED', 'Quoted commas are preserved');
assert.equal(snapshot.instruments[1].tick_size, 0.1);
assert.equal(snapshot.content_hash.startsWith('sha256:'), true);
assert.equal(findKiteCashInstrument(snapshot, 'INFY').tick_size, 0.1);
validateKitePriceAndQuantity(findKiteCashInstrument(snapshot, 'INFY'), 1500.1, 1);
assert.throws(() => validateKitePriceAndQuantity(findKiteCashInstrument(snapshot, 'INFY'), 1500.05, 1), /tick size 0.1/);
validateKitePriceAndQuantity(findKiteCashInstrument(snapshot, 'LMW'), 100, 1);
assert.throws(() => findKiteCashInstrument(snapshot, 'NIFTY 50'), /NOT_CASH_TRADABLE/);
assert.throws(() => parseKiteInstrumentMaster('bad,header\n', 'NSE', '2026-11-20T06:00:00.000Z'), /SCHEMA_CHANGED/);
assert.throws(() => parseKiteInstrumentMaster(`${header}\n1,2,INFY,"unterminated,0,,0,0.05,1,EQ,NSE,NSE`, 'NSE', '2026-11-20T06:00:00.000Z'), /unterminated/);
assert.deepEqual(parseKiteCsv('a,"b""c",d\r\n'), [['a', 'b"c', 'd']]);
console.log('PASS: official CSV, cash/ETF identity, exact tick sizes and invalid-data rejection');
