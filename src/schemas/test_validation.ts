import fs from 'fs';
import path from 'path';
import { StrategyMasterSchema } from './masterSchema';

const docsDir = path.resolve(process.cwd(), 'docs/schemas');
const exampleFiles = [
  'example_nifty_iron_condor.json',
  'example_banknifty_0920_straddle.json',
  'example_equity_orb_volume.json',
  'example_futures_oi_trend.json'
];

let allPassed = true;

console.log('--- Starting Zod Schema Validation ---');
for (const file of exampleFiles) {
  const filePath = path.join(docsDir, file);
  if (!fs.existsSync(filePath)) {
    console.error(`❌ File missing: ${file}`);
    allPassed = false;
    continue;
  }

  try {
    const rawData = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    StrategyMasterSchema.parse(rawData);
    console.log(`✅ [Zod Validated]: ${file}`);
  } catch (err: any) {
    console.error(`❌ [Zod Failed]: ${file}`);
    console.error(JSON.stringify(err.errors || err.message, null, 2));
    allPassed = false;
  }
}

if (!allPassed) {
  process.exit(1);
}
console.log('--- 4/4 Zod Schemas Validated Successfully ---');
