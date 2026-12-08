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
import {
  formatTypeSignature,
  SymbolTable,
  type SymbolEntry,
} from './symbolTable.js';
import type { Token } from './tokens.js';

export interface SemanticResult {
  readonly symbolTable: SymbolEntry[];
  readonly unusedSymbols: SymbolEntry[];
  readonly diagnostics: Diagnostic[];
}

type SemanticType =
  | {
      readonly kind: 'type';
      readonly baseType: BaseType;
      readonly dimensions: ArrayDimensions;
      readonly sizes?: readonly (number | null)[];
    }
  | { readonly kind: 'error' };

const ERROR_TYPE: SemanticType = { kind: 'error' };

function scalarType(baseType: BaseType): SemanticType {
  return { kind: 'type', baseType, dimensions: 0 };
}

function isNumericScalar(type: SemanticType): boolean {
  return (
    type.kind === 'type' &&
    type.dimensions === 0 &&
    (type.baseType === 'int' || type.baseType === 'double')
  );
}

function isIntScalar(type: SemanticType): boolean {
  return (
    type.kind === 'type' && type.dimensions === 0 && type.baseType === 'int'
  );
}

function isBooleanScalar(type: SemanticType): boolean {
  return (
    type.kind === 'type' && type.dimensions === 0 && type.baseType === 'boolean'
  );
}

function isStringScalar(type: SemanticType): boolean {
  return (
    type.kind === 'type' && type.dimensions === 0 && type.baseType === 'String'
  );
}

function describeType(type: SemanticType): string {
  if (type.kind === 'error') {
    return '<erro>';
  }
  return formatTypeSignature(
    type.baseType,
    type.dimensions,
    type.sizes ?? [],
  );
}

/**
 * Verifica se um valor do tipo `source` pode ser atribuído a um destino do tipo `target`.
 * Aceita igualdade exata e promoção implícita `int` -> `double` (inclusive em elementos de array).
 */
function isAssignable(target: SemanticType, source: SemanticType): boolean {
  if (target.kind === 'error' || source.kind === 'error') {
    return true;
  }
  if (target.dimensions !== source.dimensions) {
    return false;
  }
  if (target.baseType === source.baseType) {
    return true;
  }
  // Promoção implícita int -> double
  if (target.baseType === 'double' && source.baseType === 'int') {
    return true;
  }
  return false;
}

export class SemanticAnalyzer {
  private readonly table = new SymbolTable();
  private readonly diagnostics: Diagnostic[] = [];
  /** Mapa `line:column` -> `symbolId` para enriquecer tokens ID com consciência de escopo. */
  private readonly tokenSymbolLinks = new Map<string, number>();

  public analyze(
    ast: ProgramNode,
    tokens?: readonly Token[],
  ): SemanticResult {
    for (const stmt of ast.body) {
      this.visitStatement(stmt);
    }

    // Análise de Código Morto (Dead Code Warning)
    const unusedSymbols = this.table.getUnusedEntries();
    for (const entry of unusedSymbols) {
      this.addWarning(
        'SEM_WARN001',
        `Variável '${entry.identificador}' declarada na linha ${entry.linhaDeclaracao} nunca foi utilizada.`,
        entry.linhaDeclaracao,
        entry.colunaDeclaracao,
        entry.identificador,
      );
    }

    // Vincula `symbolId` nos tokens ID correspondentes (quando fornecidos)
    if (tokens) {
      for (const token of tokens) {
        if (token.type === 'ID') {
          const linkedId = this.tokenSymbolLinks.get(
            `${token.line}:${token.column}`,
          );
          if (linkedId !== undefined) {
            token.symbolId = linkedId;
          }
        }
      }
    }

    return {
      symbolTable: this.table.getAllEntries(),
      unusedSymbols,
      diagnostics: this.diagnostics,
    };
  }

  private linkPosition(line: number, column: number, symbolId: number): void {
    this.tokenSymbolLinks.set(`${line}:${column}`, symbolId);
  }

  private addError(
    code: string,
    message: string,
    line: number,
    column: number,
    lexeme?: string,
  ): void {
    const diagnostic =
      lexeme !== undefined
        ? createDiagnostic({
            phase: 'semantic',
            severity: 'error',
            code,
            message,
            line,
            column,
            lexeme,
          })
        : createDiagnostic({
            phase: 'semantic',
            severity: 'error',
            code,
            message,
            line,
            column,
          });
    this.diagnostics.push(diagnostic);
  }

  private addWarning(
    code: string,
    message: string,
    line: number,
    column: number,
    lexeme?: string,
  ): void {
    const diagnostic =
      lexeme !== undefined
        ? createDiagnostic({
            phase: 'semantic',
            severity: 'warning',
            code,
            message,
            line,
            column,
            lexeme,
          })
        : createDiagnostic({
            phase: 'semantic',
            severity: 'warning',
            code,
            message,
            line,
            column,
          });
    this.diagnostics.push(diagnostic);
  }

  // ==========================================================================
  // Statements
  // ==========================================================================

  private visitStatement(stmt: Statement): void {
    switch (stmt.kind) {
      case 'VarDecl':
        this.visitVarDecl(stmt);
        return;
      case 'Assign':
        this.visitAssign(stmt);
        return;
      case 'If':
        this.visitIf(stmt);
        return;
      case 'While':
        this.visitWhile(stmt);
        return;
      case 'For':
        this.visitFor(stmt);
        return;
      case 'DoWhile':
        this.visitDoWhile(stmt);
        return;
      case 'Input':
        this.visitInput(stmt);
        return;
      case 'Print':
        this.visitPrint(stmt);
        return;
    }
  }

  private visitBlock(block: BlockNode, createScope = true): void {
    if (createScope) {
      this.table.enterScope();
    }
    for (const stmt of block.statements) {
      this.visitStatement(stmt);
    }
    if (createScope) {
      this.table.exitScope();
    }
  }

  private visitVarDecl(node: VarDeclNode): void {
    const { baseType, dimensions, sizes } = node.typeAnnotation;

    // 1) Validação de redeclaração no mesmo escopo
    const existing = this.table.lookupCurrentScope(node.name);
    if (existing) {
      this.addError(
        'SEM002',
        `Identificador '${node.name}' já foi declarado neste escopo na linha ${existing.linhaDeclaracao}.`,
        node.line,
        node.column,
        node.name,
      );
      if (node.initializer) {
        this.visitExpression(node.initializer);
      }
      return;
    }

    // 2) Validação de constantes sem inicializador
    if (node.isConst && !node.initializer) {
      this.addError(
        'SEM003',
        `Constante '${node.name}' deve ser inicializada no momento da declaração.`,
        node.line,
        node.column,
        node.name,
      );
    }

    // 3) Validação de tamanhos e dimensões de arrays
    const resolvedSizes: (number | null)[] = [...sizes];
    if (dimensions > 0) {
      for (const size of sizes) {
        if (size !== null && size <= 0) {
          this.addError(
            'SEM005',
            `O tamanho de cada dimensão do array '${node.name}' deve ser maior que zero (encontrado ${size}).`,
            node.typeAnnotation.line,
            node.typeAnnotation.column,
            node.name,
          );
        }
      }

      if (dimensions === 2) {
        const hasDim0 = sizes[0] !== null && sizes[0] !== undefined;
        const hasDim1 = sizes[1] !== null && sizes[1] !== undefined;
        if (hasDim0 !== hasDim1) {
          this.addError(
            'SEM005',
            `Declaração da matriz '${node.name}' possui dimensões parcialmente especificadas. Informe ambos os tamanhos (ex: ${baseType}[2][2]) ou omita ambos com inicializador (ex: ${baseType}[][]).`,
            node.typeAnnotation.line,
            node.typeAnnotation.column,
            node.name,
          );
        }
      }

      const allOmitted = sizes.every((s) => s === null);
      if (allOmitted && !node.initializer) {
        this.addError(
          'SEM005',
          `Array '${node.name}' declarado sem tamanho explícito exige inicializador.`,
          node.line,
          node.column,
          node.name,
        );
      }
    }

    // 4) Validação da expressão inicializadora ANTES de inserir o símbolo (evita `int a = a;`)
    if (node.initializer) {
      if (dimensions > 0 && node.initializer.kind === 'ArrayLiteral') {
        const inferredSizes = this.validateArrayLiteralForDecl(
          node.name,
          baseType,
          dimensions,
          sizes,
          node.initializer,
        );
        if (inferredSizes) {
          for (let i = 0; i < inferredSizes.length; i += 1) {
            if (resolvedSizes[i] === null) {
              resolvedSizes[i] = inferredSizes[i] ?? null;
            }
          }
        }
      } else {
        const initType = this.visitExpression(node.initializer);
        const declaredType: SemanticType = {
          kind: 'type',
          baseType,
          dimensions,
          sizes: resolvedSizes,
        };
        if (!isAssignable(declaredType, initType)) {
          this.addError(
            'SEM008',
            `Tipo incompatível na inicialização de '${node.name}': esperado '${describeType(declaredType)}', mas encontrado '${describeType(initType)}'.`,
            node.initializer.line,
            node.initializer.column,
            node.name,
          );
        }
      }
    }

    // 5) Registra o símbolo na Tabela de Símbolos
    const entry = this.table.declare({
      identificador: node.name,
      baseType,
      dimensions,
      sizes: resolvedSizes,
      isConst: node.isConst,
      linhaDeclaracao: node.line,
      colunaDeclaracao: node.column,
    });

    if (entry) {
      this.linkPosition(node.nameLine, node.nameColumn, entry.id);
    }
  }

  private validateArrayLiteralForDecl(
    varName: string,
    baseType: BaseType,
    dimensions: ArrayDimensions,
    declaredSizes: readonly (number | null)[],
    literal: ArrayLiteralNode,
  ): number[] | null {
    if (dimensions === 1) {
      const expectedLen = declaredSizes[0];
      if (
        expectedLen !== null &&
        expectedLen !== undefined &&
        literal.elements.length !== expectedLen
      ) {
        this.addError(
          'SEM005',
          `Vetor '${varName}' declarado com tamanho ${expectedLen}, mas inicializado com ${literal.elements.length} elemento(s).`,
          literal.line,
          literal.column,
          varName,
        );
      }

      const expectedElemType = scalarType(baseType);
      for (const elem of literal.elements) {
        const elemType = this.visitExpression(elem);
        if (!isAssignable(expectedElemType, elemType)) {
          this.addError(
            'SEM008',
            `Elemento incompatível no inicializador do vetor '${varName}': esperado '${baseType}', mas encontrado '${describeType(elemType)}'.`,
            elem.line,
            elem.column,
          );
        }
      }
      return [literal.elements.length];
    }

    if (dimensions === 2) {
      const expectedRows = declaredSizes[0];
      const expectedCols = declaredSizes[1];

      if (
        expectedRows !== null &&
        expectedRows !== undefined &&
        literal.elements.length !== expectedRows
      ) {
        this.addError(
          'SEM005',
          `Matriz '${varName}' declarada com ${expectedRows} linha(s), mas inicializada com ${literal.elements.length}.`,
          literal.line,
          literal.column,
          varName,
        );
      }

      let inferredCols: number | null = null;
      const expectedElemType = scalarType(baseType);

      for (const rowExpr of literal.elements) {
        if (rowExpr.kind !== 'ArrayLiteral') {
          this.visitExpression(rowExpr);
          this.addError(
            'SEM008',
            `Cada linha da matriz '${varName}' deve ser um literal de vetor '[...]'.`,
            rowExpr.line,
            rowExpr.column,
          );
          continue;
        }

        if (inferredCols === null) {
          inferredCols = rowExpr.elements.length;
        } else if (rowExpr.elements.length !== inferredCols) {
          this.addError(
            'SEM005',
            `Matriz '${varName}' possui linhas com tamanhos diferentes (${inferredCols} vs ${rowExpr.elements.length}).`,
            rowExpr.line,
            rowExpr.column,
          );
        }

        if (
          expectedCols !== null &&
          expectedCols !== undefined &&
          rowExpr.elements.length !== expectedCols
        ) {
          this.addError(
            'SEM005',
            `Matriz '${varName}' declarada com ${expectedCols} coluna(s), mas linha inicializada com ${rowExpr.elements.length}.`,
            rowExpr.line,
            rowExpr.column,
          );
        }

        for (const cell of rowExpr.elements) {
          const cellType = this.visitExpression(cell);
          if (!isAssignable(expectedElemType, cellType)) {
            this.addError(
              'SEM008',
              `Elemento incompatível na matriz '${varName}': esperado '${baseType}', mas encontrado '${describeType(cellType)}'.`,
              cell.line,
              cell.column,
            );
          }
        }
      }

      return [literal.elements.length, inferredCols ?? 0];
    }

    return null;
  }

  private resolveAssignTarget(
    target: AssignTarget,
    operationLabel: 'atribuição' | 'leitura (input)',
  ): { entry: SymbolEntry | undefined; resolvedType: SemanticType } {
    const entry = this.table.lookup(target.name);
    if (!entry) {
      this.addError(
        'SEM001',
        `Identificador '${target.name}' não foi declarado antes do uso.`,
        target.line,
        target.column,
        target.name,
      );
      for (const idx of target.indices) {
        this.visitExpression(idx);
      }
      return { entry: undefined, resolvedType: ERROR_TYPE };
    }

    this.table.recordUsage(entry, target.line);
    this.linkPosition(target.line, target.column, entry.id);

    if (entry.isConst) {
      this.addError(
        'SEM004',
        `Não é permitido modificar a constante '${entry.identificador}' em ${operationLabel}.`,
        target.line,
        target.column,
        entry.identificador,
      );
    }

    const indexCount = target.indices.length;
    for (const idxExpr of target.indices) {
      const idxType = this.visitExpression(idxExpr);
      if (idxType.kind !== 'error' && !isIntScalar(idxType)) {
        this.addError(
          'SEM007',
          `Índice de acesso ao array '${entry.identificador}' deve ser do tipo 'int', mas encontrado '${describeType(idxType)}'.`,
          idxExpr.line,
          idxExpr.column,
        );
      }
    }

    if (indexCount > entry.dimensions) {
      this.addError(
        'SEM006',
        entry.dimensions === 0
          ? `Variável '${entry.identificador}' não é um array e não pode ser indexada.`
          : `Array '${entry.identificador}' possui ${entry.dimensions} dimensão(ões), mas foi indexado com ${indexCount}.`,
        target.line,
        target.column,
        entry.identificador,
      );
      return { entry, resolvedType: ERROR_TYPE };
    }

    const remainingDims = (entry.dimensions - indexCount) as ArrayDimensions;
    return {
      entry,
      resolvedType: {
        kind: 'type',
        baseType: entry.baseType,
        dimensions: remainingDims,
      },
    };
  }

  private visitAssign(node: AssignNode): void {
    const { resolvedType: targetType } = this.resolveAssignTarget(
      node.target,
      'atribuição',
    );
    const valueType = this.visitExpression(node.value);

    if (!isAssignable(targetType, valueType)) {
      this.addError(
        'SEM008',
        `Tipo incompatível na atribuição para '${node.target.name}': esperado '${describeType(targetType)}', mas encontrado '${describeType(valueType)}'.`,
        node.value.line,
        node.value.column,
        node.target.name,
      );
    }
  }

  private visitIf(node: IfNode): void {
    const condType = this.visitExpression(node.condition);
    if (condType.kind !== 'error' && !isBooleanScalar(condType)) {
      this.addError(
        'SEM010',
        `A condição do comando 'if' deve ser do tipo 'boolean', mas encontrado '${describeType(condType)}'.`,
        node.condition.line,
        node.condition.column,
      );
    }

    this.visitBlock(node.consequent, true);

    if (node.alternate) {
      if (node.alternate.kind === 'If') {
        this.visitIf(node.alternate);
      } else {
        this.visitBlock(node.alternate, true);
      }
    }
  }

  private visitWhile(node: WhileNode): void {
    const condType = this.visitExpression(node.condition);
    if (condType.kind !== 'error' && !isBooleanScalar(condType)) {
      this.addError(
        'SEM010',
        `A condição do comando 'while' deve ser do tipo 'boolean', mas encontrado '${describeType(condType)}'.`,
        node.condition.line,
        node.condition.column,
      );
    }

    this.visitBlock(node.body, true);
  }

  private visitFor(node: ForNode): void {
    // O laço for abre seu próprio escopo abrangendo init, condition, update e body
    this.table.enterScope();

    if (node.init) {
      this.visitStatement(node.init);
    }

    if (node.condition) {
      const condType = this.visitExpression(node.condition);
      if (condType.kind !== 'error' && !isBooleanScalar(condType)) {
        this.addError(
          'SEM010',
          `A condição do comando 'for' deve ser do tipo 'boolean', mas encontrado '${describeType(condType)}'.`,
          node.condition.line,
          node.condition.column,
        );
      }
    }

    if (node.update) {
      this.visitAssign(node.update);
    }

    this.visitBlock(node.body, false);
    this.table.exitScope();
  }

  private visitDoWhile(node: DoWhileNode): void {
    this.visitBlock(node.body, true);

    const condType = this.visitExpression(node.condition);
    if (condType.kind !== 'error' && !isBooleanScalar(condType)) {
      this.addError(
        'SEM010',
        `A condição do comando 'do-while' deve ser do tipo 'boolean', mas encontrado '${describeType(condType)}'.`,
        node.condition.line,
        node.condition.column,
      );
    }
  }

  private visitInput(node: InputNode): void {
    const { resolvedType } = this.resolveAssignTarget(
      node.target,
      'leitura (input)',
    );
    if (resolvedType.kind === 'type' && resolvedType.dimensions > 0) {
      this.addError(
        'SEM012',
        `O comando 'input' exige um alvo escalar (variável simples ou elemento indexado), mas '${node.target.name}' tem tipo '${describeType(resolvedType)}'.`,
        node.target.line,
        node.target.column,
        node.target.name,
      );
    }
  }

  private visitPrint(node: PrintNode): void {
    for (const arg of node.args) {
      this.visitExpression(arg);
    }
  }

  // ==========================================================================
  // Expressões
  // ==========================================================================

  private visitExpression(expr: Expression): SemanticType {
    switch (expr.kind) {
      case 'NumberLiteral':
        return scalarType(expr.numericKind);
      case 'StringLiteral':
        return scalarType('String');
      case 'BooleanLiteral':
        return scalarType('boolean');
      case 'Identifier':
        return this.visitIdentifier(expr.name, expr.line, expr.column);
      case 'IndexExpr':
        return this.visitIndexExpr(expr);
      case 'ArrayLiteral':
        return this.visitArrayLiteral(expr);
      case 'UnaryExpr':
        return this.visitUnaryExpr(expr);
      case 'BinaryExpr':
        return this.visitBinaryExpr(expr);
      case 'CastExpr':
        return this.visitCastExpr(expr);
    }
  }

  private visitIdentifier(
    name: string,
    line: number,
    column: number,
  ): SemanticType {
    const entry = this.table.lookup(name);
    if (!entry) {
      this.addError(
        'SEM001',
        `Identificador '${name}' não foi declarado antes do uso.`,
        line,
        column,
        name,
      );
      return ERROR_TYPE;
    }

    this.table.recordUsage(entry, line);
    this.linkPosition(line, column, entry.id);

    return {
      kind: 'type',
      baseType: entry.baseType,
      dimensions: entry.dimensions,
      sizes: entry.sizes,
    };
  }

  private visitIndexExpr(node: IndexExprNode): SemanticType {
    const entry = this.table.lookup(node.target.name);
    if (!entry) {
      this.addError(
        'SEM001',
        `Identificador '${node.target.name}' não foi declarado antes do uso.`,
        node.target.line,
        node.target.column,
        node.target.name,
      );
      for (const idx of node.indices) {
        this.visitExpression(idx);
      }
      return ERROR_TYPE;
    }

    this.table.recordUsage(entry, node.target.line);
    this.linkPosition(node.target.line, node.target.column, entry.id);

    for (const idxExpr of node.indices) {
      const idxType = this.visitExpression(idxExpr);
      if (idxType.kind !== 'error' && !isIntScalar(idxType)) {
        this.addError(
          'SEM007',
          `Índice de acesso ao array '${entry.identificador}' deve ser do tipo 'int', mas encontrado '${describeType(idxType)}'.`,
          idxExpr.line,
          idxExpr.column,
        );
      }
    }

    if (node.indices.length > entry.dimensions) {
      this.addError(
        'SEM006',
        entry.dimensions === 0
          ? `Variável '${entry.identificador}' não é um array e não pode ser indexada.`
          : `Array '${entry.identificador}' possui ${entry.dimensions} dimensão(ões), mas foi indexado com ${node.indices.length}.`,
        node.line,
        node.column,
        entry.identificador,
      );
      return ERROR_TYPE;
    }

    const remainingDims = (entry.dimensions -
      node.indices.length) as ArrayDimensions;
    return {
      kind: 'type',
      baseType: entry.baseType,
      dimensions: remainingDims,
    };
  }

  private visitArrayLiteral(node: ArrayLiteralNode): SemanticType {
    if (node.elements.length === 0) {
      this.addError(
        'SEM008',
        'Não é possível inferir o tipo de um literal de array vazio fora de uma declaração tipada.',
        node.line,
        node.column,
      );
      return ERROR_TYPE;
    }

    const elemTypes = node.elements.map((el) => this.visitExpression(el));
    if (elemTypes.some((t) => t.kind === 'error')) {
      return ERROR_TYPE;
    }

    const first = elemTypes[0]!;
    if (first.kind !== 'type') {
      return ERROR_TYPE;
    }

    let commonBase: BaseType = first.baseType;
    const elemDims = first.dimensions;

    if (elemDims >= 2) {
      this.addError(
        'SEM006',
        'Literal de array excede o limite máximo de 2 dimensões.',
        node.line,
        node.column,
      );
      return ERROR_TYPE;
    }

    for (let i = 1; i < elemTypes.length; i += 1) {
      const current = elemTypes[i]!;
      if (current.kind !== 'type') {
        return ERROR_TYPE;
      }
      if (current.dimensions !== elemDims) {
        this.addError(
          'SEM008',
          'Literal de array contém elementos com dimensões incompatíveis.',
          node.elements[i]!.line,
          node.elements[i]!.column,
        );
        return ERROR_TYPE;
      }
      if (current.baseType !== commonBase) {
        if (
          (commonBase === 'int' && current.baseType === 'double') ||
          (commonBase === 'double' && current.baseType === 'int')
        ) {
          commonBase = 'double';
        } else {
          this.addError(
            'SEM008',
            `Literal de array contém tipos incompatíveis: '${commonBase}' e '${current.baseType}'.`,
            node.elements[i]!.line,
            node.elements[i]!.column,
          );
          return ERROR_TYPE;
        }
      }
    }

    return {
      kind: 'type',
      baseType: commonBase,
      dimensions: (elemDims + 1) as ArrayDimensions,
    };
  }

  private visitUnaryExpr(node: UnaryExprNode): SemanticType {
    const operandType = this.visitExpression(node.operand);
    if (operandType.kind === 'error') {
      return ERROR_TYPE;
    }

    if (node.operator === '!') {
      if (!isBooleanScalar(operandType)) {
        this.addError(
          'SEM009',
          `Operador lógico '!' exige operando 'boolean', mas encontrado '${describeType(operandType)}'.`,
          node.line,
          node.column,
          '!',
        );
        return ERROR_TYPE;
      }
      return scalarType('boolean');
    }

    // '+' ou '-' unário
    if (!isNumericScalar(operandType)) {
      this.addError(
        'SEM009',
        `Operador unário '${node.operator}' exige operando numérico ('int' ou 'double'), mas encontrado '${describeType(operandType)}'.`,
        node.line,
        node.column,
        node.operator,
      );
      return ERROR_TYPE;
    }
    return operandType;
  }

  private visitBinaryExpr(node: BinaryExprNode): SemanticType {
    const leftType = this.visitExpression(node.left);
    const rightType = this.visitExpression(node.right);

    if (leftType.kind === 'error' || rightType.kind === 'error') {
      return ERROR_TYPE;
    }

    switch (node.operator) {
      case '/':
        // Decisão oficial da linguagem Cascata: divisão sempre produz 'double'
        // (garante funcionamento de `d = a / DIVISOR; if (d != int(d))` em par_impar.csc).
        if (!isNumericScalar(leftType) || !isNumericScalar(rightType)) {
          this.addError(
            'SEM009',
            `Operador '/' exige operandos numéricos, mas recebeu '${describeType(leftType)}' e '${describeType(rightType)}'.`,
            node.line,
            node.column,
            '/',
          );
          return ERROR_TYPE;
        }
        return scalarType('double');

      case '+':
        if (isStringScalar(leftType) && isStringScalar(rightType)) {
          return scalarType('String');
        }
        if (isNumericScalar(leftType) && isNumericScalar(rightType)) {
          return leftType.baseType === 'double' ||
            rightType.baseType === 'double'
            ? scalarType('double')
            : scalarType('int');
        }
        this.addError(
          'SEM009',
          `Operador '+' exige dois operandos numéricos ou duas Strings, mas recebeu '${describeType(leftType)}' e '${describeType(rightType)}'.`,
          node.line,
          node.column,
          '+',
        );
        return ERROR_TYPE;

      case '-':
      case '*':
        if (!isNumericScalar(leftType) || !isNumericScalar(rightType)) {
          this.addError(
            'SEM009',
            `Operador '${node.operator}' exige operandos numéricos, mas recebeu '${describeType(leftType)}' e '${describeType(rightType)}'.`,
            node.line,
            node.column,
            node.operator,
          );
          return ERROR_TYPE;
        }
        return leftType.baseType === 'double' || rightType.baseType === 'double'
          ? scalarType('double')
          : scalarType('int');

      case '%':
        if (!isIntScalar(leftType) || !isIntScalar(rightType)) {
          this.addError(
            'SEM009',
            `Operador '%' exige operandos inteiros ('int'), mas recebeu '${describeType(leftType)}' e '${describeType(rightType)}'.`,
            node.line,
            node.column,
            '%',
          );
          return ERROR_TYPE;
        }
        return scalarType('int');

      case '<':
      case '<=':
      case '>':
      case '>=':
        if (!isNumericScalar(leftType) || !isNumericScalar(rightType)) {
          this.addError(
            'SEM009',
            `Operador relacional '${node.operator}' exige operandos numéricos, mas recebeu '${describeType(leftType)}' e '${describeType(rightType)}'.`,
            node.line,
            node.column,
            node.operator,
          );
          return ERROR_TYPE;
        }
        return scalarType('boolean');

      case '==':
      case '!=': {
        const bothNumeric =
          isNumericScalar(leftType) && isNumericScalar(rightType);
        const sameScalar =
          leftType.dimensions === 0 &&
          rightType.dimensions === 0 &&
          leftType.baseType === rightType.baseType;

        if (!bothNumeric && !sameScalar) {
          this.addError(
            'SEM009',
            `Operador '${node.operator}' não pode comparar '${describeType(leftType)}' com '${describeType(rightType)}'.`,
            node.line,
            node.column,
            node.operator,
          );
          return ERROR_TYPE;
        }
        return scalarType('boolean');
      }

      case '&&':
      case '||':
        if (!isBooleanScalar(leftType) || !isBooleanScalar(rightType)) {
          this.addError(
            'SEM009',
            `Operador lógico '${node.operator}' exige operandos 'boolean', mas recebeu '${describeType(leftType)}' e '${describeType(rightType)}'.`,
            node.line,
            node.column,
            node.operator,
          );
          return ERROR_TYPE;
        }
        return scalarType('boolean');
    }
  }

  private visitCastExpr(node: CastExprNode): SemanticType {
    const innerType = this.visitExpression(node.expression);
    if (innerType.kind === 'error') {
      return ERROR_TYPE;
    }

    if (innerType.dimensions > 0) {
      this.addError(
        'SEM011',
        `Não é possível aplicar cast '${node.targetType}(...)' a um array do tipo '${describeType(innerType)}'.`,
        node.line,
        node.column,
        node.targetType,
      );
      return ERROR_TYPE;
    }

    return scalarType(node.targetType);
  }
}

export function analyzeSemantics(
  ast: ProgramNode,
  tokens?: readonly Token[],
): SemanticResult {
  return new SemanticAnalyzer().analyze(ast, tokens);
}
