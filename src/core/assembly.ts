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

export type RegisterName = `R${number}`;

export type AssemblyOpcode =
  | 'ALLOC'
  | 'MOV'
  | 'LOAD'
  | 'STORE'
  | 'MKARR'
  | 'ALOAD'
  | 'ASTORE'
  | 'MLOAD'
  | 'MSTORE'
  | 'ADD'
  | 'SUB'
  | 'MUL'
  | 'DIV'
  | 'MOD'
  | 'NEG'
  | 'POS'
  | 'NOT'
  | 'CMPLT'
  | 'CMPLE'
  | 'CMPGT'
  | 'CMPGE'
  | 'CMPEQ'
  | 'CMPNE'
  | 'CAST'
  | 'JMP'
  | 'JZ'
  | 'JNZ'
  | 'IN'
  | 'OUT'
  | 'HALT';

export interface DataSectionEntry {
  readonly slot: string;
  readonly sourceName: string;
  readonly baseType: BaseType;
  readonly dimensions: ArrayDimensions;
  readonly sizes: readonly (number | null)[];
  readonly isConst: boolean;
  readonly line: number;
}

export type ImmediateValue = number | string | boolean;

export type AssemblyInstruction =
  | {
      readonly op: 'ALLOC';
      readonly slot: string;
      readonly baseType: BaseType;
      readonly dimensions: ArrayDimensions;
      readonly sizes: readonly (number | null)[];
      readonly isConst: boolean;
      readonly line: number;
      readonly column: number;
      readonly comment?: string;
    }
  | {
      readonly op: 'MOV';
      readonly dst: RegisterName;
      readonly value: ImmediateValue;
      readonly line: number;
      readonly column: number;
      readonly comment?: string;
    }
  | {
      readonly op: 'LOAD';
      readonly dst: RegisterName;
      readonly slot: string;
      readonly line: number;
      readonly column: number;
      readonly comment?: string;
    }
  | {
      readonly op: 'STORE';
      readonly slot: string;
      readonly src: RegisterName;
      readonly line: number;
      readonly column: number;
      readonly comment?: string;
    }
  | {
      readonly op: 'MKARR';
      readonly dst: RegisterName;
      readonly elements: readonly RegisterName[];
      readonly line: number;
      readonly column: number;
      readonly comment?: string;
    }
  | {
      readonly op: 'ALOAD';
      readonly dst: RegisterName;
      readonly slot: string;
      readonly indexReg: RegisterName;
      readonly line: number;
      readonly column: number;
      readonly comment?: string;
    }
  | {
      readonly op: 'ASTORE';
      readonly slot: string;
      readonly indexReg: RegisterName;
      readonly src: RegisterName;
      readonly line: number;
      readonly column: number;
      readonly comment?: string;
    }
  | {
      readonly op: 'MLOAD';
      readonly dst: RegisterName;
      readonly slot: string;
      readonly rowReg: RegisterName;
      readonly colReg: RegisterName;
      readonly line: number;
      readonly column: number;
      readonly comment?: string;
    }
  | {
      readonly op: 'MSTORE';
      readonly slot: string;
      readonly rowReg: RegisterName;
      readonly colReg: RegisterName;
      readonly src: RegisterName;
      readonly line: number;
      readonly column: number;
      readonly comment?: string;
    }
  | {
      readonly op:
        | 'ADD'
        | 'SUB'
        | 'MUL'
        | 'DIV'
        | 'MOD'
        | 'CMPLT'
        | 'CMPLE'
        | 'CMPGT'
        | 'CMPGE'
        | 'CMPEQ'
        | 'CMPNE';
      readonly dst: RegisterName;
      readonly left: RegisterName;
      readonly right: RegisterName;
      readonly line: number;
      readonly column: number;
      readonly comment?: string;
    }
  | {
      readonly op: 'NEG' | 'POS' | 'NOT';
      readonly dst: RegisterName;
      readonly src: RegisterName;
      readonly line: number;
      readonly column: number;
      readonly comment?: string;
    }
  | {
      readonly op: 'CAST';
      readonly dst: RegisterName;
      readonly src: RegisterName;
      readonly targetType: BaseType;
      readonly line: number;
      readonly column: number;
      readonly comment?: string;
    }
  | {
      readonly op: 'JMP';
      readonly target: string;
      readonly line: number;
      readonly column: number;
      readonly comment?: string;
    }
  | {
      readonly op: 'JZ' | 'JNZ';
      readonly cond: RegisterName;
      readonly target: string;
      readonly line: number;
      readonly column: number;
      readonly comment?: string;
    }
  | {
      readonly op: 'IN';
      readonly dst: RegisterName;
      readonly varName: string;
      readonly expectedType: BaseType;
      readonly line: number;
      readonly column: number;
      readonly comment?: string;
    }
  | {
      readonly op: 'OUT';
      readonly args: readonly RegisterName[];
      readonly line: number;
      readonly column: number;
      readonly comment?: string;
    }
  | {
      readonly op: 'HALT';
      readonly line: number;
      readonly column: number;
      readonly comment?: string;
    };

export type AssemblyLine =
  | {
      readonly kind: 'label';
      readonly name: string;
      readonly instructionIndex: number;
    }
  | {
      readonly kind: 'instruction';
      readonly instructionIndex: number;
      readonly instruction: AssemblyInstruction;
    }
  | {
      readonly kind: 'comment';
      readonly text: string;
      readonly sourceLine?: number;
    };

export interface AssemblyProgram {
  readonly dataSection: readonly DataSectionEntry[];
  readonly instructions: readonly AssemblyInstruction[];
  readonly labels: Readonly<Record<string, number>>;
  readonly listing: readonly AssemblyLine[];
  readonly registerCount: number;
  readonly text: string;
}

interface ScopeBinding {
  readonly slot: string;
  readonly baseType: BaseType;
  readonly dimensions: ArrayDimensions;
  readonly isConst: boolean;
}

class CompileScope {
  private readonly bindings = new Map<string, ScopeBinding>();
  private readonly parent: CompileScope | null;

  constructor(parent: CompileScope | null = null) {
    this.parent = parent;
  }

  public define(name: string, binding: ScopeBinding): void {
    this.bindings.set(name, binding);
  }

  public resolve(name: string): ScopeBinding | undefined {
    const local = this.bindings.get(name);
    if (local) {
      return local;
    }
    return this.parent?.resolve(name);
  }
}

function formatImmediate(value: ImmediateValue): string {
  if (typeof value === 'string') {
    return JSON.stringify(value);
  }
  return String(value);
}

function formatDataDirective(entry: DataSectionEntry): string {
  const modifier = entry.isConst ? '.const' : '.var';
  if (entry.dimensions === 0) {
    return `  ${entry.slot}: ${modifier} ${entry.baseType}`;
  }
  const dims = entry.sizes
    .map((s) => (s !== null ? `[${s}]` : '[]'))
    .join('');
  return `  ${entry.slot}: ${modifier} ${entry.baseType}${dims}`;
}

export function formatInstruction(inst: AssemblyInstruction): string {
  const pad = (op: string) => op.padEnd(6, ' ');
  switch (inst.op) {
    case 'ALLOC': {
      const dims =
        inst.dimensions === 0
          ? ''
          : inst.sizes.map((s) => (s !== null ? `[${s}]` : '[]')).join('');
      const qualifier = inst.isConst ? 'const ' : '';
      return `${pad('ALLOC')} [${inst.slot}], ${qualifier}${inst.baseType}${dims}`;
    }
    case 'MOV':
      return `${pad('MOV')} ${inst.dst}, #${formatImmediate(inst.value)}`;
    case 'LOAD':
      return `${pad('LOAD')} ${inst.dst}, [${inst.slot}]`;
    case 'STORE':
      return `${pad('STORE')} [${inst.slot}], ${inst.src}`;
    case 'MKARR':
      return `${pad('MKARR')} ${inst.dst}, [${inst.elements.join(', ')}]`;
    case 'ALOAD':
      return `${pad('ALOAD')} ${inst.dst}, [${inst.slot} + ${inst.indexReg}]`;
    case 'ASTORE':
      return `${pad('ASTORE')} [${inst.slot} + ${inst.indexReg}], ${inst.src}`;
    case 'MLOAD':
      return `${pad('MLOAD')} ${inst.dst}, [${inst.slot} + ${inst.rowReg}, ${inst.colReg}]`;
    case 'MSTORE':
      return `${pad('MSTORE')} [${inst.slot} + ${inst.rowReg}, ${inst.colReg}], ${inst.src}`;
    case 'ADD':
    case 'SUB':
    case 'MUL':
    case 'DIV':
    case 'MOD':
    case 'CMPLT':
    case 'CMPLE':
    case 'CMPGT':
    case 'CMPGE':
    case 'CMPEQ':
    case 'CMPNE':
      return `${pad(inst.op)} ${inst.dst}, ${inst.left}, ${inst.right}`;
    case 'NEG':
    case 'POS':
    case 'NOT':
      return `${pad(inst.op)} ${inst.dst}, ${inst.src}`;
    case 'CAST':
      return `${pad('CAST')} ${inst.dst}, ${inst.src}, ${inst.targetType}`;
    case 'JMP':
      return `${pad('JMP')} ${inst.target}`;
    case 'JZ':
    case 'JNZ':
      return `${pad(inst.op)} ${inst.cond}, ${inst.target}`;
    case 'IN':
      return `${pad('IN')} ${inst.dst}, ${inst.varName}, ${inst.expectedType}`;
    case 'OUT':
      return `${pad('OUT')} ${inst.args.join(', ')}`;
    case 'HALT':
      return 'HALT';
  }
}

export function formatAssemblyText(program: {
  readonly dataSection: readonly DataSectionEntry[];
  readonly listing: readonly AssemblyLine[];
}): string {
  const lines: string[] = [
    '; ============================================================',
    '; Cascata Register-Based Assembly (CascataVM ISA v1)',
    '; ============================================================',
  ];

  if (program.dataSection.length > 0) {
    lines.push('.data');
    for (const entry of program.dataSection) {
      lines.push(formatDataDirective(entry));
    }
    lines.push('');
  }

  lines.push('.text');
  lines.push('_start:');
  for (const item of program.listing) {
    if (item.kind === 'comment') {
      lines.push(`  ; ${item.text}`);
    } else if (item.kind === 'label') {
      lines.push(`${item.name}:`);
    } else {
      const formatted = formatInstruction(item.instruction);
      const suffix = item.instruction.comment
        ? ` ; ${item.instruction.comment}`
        : '';
      lines.push(`  ${formatted}${suffix}`);
    }
  }

  return lines.join('\n');
}

class RegisterCodeGenerator {
  private readonly dataSection: DataSectionEntry[] = [];
  private readonly instructions: AssemblyInstruction[] = [];
  private readonly labels: Record<string, number> = {};
  private readonly listing: AssemblyLine[] = [];
  private readonly usedSlots = new Set<string>();

  private scope = new CompileScope();
  private labelCounter = 0;
  private regTop = 0;
  private maxRegUsed = 0;

  public generate(ast: ProgramNode): AssemblyProgram {
    for (const stmt of ast.body) {
      this.emitStatement(stmt);
    }

    this.emit({
      op: 'HALT',
      line: ast.endLine,
      column: 1,
    });

    const text = formatAssemblyText({
      dataSection: this.dataSection,
      listing: this.listing,
    });

    return {
      dataSection: [...this.dataSection],
      instructions: [...this.instructions],
      labels: { ...this.labels },
      listing: [...this.listing],
      registerCount: this.maxRegUsed,
      text,
    };
  }

  private allocReg(): RegisterName {
    const idx = this.regTop;
    this.regTop += 1;
    if (this.regTop > this.maxRegUsed) {
      this.maxRegUsed = this.regTop;
    }
    return `R${idx}`;
  }

  private resetRegs(mark = 0): void {
    this.regTop = mark;
  }

  private nextLabel(prefix: string): string {
    this.labelCounter += 1;
    return `L_${prefix}_${this.labelCounter}`;
  }

  private emitLabel(name: string): void {
    const idx = this.instructions.length;
    this.labels[name] = idx;
    this.listing.push({
      kind: 'label',
      name,
      instructionIndex: idx,
    });
  }

  private emitComment(text: string, sourceLine?: number): void {
    if (sourceLine !== undefined) {
      this.listing.push({ kind: 'comment', text, sourceLine });
    } else {
      this.listing.push({ kind: 'comment', text });
    }
  }

  private emit(instruction: AssemblyInstruction): void {
    const idx = this.instructions.length;
    this.instructions.push(instruction);
    this.listing.push({
      kind: 'instruction',
      instructionIndex: idx,
      instruction,
    });
  }

  private allocateSlotName(baseName: string): string {
    if (!this.usedSlots.has(baseName)) {
      this.usedSlots.add(baseName);
      return baseName;
    }
    let suffix = 1;
    while (this.usedSlots.has(`${baseName}$${suffix}`)) {
      suffix += 1;
    }
    const unique = `${baseName}$${suffix}`;
    this.usedSlots.add(unique);
    return unique;
  }

  // ==========================================================================
  // Emissão de Comandos
  // ==========================================================================

  private emitStatement(stmt: Statement): void {
    this.resetRegs(0);
    switch (stmt.kind) {
      case 'VarDecl':
        this.emitVarDecl(stmt);
        return;
      case 'Assign':
        this.emitAssign(stmt);
        return;
      case 'If':
        this.emitIf(stmt);
        return;
      case 'While':
        this.emitWhile(stmt);
        return;
      case 'For':
        this.emitFor(stmt);
        return;
      case 'DoWhile':
        this.emitDoWhile(stmt);
        return;
      case 'Input':
        this.emitInput(stmt);
        return;
      case 'Print':
        this.emitPrint(stmt);
        return;
    }
  }

  private emitBlock(block: BlockNode, createScope = true): void {
    const previousScope = this.scope;
    if (createScope) {
      this.scope = new CompileScope(previousScope);
    }
    try {
      for (const stmt of block.statements) {
        this.emitStatement(stmt);
      }
    } finally {
      this.scope = previousScope;
    }
  }

  private emitVarDecl(node: VarDeclNode): void {
    const { baseType, dimensions, sizes } = node.typeAnnotation;
    const slot = this.allocateSlotName(node.name);
    const declPrefix = node.isConst ? 'const ' : '';
    const dims =
      dimensions === 0
        ? ''
        : sizes.map((s) => (s !== null ? `[${s}]` : '[]')).join('');

    this.emitComment(
      `L${node.line}: ${declPrefix}${baseType}${dims} ${node.name}`,
      node.line,
    );

    this.dataSection.push({
      slot,
      sourceName: node.name,
      baseType,
      dimensions,
      sizes,
      isConst: node.isConst,
      line: node.line,
    });

    this.scope.define(node.name, {
      slot,
      baseType,
      dimensions,
      isConst: node.isConst,
    });

    this.emit({
      op: 'ALLOC',
      slot,
      baseType,
      dimensions,
      sizes,
      isConst: node.isConst,
      line: node.line,
      column: node.column,
    });

    if (node.initializer) {
      const valueReg = this.emitExpression(node.initializer);
      this.emit({
        op: 'STORE',
        slot,
        src: valueReg,
        line: node.line,
        column: node.column,
      });
    }
  }

  private emitWriteTarget(target: AssignTarget, valueReg: RegisterName): void {
    const binding = this.scope.resolve(target.name);
    const slot = binding?.slot ?? target.name;

    if (target.indices.length === 0) {
      this.emit({
        op: 'STORE',
        slot,
        src: valueReg,
        line: target.line,
        column: target.column,
      });
      return;
    }

    if (target.indices.length === 1) {
      const idxReg = this.emitExpression(target.indices[0]!);
      this.emit({
        op: 'ASTORE',
        slot,
        indexReg: idxReg,
        src: valueReg,
        line: target.line,
        column: target.column,
      });
      return;
    }

    const rowReg = this.emitExpression(target.indices[0]!);
    const colReg = this.emitExpression(target.indices[1]!);
    this.emit({
      op: 'MSTORE',
      slot,
      rowReg,
      colReg,
      src: valueReg,
      line: target.line,
      column: target.column,
    });
  }

  private emitAssign(node: AssignNode): void {
    const targetDesc =
      node.target.indices.length > 0
        ? `${node.target.name}[...]`
        : node.target.name;
    this.emitComment(`L${node.line}: ${targetDesc} = ...`, node.line);

    const valueReg = this.emitExpression(node.value);
    this.emitWriteTarget(node.target, valueReg);
  }

  private emitIf(node: IfNode): void {
    this.emitComment(`L${node.line}: if (...)`, node.line);

    const condReg = this.emitExpression(node.condition);
    if (node.alternate) {
      const elseLabel = this.nextLabel('ELSE');
      const endLabel = this.nextLabel('ENDIF');

      this.emit({
        op: 'JZ',
        cond: condReg,
        target: elseLabel,
        line: node.line,
        column: node.column,
      });

      this.emitBlock(node.consequent, true);
      this.emit({
        op: 'JMP',
        target: endLabel,
        line: node.consequent.endLine,
        column: 1,
      });

      this.emitLabel(elseLabel);
      if (node.alternate.kind === 'If') {
        this.emitIf(node.alternate);
      } else {
        this.emitBlock(node.alternate, true);
      }

      this.emitLabel(endLabel);
    } else {
      const endLabel = this.nextLabel('ENDIF');

      this.emit({
        op: 'JZ',
        cond: condReg,
        target: endLabel,
        line: node.line,
        column: node.column,
      });

      this.emitBlock(node.consequent, true);
      this.emitLabel(endLabel);
    }
  }

  private emitWhile(node: WhileNode): void {
    this.emitComment(`L${node.line}: while (...)`, node.line);

    const startLabel = this.nextLabel('WHILE_START');
    const endLabel = this.nextLabel('WHILE_END');

    this.emitLabel(startLabel);
    this.resetRegs(0);
    const condReg = this.emitExpression(node.condition);
    this.emit({
      op: 'JZ',
      cond: condReg,
      target: endLabel,
      line: node.line,
      column: node.column,
    });

    this.emitBlock(node.body, true);
    this.emit({
      op: 'JMP',
      target: startLabel,
      line: node.endLine,
      column: 1,
    });
    this.emitLabel(endLabel);
  }

  private emitFor(node: ForNode): void {
    this.emitComment(`L${node.line}: for (...)`, node.line);

    const previousScope = this.scope;
    this.scope = new CompileScope(previousScope);

    try {
      if (node.init) {
        this.emitStatement(node.init);
      }

      const startLabel = this.nextLabel('FOR_START');
      const endLabel = this.nextLabel('FOR_END');

      this.emitLabel(startLabel);
      if (node.condition) {
        this.resetRegs(0);
        const condReg = this.emitExpression(node.condition);
        this.emit({
          op: 'JZ',
          cond: condReg,
          target: endLabel,
          line: node.line,
          column: node.column,
        });
      }

      this.emitBlock(node.body, false);

      if (node.update) {
        this.resetRegs(0);
        this.emitAssign(node.update);
      }

      this.emit({
        op: 'JMP',
        target: startLabel,
        line: node.endLine,
        column: 1,
      });
      this.emitLabel(endLabel);
    } finally {
      this.scope = previousScope;
    }
  }

  private emitDoWhile(node: DoWhileNode): void {
    this.emitComment(`L${node.line}: do { ... } while (...)`, node.line);

    const startLabel = this.nextLabel('DO_START');
    this.emitLabel(startLabel);
    this.emitBlock(node.body, true);

    this.resetRegs(0);
    const condReg = this.emitExpression(node.condition);
    this.emit({
      op: 'JNZ',
      cond: condReg,
      target: startLabel,
      line: node.condition.line,
      column: node.condition.column,
    });
  }

  private emitInput(node: InputNode): void {
    const binding = this.scope.resolve(node.target.name);
    const expectedType = binding?.baseType ?? 'String';

    this.emitComment(`L${node.line}: input(${node.target.name})`, node.line);
    const reg = this.allocReg();
    this.emit({
      op: 'IN',
      dst: reg,
      varName: node.target.name,
      expectedType,
      line: node.line,
      column: node.column,
    });
    this.emitWriteTarget(node.target, reg);
  }

  private emitPrint(node: PrintNode): void {
    this.emitComment(`L${node.line}: print(...)`, node.line);
    const argRegs: RegisterName[] = [];
    for (const arg of node.args) {
      argRegs.push(this.emitExpression(arg));
    }
    this.emit({
      op: 'OUT',
      args: argRegs,
      line: node.line,
      column: node.column,
    });
  }

  // ==========================================================================
  // Emissão de Expressões (retorna o registrador com o resultado)
  // ==========================================================================

  private emitExpression(expr: Expression): RegisterName {
    switch (expr.kind) {
      case 'NumberLiteral': {
        const reg = this.allocReg();
        this.emit({
          op: 'MOV',
          dst: reg,
          value: expr.value,
          line: expr.line,
          column: expr.column,
        });
        return reg;
      }

      case 'StringLiteral': {
        const reg = this.allocReg();
        this.emit({
          op: 'MOV',
          dst: reg,
          value: expr.value,
          line: expr.line,
          column: expr.column,
        });
        return reg;
      }

      case 'BooleanLiteral': {
        const reg = this.allocReg();
        this.emit({
          op: 'MOV',
          dst: reg,
          value: expr.value,
          line: expr.line,
          column: expr.column,
        });
        return reg;
      }

      case 'Identifier': {
        const reg = this.allocReg();
        const binding = this.scope.resolve(expr.name);
        const slot = binding?.slot ?? expr.name;
        this.emit({
          op: 'LOAD',
          dst: reg,
          slot,
          line: expr.line,
          column: expr.column,
        });
        return reg;
      }

      case 'IndexExpr':
        return this.emitIndexExpr(expr);

      case 'ArrayLiteral':
        return this.emitArrayLiteral(expr);

      case 'UnaryExpr':
        return this.emitUnaryExpr(expr);

      case 'BinaryExpr':
        return this.emitBinaryExpr(expr);

      case 'CastExpr':
        return this.emitCastExpr(expr);
    }
  }

  private emitIndexExpr(node: IndexExprNode): RegisterName {
    const binding = this.scope.resolve(node.target.name);
    const slot = binding?.slot ?? node.target.name;

    if (node.indices.length === 1) {
      const idxReg = this.emitExpression(node.indices[0]!);
      this.emit({
        op: 'ALOAD',
        dst: idxReg,
        slot,
        indexReg: idxReg,
        line: node.line,
        column: node.column,
      });
      return idxReg;
    }

    const rowReg = this.emitExpression(node.indices[0]!);
    const mark = this.regTop;
    const colReg = this.emitExpression(node.indices[1]!);
    this.emit({
      op: 'MLOAD',
      dst: rowReg,
      slot,
      rowReg,
      colReg,
      line: node.line,
      column: node.column,
    });
    this.resetRegs(mark);
    return rowReg;
  }

  private emitArrayLiteral(node: ArrayLiteralNode): RegisterName {
    const dst = this.allocReg();
    const mark = this.regTop;
    const elementRegs: RegisterName[] = [];
    for (const el of node.elements) {
      elementRegs.push(this.emitExpression(el));
    }
    this.emit({
      op: 'MKARR',
      dst,
      elements: elementRegs,
      line: node.line,
      column: node.column,
    });
    this.resetRegs(mark);
    return dst;
  }

  private emitUnaryExpr(node: UnaryExprNode): RegisterName {
    const reg = this.emitExpression(node.operand);
    const op =
      node.operator === '-' ? 'NEG' : node.operator === '+' ? 'POS' : 'NOT';
    this.emit({
      op,
      dst: reg,
      src: reg,
      line: node.line,
      column: node.column,
    });
    return reg;
  }

  private emitBinaryExpr(node: BinaryExprNode): RegisterName {
    // Avaliação em curto-circuito (short-circuit) para && e ||
    if (node.operator === '&&') {
      const dst = this.emitExpression(node.left);
      const falseLabel = this.nextLabel('AND_FALSE');
      const endLabel = this.nextLabel('AND_END');
      this.emit({
        op: 'JZ',
        cond: dst,
        target: falseLabel,
        line: node.line,
        column: node.column,
      });
      const mark = this.regTop;
      const rightReg = this.emitExpression(node.right);
      this.emit({
        op: 'CAST',
        dst,
        src: rightReg,
        targetType: 'boolean',
        line: node.line,
        column: node.column,
      });
      this.resetRegs(mark);
      this.emit({
        op: 'JMP',
        target: endLabel,
        line: node.line,
        column: node.column,
      });
      this.emitLabel(falseLabel);
      this.emit({
        op: 'MOV',
        dst,
        value: false,
        line: node.line,
        column: node.column,
      });
      this.emitLabel(endLabel);
      return dst;
    }

    if (node.operator === '||') {
      const dst = this.emitExpression(node.left);
      const trueLabel = this.nextLabel('OR_TRUE');
      const endLabel = this.nextLabel('OR_END');
      this.emit({
        op: 'JNZ',
        cond: dst,
        target: trueLabel,
        line: node.line,
        column: node.column,
      });
      const mark = this.regTop;
      const rightReg = this.emitExpression(node.right);
      this.emit({
        op: 'CAST',
        dst,
        src: rightReg,
        targetType: 'boolean',
        line: node.line,
        column: node.column,
      });
      this.resetRegs(mark);
      this.emit({
        op: 'JMP',
        target: endLabel,
        line: node.line,
        column: node.column,
      });
      this.emitLabel(trueLabel);
      this.emit({
        op: 'MOV',
        dst,
        value: true,
        line: node.line,
        column: node.column,
      });
      this.emitLabel(endLabel);
      return dst;
    }

    const leftReg = this.emitExpression(node.left);
    const mark = this.regTop;
    const rightReg = this.emitExpression(node.right);

    const opMap = {
      '+': 'ADD',
      '-': 'SUB',
      '*': 'MUL',
      '/': 'DIV',
      '%': 'MOD',
      '<': 'CMPLT',
      '<=': 'CMPLE',
      '>': 'CMPGT',
      '>=': 'CMPGE',
      '==': 'CMPEQ',
      '!=': 'CMPNE',
    } as const;

    this.emit({
      op: opMap[node.operator],
      dst: leftReg,
      left: leftReg,
      right: rightReg,
      line: node.line,
      column: node.column,
    });
    this.resetRegs(mark);
    return leftReg;
  }

  private emitCastExpr(node: CastExprNode): RegisterName {
    const reg = this.emitExpression(node.expression);
    this.emit({
      op: 'CAST',
      dst: reg,
      src: reg,
      targetType: node.targetType,
      line: node.line,
      column: node.column,
    });
    return reg;
  }
}

export function generateAssembly(ast: ProgramNode): AssemblyProgram {
  return new RegisterCodeGenerator().generate(ast);
}
