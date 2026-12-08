import type {
  ArrayDimensions,
  ArrayLiteralNode,
  AssignNode,
  AssignTarget,
  BaseType,
  BinaryExprNode,
  BlockNode,
  CastExprNode,
  DoWhileNode,
  Expression,
  ForNode,
  IfNode,
  IndexExprNode,
  InputNode,
  PrintNode,
  ProgramNode,
  Statement,
  UnaryExprNode,
  VarDeclNode,
  WhileNode,
} from './ast.js';
import { createDiagnostic, type Diagnostic } from './diagnostics.js';

export type ScalarValue = number | string | boolean;
export type RuntimeValue = ScalarValue | ScalarValue[] | ScalarValue[][];

export type InputCallback = (
  varName: string,
  expectedType: BaseType,
) => string | number | boolean;

export type PrintCallback = (line: string) => void;

export interface InterpreterOptions {
  /** Fila pré-definida de valores para chamadas a `input(...)`. */
  readonly inputs?: readonly (string | number | boolean)[];
  /** Callback opcional chamado quando a fila `inputs` se esgota ou não é informada. */
  readonly onInput?: InputCallback;
  /** Callback opcional invocado a cada comando `print(...)`. */
  readonly onPrint?: PrintCallback;
  /** Limite máximo de passos executados para evitar loops infinitos (padrão: 100_000). */
  readonly maxSteps?: number;
}

export interface ExecutionResult {
  readonly output: string[];
  readonly diagnostics: Diagnostic[];
  readonly steps: number;
  readonly halted: boolean;
}

interface VariableSlot {
  readonly baseType: BaseType;
  readonly dimensions: ArrayDimensions;
  readonly isConst: boolean;
  value: RuntimeValue;
}

class RuntimeError extends Error {
  public readonly code: string;
  public readonly line: number;
  public readonly column: number;
  public readonly lexeme: string | undefined;

  constructor(
    code: string,
    message: string,
    line: number,
    column: number,
    lexeme?: string,
  ) {
    super(message);
    this.name = 'RuntimeError';
    this.code = code;
    this.line = line;
    this.column = column;
    this.lexeme = lexeme;
  }
}

class Environment {
  private readonly values = new Map<string, VariableSlot>();
  private readonly parent: Environment | null;

  constructor(parent: Environment | null = null) {
    this.parent = parent;
  }

  public define(name: string, slot: VariableSlot): void {
    this.values.set(name, slot);
  }

  public resolve(name: string): VariableSlot | undefined {
    const local = this.values.get(name);
    if (local) {
      return local;
    }
    return this.parent?.resolve(name);
  }
}

function defaultScalar(baseType: BaseType): ScalarValue {
  switch (baseType) {
    case 'int':
    case 'double':
      return 0;
    case 'String':
      return '';
    case 'boolean':
      return false;
  }
}

function createDefaultArray(
  baseType: BaseType,
  dimensions: ArrayDimensions,
  sizes: readonly (number | null)[],
): RuntimeValue {
  if (dimensions === 0) {
    return defaultScalar(baseType);
  }
  if (dimensions === 1) {
    const len = sizes[0] ?? 0;
    return Array.from({ length: len }, () => defaultScalar(baseType));
  }
  const rows = sizes[0] ?? 0;
  const cols = sizes[1] ?? 0;
  return Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => defaultScalar(baseType)),
  );
}

function cloneRuntimeValue(value: RuntimeValue): RuntimeValue {
  if (!Array.isArray(value)) {
    return value;
  }
  if (value.length > 0 && Array.isArray(value[0])) {
    return (value as ScalarValue[][]).map((row) => [...row]);
  }
  return [...(value as ScalarValue[])];
}

function formatRuntimeValue(value: RuntimeValue): string {
  if (Array.isArray(value)) {
    return `[${value.map((el) => formatRuntimeValue(el as RuntimeValue)).join(', ')}]`;
  }
  return String(value);
}

function coerceScalarForType(
  raw: ScalarValue,
  targetType: BaseType,
  line: number,
  column: number,
): ScalarValue {
  switch (targetType) {
    case 'int': {
      if (typeof raw === 'number') {
        return Math.trunc(raw);
      }
      if (typeof raw === 'boolean') {
        return raw ? 1 : 0;
      }
      const trimmed = raw.trim();
      if (trimmed.length === 0) {
        throw new RuntimeError(
          'RUN005',
          `Não foi possível converter "${raw}" para 'int'.`,
          line,
          column,
        );
      }
      const parsed = Number(trimmed);
      if (!Number.isFinite(parsed)) {
        throw new RuntimeError(
          'RUN005',
          `Não foi possível converter "${raw}" para 'int'.`,
          line,
          column,
        );
      }
      return Math.trunc(parsed);
    }

    case 'double': {
      if (typeof raw === 'number') {
        return raw;
      }
      if (typeof raw === 'boolean') {
        return raw ? 1 : 0;
      }
      const trimmed = raw.trim();
      if (trimmed.length === 0) {
        throw new RuntimeError(
          'RUN005',
          `Não foi possível converter "${raw}" para 'double'.`,
          line,
          column,
        );
      }
      const parsed = Number(trimmed);
      if (!Number.isFinite(parsed)) {
        throw new RuntimeError(
          'RUN005',
          `Não foi possível converter "${raw}" para 'double'.`,
          line,
          column,
        );
      }
      return parsed;
    }

    case 'String':
      return String(raw);

    case 'boolean': {
      if (typeof raw === 'boolean') {
        return raw;
      }
      if (typeof raw === 'number') {
        return raw !== 0;
      }
      const normalized = raw.trim().toLowerCase();
      if (normalized === 'true' || normalized === '1') {
        return true;
      }
      if (normalized === 'false' || normalized === '0' || normalized === '') {
        return false;
      }
      throw new RuntimeError(
        'RUN005',
        `Não foi possível converter "${raw}" para 'boolean'. Use 'true' ou 'false'.`,
        line,
        column,
      );
    }
  }
}

export class Interpreter {
  private readonly inputs: readonly (string | number | boolean)[];
  private inputCursor = 0;
  private readonly onInput: InputCallback | undefined;
  private readonly onPrint: PrintCallback | undefined;
  private readonly maxSteps: number;

  private readonly output: string[] = [];
  private readonly diagnostics: Diagnostic[] = [];
  private steps = 0;
  private env = new Environment();

  constructor(options: InterpreterOptions = {}) {
    this.inputs = options.inputs ?? [];
    this.onInput = options.onInput;
    this.onPrint = options.onPrint;
    this.maxSteps = options.maxSteps ?? 100_000;
  }

  public execute(ast: ProgramNode): ExecutionResult {
    let halted = false;
    try {
      for (const stmt of ast.body) {
        this.execStatement(stmt);
      }
    } catch (err) {
      if (err instanceof RuntimeError) {
        halted = true;
        const diagnostic =
          err.lexeme !== undefined
            ? createDiagnostic({
                phase: 'interpreter',
                severity: 'error',
                code: err.code,
                message: err.message,
                line: err.line,
                column: err.column,
                lexeme: err.lexeme,
              })
            : createDiagnostic({
                phase: 'interpreter',
                severity: 'error',
                code: err.code,
                message: err.message,
                line: err.line,
                column: err.column,
              });
        this.diagnostics.push(diagnostic);
      } else {
        throw err;
      }
    }

    return {
      output: [...this.output],
      diagnostics: [...this.diagnostics],
      steps: this.steps,
      halted,
    };
  }

  private tick(line: number, column: number): void {
    this.steps += 1;
    if (this.steps > this.maxSteps) {
      throw new RuntimeError(
        'RUN001',
        `Limite máximo de execução excedido (${this.maxSteps} passos). Possível loop infinito.`,
        line,
        column,
      );
    }
  }

  // ==========================================================================
  // Execução de Comandos
  // ==========================================================================

  private execStatement(stmt: Statement): void {
    this.tick(stmt.line, stmt.column);

    switch (stmt.kind) {
      case 'VarDecl':
        this.execVarDecl(stmt);
        return;
      case 'Assign':
        this.execAssign(stmt);
        return;
      case 'If':
        this.execIf(stmt);
        return;
      case 'While':
        this.execWhile(stmt);
        return;
      case 'For':
        this.execFor(stmt);
        return;
      case 'DoWhile':
        this.execDoWhile(stmt);
        return;
      case 'Input':
        this.execInput(stmt);
        return;
      case 'Print':
        this.execPrint(stmt);
        return;
    }
  }

  private execBlock(block: BlockNode, createScope = true): void {
    const previousEnv = this.env;
    if (createScope) {
      this.env = new Environment(previousEnv);
    }
    try {
      for (const stmt of block.statements) {
        this.execStatement(stmt);
      }
    } finally {
      this.env = previousEnv;
    }
  }

  private execVarDecl(node: VarDeclNode): void {
    const { baseType, dimensions, sizes } = node.typeAnnotation;
    let value: RuntimeValue;

    if (node.initializer) {
      const evaluated = this.evalExpression(node.initializer);
      if (dimensions === 0) {
        value = coerceScalarForType(
          evaluated as ScalarValue,
          baseType,
          node.line,
          node.column,
        );
      } else {
        value = this.normalizeArrayValue(
          evaluated,
          baseType,
          dimensions,
          node.line,
          node.column,
        );
      }
    } else {
      value = createDefaultArray(baseType, dimensions, sizes);
    }

    this.env.define(node.name, {
      baseType,
      dimensions,
      isConst: node.isConst,
      value,
    });
  }

  private normalizeArrayValue(
    value: RuntimeValue,
    baseType: BaseType,
    dimensions: ArrayDimensions,
    line: number,
    column: number,
  ): RuntimeValue {
    const cloned = cloneRuntimeValue(value);
    if (dimensions === 1 && Array.isArray(cloned)) {
      return (cloned as ScalarValue[]).map((el) =>
        coerceScalarForType(el, baseType, line, column),
      );
    }
    if (dimensions === 2 && Array.isArray(cloned)) {
      return (cloned as ScalarValue[][]).map((row) =>
        row.map((cell) => coerceScalarForType(cell, baseType, line, column)),
      );
    }
    return cloned;
  }

  private writeTarget(target: AssignTarget, newValue: RuntimeValue): void {
    const slot = this.env.resolve(target.name);
    if (!slot) {
      throw new RuntimeError(
        'RUN006',
        `Variável '${target.name}' não encontrada em tempo de execução.`,
        target.line,
        target.column,
        target.name,
      );
    }

    if (slot.isConst) {
      throw new RuntimeError(
        'RUN007',
        `Não é permitido modificar a constante '${target.name}'.`,
        target.line,
        target.column,
        target.name,
      );
    }

    if (target.indices.length === 0) {
      slot.value =
        slot.dimensions === 0
          ? coerceScalarForType(
              newValue as ScalarValue,
              slot.baseType,
              target.line,
              target.column,
            )
          : this.normalizeArrayValue(
              newValue,
              slot.baseType,
              slot.dimensions,
              target.line,
              target.column,
            );
      return;
    }

    if (target.indices.length === 1) {
      const idx = this.evalIndex(target.indices[0]!);
      const arr = slot.value;
      if (!Array.isArray(arr) || idx < 0 || idx >= arr.length) {
        throw new RuntimeError(
          'RUN003',
          `Índice ${idx} fora dos limites do array '${target.name}' (tamanho ${Array.isArray(arr) ? arr.length : 0}).`,
          target.indices[0]!.line,
          target.indices[0]!.column,
          target.name,
        );
      }

      if (slot.dimensions === 1) {
        (arr as ScalarValue[])[idx] = coerceScalarForType(
          newValue as ScalarValue,
          slot.baseType,
          target.line,
          target.column,
        );
      } else {
        (arr as ScalarValue[][])[idx] = this.normalizeArrayValue(
          newValue,
          slot.baseType,
          1,
          target.line,
          target.column,
        ) as ScalarValue[];
      }
      return;
    }

    // 2D: matriz[i][j] = valor
    const rowIdx = this.evalIndex(target.indices[0]!);
    const colIdx = this.evalIndex(target.indices[1]!);
    const mat = slot.value as ScalarValue[][];
    if (!Array.isArray(mat) || rowIdx < 0 || rowIdx >= mat.length) {
      throw new RuntimeError(
        'RUN003',
        `Índice de linha ${rowIdx} fora dos limites da matriz '${target.name}' (${Array.isArray(mat) ? mat.length : 0} linhas).`,
        target.indices[0]!.line,
        target.indices[0]!.column,
        target.name,
      );
    }
    const row = mat[rowIdx];
    if (!Array.isArray(row) || colIdx < 0 || colIdx >= row.length) {
      throw new RuntimeError(
        'RUN003',
        `Índice de coluna ${colIdx} fora dos limites da matriz '${target.name}' (${Array.isArray(row) ? row.length : 0} colunas).`,
        target.indices[1]!.line,
        target.indices[1]!.column,
        target.name,
      );
    }
    row[colIdx] = coerceScalarForType(
      newValue as ScalarValue,
      slot.baseType,
      target.line,
      target.column,
    );
  }

  private execAssign(node: AssignNode): void {
    const value = this.evalExpression(node.value);
    this.writeTarget(node.target, value);
  }

  private execIf(node: IfNode): void {
    const condition = Boolean(this.evalExpression(node.condition));
    if (condition) {
      this.execBlock(node.consequent, true);
    } else if (node.alternate) {
      if (node.alternate.kind === 'If') {
        this.execIf(node.alternate);
      } else {
        this.execBlock(node.alternate, true);
      }
    }
  }

  private execWhile(node: WhileNode): void {
    while (Boolean(this.evalExpression(node.condition))) {
      this.tick(node.line, node.column);
      this.execBlock(node.body, true);
    }
  }

  private execFor(node: ForNode): void {
    const previousEnv = this.env;
    this.env = new Environment(previousEnv);
    try {
      if (node.init) {
        this.execStatement(node.init);
      }
      while (
        node.condition === null ||
        Boolean(this.evalExpression(node.condition))
      ) {
        this.tick(node.line, node.column);
        this.execBlock(node.body, false);
        if (node.update) {
          this.execAssign(node.update);
        }
      }
    } finally {
      this.env = previousEnv;
    }
  }

  private execDoWhile(node: DoWhileNode): void {
    do {
      this.tick(node.line, node.column);
      this.execBlock(node.body, true);
    } while (Boolean(this.evalExpression(node.condition)));
  }

  private execInput(node: InputNode): void {
    const slot = this.env.resolve(node.target.name);
    if (!slot) {
      throw new RuntimeError(
        'RUN006',
        `Variável '${node.target.name}' não encontrada em tempo de execução.`,
        node.target.line,
        node.target.column,
        node.target.name,
      );
    }

    let rawInput: string | number | boolean;
    if (this.inputCursor < this.inputs.length) {
      rawInput = this.inputs[this.inputCursor]!;
      this.inputCursor += 1;
    } else if (this.onInput) {
      rawInput = this.onInput(node.target.name, slot.baseType);
    } else {
      throw new RuntimeError(
        'RUN004',
        `Nenhuma entrada disponível para 'input(${node.target.name})'.`,
        node.line,
        node.column,
        node.target.name,
      );
    }

    const coerced = coerceScalarForType(
      rawInput,
      slot.baseType,
      node.line,
      node.column,
    );
    this.writeTarget(node.target, coerced);
  }

  private execPrint(node: PrintNode): void {
    let text = '';
    for (const arg of node.args) {
      const formatted = formatRuntimeValue(this.evalExpression(arg));
      if (
        text.length > 0 &&
        formatted.length > 0 &&
        !/\s$/.test(text) &&
        !/^\s/.test(formatted)
      ) {
        text += ' ';
      }
      text += formatted;
    }

    this.output.push(text);
    this.onPrint?.(text);
  }

  // ==========================================================================
  // Avaliação de Expressões
  // ==========================================================================

  private evalIndex(expr: Expression): number {
    const val = this.evalExpression(expr);
    if (typeof val !== 'number' || !Number.isInteger(val)) {
      throw new RuntimeError(
        'RUN003',
        `Índice de array inválido: '${String(val)}'.`,
        expr.line,
        expr.column,
      );
    }
    return val;
  }

  private evalExpression(expr: Expression): RuntimeValue {
    switch (expr.kind) {
      case 'NumberLiteral':
        return expr.value;
      case 'StringLiteral':
        return expr.value;
      case 'BooleanLiteral':
        return expr.value;
      case 'Identifier': {
        const slot = this.env.resolve(expr.name);
        if (!slot) {
          throw new RuntimeError(
            'RUN006',
            `Variável '${expr.name}' não encontrada em tempo de execução.`,
            expr.line,
            expr.column,
            expr.name,
          );
        }
        return slot.value;
      }
      case 'IndexExpr':
        return this.evalIndexExpr(expr);
      case 'ArrayLiteral':
        return this.evalArrayLiteral(expr);
      case 'UnaryExpr':
        return this.evalUnaryExpr(expr);
      case 'BinaryExpr':
        return this.evalBinaryExpr(expr);
      case 'CastExpr':
        return this.evalCastExpr(expr);
    }
  }

  private evalIndexExpr(node: IndexExprNode): RuntimeValue {
    const slot = this.env.resolve(node.target.name);
    if (!slot) {
      throw new RuntimeError(
        'RUN006',
        `Variável '${node.target.name}' não encontrada em tempo de execução.`,
        node.target.line,
        node.target.column,
        node.target.name,
      );
    }

    let current: RuntimeValue = slot.value;
    for (const idxExpr of node.indices) {
      const idx = this.evalIndex(idxExpr);
      if (!Array.isArray(current) || idx < 0 || idx >= current.length) {
        throw new RuntimeError(
          'RUN003',
          `Índice ${idx} fora dos limites do array '${node.target.name}' (tamanho ${Array.isArray(current) ? current.length : 0}).`,
          idxExpr.line,
          idxExpr.column,
          node.target.name,
        );
      }
      current = current[idx] as RuntimeValue;
    }
    return current;
  }

  private evalArrayLiteral(node: ArrayLiteralNode): RuntimeValue {
    return node.elements.map((el) =>
      this.evalExpression(el),
    ) as unknown as RuntimeValue;
  }

  private evalUnaryExpr(node: UnaryExprNode): RuntimeValue {
    const operand = this.evalExpression(node.operand);
    switch (node.operator) {
      case '!':
        return !Boolean(operand);
      case '-':
        return -Number(operand);
      case '+':
        return +Number(operand);
    }
  }

  private evalBinaryExpr(node: BinaryExprNode): RuntimeValue {
    // Avaliação em curto-circuito (short-circuit) para && e ||
    if (node.operator === '&&') {
      const left = Boolean(this.evalExpression(node.left));
      return left ? Boolean(this.evalExpression(node.right)) : false;
    }
    if (node.operator === '||') {
      const left = Boolean(this.evalExpression(node.left));
      return left ? true : Boolean(this.evalExpression(node.right));
    }

    const left = this.evalExpression(node.left);
    const right = this.evalExpression(node.right);

    switch (node.operator) {
      case '+':
        if (typeof left === 'string' && typeof right === 'string') {
          return left + right;
        }
        return Number(left) + Number(right);
      case '-':
        return Number(left) - Number(right);
      case '*':
        return Number(left) * Number(right);
      case '/': {
        const divisor = Number(right);
        if (divisor === 0) {
          throw new RuntimeError(
            'RUN002',
            'Divisão por zero em tempo de execução.',
            node.line,
            node.column,
            '/',
          );
        }
        // Divisão real (ponto flutuante) conforme especificação oficial de Cascata
        return Number(left) / divisor;
      }
      case '%': {
        const divisor = Number(right);
        if (divisor === 0) {
          throw new RuntimeError(
            'RUN002',
            'Operação de módulo (%) por zero em tempo de execução.',
            node.line,
            node.column,
            '%',
          );
        }
        return Math.trunc(Number(left) % divisor);
      }
      case '<':
        return Number(left) < Number(right);
      case '<=':
        return Number(left) <= Number(right);
      case '>':
        return Number(left) > Number(right);
      case '>=':
        return Number(left) >= Number(right);
      case '==':
        return left === right;
      case '!=':
        return left !== right;
    }
  }

  private evalCastExpr(node: CastExprNode): RuntimeValue {
    const inner = this.evalExpression(node.expression);
    return coerceScalarForType(
      inner as ScalarValue,
      node.targetType,
      node.line,
      node.column,
    );
  }
}

export function interpret(
  ast: ProgramNode,
  options: InterpreterOptions = {},
): ExecutionResult {
  return new Interpreter(options).execute(ast);
}
