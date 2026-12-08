export const TOKEN_TYPES = [
  'KEYWORD',
  'ID',
  'NUM',
  'LITERAL',
  'ASSIGN',
  'OP_ARIT',
  'OP_REL',
  'OP_LOG',
  'PUNCT',
  'EOF',
] as const;

export type TokenType = (typeof TOKEN_TYPES)[number];

export type NumericKind = 'int' | 'double';

export interface Token {
  readonly type: TokenType;
  readonly lexeme: string;
  readonly line: number;
  readonly column: number;
  /** Preenchido opcionalmente na Fase 3 (Analisador Semântico) ao vincular à Tabela de Símbolos. */
  symbolId?: number;
  /** Valor decodificado para literais de string (sem aspas e com escapes resolvidos). */
  readonly literalValue?: string;
  /** Subtipo léxico para tokens NUM ('int' ou 'double'). */
  readonly numericKind?: NumericKind;
}

export const KEYWORD_LIST = [
  'const',
  'int',
  'double',
  'String',
  'boolean',
  'input',
  'print',
  'if',
  'else',
  'while',
  'for',
  'do',
  'true',
  'false',
] as const;

export type Keyword = (typeof KEYWORD_LIST)[number];

export const KEYWORDS: ReadonlySet<string> = new Set<string>(KEYWORD_LIST);

export function isKeyword(lexeme: string): lexeme is Keyword {
  return KEYWORDS.has(lexeme);
}

/** Formata um token no padrão acadêmico `<categoria, lexema, linha>`. */
export function formatToken(token: Token): string {
  return `<${token.type}, ${token.lexeme}, ${token.line}>`;
}
