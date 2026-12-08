import type { CodeTableEntry, ProgramNode } from './ast.js';
import {
  filterDiagnosticsBySeverity,
  hasErrors,
  type Diagnostic,
} from './diagnostics.js';
import { interpret, type InterpreterOptions } from './interpreter.js';
import { tokenize, type LexerStats } from './lexer.js';
import { collectMetrics, nowMs, type CompilerMetrics } from './metrics.js';
import { parse } from './parser.js';
import { analyzeSemantics } from './semantic.js';
import type { SymbolEntry } from './symbolTable.js';
import type { Token } from './tokens.js';

export interface CompileOptions extends InterpreterOptions {
  /** Se false, executa apenas Léxico + Sintático + Semântico sem rodar o Interpretador. Padrão: true. */
  readonly execute?: boolean;
}

export interface CompilationResult {
  readonly success: boolean;
  readonly tokens: Token[];
  readonly lexerStats: LexerStats;
  readonly ast: ProgramNode | null;
  readonly codeTable: CodeTableEntry[];
  readonly symbolTable: SymbolEntry[];
  readonly unusedSymbols: SymbolEntry[];
  readonly output: string[];
  readonly steps: number;
  readonly halted: boolean;
  readonly diagnostics: Diagnostic[];
  readonly errors: Diagnostic[];
  readonly warnings: Diagnostic[];
  readonly metrics: CompilerMetrics;
}

/**
 * Orquestra o pipeline completo do compilador Cascata:
 * Fase 1 (Léxico) -> Fase 2 (Sintático) -> Fase 3 (Semântico) -> Fase 4 (Interpretador)
 * consolidando artefatos, diagnósticos e métricas de desempenho.
 */
export function compile(
  source: string,
  options: CompileOptions = {},
): CompilationResult {
  const totalStart = nowMs();

  // Fase 1: Analisador Léxico
  const lexStart = nowMs();
  const lexResult = tokenize(source);
  const lexerTimeMs = nowMs() - lexStart;

  const diagnostics: Diagnostic[] = [...lexResult.diagnostics];

  // Fase 2: Analisador Sintático + Tabela de Códigos
  const parseStart = nowMs();
  const parseResult = parse(lexResult.tokens);
  const parserTimeMs = nowMs() - parseStart;
  diagnostics.push(...parseResult.diagnostics);

  const hasFrontEndSyntaxErrors = hasErrors(diagnostics);

  // Fase 3: Analisador Semântico + Tabela de Símbolos
  let semanticTimeMs = 0;
  let symbolTable: SymbolEntry[] = [];
  let unusedSymbols: SymbolEntry[] = [];

  if (!hasFrontEndSyntaxErrors) {
    const semStart = nowMs();
    const semResult = analyzeSemantics(parseResult.ast, lexResult.tokens);
    semanticTimeMs = nowMs() - semStart;

    symbolTable = semResult.symbolTable;
    unusedSymbols = semResult.unusedSymbols;
    diagnostics.push(...semResult.diagnostics);
  }

  // Fase 4: Interpretador da AST
  let executionTimeMs = 0;
  let output: string[] = [];
  let steps = 0;
  let halted = false;

  const shouldExecute = options.execute ?? true;
  if (shouldExecute && !hasErrors(diagnostics)) {
    const execStart = nowMs();
    const execResult = interpret(parseResult.ast, options);
    executionTimeMs = nowMs() - execStart;

    output = execResult.output;
    steps = execResult.steps;
    halted = execResult.halted;
    diagnostics.push(...execResult.diagnostics);
  }

  const totalTimeMs = nowMs() - totalStart;

  const metrics = collectMetrics({
    timings: {
      lexerTimeMs,
      parserTimeMs,
      semanticTimeMs,
      executionTimeMs,
      totalTimeMs,
    },
    lexerStats: lexResult.stats,
    ast: parseResult.ast,
    symbolTable,
    unusedSymbols,
    executionSteps: steps,
    diagnostics,
  });

  const errors = filterDiagnosticsBySeverity(diagnostics, 'error');
  const warnings = filterDiagnosticsBySeverity(diagnostics, 'warning');

  return {
    success: errors.length === 0,
    tokens: lexResult.tokens,
    lexerStats: lexResult.stats,
    ast: parseResult.ast,
    codeTable: parseResult.codeTable,
    symbolTable,
    unusedSymbols,
    output,
    steps,
    halted,
    diagnostics,
    errors,
    warnings,
    metrics,
  };
}
