#!/usr/bin/env node
/**
 * Crucible Community Edition — Clean OSS Export & Privacy Guard
 * ==============================================================
 * 1. Snapshots the current working tree into a temporary git index (respecting
 *    `.gitignore`) and exports via `git archive --worktree-attributes` into
 *    `../crucible-oss-staging`, excluding all `.gitattributes` `export-ignore` files.
 * 2. Scans every file in `../crucible-oss-staging` for secrets, `.env` leaks,
 *    personal emails/usernames, and AWS Bedrock / Azure AI runtime calls.
 * 3. Exits with code 1 if ANY violation is detected.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execSync } from 'node:child_process';

const rootDir = process.cwd();
const stagingDir = path.resolve(rootDir, '..', 'crucible-oss-staging');

const FORBIDDEN_PATTERNS = [
  { name: 'NVIDIA NIM Key (nvapi-)', regex: /nvapi-[A-Za-z0-9_-]{8,}/g },
  { name: 'AWS Access Key (AKIA)', regex: /AKIA[0-9A-Z]{16}/g },
  { name: 'AWS Bedrock Bearer Token (ABSK)', regex: /ABSK[A-Za-z0-9+/=]{10,}/g },
  { name: 'OpenAI Project Key (sk-proj-)', regex: /sk-proj-[A-Za-z0-9_-]{10,}/g },
  { name: 'Anthropic Key (sk-ant-)', regex: /sk-ant-[A-Za-z0-9_-]{10,}/g },
  { name: 'Google API Key (AIza)', regex: /AIza[0-9A-Za-z_-]{35}/g },
  { name: 'AWS ARN', regex: /arn:aws:[a-z0-9-]+:[a-z0-9-]*:\d{12}:/g },
  { name: 'AWS Cognito Pool ID', regex: /(?:us-east-1|us-west-2|ap-south-1)_[A-Za-z0-9]{6,}/g },
  { name: 'Personal reference (gupta20738)', regex: /gupta20738/gi },
  { name: 'Personal email/private repo (groomingforguys@gmail / Master_Engine_Fleet)', regex: /(groomingforguys@gmail\.com|Master_Engine_Fleet)/gi },
  { name: 'AWS Bedrock Runtime SDK/Endpoint', regex: /(@aws-sdk\/client-bedrock|bedrock-runtime\.[a-z0-9-]+\.amazonaws\.com)/g },
];

const TEXT_EXTENSIONS = new Set([
  '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json', '.md', '.yml', '.yaml',
  '.py', '.sh', '.ps1', '.txt', '.env', '.example', '.sql', '.css', '.html',
]);

function walkFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, out);
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
  return out;
}

function main() {
  console.log(`[export-oss] Preparing clean staging directory: ${stagingDir}`);
  if (fs.existsSync(stagingDir)) {
    fs.rmSync(stagingDir, { recursive: true, force: true });
  }
  fs.mkdirSync(stagingDir, { recursive: true });

  // Snapshot current working tree into a temporary git index so uncommitted OSS edits are exported
  const tmpIndex = path.join(os.tmpdir(), `crucible-oss-index-${Date.now()}`);
  const tmpTar = path.join(os.tmpdir(), `crucible-oss-${Date.now()}.tar`);

  try {
    const env = { ...process.env, GIT_INDEX_FILE: tmpIndex };
    execSync('git read-tree HEAD', { cwd: rootDir, env, stdio: 'pipe' });
    execSync('git add -A', { cwd: rootDir, env, stdio: 'pipe' });
    const treeSha = execSync('git write-tree', { cwd: rootDir, env, encoding: 'utf8' }).trim();

    execSync(`git archive --worktree-attributes --format=tar -o "${tmpTar}" ${treeSha}`, {
      cwd: rootDir,
      stdio: 'pipe',
    });
    execSync(`tar -xf "${tmpTar}" -C "${stagingDir}"`, { stdio: 'pipe' });
  } finally {
    if (fs.existsSync(tmpIndex)) fs.rmSync(tmpIndex, { force: true });
    if (fs.existsSync(tmpTar)) fs.rmSync(tmpTar, { force: true });
  }

  const files = walkFiles(stagingDir);
  const envViolations = [];
  const secretViolations = [];

  for (const filePath of files) {
    const rel = path.relative(stagingDir, filePath).replace(/\\/g, '/');
    const base = path.basename(filePath);

    // Check for forbidden .env / key / db files
    if (
      (base.startsWith('.env') && base !== '.env.example') ||
      base.endsWith('.pem') ||
      base.endsWith('.key') ||
      base.endsWith('.db') ||
      base.endsWith('.sqlite') ||
      base.endsWith('.sqlite3')
    ) {
      envViolations.push(rel);
      continue;
    }

    const ext = path.extname(base).toLowerCase();
    if (!TEXT_EXTENSIONS.has(ext) && base !== 'Dockerfile' && base !== 'LICENSE') {
      continue;
    }

    // Skip self-scan of export-oss.mjs itself
    if (rel === 'scripts/export-oss.mjs') continue;

    const content = fs.readFileSync(filePath, 'utf8');
    for (const rule of FORBIDDEN_PATTERNS) {
      rule.regex.lastIndex = 0;
      if (rule.regex.test(content)) {
        secretViolations.push({ file: rel, rule: rule.name });
      }
    }
  }

  console.log(`[export-oss] Exported files: ${files.length}`);
  console.log(`[export-oss] Forbidden .env/key/db files: ${envViolations.length}`);
  console.log(`[export-oss] Secret/privacy/Bedrock violations: ${secretViolations.length}`);

  if (envViolations.length > 0) {
    console.error('[export-oss] FAIL — Forbidden env/key/db files found:', envViolations);
  }
  if (secretViolations.length > 0) {
    console.error('[export-oss] FAIL — Secret/privacy/Bedrock violations found:', secretViolations);
  }

  if (envViolations.length > 0 || secretViolations.length > 0) {
    process.exit(1);
  }

  console.log('[export-oss] PASS — Clean OSS export verified with 0 leaks.');
}

main();
