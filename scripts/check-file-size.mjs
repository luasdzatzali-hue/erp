import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

const MAX_LINES = 300;
const repoRoot = process.cwd();
const baseRef = process.env.BASE_REF || 'main';

function countLines(text) {
  const lines = text.split(/\r?\n/);
  if (lines[lines.length - 1] === '') lines.pop();
  return lines.length;
}

function toPosixPath(filePath) {
  return relative(repoRoot, filePath).split(sep).join('/');
}

function listSourceFiles() {
  const files = [];
  const walk = dir => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const fullPath = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (/\.tsx?$/.test(entry.name) && !entry.name.endsWith('.d.ts')) {
        files.push(toPosixPath(fullPath));
      }
    }
  };
  walk(join(repoRoot, 'src'));
  return files;
}

function gitOutput(args) {
  try {
    return execFileSync('git', args, {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    })
      .split('\n')
      .map(line => line.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

function baselineText(filePath) {
  const refs = baseRef.startsWith('origin/') ? [baseRef] : [baseRef, `origin/${baseRef}`];
  for (const ref of refs) {
    try {
      return execFileSync('git', ['show', `${ref}:${filePath}`], {
        cwd: repoRoot,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore']
      });
    } catch {
      continue;
    }
  }
  return null;
}

function changedSourceFiles() {
  const committed = gitOutput(['diff', '--name-only', '--diff-filter=ACMR', `${baseRef}...HEAD`]);
  const uncommitted = gitOutput(['diff', '--name-only', '--diff-filter=ACMR', 'HEAD']);
  const staged = gitOutput(['diff', '--name-only', '--diff-filter=ACMR', '--cached']);
  return [...new Set([...committed, ...uncommitted, ...staged])].filter(
    filePath => filePath.startsWith('src/') && /\.tsx?$/.test(filePath) && !filePath.endsWith('.d.ts')
  );
}

const files = process.argv.includes('--all') ? listSourceFiles() : changedSourceFiles();
const violations = [];
const legacy = [];

for (const filePath of files) {
  const currentLines = countLines(readFileSync(resolve(repoRoot, filePath), 'utf8'));
  if (currentLines <= MAX_LINES) continue;

  const baseline = baselineText(filePath);
  if (baseline === null) {
    violations.push(`${filePath}: ${currentLines} lines (new or missing baseline)`);
    continue;
  }

  const baselineLines = countLines(baseline);
  if (currentLines > baselineLines) {
    violations.push(
      `${filePath}: grew to ${currentLines} lines from baseline ${baselineLines}`
    );
    continue;
  }

  legacy.push(`${filePath}: ${currentLines} lines (baseline ${baselineLines}, not grown)`);
}

if (violations.length > 0) {
  process.stderr.write(`Source files violate the ${MAX_LINES}-line limit:\n`);
  for (const violation of violations.sort()) process.stderr.write(`- ${violation}\n`);
  process.exit(1);
}

process.stdout.write(
  `Checked ${files.length} source file(s); no new ${MAX_LINES}-line violations.\n`
);
if (legacy.length > 0) {
  process.stdout.write(`Touched legacy files already over the limit: ${legacy.length}.\n`);
}
