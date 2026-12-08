import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile } from '../core/compiler.js';
import type { CompilerPhase } from '../core/diagnostics.js';
import { roundMetric } from '../core/metrics.js';

export interface StatSummary {
  readonly mean: number;
  readonly stdDev: number;
  readonly min: number;
  readonly max: number;
}

export interface BenchmarkSizeResult {
  readonly targetLines: number;
  readonly actualLines: number;
  readonly codeLines: number;
  readonly totalTokens: number;
  readonly astNodeCount: number;
  readonly astDepth: number;
  readonly rounds: number;
  readonly lexerTimeMs: StatSummary;
  readonly parserTimeMs: StatSummary;
  readonly semanticTimeMs: StatSummary;
  readonly executionTimeMs: StatSummary;
  readonly totalTimeMs: StatSummary;
  readonly tokensPerSecond: StatSummary;
  readonly linesPerSecond: StatSummary;
}

export interface ErrorDetectionCase {
  readonly id: string;
  readonly description: string;
  readonly expectedPhase: CompilerPhase;
  readonly expectedCode: string;
  readonly expectedLine: number;
  readonly source: string;
  readonly inputs?: readonly string[];
  readonly maxSteps?: number;
}

export interface ErrorDetectionRow {
  readonly id: string;
  readonly injectedError: string;
  readonly expectedPhase: CompilerPhase;
  readonly detectedPhase: CompilerPhase | 'none';
  readonly expectedLine: number;
  readonly detectedLine: number | null;
  readonly expectedCode: string;
  readonly detectedCode: string | null;
  readonly emittedMessage: string;
  readonly status: 'Detectado' | 'Falhou';
}

export interface BenchmarkReport {
  readonly generatedAt: string;
  readonly nodeVersion: string;
  readonly rounds: number;
  readonly sizes: BenchmarkSizeResult[];
  readonly errorDetection: ErrorDetectionRow[];
}

export const DEFAULT_BENCHMARK_SIZES = [50, 500, 2000, 5000] as const;
export const DEFAULT_BENCHMARK_ROUNDS = 20;

/**
 * Gera um programa Cascata sintético, semanticamente válido e determinístico
 * com exatamente `targetLines` linhas (mínimo recomendado: 20 linhas).
 */
export function generateSyntheticProgram(targetLines: number): string {
  const safeTarget = Math.max(20, Math.floor(targetLines));
  const lines: string[] = [
    `// Programa sintetico Cascata (${safeTarget} linhas) para benchmark`,
    'const int DIVISOR = 2;',
    'int acumulador = 0;',
    'double media = 0.0;',
    'int[] historico = [0, 0, 0, 0];',
    'int[2][2] matriz = [[1, 2], [3, 4]];',
  ];

  // Reserva 1 linha final para print consolidado
  const reservedFooter = 1;
  let blockId = 0;

  while (lines.length + 12 + reservedFooter <= safeTarget) {
    blockId += 1;
    const idx = blockId % 4;
    const row = blockId % 2;
    const col = (blockId + 1) % 2;
    lines.push(
      `// Bloco sintetico ${blockId}`,
      `acumulador = acumulador + ${blockId};`,
      `media = acumulador / DIVISOR;`,
      `if (media != int(media)) {`,
      `    historico[${idx}] = acumulador % 10;`,
      `} else {`,
      `    historico[${idx}] = matriz[${row}][${col}] + 1;`,
      `}`,
      `for (int k_${blockId} = 0; k_${blockId} < 2; k_${blockId} = k_${blockId} + 1) {`,
      `    acumulador = acumulador + k_${blockId};`,
      `}`,
      `matriz[${row}][${col}] = historico[${idx}];`,
    );
  }

  // Preenche linhas exatas restantes antes do rodapé com instruções válidas
  let padStep = 1;
  while (lines.length + reservedFooter < safeTarget) {
    lines.push(`acumulador = acumulador + ${padStep % 3};`);
    padStep += 1;
  }

  lines.push('print("Resultado benchmark:", acumulador, media, historico[0], matriz[0][0]);');
  return `${lines.join('\n')}\n`;
}

export function computeStats(samples: readonly number[]): StatSummary {
  if (samples.length === 0) {
    return { mean: 0, stdDev: 0, min: 0, max: 0 };
  }
  const sum = samples.reduce((acc, v) => acc + v, 0);
  const mean = sum / samples.length;
  const variance =
    samples.reduce((acc, v) => acc + (v - mean) ** 2, 0) / samples.length;
  const stdDev = Math.sqrt(variance);
  const min = Math.min(...samples);
  const max = Math.max(...samples);
  return {
    mean: roundMetric(mean, 4),
    stdDev: roundMetric(stdDev, 4),
    min: roundMetric(min, 4),
    max: roundMetric(max, 4),
  };
}

export function runBenchmarkSuite(
  sizes: readonly number[] = DEFAULT_BENCHMARK_SIZES,
  rounds = DEFAULT_BENCHMARK_ROUNDS,
): BenchmarkSizeResult[] {
  const results: BenchmarkSizeResult[] = [];

  for (const targetLines of sizes) {
    const source = generateSyntheticProgram(targetLines);

    // Warm-up para estabilizar JIT do V8
    const warmup = compile(source, { maxSteps: 500_000 });
    if (!warmup.success) {
      throw new Error(
        `Programa sintético de ${targetLines} linhas falhou na compilação: ${warmup.errors[0]?.message ?? 'erro desconhecido'}`,
      );
    }

    const lexerSamples: number[] = [];
    const parserSamples: number[] = [];
    const semanticSamples: number[] = [];
    const execSamples: number[] = [];
    const totalSamples: number[] = [];
    const tpsSamples: number[] = [];
    const lpsSamples: number[] = [];

    for (let r = 0; r < rounds; r += 1) {
      const res = compile(source, { maxSteps: 500_000 });
      lexerSamples.push(res.metrics.lexerTimeMs);
      parserSamples.push(res.metrics.parserTimeMs);
      semanticSamples.push(res.metrics.semanticTimeMs);
      execSamples.push(res.metrics.executionTimeMs);
      totalSamples.push(res.metrics.totalTimeMs);
      tpsSamples.push(res.metrics.tokensPerSecond);
      lpsSamples.push(res.metrics.linesPerSecond);
    }

    results.push({
      targetLines,
      actualLines: warmup.metrics.totalLines,
      codeLines: warmup.metrics.codeLines,
      totalTokens: warmup.metrics.totalTokens,
      astNodeCount: warmup.metrics.astNodeCount,
      astDepth: warmup.metrics.astDepth,
      rounds,
      lexerTimeMs: computeStats(lexerSamples),
      parserTimeMs: computeStats(parserSamples),
      semanticTimeMs: computeStats(semanticSamples),
      executionTimeMs: computeStats(execSamples),
      totalTimeMs: computeStats(totalSamples),
      tokensPerSecond: computeStats(tpsSamples),
      linesPerSecond: computeStats(lpsSamples),
    });
  }

  return results;
}

export const OFFICIAL_ERROR_DETECTION_CASES: readonly ErrorDetectionCase[] = [
  {
    id: 'ERR-LEX-01',
    description: 'Caractere inválido (@) no código-fonte',
    expectedPhase: 'lexer',
    expectedCode: 'LEX001',
    expectedLine: 1,
    source: 'int x = @ 10;',
  },
  {
    id: 'ERR-LEX-02',
    description: 'String literal não fechada antes do fim da linha',
    expectedPhase: 'lexer',
    expectedCode: 'LEX002',
    expectedLine: 1,
    source: 'String msg = "ola mundo\nprint(msg);',
  },
  {
    id: 'ERR-LEX-03',
    description: 'Número real malformado (1.2.3)',
    expectedPhase: 'lexer',
    expectedCode: 'LEX004',
    expectedLine: 1,
    source: 'double d = 1.2.3;',
  },
  {
    id: 'ERR-SYN-01',
    description: 'Ausência de ponto e vírgula ao final da instrução',
    expectedPhase: 'parser',
    expectedCode: 'SYN003',
    expectedLine: 2,
    source: 'int a = 10\nprint(a);',
  },
  {
    id: 'ERR-SYN-02',
    description: "Cláusula 'else' sem comando 'if' correspondente",
    expectedPhase: 'parser',
    expectedCode: 'SYN001',
    expectedLine: 1,
    source: 'else { print("x"); }',
  },
  {
    id: 'ERR-SYN-03',
    description: 'Array com mais de 2 dimensões (int[2][2][2])',
    expectedPhase: 'parser',
    expectedCode: 'SYN006',
    expectedLine: 1,
    source: 'int[2][2][2] cubo;',
  },
  {
    id: 'ERR-SEM-01',
    description: 'Uso de variável não declarada',
    expectedPhase: 'semantic',
    expectedCode: 'SEM001',
    expectedLine: 1,
    source: 'x = 10;',
  },
  {
    id: 'ERR-SEM-02',
    description: 'Redeclaração de identificador no mesmo escopo',
    expectedPhase: 'semantic',
    expectedCode: 'SEM002',
    expectedLine: 2,
    source: 'int a = 1;\nint a = 2;',
  },
  {
    id: 'ERR-SEM-03',
    description: 'Tentativa de reatribuição de constante (const)',
    expectedPhase: 'semantic',
    expectedCode: 'SEM004',
    expectedLine: 2,
    source: 'const int K = 2;\nK = 3;',
  },
  {
    id: 'ERR-SEM-04',
    description: 'Incompatibilidade de tipo (double atribuído a int sem cast)',
    expectedPhase: 'semantic',
    expectedCode: 'SEM008',
    expectedLine: 2,
    source: 'int a = 5;\nint b = a / 2;',
  },
  {
    id: 'ERR-SEM-05',
    description: 'Condição não booleana em comando if',
    expectedPhase: 'semantic',
    expectedCode: 'SEM010',
    expectedLine: 2,
    source: 'int a = 1;\nif (a) { print(a); }',
  },
  {
    id: 'ERR-RUN-01',
    description: 'Proteção contra loop infinito (maxSteps)',
    expectedPhase: 'interpreter',
    expectedCode: 'RUN001',
    expectedLine: 2,
    source: 'int i = 0;\nwhile (true) { i = i + 1; }',
    maxSteps: 100,
  },
  {
    id: 'ERR-RUN-02',
    description: 'Divisão por zero em tempo de execução',
    expectedPhase: 'interpreter',
    expectedCode: 'RUN002',
    expectedLine: 2,
    source: 'int a = 10;\ndouble r = a / 0;\nprint(r);',
  },
  {
    id: 'ERR-RUN-03',
    description: 'Acesso fora dos limites do array (bounds checking)',
    expectedPhase: 'interpreter',
    expectedCode: 'RUN003',
    expectedLine: 2,
    source: 'int[2] v = [1, 2];\nprint(v[5]);',
  },
];

export function runErrorDetectionSuite(
  cases: readonly ErrorDetectionCase[] = OFFICIAL_ERROR_DETECTION_CASES,
): ErrorDetectionRow[] {
  return cases.map((testCase) => {
    const compileOptions =
      testCase.maxSteps !== undefined
        ? { inputs: testCase.inputs ?? [], maxSteps: testCase.maxSteps }
        : { inputs: testCase.inputs ?? [] };
    const result = compile(testCase.source, compileOptions);
    const firstError = result.errors[0];

    const matched =
      firstError !== undefined &&
      firstError.phase === testCase.expectedPhase &&
      firstError.code === testCase.expectedCode;

    return {
      id: testCase.id,
      injectedError: testCase.description,
      expectedPhase: testCase.expectedPhase,
      detectedPhase: firstError ? firstError.phase : 'none',
      expectedLine: testCase.expectedLine,
      detectedLine: firstError ? firstError.line : null,
      expectedCode: testCase.expectedCode,
      detectedCode: firstError ? firstError.code : null,
      emittedMessage: firstError ? firstError.message : '(nenhum erro emitido)',
      status: matched ? 'Detectado' : 'Falhou',
    };
  });
}

export function formatBenchmarkCsv(sizes: readonly BenchmarkSizeResult[]): string {
  const header = [
    'target_lines',
    'actual_lines',
    'code_lines',
    'total_tokens',
    'ast_nodes',
    'ast_depth',
    'rounds',
    'lexer_mean_ms',
    'lexer_stddev_ms',
    'parser_mean_ms',
    'parser_stddev_ms',
    'semantic_mean_ms',
    'semantic_stddev_ms',
    'execution_mean_ms',
    'execution_stddev_ms',
    'total_mean_ms',
    'total_stddev_ms',
    'tokens_per_sec_mean',
    'lines_per_sec_mean',
  ].join(',');

  const rows = sizes.map((s) =>
    [
      s.targetLines,
      s.actualLines,
      s.codeLines,
      s.totalTokens,
      s.astNodeCount,
      s.astDepth,
      s.rounds,
      s.lexerTimeMs.mean,
      s.lexerTimeMs.stdDev,
      s.parserTimeMs.mean,
      s.parserTimeMs.stdDev,
      s.semanticTimeMs.mean,
      s.semanticTimeMs.stdDev,
      s.executionTimeMs.mean,
      s.executionTimeMs.stdDev,
      s.totalTimeMs.mean,
      s.totalTimeMs.stdDev,
      s.tokensPerSecond.mean,
      s.linesPerSecond.mean,
    ].join(','),
  );

  return [header, ...rows].join('\n');
}

export function formatBenchmarkMarkdown(report: BenchmarkReport): string {
  const lines: string[] = [
    '# Resultados Empíricos — Compilador Cascata (INTERUNI 2026)',
    '',
    `> Gerado em \`${report.generatedAt}\` | Node.js \`${report.nodeVersion}\` | Rodadas por tamanho: **${report.rounds}x**`,
    '',
    '## 1. Desempenho por Tamanho de Programa (Média ± Desvio Padrão em ms)',
    '',
    '| Linhas | Tokens | Nós AST | Prof. AST | Léxico (ms) | Sintático (ms) | Semântico (ms) | Execução (ms) | Total (ms) | Vazão (tokens/s) |',
    '| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
  ];

  for (const s of report.sizes) {
    lines.push(
      `| ${s.actualLines} | ${s.totalTokens} | ${s.astNodeCount} | ${s.astDepth} | ${s.lexerTimeMs.mean.toFixed(3)} ± ${s.lexerTimeMs.stdDev.toFixed(3)} | ${s.parserTimeMs.mean.toFixed(3)} ± ${s.parserTimeMs.stdDev.toFixed(3)} | ${s.semanticTimeMs.mean.toFixed(3)} ± ${s.semanticTimeMs.stdDev.toFixed(3)} | ${s.executionTimeMs.mean.toFixed(3)} ± ${s.executionTimeMs.stdDev.toFixed(3)} | **${s.totalTimeMs.mean.toFixed(3)} ± ${s.totalTimeMs.stdDev.toFixed(3)}** | ${Math.round(s.tokensPerSecond.mean).toLocaleString('en-US')} |`,
    );
  }

  lines.push(
    '',
    '## 2. Suíte de Detecção de Erros',
    '',
    '| ID | Erro Injetado | Fase | Linha | Código | Mensagem Emitida | Status |',
    '| :--- | :--- | :--- | ---: | :--- | :--- | :--- |',
  );

  for (const row of report.errorDetection) {
    lines.push(
      `| ${row.id} | ${row.injectedError} | ${row.detectedPhase} | ${row.detectedLine ?? '-'} | \`${row.detectedCode ?? '-'}\` | ${row.emittedMessage} | **${row.status}** |`,
    );
  }

  return lines.join('\n');
}

function runBenchmarkCli(argv: readonly string[]): number {
  let rounds = DEFAULT_BENCHMARK_ROUNDS;
  let sizes: number[] = [...DEFAULT_BENCHMARK_SIZES];
  let outDir: string | null = null;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (arg === '--rounds' && argv[i + 1]) {
      const parsed = Number.parseInt(argv[i + 1]!, 10);
      if (Number.isFinite(parsed) && parsed > 0) {
        rounds = parsed;
      }
      i += 1;
    } else if (arg === '--sizes' && argv[i + 1]) {
      const parsed = argv[i + 1]!
        .split(',')
        .map((n) => Number.parseInt(n.trim(), 10))
        .filter((n) => Number.isFinite(n) && n >= 20);
      if (parsed.length > 0) {
        sizes = parsed;
      }
      i += 1;
    } else if (arg === '--out-dir' && argv[i + 1]) {
      outDir = argv[i + 1]!;
      i += 1;
    }
  }

  const sizeResults = runBenchmarkSuite(sizes, rounds);
  const errorRows = runErrorDetectionSuite();

  const report: BenchmarkReport = {
    generatedAt: new Date().toISOString(),
    nodeVersion: process.version,
    rounds,
    sizes: sizeResults,
    errorDetection: errorRows,
  };

  const md = formatBenchmarkMarkdown(report);
  const csv = formatBenchmarkCsv(sizeResults);
  const json = JSON.stringify(report, null, 2);

  if (outDir) {
    const targetDir = resolve(process.cwd(), outDir);
    mkdirSync(targetDir, { recursive: true });
    writeFileSync(resolve(targetDir, 'benchmark_results.md'), `${md}\n`, 'utf-8');
    writeFileSync(resolve(targetDir, 'benchmark_results.csv'), `${csv}\n`, 'utf-8');
    writeFileSync(resolve(targetDir, 'benchmark_results.json'), `${json}\n`, 'utf-8');
    console.log(`Arquivos exportados em: ${targetDir}`);
  } else {
    console.log(md);
  }

  const allErrorsDetected = errorRows.every((r) => r.status === 'Detectado');
  return allErrorsDetected ? 0 : 1;
}

const isDirectExecution =
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  const exitCode = runBenchmarkCli(process.argv.slice(2));
  process.exit(exitCode);
}
