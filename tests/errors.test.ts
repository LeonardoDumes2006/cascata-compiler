import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  formatBenchmarkCsv,
  formatBenchmarkMarkdown,
  generateSyntheticProgram,
  OFFICIAL_ERROR_DETECTION_CASES,
  runBenchmarkSuite,
  runErrorDetectionSuite,
} from '../src/cli/benchmark.js';
import { parseCliArgs } from '../src/cli/index.js';
import { compile } from '../src/core/compiler.js';
import {
  formatMetricsJson,
  formatMetricsMarkdown,
} from '../src/core/metrics.js';

function readExample(filename: string): string {
  return readFileSync(resolve(process.cwd(), 'examples', filename), 'utf-8');
}

describe('Fase 5 — Orquestrador, Métricas, Detecção de Erros e Benchmarks', () => {
  it('orquestra examples/par_impar.csc com métricas completas e relatórios MD/JSON', () => {
    const source = readExample('par_impar.csc');
    const result = compile(source, { inputs: ['1', '4'] });

    expect(result.success).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.warnings).toHaveLength(3);
    expect(result.output).toEqual([
      'valor de A e Impar: 1',
      'valor de A e Par: 2',
      'valor de A e Impar: 3',
    ]);

    // Cobertura da Tabela de Símbolos: 4 usados de 7 declarados = 57.14%
    expect(result.metrics.totalSymbols).toBe(7);
    expect(result.metrics.usedSymbols).toBe(4);
    expect(result.metrics.unusedSymbols).toBe(3);
    expect(result.metrics.symbolUtilizationPercent).toBe(57.14);
    expect(result.metrics.unusedSymbolNames).toEqual([
      'c',
      'historico',
      'matriz',
    ]);

    expect(result.metrics.totalLines).toBe(29);
    expect(result.metrics.astNodeCount).toBeGreaterThan(50);
    expect(result.metrics.astDepth).toBeGreaterThanOrEqual(8);
    expect(result.metrics.totalTimeMs).toBeGreaterThanOrEqual(0);

    const md = formatMetricsMarkdown(result);
    expect(md).toContain('## 1. Desempenho por Fase');
    expect(md).toContain('## 3. Tabela de Símbolos');
    expect(md).toContain('SEM_WARN001');

    const parsedJson = JSON.parse(formatMetricsJson(result)) as {
      success: boolean;
      metrics: { totalSymbols: number };
    };
    expect(parsedJson.success).toBe(true);
    expect(parsedJson.metrics.totalSymbols).toBe(7);
  });

  it('compila e executa examples/lacos_e_arrays.csc com 100% de utilização de símbolos', () => {
    const source = readExample('lacos_e_arrays.csc');
    const result = compile(source);

    expect(result.success).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.metrics.symbolUtilizationPercent).toBe(100);
    expect(result.output).toEqual(['Aprovado! Media: 8 Soma Matriz: 10']);
  });

  it('detecta todos os erros propositais em examples/erros_propositais.csc sem executar o interpretador', () => {
    const source = readExample('erros_propositais.csc');
    const result = compile(source);

    expect(result.success).toBe(false);
    expect(result.output).toEqual([]);
    expect(result.steps).toBe(0);
    expect(result.errors.map((e) => e.code)).toEqual([
      'SEM002', // redeclaracao x
      'SEM004', // reatribuicao const LIMITE
      'SEM001', // y nao declarado
      'SEM008', // x / 2 (double) -> int
      'SEM010', // if (x) nao booleano
    ]);
  });

  it('passa 100% na Suíte Oficial de Detecção de Erros (Léxico, Sintático, Semântico e Runtime)', () => {
    const rows = runErrorDetectionSuite(OFFICIAL_ERROR_DETECTION_CASES);

    expect(rows).toHaveLength(OFFICIAL_ERROR_DETECTION_CASES.length);
    for (const row of rows) {
      expect(row.status, `Falha em ${row.id}: ${row.emittedMessage}`).toBe(
        'Detectado',
      );
      expect(row.detectedPhase).toBe(row.expectedPhase);
      expect(row.detectedCode).toBe(row.expectedCode);
    }
  });

  it('gera programas sintéticos exatos, executa benchmark com estatísticas e formata CSV/Markdown', () => {
    const prog50 = generateSyntheticProgram(50);
    const compiled50 = compile(prog50);
    expect(compiled50.success).toBe(true);
    expect(compiled50.metrics.totalLines).toBe(50);

    const prog200 = generateSyntheticProgram(200);
    const compiled200 = compile(prog200);
    expect(compiled200.success).toBe(true);
    expect(compiled200.metrics.totalLines).toBe(200);

    const benchSizes = runBenchmarkSuite([50, 200], 3);
    expect(benchSizes).toHaveLength(2);
    expect(benchSizes[0]?.actualLines).toBe(50);
    expect(benchSizes[1]?.actualLines).toBe(200);
    expect(benchSizes[0]?.totalTimeMs.mean).toBeGreaterThanOrEqual(0);

    const csv = formatBenchmarkCsv(benchSizes);
    expect(csv.split('\n')).toHaveLength(3); // cabeçalho + 2 linhas
    expect(csv).toContain('target_lines,actual_lines');

    const md = formatBenchmarkMarkdown({
      generatedAt: '2026-12-07T00:00:00.000Z',
      nodeVersion: process.version,
      rounds: 3,
      sizes: benchSizes,
      errorDetection: runErrorDetectionSuite(),
    });
    expect(md).toContain('## 1. Desempenho por Tamanho de Programa');
    expect(md).toContain('## 2. Suíte de Detecção de Erros');
  });

  it('faz parsing correto dos argumentos da CLI', () => {
    const parsed = parseCliArgs([
      'examples/par_impar.csc',
      '--dump-tables',
      '--metrics',
      '--inputs',
      '1,5',
      '--max-steps',
      '5000',
      '--export-md',
      'relatorio.md',
    ]);

    expect(parsed).toEqual({
      filePath: 'examples/par_impar.csc',
      dumpTables: true,
      showMetrics: true,
      noExec: false,
      exportMdPath: 'relatorio.md',
      exportJsonPath: null,
      inputs: ['1', '5'],
      maxSteps: 5000,
      showHelp: false,
    });
  });
});
