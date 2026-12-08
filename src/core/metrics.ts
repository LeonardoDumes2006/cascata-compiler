import { computeAstDepth, countAstNodes, type ProgramNode } from './ast.js';
import type { Diagnostic } from './diagnostics.js';
import type { LexerStats } from './lexer.js';
import { formatSymbolId, type SymbolEntry } from './symbolTable.js';
import type { TokenType } from './tokens.js';

export interface PhaseTimings {
  readonly lexerTimeMs: number;
  readonly parserTimeMs: number;
  readonly semanticTimeMs: number;
  readonly executionTimeMs: number;
  readonly totalTimeMs: number;
}

export interface CompilerMetrics {
  // Desempenho por fase (ms e µs)
  readonly lexerTimeMs: number;
  readonly parserTimeMs: number;
  readonly semanticTimeMs: number;
  readonly executionTimeMs: number;
  readonly totalTimeMs: number;
  readonly lexerTimeUs: number;
  readonly parserTimeUs: number;
  readonly semanticTimeUs: number;
  readonly executionTimeUs: number;
  readonly totalTimeUs: number;

  // Vazão (Throughput) — baseado no tempo de compilação (lex + parse + semantic)
  readonly compilationTimeMs: number;
  readonly tokensPerSecond: number;
  readonly linesPerSecond: number;

  // Estatísticas Léxicas e Estruturais (AST)
  readonly totalLines: number;
  readonly codeLines: number;
  readonly commentLines: number;
  readonly blankLines: number;
  readonly totalTokens: number;
  readonly tokenCountsByType: Readonly<Record<TokenType, number>>;
  readonly astNodeCount: number;
  readonly astDepth: number;

  // Cobertura da Tabela de Símbolos
  readonly totalSymbols: number;
  readonly usedSymbols: number;
  readonly unusedSymbols: number;
  readonly symbolUtilizationPercent: number;
  readonly unusedSymbolNames: readonly string[];

  // Execução e Diagnósticos
  readonly executionSteps: number;
  readonly errorCount: number;
  readonly warningCount: number;
}

export interface CollectMetricsInput {
  readonly timings: PhaseTimings;
  readonly lexerStats: LexerStats;
  readonly ast: ProgramNode | null;
  readonly symbolTable: readonly SymbolEntry[];
  readonly unusedSymbols: readonly SymbolEntry[];
  readonly executionSteps: number;
  readonly diagnostics: readonly Diagnostic[];
}

export function nowMs(): number {
  return performance.now();
}

export function roundMetric(value: number, decimals = 4): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function collectMetrics(input: CollectMetricsInput): CompilerMetrics {
  const { timings, lexerStats, ast, symbolTable, unusedSymbols, diagnostics } =
    input;

  const compilationTimeMs =
    timings.lexerTimeMs + timings.parserTimeMs + timings.semanticTimeMs;

  const compilationSeconds = compilationTimeMs / 1000;
  const tokensPerSecond =
    compilationSeconds > 0
      ? Math.round(lexerStats.totalTokens / compilationSeconds)
      : 0;
  const linesPerSecond =
    compilationSeconds > 0
      ? Math.round(lexerStats.totalLines / compilationSeconds)
      : 0;

  const astNodeCount = ast ? countAstNodes(ast) : 0;
  const astDepth = ast ? computeAstDepth(ast) : 0;

  const totalSymbols = symbolTable.length;
  const unusedCount = unusedSymbols.length;
  const usedCount = Math.max(0, totalSymbols - unusedCount);
  const symbolUtilizationPercent =
    totalSymbols > 0 ? roundMetric((usedCount / totalSymbols) * 100, 2) : 100;

  let errorCount = 0;
  let warningCount = 0;
  for (const d of diagnostics) {
    if (d.severity === 'error') {
      errorCount += 1;
    } else {
      warningCount += 1;
    }
  }

  return {
    lexerTimeMs: roundMetric(timings.lexerTimeMs),
    parserTimeMs: roundMetric(timings.parserTimeMs),
    semanticTimeMs: roundMetric(timings.semanticTimeMs),
    executionTimeMs: roundMetric(timings.executionTimeMs),
    totalTimeMs: roundMetric(timings.totalTimeMs),
    lexerTimeUs: roundMetric(timings.lexerTimeMs * 1000, 2),
    parserTimeUs: roundMetric(timings.parserTimeMs * 1000, 2),
    semanticTimeUs: roundMetric(timings.semanticTimeMs * 1000, 2),
    executionTimeUs: roundMetric(timings.executionTimeMs * 1000, 2),
    totalTimeUs: roundMetric(timings.totalTimeMs * 1000, 2),
    compilationTimeMs: roundMetric(compilationTimeMs),
    tokensPerSecond,
    linesPerSecond,
    totalLines: lexerStats.totalLines,
    codeLines: lexerStats.codeLines,
    commentLines: lexerStats.commentLines,
    blankLines: lexerStats.blankLines,
    totalTokens: lexerStats.totalTokens,
    tokenCountsByType: { ...lexerStats.tokenCountsByType },
    astNodeCount,
    astDepth,
    totalSymbols,
    usedSymbols: usedCount,
    unusedSymbols: unusedCount,
    symbolUtilizationPercent,
    unusedSymbolNames: unusedSymbols.map((s) => s.identificador),
    executionSteps: input.executionSteps,
    errorCount,
    warningCount,
  };
}

export interface ReportableCompilation {
  readonly success: boolean;
  readonly metrics: CompilerMetrics;
  readonly symbolTable: readonly SymbolEntry[];
  readonly diagnostics: readonly Diagnostic[];
  readonly output: readonly string[];
}

export function formatMetricsMarkdown(
  report: ReportableCompilation,
  title = 'Relatório de Compilação — Linguagem Cascata',
): string {
  const m = report.metrics;
  const lines: string[] = [
    `# ${title}`,
    '',
    `**Status:** ${report.success ? 'Sucesso' : 'Falha'} | **Erros:** ${m.errorCount} | **Warnings:** ${m.warningCount}`,
    '',
    '## 1. Desempenho por Fase',
    '',
    '| Fase | Tempo (ms) | Tempo (µs) |',
    '| :--- | ---: | ---: |',
    `| Analisador Léxico | ${m.lexerTimeMs.toFixed(4)} | ${m.lexerTimeUs.toFixed(2)} |`,
    `| Analisador Sintático | ${m.parserTimeMs.toFixed(4)} | ${m.parserTimeUs.toFixed(2)} |`,
    `| Analisador Semântico | ${m.semanticTimeMs.toFixed(4)} | ${m.semanticTimeUs.toFixed(2)} |`,
    `| Interpretador (Execução) | ${m.executionTimeMs.toFixed(4)} | ${m.executionTimeUs.toFixed(2)} |`,
    `| **Total** | **${m.totalTimeMs.toFixed(4)}** | **${m.totalTimeUs.toFixed(2)}** |`,
    '',
    '## 2. Vazão e Estatísticas Estruturais',
    '',
    '| Indicador | Valor |',
    '| :--- | ---: |',
    `| Linhas totais | ${m.totalLines} |`,
    `| Linhas de código efetivas (LOC) | ${m.codeLines} |`,
    `| Linhas de comentário | ${m.commentLines} |`,
    `| Total de tokens (sem EOF) | ${m.totalTokens} |`,
    `| Vazão léxica (tokens/s) | ${m.tokensPerSecond.toLocaleString('en-US')} |`,
    `| Vazão de código (linhas/s) | ${m.linesPerSecond.toLocaleString('en-US')} |`,
    `| Total de nós na AST | ${m.astNodeCount} |`,
    `| Profundidade máxima da AST | ${m.astDepth} |`,
    `| Símbolos declarados / utilizados | ${m.totalSymbols} / ${m.usedSymbols} (${m.symbolUtilizationPercent.toFixed(2)}%) |`,
    `| Passos de execução | ${m.executionSteps} |`,
  ];

  if (report.symbolTable.length > 0) {
    lines.push(
      '',
      '## 3. Tabela de Símbolos',
      '',
      '| ID | Identificador | Escopo | Tipo | Categoria | Declaração | Usos |',
      '| :--- | :--- | ---: | :--- | :--- | ---: | :--- |',
    );
    for (const s of report.symbolTable) {
      const usos = s.linhasUso.length > 0 ? s.linhasUso.join(', ') : '—';
      lines.push(
        `| \`${formatSymbolId(s.id)}\` | \`${s.identificador}\` | ${s.escopo} | \`${s.tipo}\` | ${s.categoria} | L${s.linhaDeclaracao} | ${usos} |`,
      );
    }
  }

  if (report.diagnostics.length > 0) {
    lines.push(
      '',
      '## 4. Diagnósticos (Erros e Warnings)',
      '',
      '| Severidade | Fase | Código | Linha | Mensagem |',
      '| :--- | :--- | :--- | ---: | :--- |',
    );
    for (const d of report.diagnostics) {
      lines.push(
        `| ${d.severity.toUpperCase()} | ${d.phase} | \`${d.code}\` | ${d.line} | ${d.message} |`,
      );
    }
  }

  return lines.join('\n');
}

export function formatMetricsJson(report: ReportableCompilation): string {
  return JSON.stringify(
    {
      success: report.success,
      metrics: report.metrics,
      symbolTable: report.symbolTable,
      diagnostics: report.diagnostics,
      output: report.output,
    },
    null,
    2,
  );
}
