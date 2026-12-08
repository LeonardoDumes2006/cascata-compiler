import {
  isBaseType,
  type ArrayDimensions,
  type AssignNode,
  type AssignTarget,
  type BaseType,
  type BinaryOperator,
  type BlockNode,
  type CodeBlockKind,
  type CodeTableEntry,
  type DoWhileNode,
  type Expression,
  type ForNode,
  type IdentifierNode,
  type IfNode,
  type InputNode,
  type PrintNode,
  type ProgramNode,
  type Statement,
  type TypeAnnotation,
  type UnaryOperator,
  type VarDeclNode,
  type WhileNode,
} from './ast.js';
import { createDiagnostic, type Diagnostic } from './diagnostics.js';
import type { Token, TokenType } from './tokens.js';

export interface ParseResult {
  readonly ast: ProgramNode;
  readonly codeTable: CodeTableEntry[];
  readonly diagnostics: Diagnostic[];
}

interface MutableCodeTableEntry {
  codigo: string;
  tipo: CodeBlockKind;
  inicioBloco1: number;
  fimBloco1: number;
  inicioBloco2: number | null;
  fimBloco2: number | null;
}

class ParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ParseError';
  }
}

const SYNC_KEYWORDS = new Set([
  'const',
  'int',
  'double',
  'String',
  'boolean',
  'if',
  'while',
  'for',
  'do',
  'input',
  'print',
]);

export class Parser {
  private readonly tokens: readonly Token[];
  private current = 0;
  private readonly diagnostics: Diagnostic[] = [];
  private readonly codeTable: MutableCodeTableEntry[] = [];

  private ifCounter = 0;
  private whileCounter = 0;
  private forCounter = 0;
  private doWhileCounter = 0;

  constructor(tokens: readonly Token[]) {
    this.tokens = tokens;
  }

  public parse(): ParseResult {
    const firstToken = this.tokens[0];
    const startLine = firstToken ? firstToken.line : 1;
    const startColumn = firstToken ? firstToken.column : 1;

    const autoMainEntry: MutableCodeTableEntry = {
      codigo: 'AutoMain',
      tipo: 'AutoMain',
      inicioBloco1: startLine,
      fimBloco1: startLine,
      inicioBloco2: null,
      fimBloco2: null,
    };
    this.codeTable.push(autoMainEntry);

    const body: Statement[] = [];
    while (!this.isAtEnd()) {
      const stmt = this.parseStatementWithRecovery();
      if (stmt) {
        body.push(stmt);
      }
    }

    const lastNonEof = this.findLastNonEofToken();
    const endLine = lastNonEof ? lastNonEof.line : startLine;
    autoMainEntry.fimBloco1 = endLine;

    const ast: ProgramNode = {
      kind: 'Program',
      body,
      line: startLine,
      column: startColumn,
      endLine,
    };

    return {
      ast,
      codeTable: this.codeTable.map((entry) => ({ ...entry })),
      diagnostics: this.diagnostics,
    };
  }

  // ==========================================================================
  // Utilitários de Navegação de Tokens
  // ==========================================================================

  private isAtEnd(): boolean {
    return this.peek().type === 'EOF';
  }

  private peek(offset = 0): Token {
    const idx = this.current + offset;
    const fallback = this.tokens[this.tokens.length - 1] ?? {
      type: 'EOF' as const,
      lexeme: '',
      line: 1,
      column: 1,
    };
    if (idx < 0 || idx >= this.tokens.length) {
      return fallback;
    }
    return this.tokens[idx] ?? fallback;
  }

  private previous(): Token {
    return this.peek(-1);
  }

  private advance(): Token {
    if (!this.isAtEnd()) {
      this.current += 1;
    }
    return this.previous();
  }

  private check(type: TokenType, lexeme?: string): boolean {
    if (this.isAtEnd() && type !== 'EOF') {
      return false;
    }
    const token = this.peek();
    if (token.type !== type) {
      return false;
    }
    return lexeme === undefined || token.lexeme === lexeme;
  }

  private match(type: TokenType, lexeme?: string): boolean {
    if (this.check(type, lexeme)) {
      this.advance();
      return true;
    }
    return false;
  }

  private matchAnyLexeme(type: TokenType, lexemes: readonly string[]): boolean {
    if (this.isAtEnd()) {
      return false;
    }
    const token = this.peek();
    if (token.type === type && lexemes.includes(token.lexeme)) {
      this.advance();
      return true;
    }
    return false;
  }

  private expect(
    type: TokenType,
    lexeme: string | undefined,
    code: string,
    message: string,
  ): Token {
    if (this.check(type, lexeme)) {
      return this.advance();
    }
    throw this.errorAtToken(this.peek(), code, message);
  }

  private errorAtToken(token: Token, code: string, message: string): ParseError {
    const diagnostic =
      token.lexeme.length > 0
        ? createDiagnostic({
            phase: 'parser',
            severity: 'error',
            code,
            message,
            line: token.line,
            column: token.column,
            lexeme: token.lexeme,
          })
        : createDiagnostic({
            phase: 'parser',
            severity: 'error',
            code,
            message,
            line: token.line,
            column: token.column,
          });
    this.diagnostics.push(diagnostic);
    return new ParseError(message);
  }

  private findLastNonEofToken(): Token | undefined {
    for (let i = this.tokens.length - 1; i >= 0; i -= 1) {
      const token = this.tokens[i];
      if (token && token.type !== 'EOF') {
        return token;
      }
    }
    return undefined;
  }

  private synchronize(): void {
    // Se estamos exatamente em ';', consome e retoma na instrução seguinte.
    if (this.match('PUNCT', ';')) {
      return;
    }

    while (!this.isAtEnd()) {
      if (this.previous().type === 'PUNCT' && this.previous().lexeme === ';') {
        return;
      }

      const next = this.peek();
      if (next.type === 'PUNCT' && next.lexeme === '}') {
        return;
      }
      if (next.type === 'KEYWORD' && SYNC_KEYWORDS.has(next.lexeme)) {
        return;
      }

      this.advance();
    }
  }

  // ==========================================================================
  // Declarações e Comandos
  // ==========================================================================

  private parseStatementWithRecovery(): Statement | null {
    const startIndex = this.current;
    try {
      return this.parseStatement();
    } catch (err) {
      if (err instanceof ParseError) {
        this.synchronize();
        // Garante progresso mesmo em casos extremos para nunca entrar em loop infinito.
        if (this.current === startIndex && !this.isAtEnd()) {
          this.advance();
        }
        return null;
      }
      throw err;
    }
  }

  private parseStatement(): Statement {
    const token = this.peek();

    if (token.type === 'KEYWORD') {
      if (token.lexeme === 'const' || isBaseType(token.lexeme)) {
        return this.parseVarDeclaration();
      }
      if (token.lexeme === 'if') {
        return this.parseIfStatement();
      }
      if (token.lexeme === 'while') {
        return this.parseWhileStatement();
      }
      if (token.lexeme === 'for') {
        return this.parseForStatement();
      }
      if (token.lexeme === 'do') {
        return this.parseDoWhileStatement();
      }
      if (token.lexeme === 'input') {
        return this.parseInputStatement();
      }
      if (token.lexeme === 'print') {
        return this.parsePrintStatement();
      }
      if (token.lexeme === 'else') {
        throw this.errorAtToken(
          token,
          'SYN001',
          "Palavra reservada 'else' inesperada sem um 'if' correspondente.",
        );
      }
    }

    if (token.type === 'ID') {
      return this.parseAssignment(true);
    }

    throw this.errorAtToken(
      token,
      'SYN001',
      `Comando ou declaração inesperado: '${token.lexeme || 'EOF'}'.`,
    );
  }

  private parseVarDeclaration(): VarDeclNode {
    const startToken = this.peek();
    const isConst = this.match('KEYWORD', 'const');
    const typeAnnotation = this.parseTypeAnnotation();

    // Detecta tentativa de usar cast como comando isolado (ex: int(d);)
    if (!isConst && typeAnnotation.dimensions === 0 && this.check('PUNCT', '(')) {
      throw this.errorAtToken(
        this.peek(),
        'SYN002',
        `Esperado identificador após o tipo '${typeAnnotation.baseType}', mas encontrado '('. Expressões de cast devem aparecer dentro de uma atribuição ou expressão.`,
      );
    }

    const idToken = this.expect(
      'ID',
      undefined,
      'SYN002',
      `Esperado identificador na declaração de variável do tipo '${typeAnnotation.baseType}'.`,
    );

    let initializer: Expression | null = null;
    if (this.match('ASSIGN', '=')) {
      initializer = this.parseExpression();
    }

    const semi = this.expect(
      'PUNCT',
      ';',
      'SYN003',
      "Esperado ';' ao final da declaração de variável.",
    );

    return {
      kind: 'VarDecl',
      isConst,
      typeAnnotation,
      name: idToken.lexeme,
      nameLine: idToken.line,
      nameColumn: idToken.column,
      initializer,
      line: startToken.line,
      column: startToken.column,
      endLine: semi.line,
    };
  }

  private parseTypeAnnotation(): TypeAnnotation {
    const typeToken = this.peek();
    if (typeToken.type !== 'KEYWORD' || !isBaseType(typeToken.lexeme)) {
      throw this.errorAtToken(
        typeToken,
        'SYN004',
        `Esperado tipo válido ('int', 'double', 'String' ou 'boolean'), mas encontrado '${typeToken.lexeme || 'EOF'}'.`,
      );
    }
    this.advance();

    const baseType: BaseType = typeToken.lexeme;
    const sizes: (number | null)[] = [];

    while (this.match('PUNCT', '[')) {
      if (sizes.length >= 2) {
        throw this.errorAtToken(
          this.previous(),
          'SYN006',
          'Cascata suporta arrays de no máximo 2 dimensões (vetor 1D ou matriz 2D).',
        );
      }

      if (this.check('PUNCT', ']')) {
        sizes.push(null);
      } else {
        const sizeToken = this.expect(
          'NUM',
          undefined,
          'SYN005',
          "Esperado tamanho inteiro ou ']' na declaração de array.",
        );
        if (sizeToken.numericKind !== 'int') {
          throw this.errorAtToken(
            sizeToken,
            'SYN005',
            `O tamanho do array deve ser um número inteiro, mas foi encontrado '${sizeToken.lexeme}'.`,
          );
        }
        sizes.push(Number.parseInt(sizeToken.lexeme, 10));
      }

      this.expect(
        'PUNCT',
        ']',
        'SYN005',
        "Esperado ']' para fechar a dimensão do array.",
      );
    }

    return {
      baseType,
      dimensions: sizes.length as ArrayDimensions,
      sizes,
      line: typeToken.line,
      column: typeToken.column,
    };
  }

  private parseAssignTarget(): AssignTarget {
    const idToken = this.expect(
      'ID',
      undefined,
      'SYN007',
      'Esperado identificador como alvo de atribuição ou leitura.',
    );

    const indices: Expression[] = [];
    while (this.match('PUNCT', '[')) {
      if (indices.length >= 2) {
        throw this.errorAtToken(
          this.previous(),
          'SYN006',
          'Indexação de array suporta no máximo 2 dimensões.',
        );
      }
      const indexExpr = this.parseExpression();
      this.expect(
        'PUNCT',
        ']',
        'SYN008',
        "Esperado ']' após o índice do array.",
      );
      indices.push(indexExpr);
    }

    return {
      name: idToken.lexeme,
      indices,
      line: idToken.line,
      column: idToken.column,
    };
  }

  private parseAssignment(requireSemicolon: boolean): AssignNode {
    const target = this.parseAssignTarget();
    this.expect(
      'ASSIGN',
      '=',
      'SYN009',
      `Esperado '=' após '${target.name}' na atribuição.`,
    );
    const value = this.parseExpression();

    let endLine = this.previous().line;
    if (requireSemicolon) {
      const semi = this.expect(
        'PUNCT',
        ';',
        'SYN003',
        "Esperado ';' ao final da atribuição.",
      );
      endLine = semi.line;
    }

    return {
      kind: 'Assign',
      target,
      value,
      line: target.line,
      column: target.column,
      endLine,
    };
  }

  private parseBlock(): BlockNode {
    const openBrace = this.expect(
      'PUNCT',
      '{',
      'SYN010',
      "Esperado '{' para abrir bloco de comandos.",
    );

    const statements: Statement[] = [];
    while (!this.isAtEnd() && !this.check('PUNCT', '}')) {
      const stmt = this.parseStatementWithRecovery();
      if (stmt) {
        statements.push(stmt);
      }
    }

    const closeBrace = this.expect(
      'PUNCT',
      '}',
      'SYN011',
      "Esperado '}' para fechar bloco de comandos.",
    );

    return {
      kind: 'Block',
      statements,
      line: openBrace.line,
      column: openBrace.column,
      endLine: closeBrace.line,
    };
  }

  private parseIfStatement(): IfNode {
    const ifToken = this.expect('KEYWORD', 'if', 'SYN001', "Esperado 'if'.");
    this.ifCounter += 1;
    const ifNum = this.ifCounter;

    // Reserva entrada em pré-ordem para preservar hierarquia na Tabela de Códigos.
    const tableEntry: MutableCodeTableEntry = {
      codigo: `IF${ifNum}`,
      tipo: 'IF',
      inicioBloco1: ifToken.line,
      fimBloco1: ifToken.line,
      inicioBloco2: null,
      fimBloco2: null,
    };
    this.codeTable.push(tableEntry);

    this.expect('PUNCT', '(', 'SYN012', "Esperado '(' após 'if'.");
    const condition = this.parseExpression();
    this.expect('PUNCT', ')', 'SYN013', "Esperado ')' após a condição do 'if'.");

    const consequent = this.parseBlock();
    tableEntry.fimBloco1 = consequent.endLine;

    let alternate: BlockNode | IfNode | null = null;
    let endLine = consequent.endLine;

    if (this.match('KEYWORD', 'else')) {
      const elseToken = this.previous();
      tableEntry.codigo = `IF${ifNum}-ELSE${ifNum}`;
      tableEntry.tipo = 'IF-ELSE';

      if (this.check('KEYWORD', 'if')) {
        const elseIfNode = this.parseIfStatement();
        alternate = elseIfNode;
        tableEntry.inicioBloco2 = elseToken.line;
        tableEntry.fimBloco2 = elseIfNode.endLine;
        endLine = elseIfNode.endLine;
      } else {
        const elseBlock = this.parseBlock();
        alternate = elseBlock;
        tableEntry.inicioBloco2 = elseToken.line;
        tableEntry.fimBloco2 = elseBlock.endLine;
        endLine = elseBlock.endLine;
      }
    }

    return {
      kind: 'If',
      condition,
      consequent,
      alternate,
      line: ifToken.line,
      column: ifToken.column,
      endLine,
    };
  }

  private parseWhileStatement(): WhileNode {
    const whileToken = this.expect(
      'KEYWORD',
      'while',
      'SYN001',
      "Esperado 'while'.",
    );
    this.whileCounter += 1;

    const tableEntry: MutableCodeTableEntry = {
      codigo: `WHILE${this.whileCounter}`,
      tipo: 'WHILE',
      inicioBloco1: whileToken.line,
      fimBloco1: whileToken.line,
      inicioBloco2: null,
      fimBloco2: null,
    };
    this.codeTable.push(tableEntry);

    this.expect('PUNCT', '(', 'SYN012', "Esperado '(' após 'while'.");
    const condition = this.parseExpression();
    this.expect(
      'PUNCT',
      ')',
      'SYN013',
      "Esperado ')' após a condição do 'while'.",
    );

    const body = this.parseBlock();
    tableEntry.fimBloco1 = body.endLine;

    return {
      kind: 'While',
      condition,
      body,
      line: whileToken.line,
      column: whileToken.column,
      endLine: body.endLine,
    };
  }

  private parseForStatement(): ForNode {
    const forToken = this.expect('KEYWORD', 'for', 'SYN001', "Esperado 'for'.");
    this.forCounter += 1;

    const tableEntry: MutableCodeTableEntry = {
      codigo: `FOR${this.forCounter}`,
      tipo: 'FOR',
      inicioBloco1: forToken.line,
      fimBloco1: forToken.line,
      inicioBloco2: null,
      fimBloco2: null,
    };
    this.codeTable.push(tableEntry);

    this.expect('PUNCT', '(', 'SYN012', "Esperado '(' após 'for'.");

    // 1) Inicialização: Declaracao | Atribuicao | ";"
    let init: VarDeclNode | AssignNode | null = null;
    if (this.match('PUNCT', ';')) {
      init = null;
    } else if (
      this.check('KEYWORD', 'const') ||
      (this.peek().type === 'KEYWORD' && isBaseType(this.peek().lexeme))
    ) {
      init = this.parseVarDeclaration();
    } else {
      init = this.parseAssignment(true);
    }

    // 2) Condição opcional seguida de ";"
    let condition: Expression | null = null;
    if (!this.check('PUNCT', ';')) {
      condition = this.parseExpression();
    }
    this.expect(
      'PUNCT',
      ';',
      'SYN003',
      "Esperado ';' após a condição do 'for'.",
    );

    // 3) Incremento opcional (AtribuicaoSemPontoVirgula) seguido de ")"
    let update: AssignNode | null = null;
    if (!this.check('PUNCT', ')')) {
      update = this.parseAssignment(false);
    }
    this.expect(
      'PUNCT',
      ')',
      'SYN013',
      "Esperado ')' após o cabeçalho do 'for'.",
    );

    const body = this.parseBlock();
    tableEntry.fimBloco1 = body.endLine;

    return {
      kind: 'For',
      init,
      condition,
      update,
      body,
      line: forToken.line,
      column: forToken.column,
      endLine: body.endLine,
    };
  }

  private parseDoWhileStatement(): DoWhileNode {
    const doToken = this.expect('KEYWORD', 'do', 'SYN001', "Esperado 'do'.");
    this.doWhileCounter += 1;

    const tableEntry: MutableCodeTableEntry = {
      codigo: `DO_WHILE${this.doWhileCounter}`,
      tipo: 'DO-WHILE',
      inicioBloco1: doToken.line,
      fimBloco1: doToken.line,
      inicioBloco2: null,
      fimBloco2: null,
    };
    this.codeTable.push(tableEntry);

    const body = this.parseBlock();

    this.expect(
      'KEYWORD',
      'while',
      'SYN014',
      "Esperado 'while' após o bloco do comando 'do'.",
    );
    this.expect('PUNCT', '(', 'SYN012', "Esperado '(' após 'while'.");
    const condition = this.parseExpression();
    this.expect(
      'PUNCT',
      ')',
      'SYN013',
      "Esperado ')' após a condição do 'do-while'.",
    );
    const semi = this.expect(
      'PUNCT',
      ';',
      'SYN003',
      "Esperado ';' ao final do comando 'do-while'.",
    );

    tableEntry.fimBloco1 = semi.line;

    return {
      kind: 'DoWhile',
      body,
      condition,
      line: doToken.line,
      column: doToken.column,
      endLine: semi.line,
    };
  }

  private parseInputStatement(): InputNode {
    const inputToken = this.expect(
      'KEYWORD',
      'input',
      'SYN001',
      "Esperado 'input'.",
    );
    this.expect('PUNCT', '(', 'SYN012', "Esperado '(' após 'input'.");
    const target = this.parseAssignTarget();
    this.expect(
      'PUNCT',
      ')',
      'SYN013',
      "Esperado ')' após o argumento de 'input'.",
    );
    const semi = this.expect(
      'PUNCT',
      ';',
      'SYN003',
      "Esperado ';' ao final do comando 'input'.",
    );

    return {
      kind: 'Input',
      target,
      line: inputToken.line,
      column: inputToken.column,
      endLine: semi.line,
    };
  }

  private parsePrintStatement(): PrintNode {
    const printToken = this.expect(
      'KEYWORD',
      'print',
      'SYN001',
      "Esperado 'print'.",
    );
    this.expect('PUNCT', '(', 'SYN012', "Esperado '(' após 'print'.");

    const args: Expression[] = [];
    if (!this.check('PUNCT', ')')) {
      args.push(this.parseExpression());
      while (this.match('PUNCT', ',')) {
        args.push(this.parseExpression());
      }
    }

    this.expect(
      'PUNCT',
      ')',
      'SYN013',
      "Esperado ')' após os argumentos de 'print'.",
    );
    const semi = this.expect(
      'PUNCT',
      ';',
      'SYN003',
      "Esperado ';' ao final do comando 'print'.",
    );

    return {
      kind: 'Print',
      args,
      line: printToken.line,
      column: printToken.column,
      endLine: semi.line,
    };
  }

  // ==========================================================================
  // Expressões (Precedência Crescente)
  //   ||  <  &&  <  == !=  <  < <= > >=  <  + -  <  * / %  <  unários  <  primários
  // ==========================================================================

  private parseExpression(): Expression {
    return this.parseLogicalOr();
  }

  private parseLogicalOr(): Expression {
    let left = this.parseLogicalAnd();
    while (this.match('OP_LOG', '||')) {
      const right = this.parseLogicalAnd();
      left = {
        kind: 'BinaryExpr',
        operator: '||',
        left,
        right,
        line: left.line,
        column: left.column,
      };
    }
    return left;
  }

  private parseLogicalAnd(): Expression {
    let left = this.parseEquality();
    while (this.match('OP_LOG', '&&')) {
      const right = this.parseEquality();
      left = {
        kind: 'BinaryExpr',
        operator: '&&',
        left,
        right,
        line: left.line,
        column: left.column,
      };
    }
    return left;
  }

  private parseEquality(): Expression {
    let left = this.parseComparison();
    while (this.matchAnyLexeme('OP_REL', ['==', '!='])) {
      const operator = this.previous().lexeme as BinaryOperator;
      const right = this.parseComparison();
      left = {
        kind: 'BinaryExpr',
        operator,
        left,
        right,
        line: left.line,
        column: left.column,
      };
    }
    return left;
  }

  private parseComparison(): Expression {
    let left = this.parseTerm();
    while (this.matchAnyLexeme('OP_REL', ['<', '<=', '>', '>='])) {
      const operator = this.previous().lexeme as BinaryOperator;
      const right = this.parseTerm();
      left = {
        kind: 'BinaryExpr',
        operator,
        left,
        right,
        line: left.line,
        column: left.column,
      };
    }
    return left;
  }

  private parseTerm(): Expression {
    let left = this.parseFactor();
    while (this.matchAnyLexeme('OP_ARIT', ['+', '-'])) {
      const operator = this.previous().lexeme as BinaryOperator;
      const right = this.parseFactor();
      left = {
        kind: 'BinaryExpr',
        operator,
        left,
        right,
        line: left.line,
        column: left.column,
      };
    }
    return left;
  }

  private parseFactor(): Expression {
    let left = this.parseUnary();
    while (this.matchAnyLexeme('OP_ARIT', ['*', '/', '%'])) {
      const operator = this.previous().lexeme as BinaryOperator;
      const right = this.parseUnary();
      left = {
        kind: 'BinaryExpr',
        operator,
        left,
        right,
        line: left.line,
        column: left.column,
      };
    }
    return left;
  }

  private parseUnary(): Expression {
    if (
      this.match('OP_LOG', '!') ||
      this.matchAnyLexeme('OP_ARIT', ['-', '+'])
    ) {
      const opToken = this.previous();
      const operand = this.parseUnary();
      return {
        kind: 'UnaryExpr',
        operator: opToken.lexeme as UnaryOperator,
        operand,
        line: opToken.line,
        column: opToken.column,
      };
    }
    return this.parsePrimary();
  }

  private parsePrimary(): Expression {
    const token = this.peek();

    // Literal numérico
    if (token.type === 'NUM') {
      this.advance();
      const numericKind =
        token.numericKind ?? (token.lexeme.includes('.') ? 'double' : 'int');
      return {
        kind: 'NumberLiteral',
        value: Number(token.lexeme),
        raw: token.lexeme,
        numericKind,
        line: token.line,
        column: token.column,
      };
    }

    // Literal de string
    if (token.type === 'LITERAL') {
      this.advance();
      return {
        kind: 'StringLiteral',
        value: token.literalValue ?? token.lexeme.slice(1, -1),
        raw: token.lexeme,
        line: token.line,
        column: token.column,
      };
    }

    // Literal booleano
    if (
      token.type === 'KEYWORD' &&
      (token.lexeme === 'true' || token.lexeme === 'false')
    ) {
      this.advance();
      return {
        kind: 'BooleanLiteral',
        value: token.lexeme === 'true',
        line: token.line,
        column: token.column,
      };
    }

    // Cast explícito estilo função: int(expr), double(expr), String(expr), boolean(expr)
    if (token.type === 'KEYWORD' && isBaseType(token.lexeme)) {
      this.advance();
      const targetType: BaseType = token.lexeme;
      this.expect(
        'PUNCT',
        '(',
        'SYN012',
        `Esperado '(' após o tipo '${targetType}' na expressão de cast.`,
      );
      const expression = this.parseExpression();
      this.expect(
        'PUNCT',
        ')',
        'SYN013',
        `Esperado ')' para fechar a expressão de cast '${targetType}(...)'.`,
      );
      return {
        kind: 'CastExpr',
        targetType,
        expression,
        line: token.line,
        column: token.column,
      };
    }

    // Identificador ou acesso a elemento de array (1D ou 2D)
    if (token.type === 'ID') {
      this.advance();
      const identifier: IdentifierNode = {
        kind: 'Identifier',
        name: token.lexeme,
        line: token.line,
        column: token.column,
      };

      if (!this.check('PUNCT', '[')) {
        return identifier;
      }

      const indices: Expression[] = [];
      while (this.match('PUNCT', '[')) {
        if (indices.length >= 2) {
          throw this.errorAtToken(
            this.previous(),
            'SYN006',
            'Acesso a array suporta no máximo 2 dimensões.',
          );
        }
        const indexExpr = this.parseExpression();
        this.expect(
          'PUNCT',
          ']',
          'SYN008',
          "Esperado ']' após o índice do array.",
        );
        indices.push(indexExpr);
      }

      return {
        kind: 'IndexExpr',
        target: identifier,
        indices,
        line: token.line,
        column: token.column,
      };
    }

    // Agrupamento entre parênteses: (expr)
    if (this.match('PUNCT', '(')) {
      const expr = this.parseExpression();
      this.expect(
        'PUNCT',
        ')',
        'SYN013',
        "Esperado ')' para fechar expressão entre parênteses.",
      );
      return expr;
    }

    // Literal de array: [e1, e2, ...] (suporta 1D e 2D aninhado)
    if (this.match('PUNCT', '[')) {
      const elements: Expression[] = [];
      if (!this.check('PUNCT', ']')) {
        elements.push(this.parseExpression());
        while (this.match('PUNCT', ',')) {
          elements.push(this.parseExpression());
        }
      }
      this.expect(
        'PUNCT',
        ']',
        'SYN008',
        "Esperado ']' para fechar o literal de array.",
      );
      return {
        kind: 'ArrayLiteral',
        elements,
        line: token.line,
        column: token.column,
      };
    }

    throw this.errorAtToken(
      token,
      'SYN015',
      `Expressão esperada, mas encontrado '${token.lexeme || 'EOF'}'.`,
    );
  }
}

export function parse(tokens: readonly Token[]): ParseResult {
  return new Parser(tokens).parse();
}
