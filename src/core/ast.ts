export type BaseType = 'int' | 'double' | 'String' | 'boolean';

export const BASE_TYPES: ReadonlySet<string> = new Set<BaseType>([
  'int',
  'double',
  'String',
  'boolean',
]);

export function isBaseType(value: string): value is BaseType {
  return BASE_TYPES.has(value);
}

export type ArrayDimensions = 0 | 1 | 2;

export interface TypeAnnotation {
  readonly baseType: BaseType;
  readonly dimensions: ArrayDimensions;
  /** Tamanhos declarados entre colchetes (ex: [5] ou [2, 2]; null quando omitido como em int[]). */
  readonly sizes: readonly (number | null)[];
  readonly line: number;
  readonly column: number;
}

export interface SourcePosition {
  readonly line: number;
  readonly column: number;
}

export interface AssignTarget extends SourcePosition {
  readonly name: string;
  /** 0 índices = variável simples; 1 = vetor 1D; 2 = matriz 2D. */
  readonly indices: readonly Expression[];
}

// ============================================================================
// Nós de Expressão (Discriminated Union)
// ============================================================================

export type BinaryOperator =
  | '+'
  | '-'
  | '*'
  | '/'
  | '%'
  | '<'
  | '<='
  | '>'
  | '>='
  | '=='
  | '!='
  | '&&'
  | '||';

export type UnaryOperator = '-' | '+' | '!';

export interface NumberLiteralNode extends SourcePosition {
  readonly kind: 'NumberLiteral';
  readonly value: number;
  readonly raw: string;
  readonly numericKind: 'int' | 'double';
}

export interface StringLiteralNode extends SourcePosition {
  readonly kind: 'StringLiteral';
  readonly value: string;
  readonly raw: string;
}

export interface BooleanLiteralNode extends SourcePosition {
  readonly kind: 'BooleanLiteral';
  readonly value: boolean;
}

export interface IdentifierNode extends SourcePosition {
  readonly kind: 'Identifier';
  readonly name: string;
}

export interface IndexExprNode extends SourcePosition {
  readonly kind: 'IndexExpr';
  readonly target: IdentifierNode;
  readonly indices: readonly Expression[];
}

export interface ArrayLiteralNode extends SourcePosition {
  readonly kind: 'ArrayLiteral';
  readonly elements: readonly Expression[];
}

export interface UnaryExprNode extends SourcePosition {
  readonly kind: 'UnaryExpr';
  readonly operator: UnaryOperator;
  readonly operand: Expression;
}

export interface BinaryExprNode extends SourcePosition {
  readonly kind: 'BinaryExpr';
  readonly operator: BinaryOperator;
  readonly left: Expression;
  readonly right: Expression;
}

export interface CastExprNode extends SourcePosition {
  readonly kind: 'CastExpr';
  readonly targetType: BaseType;
  readonly expression: Expression;
}

export type Expression =
  | NumberLiteralNode
  | StringLiteralNode
  | BooleanLiteralNode
  | IdentifierNode
  | IndexExprNode
  | ArrayLiteralNode
  | UnaryExprNode
  | BinaryExprNode
  | CastExprNode;

// ============================================================================
// Nós de Comando e Declaração (Discriminated Union)
// ============================================================================

export interface BlockNode extends SourcePosition {
  readonly kind: 'Block';
  readonly statements: readonly Statement[];
  readonly endLine: number;
}

export interface VarDeclNode extends SourcePosition {
  readonly kind: 'VarDecl';
  readonly isConst: boolean;
  readonly typeAnnotation: TypeAnnotation;
  readonly name: string;
  readonly nameLine: number;
  readonly nameColumn: number;
  readonly initializer: Expression | null;
  readonly endLine: number;
}

export interface AssignNode extends SourcePosition {
  readonly kind: 'Assign';
  readonly target: AssignTarget;
  readonly value: Expression;
  readonly endLine: number;
}

export interface IfNode extends SourcePosition {
  readonly kind: 'If';
  readonly condition: Expression;
  readonly consequent: BlockNode;
  readonly alternate: BlockNode | IfNode | null;
  readonly endLine: number;
}

export interface WhileNode extends SourcePosition {
  readonly kind: 'While';
  readonly condition: Expression;
  readonly body: BlockNode;
  readonly endLine: number;
}

export interface ForNode extends SourcePosition {
  readonly kind: 'For';
  readonly init: VarDeclNode | AssignNode | null;
  readonly condition: Expression | null;
  readonly update: AssignNode | null;
  readonly body: BlockNode;
  readonly endLine: number;
}

export interface DoWhileNode extends SourcePosition {
  readonly kind: 'DoWhile';
  readonly body: BlockNode;
  readonly condition: Expression;
  readonly endLine: number;
}

export interface InputNode extends SourcePosition {
  readonly kind: 'Input';
  readonly target: AssignTarget;
  readonly endLine: number;
}

export interface PrintNode extends SourcePosition {
  readonly kind: 'Print';
  readonly args: readonly Expression[];
  readonly endLine: number;
}

export type Statement =
  | VarDeclNode
  | AssignNode
  | IfNode
  | WhileNode
  | ForNode
  | DoWhileNode
  | InputNode
  | PrintNode;

export interface ProgramNode extends SourcePosition {
  readonly kind: 'Program';
  readonly body: readonly Statement[];
  readonly endLine: number;
}

export type AstNode = ProgramNode | BlockNode | Statement | Expression;

// ============================================================================
// Tabela de Códigos (Mapa de Blocos de Controle)
// ============================================================================

export type CodeBlockKind =
  | 'AutoMain'
  | 'IF'
  | 'IF-ELSE'
  | 'WHILE'
  | 'FOR'
  | 'DO-WHILE';

export interface CodeTableEntry {
  readonly codigo: string;
  readonly tipo: CodeBlockKind;
  readonly inicioBloco1: number;
  readonly fimBloco1: number;
  readonly inicioBloco2: number | null;
  readonly fimBloco2: number | null;
}

// ============================================================================
// Utilitários de Métricas da AST (para testes e metrics.ts)
// ============================================================================

function getChildNodes(node: AstNode): AstNode[] {
  switch (node.kind) {
    case 'Program':
      return [...node.body];
    case 'Block':
      return [...node.statements];
    case 'VarDecl':
      return node.initializer ? [node.initializer] : [];
    case 'Assign':
      return [...node.target.indices, node.value];
    case 'If': {
      const children: AstNode[] = [node.condition, node.consequent];
      if (node.alternate) {
        children.push(node.alternate);
      }
      return children;
    }
    case 'While':
      return [node.condition, node.body];
    case 'For': {
      const children: AstNode[] = [];
      if (node.init) children.push(node.init);
      if (node.condition) children.push(node.condition);
      if (node.update) children.push(node.update);
      children.push(node.body);
      return children;
    }
    case 'DoWhile':
      return [node.body, node.condition];
    case 'Input':
      return [...node.target.indices];
    case 'Print':
      return [...node.args];
    case 'IndexExpr':
      return [node.target, ...node.indices];
    case 'ArrayLiteral':
      return [...node.elements];
    case 'UnaryExpr':
      return [node.operand];
    case 'BinaryExpr':
      return [node.left, node.right];
    case 'CastExpr':
      return [node.expression];
    case 'NumberLiteral':
    case 'StringLiteral':
    case 'BooleanLiteral':
    case 'Identifier':
      return [];
  }
}

export function countAstNodes(node: AstNode): number {
  let count = 1;
  for (const child of getChildNodes(node)) {
    count += countAstNodes(child);
  }
  return count;
}

export function computeAstDepth(node: AstNode): number {
  const children = getChildNodes(node);
  if (children.length === 0) {
    return 1;
  }
  let maxChildDepth = 0;
  for (const child of children) {
    const depth = computeAstDepth(child);
    if (depth > maxChildDepth) {
      maxChildDepth = depth;
    }
  }
  return 1 + maxChildDepth;
}
