import type { AssemblyInstruction, AssemblyProgram, RegisterName } from './assembly.js';
import type { ArrayDimensions, BaseType } from './ast.js';
import { createDiagnostic, type Diagnostic } from './diagnostics.js';
import type {
  InputCallback,
  InterpreterOptions,
  PrintCallback,
  RuntimeValue,
  ScalarValue,
} from './interpreter.js';

export interface VmMemorySnapshotEntry {
  readonly slot: string;
  readonly baseType: BaseType;
  readonly dimensions: ArrayDimensions;
  readonly isConst: boolean;
  readonly value: RuntimeValue;
  readonly formattedValue: string;
}

export interface VmRegisterSnapshotEntry {
  readonly register: RegisterName;
  readonly value: RuntimeValue;
  readonly formattedValue: string;
}

export interface VmExecutionResult {
  readonly output: string[];
  readonly diagnostics: Diagnostic[];
  readonly cycles: number;
  readonly halted: boolean;
  readonly executionTimeMs: number;
  readonly registers: VmRegisterSnapshotEntry[];
  readonly memory: VmMemorySnapshotEntry[];
}

interface VmMemorySlot {
  readonly baseType: BaseType;
  readonly dimensions: ArrayDimensions;
  readonly isConst: boolean;
  initialized: boolean;
  value: RuntimeValue;
}

class VmRuntimeError extends Error {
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
    this.name = 'VmRuntimeError';
    this.code = code;
    this.line = line;
    this.column = column;
    this.lexeme = lexeme;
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

function createDefaultValue(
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

export function formatVmValue(value: RuntimeValue): string {
  if (Array.isArray(value)) {
    return `[${value.map((el) => formatVmValue(el as RuntimeValue)).join(', ')}]`;
  }
  return String(value);
}

function coerceScalar(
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
        throw new VmRuntimeError(
          'RUN005',
          `Não foi possível converter "${raw}" para 'int'.`,
          line,
          column,
        );
      }
      const parsed = Number(trimmed);
      if (!Number.isFinite(parsed)) {
        throw new VmRuntimeError(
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
        throw new VmRuntimeError(
          'RUN005',
          `Não foi possível converter "${raw}" para 'double'.`,
          line,
          column,
        );
      }
      const parsed = Number(trimmed);
      if (!Number.isFinite(parsed)) {
        throw new VmRuntimeError(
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
      throw new VmRuntimeError(
        'RUN005',
        `Não foi possível converter "${raw}" para 'boolean'. Use 'true' ou 'false'.`,
        line,
        column,
      );
    }
  }
}

function normalizeArray(
  value: RuntimeValue,
  baseType: BaseType,
  dimensions: ArrayDimensions,
  line: number,
  column: number,
): RuntimeValue {
  const cloned = cloneRuntimeValue(value);
  if (dimensions === 1 && Array.isArray(cloned)) {
    return (cloned as ScalarValue[]).map((el) =>
      coerceScalar(el, baseType, line, column),
    );
  }
  if (dimensions === 2 && Array.isArray(cloned)) {
    return (cloned as ScalarValue[][]).map((row) =>
      row.map((cell) => coerceScalar(cell, baseType, line, column)),
    );
  }
  return cloned;
}

export class RegisterVm {
  private readonly inputs: readonly (string | number | boolean)[];
  private inputCursor = 0;
  private readonly onInput: InputCallback | undefined;
  private readonly onPrint: PrintCallback | undefined;
  private readonly maxCycles: number;

  private readonly registers = new Map<RegisterName, RuntimeValue>();
  private readonly memory = new Map<string, VmMemorySlot>();
  private readonly output: string[] = [];
  private readonly diagnostics: Diagnostic[] = [];

  constructor(options: InterpreterOptions = {}) {
    this.inputs = options.inputs ?? [];
    this.onInput = options.onInput;
    this.onPrint = options.onPrint;
    this.maxCycles = options.maxSteps ?? 200_000;
  }

  public run(program: AssemblyProgram): VmExecutionResult {
    const startMs = performance.now();
    let pc = 0;
    let cycles = 0;
    let halted = false;

    try {
      while (pc >= 0 && pc < program.instructions.length) {
        const inst = program.instructions[pc]!;
        cycles += 1;
        if (cycles > this.maxCycles) {
          throw new VmRuntimeError(
            'RUN001',
            `Limite máximo de execução na VM excedido (${this.maxCycles} ciclos). Possível loop infinito.`,
            inst.line,
            inst.column,
          );
        }

        const nextPc = this.execInstruction(inst, pc, program.labels);
        if (nextPc === -1) {
          break;
        }
        pc = nextPc;
      }
    } catch (err) {
      if (err instanceof VmRuntimeError) {
        halted = true;
        const diag =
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
        this.diagnostics.push(diag);
      } else {
        throw err;
      }
    }

    const executionTimeMs = Math.max(0, performance.now() - startMs);

    const registerSnapshot: VmRegisterSnapshotEntry[] = Array.from(
      this.registers.entries(),
    )
      .sort(([a], [b]) => Number(a.slice(1)) - Number(b.slice(1)))
      .map(([register, value]) => ({
        register,
        value: cloneRuntimeValue(value),
        formattedValue: formatVmValue(value),
      }));

    const memorySnapshot: VmMemorySnapshotEntry[] = Array.from(
      this.memory.entries(),
    ).map(([slot, entry]) => ({
      slot,
      baseType: entry.baseType,
      dimensions: entry.dimensions,
      isConst: entry.isConst,
      value: cloneRuntimeValue(entry.value),
      formattedValue: formatVmValue(entry.value),
    }));

    return {
      output: [...this.output],
      diagnostics: [...this.diagnostics],
      cycles,
      halted,
      executionTimeMs,
      registers: registerSnapshot,
      memory: memorySnapshot,
    };
  }

  private readReg(reg: RegisterName, line: number, column: number): RuntimeValue {
    const val = this.registers.get(reg);
    if (val === undefined) {
      throw new VmRuntimeError(
        'VM001',
        `Registrador '${reg}' lido antes de ser inicializado.`,
        line,
        column,
        reg,
      );
    }
    return val;
  }

  private resolveSlot(slotName: string, line: number, column: number): VmMemorySlot {
    const slot = this.memory.get(slotName);
    if (!slot) {
      throw new VmRuntimeError(
        'RUN006',
        `Variável '${slotName}' não encontrada na memória da VM.`,
        line,
        column,
        slotName,
      );
    }
    return slot;
  }

  private readIndex(reg: RegisterName, line: number, column: number): number {
    const val = this.readReg(reg, line, column);
    if (typeof val !== 'number' || !Number.isInteger(val)) {
      throw new VmRuntimeError(
        'RUN003',
        `Índice de array inválido: '${String(val)}'.`,
        line,
        column,
      );
    }
    return val;
  }

  private resolveJumpTarget(
    label: string,
    labels: Readonly<Record<string, number>>,
    line: number,
    column: number,
  ): number {
    const targetPc = labels[label];
    if (targetPc === undefined) {
      throw new VmRuntimeError(
        'VM002',
        `Rótulo de salto '${label}' não encontrado no código Assembly.`,
        line,
        column,
        label,
      );
    }
    return targetPc;
  }

  private execInstruction(
    inst: AssemblyInstruction,
    pc: number,
    labels: Readonly<Record<string, number>>,
  ): number {
    switch (inst.op) {
      case 'ALLOC': {
        this.memory.set(inst.slot, {
          baseType: inst.baseType,
          dimensions: inst.dimensions,
          isConst: inst.isConst,
          initialized: false,
          value: createDefaultValue(inst.baseType, inst.dimensions, inst.sizes),
        });
        return pc + 1;
      }

      case 'MOV': {
        this.registers.set(inst.dst, inst.value);
        return pc + 1;
      }

      case 'LOAD': {
        const slot = this.resolveSlot(inst.slot, inst.line, inst.column);
        this.registers.set(inst.dst, slot.value);
        return pc + 1;
      }

      case 'STORE': {
        const slot = this.resolveSlot(inst.slot, inst.line, inst.column);
        if (slot.isConst && slot.initialized) {
          throw new VmRuntimeError(
            'RUN007',
            `Não é permitido modificar a constante '${inst.slot}'.`,
            inst.line,
            inst.column,
            inst.slot,
          );
        }
        const raw = this.readReg(inst.src, inst.line, inst.column);
        slot.value =
          slot.dimensions === 0
            ? coerceScalar(raw as ScalarValue, slot.baseType, inst.line, inst.column)
            : normalizeArray(raw, slot.baseType, slot.dimensions, inst.line, inst.column);
        slot.initialized = true;
        return pc + 1;
      }

      case 'MKARR': {
        const elements = inst.elements.map((reg) =>
          this.readReg(reg, inst.line, inst.column),
        );
        this.registers.set(inst.dst, elements as unknown as RuntimeValue);
        return pc + 1;
      }

      case 'ALOAD': {
        const slot = this.resolveSlot(inst.slot, inst.line, inst.column);
        const idx = this.readIndex(inst.indexReg, inst.line, inst.column);
        const arr = slot.value;
        if (!Array.isArray(arr) || idx < 0 || idx >= arr.length) {
          throw new VmRuntimeError(
            'RUN003',
            `Índice ${idx} fora dos limites do array '${inst.slot}' (tamanho ${Array.isArray(arr) ? arr.length : 0}).`,
            inst.line,
            inst.column,
            inst.slot,
          );
        }
        this.registers.set(inst.dst, arr[idx] as RuntimeValue);
        return pc + 1;
      }

      case 'ASTORE': {
        const slot = this.resolveSlot(inst.slot, inst.line, inst.column);
        if (slot.isConst) {
          throw new VmRuntimeError(
            'RUN007',
            `Não é permitido modificar a constante '${inst.slot}'.`,
            inst.line,
            inst.column,
            inst.slot,
          );
        }
        const idx = this.readIndex(inst.indexReg, inst.line, inst.column);
        const arr = slot.value;
        if (!Array.isArray(arr) || idx < 0 || idx >= arr.length) {
          throw new VmRuntimeError(
            'RUN003',
            `Índice ${idx} fora dos limites do array '${inst.slot}' (tamanho ${Array.isArray(arr) ? arr.length : 0}).`,
            inst.line,
            inst.column,
            inst.slot,
          );
        }
        const val = this.readReg(inst.src, inst.line, inst.column);
        if (slot.dimensions === 1) {
          (arr as ScalarValue[])[idx] = coerceScalar(
            val as ScalarValue,
            slot.baseType,
            inst.line,
            inst.column,
          );
        } else {
          (arr as ScalarValue[][])[idx] = normalizeArray(
            val,
            slot.baseType,
            1,
            inst.line,
            inst.column,
          ) as ScalarValue[];
        }
        return pc + 1;
      }

      case 'MLOAD': {
        const slot = this.resolveSlot(inst.slot, inst.line, inst.column);
        const rowIdx = this.readIndex(inst.rowReg, inst.line, inst.column);
        const colIdx = this.readIndex(inst.colReg, inst.line, inst.column);
        const mat = slot.value as ScalarValue[][];
        if (!Array.isArray(mat) || rowIdx < 0 || rowIdx >= mat.length) {
          throw new VmRuntimeError(
            'RUN003',
            `Índice de linha ${rowIdx} fora dos limites da matriz '${inst.slot}' (${Array.isArray(mat) ? mat.length : 0} linhas).`,
            inst.line,
            inst.column,
            inst.slot,
          );
        }
        const row = mat[rowIdx];
        if (!Array.isArray(row) || colIdx < 0 || colIdx >= row.length) {
          throw new VmRuntimeError(
            'RUN003',
            `Índice de coluna ${colIdx} fora dos limites da matriz '${inst.slot}' (${Array.isArray(row) ? row.length : 0} colunas).`,
            inst.line,
            inst.column,
            inst.slot,
          );
        }
        this.registers.set(inst.dst, row[colIdx]!);
        return pc + 1;
      }

      case 'MSTORE': {
        const slot = this.resolveSlot(inst.slot, inst.line, inst.column);
        if (slot.isConst) {
          throw new VmRuntimeError(
            'RUN007',
            `Não é permitido modificar a constante '${inst.slot}'.`,
            inst.line,
            inst.column,
            inst.slot,
          );
        }
        const rowIdx = this.readIndex(inst.rowReg, inst.line, inst.column);
        const colIdx = this.readIndex(inst.colReg, inst.line, inst.column);
        const mat = slot.value as ScalarValue[][];
        if (!Array.isArray(mat) || rowIdx < 0 || rowIdx >= mat.length) {
          throw new VmRuntimeError(
            'RUN003',
            `Índice de linha ${rowIdx} fora dos limites da matriz '${inst.slot}' (${Array.isArray(mat) ? mat.length : 0} linhas).`,
            inst.line,
            inst.column,
            inst.slot,
          );
        }
        const row = mat[rowIdx];
        if (!Array.isArray(row) || colIdx < 0 || colIdx >= row.length) {
          throw new VmRuntimeError(
            'RUN003',
            `Índice de coluna ${colIdx} fora dos limites da matriz '${inst.slot}' (${Array.isArray(row) ? row.length : 0} colunas).`,
            inst.line,
            inst.column,
            inst.slot,
          );
        }
        const val = this.readReg(inst.src, inst.line, inst.column);
        row[colIdx] = coerceScalar(
          val as ScalarValue,
          slot.baseType,
          inst.line,
          inst.column,
        );
        return pc + 1;
      }

      case 'ADD': {
        const left = this.readReg(inst.left, inst.line, inst.column);
        const right = this.readReg(inst.right, inst.line, inst.column);
        const res =
          typeof left === 'string' && typeof right === 'string'
            ? left + right
            : Number(left) + Number(right);
        this.registers.set(inst.dst, res);
        return pc + 1;
      }

      case 'SUB': {
        const left = this.readReg(inst.left, inst.line, inst.column);
        const right = this.readReg(inst.right, inst.line, inst.column);
        this.registers.set(inst.dst, Number(left) - Number(right));
        return pc + 1;
      }

      case 'MUL': {
        const left = this.readReg(inst.left, inst.line, inst.column);
        const right = this.readReg(inst.right, inst.line, inst.column);
        this.registers.set(inst.dst, Number(left) * Number(right));
        return pc + 1;
      }

      case 'DIV': {
        const left = this.readReg(inst.left, inst.line, inst.column);
        const right = Number(this.readReg(inst.right, inst.line, inst.column));
        if (right === 0) {
          throw new VmRuntimeError(
            'RUN002',
            'Divisão por zero em tempo de execução.',
            inst.line,
            inst.column,
            '/',
          );
        }
        this.registers.set(inst.dst, Number(left) / right);
        return pc + 1;
      }

      case 'MOD': {
        const left = this.readReg(inst.left, inst.line, inst.column);
        const right = Number(this.readReg(inst.right, inst.line, inst.column));
        if (right === 0) {
          throw new VmRuntimeError(
            'RUN002',
            'Operação de módulo (%) por zero em tempo de execução.',
            inst.line,
            inst.column,
            '%',
          );
        }
        this.registers.set(inst.dst, Math.trunc(Number(left) % right));
        return pc + 1;
      }

      case 'NEG': {
        const val = this.readReg(inst.src, inst.line, inst.column);
        this.registers.set(inst.dst, -Number(val));
        return pc + 1;
      }

      case 'POS': {
        const val = this.readReg(inst.src, inst.line, inst.column);
        this.registers.set(inst.dst, +Number(val));
        return pc + 1;
      }

      case 'NOT': {
        const val = this.readReg(inst.src, inst.line, inst.column);
        this.registers.set(inst.dst, !Boolean(val));
        return pc + 1;
      }

      case 'CMPLT': {
        const left = this.readReg(inst.left, inst.line, inst.column);
        const right = this.readReg(inst.right, inst.line, inst.column);
        this.registers.set(inst.dst, Number(left) < Number(right));
        return pc + 1;
      }

      case 'CMPLE': {
        const left = this.readReg(inst.left, inst.line, inst.column);
        const right = this.readReg(inst.right, inst.line, inst.column);
        this.registers.set(inst.dst, Number(left) <= Number(right));
        return pc + 1;
      }

      case 'CMPGT': {
        const left = this.readReg(inst.left, inst.line, inst.column);
        const right = this.readReg(inst.right, inst.line, inst.column);
        this.registers.set(inst.dst, Number(left) > Number(right));
        return pc + 1;
      }

      case 'CMPGE': {
        const left = this.readReg(inst.left, inst.line, inst.column);
        const right = this.readReg(inst.right, inst.line, inst.column);
        this.registers.set(inst.dst, Number(left) >= Number(right));
        return pc + 1;
      }

      case 'CMPEQ': {
        const left = this.readReg(inst.left, inst.line, inst.column);
        const right = this.readReg(inst.right, inst.line, inst.column);
        this.registers.set(inst.dst, left === right);
        return pc + 1;
      }

      case 'CMPNE': {
        const left = this.readReg(inst.left, inst.line, inst.column);
        const right = this.readReg(inst.right, inst.line, inst.column);
        this.registers.set(inst.dst, left !== right);
        return pc + 1;
      }

      case 'CAST': {
        const raw = this.readReg(inst.src, inst.line, inst.column);
        const converted = coerceScalar(
          raw as ScalarValue,
          inst.targetType,
          inst.line,
          inst.column,
        );
        this.registers.set(inst.dst, converted);
        return pc + 1;
      }

      case 'JMP':
        return this.resolveJumpTarget(inst.target, labels, inst.line, inst.column);

      case 'JZ': {
        const cond = Boolean(this.readReg(inst.cond, inst.line, inst.column));
        return cond
          ? pc + 1
          : this.resolveJumpTarget(inst.target, labels, inst.line, inst.column);
      }

      case 'JNZ': {
        const cond = Boolean(this.readReg(inst.cond, inst.line, inst.column));
        return cond
          ? this.resolveJumpTarget(inst.target, labels, inst.line, inst.column)
          : pc + 1;
      }

      case 'IN': {
        let rawInput: string | number | boolean;
        if (this.inputCursor < this.inputs.length) {
          rawInput = this.inputs[this.inputCursor]!;
          this.inputCursor += 1;
        } else if (this.onInput) {
          rawInput = this.onInput(inst.varName, inst.expectedType);
        } else {
          throw new VmRuntimeError(
            'RUN004',
            `Nenhuma entrada disponível para 'input(${inst.varName})'.`,
            inst.line,
            inst.column,
            inst.varName,
          );
        }

        const coerced = coerceScalar(
          rawInput,
          inst.expectedType,
          inst.line,
          inst.column,
        );
        this.registers.set(inst.dst, coerced);
        return pc + 1;
      }

      case 'OUT': {
        let text = '';
        for (const reg of inst.args) {
          const formatted = formatVmValue(
            this.readReg(reg, inst.line, inst.column),
          );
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
        return pc + 1;
      }

      case 'HALT':
        return -1;
    }
  }
}

export function executeAssembly(
  program: AssemblyProgram,
  options: InterpreterOptions = {},
): VmExecutionResult {
  return new RegisterVm(options).run(program);
}
