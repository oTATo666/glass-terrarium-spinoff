import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const SRC_DIR = path.join(ROOT, 'src');
const CHECK_OUTSOURCING = process.argv.includes('--check-outsourcing');

const PROTECTED_PREFIXES = [
  'src/types/',
  'src/core/',
  'src/network/',
  'src/main.ts',
  'src/ui/WebCanvasRenderer.ts',
  'docs/ARCHITECTURE.md',
  'package.json',
  'tsconfig.json',
  'vite.config.ts',
  'index.html',
  'scripts/',
];

const FORBIDDEN_PATTERNS = [
  { name: 'Math.random', regex: /\bMath\.random\b/g },
  { name: 'Date.now', regex: /\bDate\.now\b/g },
  { name: 'new Date()', regex: /\bnew\s+Date\s*\(/g },
  { name: 'performance.now', regex: /\bperformance\.now\b/g },
  { name: 'crypto.randomUUID', regex: /\bcrypto\.randomUUID\b/g },
  { name: ': any', regex: /:\s*any\b/g },
  { name: 'as any', regex: /\bas\s+any\b/g },
  { name: '<any>', regex: /<any>/g },
];

function collectTsFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTsFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts')) {
      results.push(full);
    }
  }
  return results;
}

function stripComments(source) {
  let out = '';
  let i = 0;
  const len = source.length;
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;
  let inLineComment = false;
  let inBlockComment = false;

  while (i < len) {
    const ch = source[i];
    const next = i + 1 < len ? source[i + 1] : '';

    if (inLineComment) {
      if (ch === '\n') {
        inLineComment = false;
        out += '\n';
      }
      i += 1;
      continue;
    }

    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i += 2;
      } else {
        if (ch === '\n') out += '\n';
        i += 1;
      }
      continue;
    }

    if (inSingle) {
      out += ch;
      if (ch === '\\' && i + 1 < len) {
        out += next;
        i += 2;
        continue;
      }
      if (ch === "'") inSingle = false;
      i += 1;
      continue;
    }

    if (inDouble) {
      out += ch;
      if (ch === '\\' && i + 1 < len) {
        out += next;
        i += 2;
        continue;
      }
      if (ch === '"') inDouble = false;
      i += 1;
      continue;
    }

    if (inTemplate) {
      out += ch;
      if (ch === '\\' && i + 1 < len) {
        out += next;
        i += 2;
        continue;
      }
      if (ch === '`') inTemplate = false;
      i += 1;
      continue;
    }

    if (ch === '/' && next === '/') {
      inLineComment = true;
      i += 2;
      continue;
    }

    if (ch === '/' && next === '*') {
      inBlockComment = true;
      i += 2;
      continue;
    }

    if (ch === "'") {
      inSingle = true;
      out += ch;
      i += 1;
      continue;
    }

    if (ch === '"') {
      inDouble = true;
      out += ch;
      i += 1;
      continue;
    }

    if (ch === '`') {
      inTemplate = true;
      out += ch;
      i += 1;
      continue;
    }

    out += ch;
    i += 1;
  }

  return out;
}

function getLineNumber(text, index) {
  let line = 1;
  for (let i = 0; i < index; i += 1) {
    if (text[i] === '\n') line += 1;
  }
  return line;
}

function normalizePosix(p) {
  return p.replace(/\\/g, '/').replace(/^\.\//, '');
}

function isProtectedPath(relPath) {
  const norm = normalizePosix(relPath);
  return PROTECTED_PREFIXES.some((prefix) =>
    prefix.endsWith('/') ? norm.startsWith(prefix) : norm === prefix,
  );
}

function runGitLines(args) {
  const raw = execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' });
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

const COPY_DATA_FILES = [
  'src/data/units.ts',
  'src/data/bosses.ts',
  'src/data/systems.ts',
  'src/data/copywriting.ts',
];

const COPY_FIELD_NAMES = new Set([
  'mechanismSummary',
  'counterSummary',
  'positiveSummary',
  'drawbackSummary',
  'flavorText',
  'triggerHint',
  'subtitle',
  'description',
  'redactedText',
  'teaserHook',
  'text',
]);

const FORBIDDEN_COPY_PATTERNS = [
  { name: 'params.*', regex: /\bparams\./g },
  { name: 'Bps/bps', regex: /[Bb]ps\b/g },
  { name: 'tick/ticks', regex: /\bticks?\b/gi },
  { name: 'ALL_CAPS_ENUM', regex: /\b[A-Z]{2,}_[A-Z0-9_]+\b/g },
  {
    name: 'STATUS_ENUM',
    regex: /\b(?:POLLUTED|SILENCE|SILENCED|SLOWED|INVINCIBLE|REVIVING|CRITICAL|PUDDLE|DIRECT|STUNNED|DISGUISED|ERASED|DEAD|ALIVE|NONE)\b/g,
  },
];

function scanPlayerFacingCopy(relPath, raw) {
  const found = [];
  const fieldRegex = new RegExp(
    `\\b(${Array.from(COPY_FIELD_NAMES).join('|')})\\s*:\\s*(['"\`])((?:\\\\.|(?!\\2)[\\s\\S])*?)\\2`,
    'g',
  );
  let fieldMatch = fieldRegex.exec(raw);
  while (fieldMatch !== null) {
    const fieldName = fieldMatch[1];
    const text = fieldMatch[3];
    const line = getLineNumber(raw, fieldMatch.index);
    for (const rule of FORBIDDEN_COPY_PATTERNS) {
      rule.regex.lastIndex = 0;
      const hit = rule.regex.exec(text);
      if (hit !== null) {
        found.push(
          `[COPY_LEAK] ${relPath}:${line} (${fieldName}) leaked "${hit[0]}" (${rule.name})`,
        );
      }
    }
    fieldMatch = fieldRegex.exec(raw);
  }
  return found;
}

const violations = [];

const files = collectTsFiles(SRC_DIR);
for (const filePath of files) {
  const relPath = normalizePosix(path.relative(ROOT, filePath));
  const raw = fs.readFileSync(filePath, 'utf8');
  const cleaned = stripComments(raw);

  for (const rule of FORBIDDEN_PATTERNS) {
    rule.regex.lastIndex = 0;
    let match = rule.regex.exec(cleaned);
    while (match !== null) {
      const line = getLineNumber(cleaned, match.index);
      violations.push(`[DETERMINISM/TYPE] ${relPath}:${line} forbidden pattern "${rule.name}"`);
      match = rule.regex.exec(cleaned);
    }
  }

  if (COPY_DATA_FILES.includes(relPath)) {
    violations.push(...scanPlayerFacingCopy(relPath, cleaned));
  }
}

let boundaryChecked = false;
if (CHECK_OUTSOURCING) {
  boundaryChecked = true;
  try {
    const changed = new Set([
      ...runGitLines(['diff', '--name-only', 'HEAD']),
      ...runGitLines(['ls-files', '--others', '--exclude-standard']),
    ]);
    for (const relPath of changed) {
      if (isProtectedPath(relPath)) {
        violations.push(`[BOUNDARY] Protected path modified by outsourcing: ${relPath}`);
      }
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    violations.push(`[BOUNDARY] Failed to inspect git status/diff: ${message}`);
  }
}

console.log(
  `[AUDIT] Scanned ${files.length} TS file(s) in src/` +
    (boundaryChecked ? ' + outsourcing boundary check.' : '.'),
);

if (violations.length > 0) {
  console.error(`[AUDIT] FAIL (${violations.length} violation(s)):`);
  for (const v of violations) {
    console.error(`  - ${v}`);
  }
  process.exit(1);
}

console.log('[AUDIT] PASS (0 violations).');
