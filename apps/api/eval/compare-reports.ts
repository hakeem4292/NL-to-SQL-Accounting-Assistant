import fs from 'node:fs';
import { resolve } from 'node:path';
import type { EvalReport } from './run-eval';

export function buildComparisonMarkdown(reportA: EvalReport, reportB: EvalReport): string {
  const categories = Array.from(
    new Set([
      ...Object.keys(reportA.accuracyByCategory),
      ...Object.keys(reportB.accuracyByCategory),
    ]),
  );

  const labelA = `${reportA.model} (${reportA.date})`;
  const labelB = `${reportB.model} (${reportB.date})`;
  const accDelta = reportB.overallAccuracy - reportA.overallAccuracy;
  const latDelta = reportB.averageLatencyMs - reportA.averageLatencyMs;

  const lines: string[] = [
    '# Model Evaluation Comparison',
    '',
    `| Metric | ${labelA} | ${labelB} | Delta (B - A) |`,
    '| :--- | :---: | :---: | :---: |',
    `| Overall Accuracy | ${reportA.overallAccuracy.toFixed(1)}% (${reportA.passed}/${reportA.total}) | ${reportB.overallAccuracy.toFixed(1)}% (${reportB.passed}/${reportB.total}) | ${accDelta >= 0 ? '+' : ''}${accDelta.toFixed(1)}% |`,
    `| Average Latency | ${reportA.averageLatencyMs} ms | ${reportB.averageLatencyMs} ms | ${latDelta >= 0 ? '+' : ''}${latDelta} ms |`,
    `| Validator Rejections | ${reportA.validatorRejections} | ${reportB.validatorRejections} | ${reportB.validatorRejections - reportA.validatorRejections} |`,
    `| Self-Repairs | ${reportA.repairs} | ${reportB.repairs} | ${reportB.repairs - reportA.repairs} |`,
    `| Truncated Results | ${reportA.truncatedResults} | ${reportB.truncatedResults} | ${reportB.truncatedResults - reportA.truncatedResults} |`,
    '',
    '## Accuracy by Category',
    '',
    `| Category | ${labelA} | ${labelB} | Delta |`,
    '| :--- | :---: | :---: | :---: |',
  ];

  for (const cat of categories) {
    const a = reportA.accuracyByCategory[cat];
    const b = reportB.accuracyByCategory[cat];
    const aStr = a ? `${a.accuracy.toFixed(1)}% (${a.passed}/${a.total})` : '—';
    const bStr = b ? `${b.accuracy.toFixed(1)}% (${b.passed}/${b.total})` : '—';
    const delta =
      a && b
        ? `${b.accuracy - a.accuracy >= 0 ? '+' : ''}${(b.accuracy - a.accuracy).toFixed(1)}%`
        : '—';
    lines.push(`| ${cat} | ${aStr} | ${bStr} | ${delta} |`);
  }

  return lines.join('\n');
}

function main(): void {
  const args = process.argv.slice(2);
  const pathA = args[0];
  const pathB = args[1];
  if (!pathA || !pathB) {
    console.error(
      'Usage: tsx eval/compare-reports.ts <reportA.json> <reportB.json> [--out comparison.md]',
    );
    process.exit(1);
  }

  const outIdx = args.indexOf('--out');
  const outPath =
    outIdx !== -1 && args[outIdx + 1] ? resolve(process.cwd(), args[outIdx + 1]!) : null;

  const reportA = JSON.parse(fs.readFileSync(resolve(process.cwd(), pathA), 'utf8')) as EvalReport;
  const reportB = JSON.parse(fs.readFileSync(resolve(process.cwd(), pathB), 'utf8')) as EvalReport;

  const markdown = buildComparisonMarkdown(reportA, reportB);
  if (outPath) {
    fs.writeFileSync(outPath, markdown, 'utf8');
    console.log(`Comparison written to ${outPath}`);
  } else {
    console.log(markdown);
  }
}

if (require.main === module) {
  main();
}
