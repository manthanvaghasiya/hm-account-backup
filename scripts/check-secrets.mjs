/**
 * Read-only secret scanner for tracked (default) or staged (--staged) files.
 * Cross-platform (Windows/Linux), zero external dependencies.
 *
 * SECURITY: NEVER prints matched secret values — outputs file:line [RULE] (key=...) only.
 *
 * Usage:
 *   node scripts/check-secrets.mjs
 *   node scripts/check-secrets.mjs --staged
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const isStaged = process.argv.includes('--staged');

const BINARY_EXT = /\.(png|jpe?g|gif|webp|ico|pdf|svg|woff2?|ttf|eot|zip|gz|tar|dump|bin)$/i;
const IGNORE_FILES = new Set(['package-lock.json', 'scripts/check-secrets.mjs']);

const RULES = [
  {
    name: 'POSTGRES_URL_WITH_CREDS',
    re: /postgres(?:ql)?:\/\/[^/\s:@]+:[^/\s@]+@[^\s"'`)]+/gi,
    allow: (m) => /user:password@host|localhost|template1|example\.com/i.test(m),
  },
  {
    name: 'PRIVATE_KEY_BLOCK',
    re: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/g,
  },
  {
    name: 'AWS_AKIA_KEY',
    re: /\bAKIA[0-9A-Z]{16}\b/g,
  },
  {
    name: 'GITHUB_TOKEN',
    re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}\b/g,
  },
  {
    name: 'API_SK_TOKEN',
    re: /\bsk-[A-Za-z0-9_-]{24,}\b/g,
  },
  {
    name: 'META_EAA_TOKEN',
    re: /\bEAA[A-Za-z0-9]{40,}\b/g,
  },
  {
    name: 'RENDER_YAML_HARDCODED_SECRET',
    re: /key:\s*(JWT_SECRET_KEY|R2_ACCOUNT_ID|AWS_ACCESS_KEY_ID|AWS_SECRET_ACCESS_KEY|R2_S3_ENDPOINT|R2_ACCESS_KEY_ID|R2_SECRET_ACCESS_KEY|DATABASE_URL|ESIGN_WEBHOOK_SECRET|LEEGALITY_AUTH_TOKEN|SIGNZY_API_KEY|WHATSAPP_CLOUD_TOKEN|MSG91_AUTH_KEY|SMS_WEBHOOK_SECRET|WHATSAPP_WEBHOOK_SECRET|INTERNAL_SYNC_SECRET|CRON_SECRET)\s*\r?\n\s*value:\s*(\S+)/gi,
  },
  {
    name: 'WORKFLOW_SECRET_FALLBACK',
    re: /\$\{(?:INPUT_)?(DATABASE_URL|AWS_KEY|AWS_SEC|AWS_ACCESS_KEY_ID|AWS_SECRET_ACCESS_KEY|R2_ACCOUNT_ID|JWT_SECRET_KEY):-[^}\s]+\}/gi,
  },
  {
    name: 'R2_ENDPOINT_WITH_ACCOUNT_ID',
    re: /https:\/\/[a-f0-9]{24,}\.r2\.cloudflarestorage\.com/gi,
  },
  {
    name: 'HEX_SECRET_ASSIGNMENT',
    re: /\b(JWT_SECRET_KEY|AWS_ACCESS_KEY_ID|AWS_SECRET_ACCESS_KEY|R2_ACCOUNT_ID|R2_ACCESS_KEY_ID|R2_SECRET_ACCESS_KEY|ESIGN_WEBHOOK_SECRET|LEEGALITY_AUTH_TOKEN|SIGNZY_API_KEY|WHATSAPP_CLOUD_TOKEN|MSG91_AUTH_KEY|INTERNAL_SYNC_SECRET|CRON_SECRET)\s*[:=]\s*["']?[A-Fa-f0-9]{24,}["']?/gi,
  },
  {
    name: 'HARDCODED_PASSWORD',
    re: /\b(password|pwd|passwd)\s*[:=]\s*["'](?!replace_|your_|change|<|\$|process\.env)[^"'\s]{8,}["']/gi,
    allow: (m) => /example|placeholder|dummy/i.test(m),
  },
];

function listFiles() {
  const cmd = isStaged
    ? 'git diff --cached --name-only --diff-filter=ACMR'
    : 'git ls-files';
  return execSync(cmd, { encoding: 'utf8' })
    .split(/\r?\n/)
    .map((f) => f.trim().replace(/\\/g, '/'))
    .filter((f) => f && !BINARY_EXT.test(f) && !IGNORE_FILES.has(f));
}

function readContent(relPath) {
  if (isStaged) {
    return execSync(`git show ":${relPath}"`, { encoding: 'utf8' });
  }
  const full = path.join(process.cwd(), relPath);
  if (!fs.existsSync(full)) return null;
  return fs.readFileSync(full, 'utf8');
}

const files = listFiles();
const findings = [];

for (const file of files) {
  if (/^\.env/.test(path.basename(file)) && path.basename(file) !== '.env.example') {
    findings.push(`${file}:1 [TRACKED_ENV_FILE]`);
    continue;
  }

  let text;
  try {
    text = readContent(file);
  } catch {
    continue;
  }
  if (text === null) continue;

  for (const rule of RULES) {
    rule.re.lastIndex = 0;
    let match;
    while ((match = rule.re.exec(text)) !== null) {
      if (rule.allow && rule.allow(match[0])) continue;
      const line = text.slice(0, match.index).split('\n').length;
      const keyName = match[1] ? ` (key=${match[1]})` : '';
      findings.push(`${file}:${line} [${rule.name}]${keyName}`);
      if (rule.name !== 'RENDER_YAML_HARDCODED_SECRET' && rule.name !== 'WORKFLOW_SECRET_FALLBACK') {
        break;
      }
    }
  }
}

if (findings.length > 0) {
  console.error(`SECRET CHECK FAILED (${findings.length} potential issue(s)) — values redacted:`);
  for (const item of findings) {
    console.error(`  - ${item}`);
  }
  process.exit(1);
}

console.log(`SECRET CHECK PASSED: ${files.length} ${isStaged ? 'staged' : 'tracked'} file(s) scanned, 0 hardcoded secrets detected.`);
