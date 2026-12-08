import { createDiagnostic, type Diagnostic } from './diagnostics.js';
import {
  isKeyword,
  TOKEN_TYPES,
  type NumericKind,
  type Token,
  type TokenType,
} from './tokens.js';

export interface LexerStats {
  readonly totalLines: number;
  readonly codeLines: number;
  readonly commentLines: number;
  readonly blankLines: number;
  /** Total de tokens emitidos excluindo o token final EOF. */
  readonly totalTokens: number;
  readonly tokenCountsByType: Readonly<Record<TokenType, number>>;
}

export interface LexerResult {
  readonly tokens: Token[];
  readonly diagnostics: Diagnostic[];
  readonly stats: LexerStats;
}

const SINGLE_CHAR_PUNCT = new Set([';', ',', '(', ')', '{', '}', '[', ']']);
const SINGLE_CHAR_ARIT = new Set(['+', '-', '*', '%']);

function isAsciiDigit(ch: string): boolean {
  const code = ch.charCodeAt(0);
  return code >= 48 && code <= 57; // '0'..'9'
}

function isIdentifierStart(ch: string): boolean {
  const code = ch.charCodeAt(0);
  return (
    (code >= 65 && code <= 90) || // 'A'..'Z'
    (code >= 97 && code <= 122) || // 'a'..'z'
    code === 95 // '_'
  );
}

function isIdentifierPart(ch: string): boolean {
  return isIdentifierStart(ch) || isAsciiDigit(ch);
}

function createEmptyTokenCounts(): Record<TokenType, number> {
  const counts = {} as Record<TokenType, number>;
  for (const type of TOKEN_TYPES) {
    counts[type] = 0;
  }
  return counts;
}

export class Lexer {
  private readonly source: string;
  private index = 0;
  private line = 1;
  private column = 1;

  private readonly tokens: Token[] = [];
  private readonly diagnostics: Diagnostic[] = [];
  private readonly tokenCountsByType: Record<TokenType, number> =
    createEmptyTokenCounts();
  private readonly linesWithCode = new Set<number>();
  private readonly linesWithComment = new Set<number>();

  constructor(source: string) {
    // Normaliza CRLF/CR para LF garantindo contagens consistentes entre Windows/Unix.
    this.source = source.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  }

  public tokenize(): LexerResult {
    while (!this.isAtEnd()) {
      this.scanToken();
    }

    this.emitToken({
      type: 'EOF',
      lexeme: '',
      line: this.line,
      column: this.column,
    });

    const stats = this.computeStats();

    return {
      tokens: this.tokens,
      diagnostics: this.diagnostics,
      stats,
    };
  }

  private isAtEnd(): boolean {
    return this.index >= this.source.length;
  }

  private peek(offset = 0): string {
    const pos = this.index + offset;
    if (pos >= this.source.length) {
      return '\0';
    }
    return this.source.charAt(pos);
  }

  private advance(): string {
    const ch = this.source.charAt(this.index);
    this.index += 1;
    if (ch === '\n') {
      this.line += 1;
      this.column = 1;
    } else {
      this.column += 1;
    }
    return ch;
  }

  private emitToken(token: Token): void {
    this.tokens.push(token);
    this.tokenCountsByType[token.type] += 1;
    if (token.type !== 'EOF') {
      this.linesWithCode.add(token.line);
    }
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
            phase: 'lexer',
            severity: 'error',
            code,
            message,
            line,
            column,
            lexeme,
          })
        : createDiagnostic({
            phase: 'lexer',
            severity: 'error',
            code,
            message,
            line,
            column,
          });
    this.diagnostics.push(diagnostic);
  }

  private scanToken(): void {
    const startLine = this.line;
    const startColumn = this.column;
    const ch = this.peek();

    // Espaços em branco e quebras de linha
    if (ch === ' ' || ch === '\t' || ch === '\n') {
      this.advance();
      return;
    }

    // Comentário de linha única (// ...) ou operador de divisão (/)
    if (ch === '/') {
      if (this.peek(1) === '/') {
        this.linesWithComment.add(startLine);
        while (!this.isAtEnd() && this.peek() !== '\n') {
          this.advance();
        }
        return;
      }
      this.advance();
      this.emitToken({
        type: 'OP_ARIT',
        lexeme: '/',
        line: startLine,
        column: startColumn,
      });
      return;
    }

    // Pontuação simples
    if (SINGLE_CHAR_PUNCT.has(ch)) {
      this.advance();
      this.emitToken({
        type: 'PUNCT',
        lexeme: ch,
        line: startLine,
        column: startColumn,
      });
      return;
    }

    // Operadores aritméticos simples (+, -, *, %)
    if (SINGLE_CHAR_ARIT.has(ch)) {
      this.advance();
      this.emitToken({
        type: 'OP_ARIT',
        lexeme: ch,
        line: startLine,
        column: startColumn,
      });
      return;
    }

    // Atribuição (=) ou igualdade (==)
    if (ch === '=') {
      this.advance();
      if (this.peek() === '=') {
        this.advance();
        this.emitToken({
          type: 'OP_REL',
          lexeme: '==',
          line: startLine,
          column: startColumn,
        });
      } else {
        this.emitToken({
          type: 'ASSIGN',
          lexeme: '=',
          line: startLine,
          column: startColumn,
        });
      }
      return;
    }

    // Diferente (!=) ou negação lógica (!)
    if (ch === '!') {
      this.advance();
      if (this.peek() === '=') {
        this.advance();
        this.emitToken({
          type: 'OP_REL',
          lexeme: '!=',
          line: startLine,
          column: startColumn,
        });
      } else {
        this.emitToken({
          type: 'OP_LOG',
          lexeme: '!',
          line: startLine,
          column: startColumn,
        });
      }
      return;
    }

    // Relacionais <, <=, >, >=
    if (ch === '<' || ch === '>') {
      this.advance();
      if (this.peek() === '=') {
        this.advance();
        this.emitToken({
          type: 'OP_REL',
          lexeme: `${ch}=`,
          line: startLine,
          column: startColumn,
        });
      } else {
        this.emitToken({
          type: 'OP_REL',
          lexeme: ch,
          line: startLine,
          column: startColumn,
        });
      }
      return;
    }

    // Operadores lógicos && e ||
    if (ch === '&') {
      this.advance();
      if (this.peek() === '&') {
        this.advance();
        this.emitToken({
          type: 'OP_LOG',
          lexeme: '&&',
          line: startLine,
          column: startColumn,
        });
      } else {
        this.addError(
          'LEX003',
          "Operador inválido '&'. Você quis dizer '&&'?",
          startLine,
          startColumn,
          '&',
        );
      }
      return;
    }

    if (ch === '|') {
      this.advance();
      if (this.peek() === '|') {
        this.advance();
        this.emitToken({
          type: 'OP_LOG',
          lexeme: '||',
          line: startLine,
          column: startColumn,
        });
      } else {
        this.addError(
          'LEX003',
          "Operador inválido '|'. Você quis dizer '||'?",
          startLine,
          startColumn,
          '|',
        );
      }
      return;
    }

    // Literal de string ("...")
    if (ch === '"') {
      this.scanString(startLine, startColumn);
      return;
    }

    // Constante numérica (inteira ou real)
    if (isAsciiDigit(ch)) {
      this.scanNumber(startLine, startColumn);
      return;
    }

    // Número real malformado começando com ponto (ex: .5)
    if (ch === '.' && isAsciiDigit(this.peek(1))) {
      const startIndex = this.index;
      this.advance(); // consome '.'
      while (!this.isAtEnd() && isAsciiDigit(this.peek())) {
        this.advance();
      }
      const lexeme = this.source.slice(startIndex, this.index);
      this.addError(
        'LEX004',
        `Número real malformado '${lexeme}'. Use um dígito antes do ponto (ex: 0${lexeme}).`,
        startLine,
        startColumn,
        lexeme,
      );
      return;
    }

    // Palavra reservada ou identificador
    if (isIdentifierStart(ch)) {
      this.scanIdentifierOrKeyword(startLine, startColumn);
      return;
    }

    // Caractere inválido — registra erro e avança para recuperação
    this.advance();
    this.addError(
      'LEX001',
      `Caractere inválido '${ch}'.`,
      startLine,
      startColumn,
      ch,
    );
  }

  private scanString(startLine: number, startColumn: number): void {
    const startIndex = this.index;
    this.advance(); // consome aspa de abertura '"'
    let decoded = '';

    while (!this.isAtEnd()) {
      const ch = this.peek();

      if (ch === '"') {
        this.advance(); // consome aspa de fechamento '"'
        const lexeme = this.source.slice(startIndex, this.index);
        this.emitToken({
          type: 'LITERAL',
          lexeme,
          literalValue: decoded,
          line: startLine,
          column: startColumn,
        });
        return;
      }

      if (ch === '\n') {
        // Não consome '\n' para preservar a contagem correta da linha seguinte.
        const lexeme = this.source.slice(startIndex, this.index);
        this.addError(
          'LEX002',
          'String literal não fechada antes do fim da linha.',
          startLine,
          startColumn,
          lexeme,
        );
        return;
      }

      if (ch === '\\') {
        const escapeLine = this.line;
        const escapeColumn = this.column;
        this.advance(); // consome '\'
        if (this.isAtEnd() || this.peek() === '\n') {
          const lexeme = this.source.slice(startIndex, this.index);
          this.addError(
            'LEX002',
            'String literal não fechada.',
            startLine,
            startColumn,
            lexeme,
          );
          return;
        }
        const escaped = this.advance();
        switch (escaped) {
          case '"':
            decoded += '"';
            break;
          case '\\':
            decoded += '\\';
            break;
          case 'n':
            decoded += '\n';
            break;
          case 't':
            decoded += '\t';
            break;
          case 'r':
            decoded += '\r';
            break;
          default:
            this.addError(
              'LEX005',
              `Sequência de escape inválida '\\${escaped}'.`,
              escapeLine,
              escapeColumn,
              `\\${escaped}`,
            );
            decoded += escaped;
            break;
        }
        continue;
      }

      decoded += this.advance();
    }

    const lexeme = this.source.slice(startIndex, this.index);
    this.addError(
      'LEX002',
      'String literal não fechada antes do fim do arquivo.',
      startLine,
      startColumn,
      lexeme,
    );
  }

  private scanNumber(startLine: number, startColumn: number): void {
    const startIndex = this.index;
    let kind: NumericKind = 'int';
    let malformed = false;

    while (!this.isAtEnd() && isAsciiDigit(this.peek())) {
      this.advance();
    }

    if (this.peek() === '.') {
      if (isAsciiDigit(this.peek(1))) {
        kind = 'double';
        this.advance(); // consome '.'
        while (!this.isAtEnd() && isAsciiDigit(this.peek())) {
          this.advance();
        }
        // Detecta múltiplos pontos decimais (ex: 1.2.3)
        while (this.peek() === '.') {
          malformed = true;
          this.advance();
          while (!this.isAtEnd() && isAsciiDigit(this.peek())) {
            this.advance();
          }
        }
      } else {
        // Ex: "5." sem dígitos decimais
        malformed = true;
        this.advance(); // consome '.'
      }
    }

    const lexeme = this.source.slice(startIndex, this.index);
    if (malformed) {
      this.addError(
        'LEX004',
        `Número malformado '${lexeme}'.`,
        startLine,
        startColumn,
        lexeme,
      );
      return;
    }

    this.emitToken({
      type: 'NUM',
      lexeme,
      numericKind: kind,
      line: startLine,
      column: startColumn,
    });
  }

  private scanIdentifierOrKeyword(
    startLine: number,
    startColumn: number,
  ): void {
    const startIndex = this.index;
    while (!this.isAtEnd() && isIdentifierPart(this.peek())) {
      this.advance();
    }

    const lexeme = this.source.slice(startIndex, this.index);
    const type: TokenType = isKeyword(lexeme) ? 'KEYWORD' : 'ID';

    this.emitToken({
      type,
      lexeme,
      line: startLine,
      column: startColumn,
    });
  }

  private computeStats(): LexerStats {
    if (this.source.length === 0) {
      return {
        totalLines: 0,
        codeLines: 0,
        commentLines: 0,
        blankLines: 0,
        totalTokens: 0,
        tokenCountsByType: { ...this.tokenCountsByType },
      };
    }

    const trimmedTrailingNewline = this.source.endsWith('\n')
      ? this.source.slice(0, -1)
      : this.source;
    const rawLines = trimmedTrailingNewline.split('\n');
    const totalLines = rawLines.length;

    let blankLines = 0;
    for (const rawLine of rawLines) {
      if (rawLine.trim().length === 0) {
        blankLines += 1;
      }
    }

    const totalTokens = Math.max(0, this.tokens.length - 1); // exclui EOF

    return {
      totalLines,
      codeLines: this.linesWithCode.size,
      commentLines: this.linesWithComment.size,
      blankLines,
      totalTokens,
      tokenCountsByType: { ...this.tokenCountsByType },
    };
  }
}

export function tokenize(source: string): LexerResult {
  return new Lexer(source).tokenize();
}
