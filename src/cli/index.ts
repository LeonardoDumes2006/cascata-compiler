import { readFileSync, writeFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile, type CompilationResult } from '../core/compiler.js';
import { formatDiagnostic } from '../core/diagnostics.js';
import {
  formatMetricsJson,
  formatMetricsMarkdown,
} from '../core/metrics.js';
import { formatSymbolId } from '../core/symbolTable.js';
import { formatToken } from '../core/tokens.js';

export interface CliParsedArgs {
  readonly filePath: string | null;
  readonly dumpTables: boolean;
  readonly showMetrics: boolean;
  readonly noExec: boolean;
  readonly exportMdPath: string | null;
  readonly exportJsonPath: string | null;
  readonly inputs: string[];
  readonly maxSteps: number | undefined;
  readonly showHelp: boolean;
}

export function parseCliArgs(argv: readonly string[]): CliParsedArgs {
  let filePath: string | null = null;
  let dumpTables = false;
  let showMetrics = false;
  let noExec = false;
  let exportMdPath: string | null = null;
  let exportJsonPath: string | null = null;
  let inputs: string[] = [];
  let maxSteps: number | undefined;
  let showHelp = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (arg === '--help' || arg === '-h') {
      showHelp = true;
    } else if (arg === '--dump-tables') {
      dumpTables = true;
    } else if (arg === '--metrics') {
      showMetrics = true;
    } else if (arg === '--no-exec') {
      noExec = true;
    } else if (arg === '--export-md') {
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) {
        exportMdPath = next;
        i += 1;
      } else {
        exportMdPath = '-';
      }
    } else if (arg === '--export-json') {
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) {
        exportJsonPath = next;
        i += 1;
      } else {
        exportJsonPath = '-';
      }
    } else if (arg === '--inputs' || arg === '--input') {
      const next = argv[i + 1];
      if (next !== undefined) {
        inputs = next.length > 0 ? next.split(',') : [];
        i += 1;
      }
    } else if (arg === '--max-steps') {
      const next = argv[i + 1];
      if (next !== undefined) {
        const parsed = Number.parseInt(next, 10);
        if (Number.isFinite(parsed) && parsed > 0) {
          maxSteps = parsed;
        }
        i += 1;
      }
    } else if (!arg.startsWith('-') && filePath === null) {
      filePath = arg;
    }
  }

  return {
    filePath,
    dumpTables,
    showMetrics,
    noExec,
    exportMdPath,
    exportJsonPath,
    inputs,
    maxSteps,
    showHelp,
  };
}

function printHelp(): void {
  console.log(`Compilador Cascata — CLI

Uso:
  npm run cli -- <arquivo.csc> [opcoes]

Opcoes:
  --dump-tables          Exibe Tabela de Tokens, Tabela de Simbolos e Tabela de Codigos
  --metrics              Exibe metricas de desempenho por fase, vazao, AST e cobertura
  --inputs <v1,v2,...>   Fila de entradas para comandos input(...) separadas por virgula
  --no-exec              Compila e valida sem executar o interpretador
  --max-steps <N>        Limite maximo de passos de execucao (padrao: 100000)
  --export-md [arquivo]  Exporta relatorio em Markdown (ou imprime se omitido)
  --export-json [arq]    Exporta relatorio em JSON (ou imprime se omitido)
  --help, -h             Exibe esta ajuda
`);
}

function printTables(result: CompilationResult): void {
  console.log('\n=== TABELA DE TOKENS ===');
  for (const token of result.tokens) {
    const sym =
      token.symbolId !== undefined ? ` -> ${formatSymbolId(token.symbolId)}` : '';
    console.log(`  ${formatToken(token)}${sym}`);
  }

  console.log('\n=== TABELA DE SIMBOLOS ===');
  if (result.symbolTable.length === 0) {
    console.log('  (vazia)');
  } else {
    console.table(
      result.symbolTable.map((s) => ({
        ID: formatSymbolId(s.id),
        Identificador: s.identificador,
        Escopo: s.escopo,
        Tipo: s.tipo,
        Categoria: s.categoria,
        Declaracao: `L${s.linhaDeclaracao}`,
        Usos: s.linhasUso.length > 0 ? s.linhasUso.join(', ') : '-',
      })),
    );
  }

  console.log('\n=== TABELA DE CODIGOS (MAPA DE BLOCOS) ===');
  console.table(
    result.codeTable.map((c) => ({
      Codigo: c.codigo,
      Tipo: c.tipo,
      InicioBloco1: c.inicioBloco1,
      FimBloco1: c.fimBloco1,
      InicioBloco2: c.inicioBloco2 ?? '-',
      FimBloco2: c.fimBloco2 ?? '-',
    })),
  );
}

function printMetricsSummary(result: CompilationResult): void {
  const m = result.metrics;
  console.log('\n=== METRICAS DE COMPILACAO E EXECUCAO ===');
  console.table([
    {
      Fase: 'Lexico',
      'Tempo (ms)': m.lexerTimeMs,
      'Tempo (us)': m.lexerTimeUs,
    },
    {
      Fase: 'Sintatico',
      'Tempo (ms)': m.parserTimeMs,
      'Tempo (us)': m.parserTimeUs,
    },
    {
      Fase: 'Semantico',
      'Tempo (ms)': m.semanticTimeMs,
      'Tempo (us)': m.semanticTimeUs,
    },
    {
      Fase: 'Interpretador',
      'Tempo (ms)': m.executionTimeMs,
      'Tempo (us)': m.executionTimeUs,
    },
    {
      Fase: 'TOTAL',
      'Tempo (ms)': m.totalTimeMs,
      'Tempo (us)': m.totalTimeUs,
    },
  ]);

  console.log(
    `Linhas: ${m.totalLines} (LOC: ${m.codeLines}, Comentarios: ${m.commentLines}) | Tokens: ${m.totalTokens}`,
  );
  console.log(
    `Vazao: ${m.tokensPerSecond.toLocaleString('en-US')} tokens/s | ${m.linesPerSecond.toLocaleString('en-US')} linhas/s`,
  );
  console.log(
    `AST: ${m.astNodeCount} nos | Profundidade: ${m.astDepth} | Simbolos usados: ${m.usedSymbols}/${m.totalSymbols} (${m.symbolUtilizationPercent}%)`,
  );
}

export function runCli(argv: readonly string[]): number {
  const args = parseCliArgs(argv);

  if (args.showHelp || !args.filePath) {
    printHelp();
    return args.showHelp ? 0 : 1;
  }

  const absolutePath = resolve(process.cwd(), args.filePath);
  const source = readFileSync(absolutePath, 'utf-8');

  const compileOptions =
    args.maxSteps !== undefined
      ? {
          execute: !args.noExec,
          inputs: args.inputs,
          maxSteps: args.maxSteps,
        }
      : {
          execute: !args.noExec,
          inputs: args.inputs,
        };

  const result = compile(source, compileOptions);

  if (!args.noExec && result.output.length > 0) {
    console.log('=== SAIDA DO PROGRAMA ===');
    for (const line of result.output) {
      console.log(line);
    }
  }

  if (result.diagnostics.length > 0) {
    console.log('\n=== DIAGNOSTICOS ===');
    for (const diag of result.diagnostics) {
      console.log(`  ${formatDiagnostic(diag)}`);
    }
  }

  if (args.dumpTables) {
    printTables(result);
  }

  if (args.showMetrics) {
    printMetricsSummary(result);
  }

  if (args.exportMdPath !== null) {
    const md = formatMetricsMarkdown(
      result,
      `Relatorio de Compilacao — ${basename(absolutePath)}`,
    );
    if (args.exportMdPath === '-') {
      console.log(`\n${md}`);
    } else {
      const outPath = resolve(process.cwd(), args.exportMdPath);
      writeFileSync(outPath, `${md}\n`, 'utf-8');
      console.log(`\nRelatorio Markdown salvo em: ${outPath}`);
    }
  }

  if (args.exportJsonPath !== null) {
    const json = formatMetricsJson(result);
    if (args.exportJsonPath === '-') {
      console.log(`\n${json}`);
    } else {
      const outPath = resolve(process.cwd(), args.exportJsonPath);
      writeFileSync(outPath, `${json}\n`, 'utf-8');
      console.log(`\nRelatorio JSON salvo em: ${outPath}`);
    }
  }

  return result.success ? 0 : 1;
}

const isDirectExecution =
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  const exitCode = runCli(process.argv.slice(2));
  process.exit(exitCode);
}
