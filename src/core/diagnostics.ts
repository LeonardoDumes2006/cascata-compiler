export type CompilerPhase = 'lexer' | 'parser' | 'semantic' | 'interpreter';

export type DiagnosticSeverity = 'error' | 'warning';

export interface Diagnostic {
  readonly phase: CompilerPhase;
  readonly severity: DiagnosticSeverity;
  readonly code: string;
  readonly message: string;
  readonly line: number;
  readonly column: number;
  readonly lexeme?: string;
}

export function createDiagnostic(diagnostic: Diagnostic): Diagnostic {
  return diagnostic;
}

export function hasErrors(diagnostics: readonly Diagnostic[]): boolean {
  return diagnostics.some((d) => d.severity === 'error');
}

export function filterDiagnosticsBySeverity(
  diagnostics: readonly Diagnostic[],
  severity: DiagnosticSeverity,
): Diagnostic[] {
  return diagnostics.filter((d) => d.severity === severity);
}

export function filterDiagnosticsByPhase(
  diagnostics: readonly Diagnostic[],
  phase: CompilerPhase,
): Diagnostic[] {
  return diagnostics.filter((d) => d.phase === phase);
}

export function formatDiagnostic(diagnostic: Diagnostic): string {
  const level = diagnostic.severity.toUpperCase();
  return `[${level}][${diagnostic.phase}][${diagnostic.code}] Linha ${diagnostic.line}, Coluna ${diagnostic.column}: ${diagnostic.message}`;
}
