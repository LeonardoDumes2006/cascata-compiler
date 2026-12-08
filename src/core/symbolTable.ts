import type { ArrayDimensions, BaseType } from './ast.js';

export type SymbolCategory =
  | 'Constante'
  | 'Variável Simples'
  | 'Vetor 1D'
  | 'Matriz 2D';

export interface SymbolEntry {
  readonly id: number;
  readonly identificador: string;
  readonly escopo: number;
  readonly baseType: BaseType;
  readonly dimensions: ArrayDimensions;
  readonly sizes: readonly (number | null)[];
  /** Representação legível do tipo (ex: 'int', 'double', 'int[]', 'int[2][2]'). */
  readonly tipo: string;
  readonly categoria: SymbolCategory;
  readonly isConst: boolean;
  readonly linhaDeclaracao: number;
  readonly colunaDeclaracao: number;
  readonly linhasUso: number[];
  /** Total de referências (incluindo múltiplos usos na mesma linha). */
  usoCount: number;
}

export interface DeclareSymbolInput {
  readonly identificador: string;
  readonly baseType: BaseType;
  readonly dimensions: ArrayDimensions;
  readonly sizes: readonly (number | null)[];
  readonly isConst: boolean;
  readonly linhaDeclaracao: number;
  readonly colunaDeclaracao: number;
}

export function formatSymbolId(id: number): string {
  return `<id, ${id}>`;
}

export function formatTypeSignature(
  baseType: BaseType,
  dimensions: ArrayDimensions,
  sizes: readonly (number | null)[],
): string {
  if (dimensions === 0) {
    return baseType;
  }
  let suffix = '';
  for (let i = 0; i < dimensions; i += 1) {
    const size = sizes[i];
    suffix += size !== null && size !== undefined ? `[${size}]` : '[]';
  }
  return `${baseType}${suffix}`;
}

export function resolveSymbolCategory(
  isConst: boolean,
  dimensions: ArrayDimensions,
): SymbolCategory {
  if (isConst) {
    return 'Constante';
  }
  if (dimensions === 1) {
    return 'Vetor 1D';
  }
  if (dimensions === 2) {
    return 'Matriz 2D';
  }
  return 'Variável Simples';
}

interface ScopeFrame {
  readonly id: number;
  readonly symbols: Map<string, SymbolEntry>;
}

export class SymbolTable {
  private readonly entries: SymbolEntry[] = [];
  private readonly scopeStack: ScopeFrame[] = [];
  private nextSymbolId = 1;
  private nextScopeId = 0;

  constructor() {
    // Escopo 0: AutoMain (bloco principal implícito)
    this.enterScope();
  }

  public get currentScopeId(): number {
    const top = this.scopeStack[this.scopeStack.length - 1];
    return top ? top.id : 0;
  }

  public enterScope(): number {
    const scopeId = this.nextScopeId;
    this.nextScopeId += 1;
    this.scopeStack.push({
      id: scopeId,
      symbols: new Map<string, SymbolEntry>(),
    });
    return scopeId;
  }

  public exitScope(): void {
    // Nunca remove o escopo global 0
    if (this.scopeStack.length > 1) {
      this.scopeStack.pop();
    }
  }

  /**
   * Declara um novo símbolo no escopo atual.
   * Retorna `null` se já existir um símbolo com o mesmo nome no escopo atual.
   */
  public declare(input: DeclareSymbolInput): SymbolEntry | null {
    const currentScope = this.scopeStack[this.scopeStack.length - 1];
    if (!currentScope) {
      return null;
    }

    if (currentScope.symbols.has(input.identificador)) {
      return null;
    }

    const entry: SymbolEntry = {
      id: this.nextSymbolId,
      identificador: input.identificador,
      escopo: currentScope.id,
      baseType: input.baseType,
      dimensions: input.dimensions,
      sizes: [...input.sizes],
      tipo: formatTypeSignature(input.baseType, input.dimensions, input.sizes),
      categoria: resolveSymbolCategory(input.isConst, input.dimensions),
      isConst: input.isConst,
      linhaDeclaracao: input.linhaDeclaracao,
      colunaDeclaracao: input.colunaDeclaracao,
      linhasUso: [],
      usoCount: 0,
    };

    this.nextSymbolId += 1;
    currentScope.symbols.set(input.identificador, entry);
    this.entries.push(entry);
    return entry;
  }

  /** Procura um símbolo apenas no escopo atual (útil para checar redeclaração). */
  public lookupCurrentScope(name: string): SymbolEntry | undefined {
    const currentScope = this.scopeStack[this.scopeStack.length - 1];
    return currentScope?.symbols.get(name);
  }

  /** Procura um símbolo do escopo mais interno até o escopo global 0. */
  public lookup(name: string): SymbolEntry | undefined {
    for (let i = this.scopeStack.length - 1; i >= 0; i -= 1) {
      const frame = this.scopeStack[i];
      const found = frame?.symbols.get(name);
      if (found) {
        return found;
      }
    }
    return undefined;
  }

  /** Registra o uso de um símbolo em determinada linha (evitando duplicatas na lista de linhas). */
  public recordUsage(entry: SymbolEntry, line: number): void {
    entry.usoCount += 1;
    if (!entry.linhasUso.includes(line)) {
      entry.linhasUso.push(line);
    }
  }

  public getAllEntries(): SymbolEntry[] {
    return this.entries.map((entry) => ({
      ...entry,
      sizes: [...entry.sizes],
      linhasUso: [...entry.linhasUso],
    }));
  }

  public getUnusedEntries(): SymbolEntry[] {
    return this.entries
      .filter((entry) => entry.linhasUso.length === 0)
      .map((entry) => ({
        ...entry,
        sizes: [...entry.sizes],
        linhasUso: [...entry.linhasUso],
      }));
  }
}
