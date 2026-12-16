import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { build } from 'esbuild';

const rootDir = process.cwd();
const outServer = path.join(rootDir, 'mcpb', 'server', 'index.cjs');
const distDir = path.join(rootDir, 'dist');
const outBundle = path.join(distDir, 'crucible.mcpb');

async function main() {
  fs.mkdirSync(path.dirname(outServer), { recursive: true });
  fs.mkdirSync(distDir, { recursive: true });

  console.log('[pack:mcpb] Bundling src/mcp/stdio-server.ts -> mcpb/server/index.cjs...');
  await build({
    entryPoints: [path.join(rootDir, 'src', 'mcp', 'stdio-server.ts')],
    bundle: true,
    platform: 'node',
    target: 'node20',
    format: 'cjs',
    outfile: outServer,
    minify: false,
    sourcemap: false,
    external: ['node:sqlite', 'pg-native'],
    alias: {
      '@': path.join(rootDir, 'src'),
    },
  });

  console.log('[pack:mcpb] Validating mcpb/manifest.json...');
  execSync('npx --yes @anthropic-ai/mcpb validate mcpb', {
    stdio: 'inherit',
    cwd: rootDir,
  });

  console.log('[pack:mcpb] Packing mcpb/ -> dist/crucible.mcpb...');
  execSync(`npx --yes @anthropic-ai/mcpb pack mcpb "${outBundle}"`, {
    stdio: 'inherit',
    cwd: rootDir,
  });

  console.log('[pack:mcpb] Done:', outBundle);
}

main().catch((err) => {
  console.error('[pack:mcpb] Failed:', err);
  process.exit(1);
});
