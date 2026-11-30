#!/usr/bin/env node
/**
 * Audit rekonsiliasi ledger dari snapshot JSON state (read-only).
 *
 * Contoh:
 *   node scripts/audit-ledger-reconciliation.mjs --input backup.json
 *
 * Snapshot harus berisi shape AppState minimal:
 *   master.materials, transactions.receipts/usages/rejectLogs/stockAdjustments
 *
 * Exit code:
 *   0 = COCOK (tidak ada SELISIH)
 *   1 = ada SELISIH / input tidak valid
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

function arg(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const inputPath = arg('--input');
if (!inputPath) {
  console.error('Pemakaian: node scripts/audit-ledger-reconciliation.mjs --input <snapshot.json>');
  process.exit(1);
}

const absInput = resolve(process.cwd(), inputPath);
const raw = JSON.parse(readFileSync(absInput, 'utf8'));
const state = raw?.state ?? raw;
const tx = state?.transactions ?? {};

const bundle = await build({
  entryPoints: [resolve(process.cwd(), 'src/utils/reconciliationReport.ts')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  write: false,
  logLevel: 'silent',
  alias: {
    '@': resolve(process.cwd(), 'src')
  }
});

const code = bundle.outputFiles[0]?.text;
if (!code) {
  console.error('Gagal membundel reconciliationReport.ts');
  process.exit(1);
}

const moduleUrl = `data:text/javascript;base64,${Buffer.from(code, 'utf8').toString('base64')}`;
const { buildReconciliationReport } = await import(moduleUrl);

const report = buildReconciliationReport({
  master: { materials: state?.master?.materials ?? [] },
  transactions: {
    receipts: tx.receipts ?? [],
    usages: tx.usages ?? [],
    rejectLogs: tx.rejectLogs ?? [],
    stockAdjustments: tx.stockAdjustments ?? []
  }
});

const mismatches = report.rows.filter(row => row.status === 'SELISIH');
const summary = {
  input: absInput,
  rows: report.rows.length,
  mismatchCount: report.mismatchCount,
  totalDeltaKg: report.totalDeltaKg,
  mismatches: mismatches.slice(0, 50).map(row => ({
    materialId: row.materialId,
    materialName: row.materialName,
    area: row.area,
    lineId: row.lineId ?? null,
    balanceKg: row.balanceKg,
    lotKg: row.lotKg,
    deltaKg: row.deltaKg
  }))
};

console.log(JSON.stringify(summary, null, 2));
if (report.mismatchCount > 0) process.exit(1);
