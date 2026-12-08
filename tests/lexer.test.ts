import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  filterDiagnosticsByPhase,
  filterDiagnosticsBySeverity,
  formatDiagnostic,
  hasErrors,
} from '../src/core/diagnostics.js';
import { tokenize } from '../src/core/lexer.js';
import {
  formatToken,
  KEYWORD_LIST,
  type TokenType,
} from '../src/core/tokens.js';

describe('Fase 1 — Analisador Léxico (Cascata)', () => {
  it('tokeniza corretamente o programa de referência oficial (examples/par_impar.csc)', () => {
    const filePath = resolve(process.cwd(), 'examples', 'par_impar.csc');
    const source = readFileSync(filePath, 'utf-8');
    const result = tokenize(source);

    expect(result.diagnostics).toEqual([]);
    expect(hasErrors(result.diagnostics)).toBe(false);

    // Verifica métricas estruturais do programa oficial
    expect(result.stats.totalLines).toBe(29);
    expect(result.stats.commentLines).toBe(3); // linhas 1, 22 e 29
    expect(result.stats.blankLines).toBe(2); // linhas 9 e 12
    expect(result.stats.codeLines).toBe(26); // linhas 2..8, 10..11, 13..29

    // Sequência exata esperada de [type, lexeme, line] para todo o programa oficial
    const expectedTokens: Array<[TokenType, string, number]> = [
      // Linha 2: const int DIVISOR = 2;
      ['KEYWORD', 'const', 2],
      ['KEYWORD', 'int', 2],
      ['ID', 'DIVISOR', 2],
      ['ASSIGN', '=', 2],
      ['NUM', '2', 2],
      ['PUNCT', ';', 2],
      // Linha 3: int a;
      ['KEYWORD', 'int', 3],
      ['ID', 'a', 3],
      ['PUNCT', ';', 3],
      // Linha 4: int b;
      ['KEYWORD', 'int', 4],
      ['ID', 'b', 4],
      ['PUNCT', ';', 4],
      // Linha 5: int c;
      ['KEYWORD', 'int', 5],
      ['ID', 'c', 5],
      ['PUNCT', ';', 5],
      // Linha 6: double d;
      ['KEYWORD', 'double', 6],
      ['ID', 'd', 6],
      ['PUNCT', ';', 6],
      // Linha 7: int[] historico = [0, 0];
      ['KEYWORD', 'int', 7],
      ['PUNCT', '[', 7],
      ['PUNCT', ']', 7],
      ['ID', 'historico', 7],
      ['ASSIGN', '=', 7],
      ['PUNCT', '[', 7],
      ['NUM', '0', 7],
      ['PUNCT', ',', 7],
      ['NUM', '0', 7],
      ['PUNCT', ']', 7],
      ['PUNCT', ';', 7],
      // Linha 8: int[2][2] matriz;
      ['KEYWORD', 'int', 8],
      ['PUNCT', '[', 8],
      ['NUM', '2', 8],
      ['PUNCT', ']', 8],
      ['PUNCT', '[', 8],
      ['NUM', '2', 8],
      ['PUNCT', ']', 8],
      ['ID', 'matriz', 8],
      ['PUNCT', ';', 8],
      // Linha 10: input(a);
      ['KEYWORD', 'input', 10],
      ['PUNCT', '(', 10],
      ['ID', 'a', 10],
      ['PUNCT', ')', 10],
      ['PUNCT', ';', 10],
      // Linha 11: input(b);
      ['KEYWORD', 'input', 11],
      ['PUNCT', '(', 11],
      ['ID', 'b', 11],
      ['PUNCT', ')', 11],
      ['PUNCT', ';', 11],
      // Linha 13: if (a < b) {
      ['KEYWORD', 'if', 13],
      ['PUNCT', '(', 13],
      ['ID', 'a', 13],
      ['OP_REL', '<', 13],
      ['ID', 'b', 13],
      ['PUNCT', ')', 13],
      ['PUNCT', '{', 13],
      // Linha 14: while (a < b) {
      ['KEYWORD', 'while', 14],
      ['PUNCT', '(', 14],
      ['ID', 'a', 14],
      ['OP_REL', '<', 14],
      ['ID', 'b', 14],
      ['PUNCT', ')', 14],
      ['PUNCT', '{', 14],
      // Linha 15: d = a / DIVISOR;
      ['ID', 'd', 15],
      ['ASSIGN', '=', 15],
      ['ID', 'a', 15],
      ['OP_ARIT', '/', 15],
      ['ID', 'DIVISOR', 15],
      ['PUNCT', ';', 15],
      // Linha 16: if (d != int(d)) {
      ['KEYWORD', 'if', 16],
      ['PUNCT', '(', 16],
      ['ID', 'd', 16],
      ['OP_REL', '!=', 16],
      ['KEYWORD', 'int', 16],
      ['PUNCT', '(', 16],
      ['ID', 'd', 16],
      ['PUNCT', ')', 16],
      ['PUNCT', ')', 16],
      ['PUNCT', '{', 16],
      // Linha 17: print("valor de A e Impar: ", a);
      ['KEYWORD', 'print', 17],
      ['PUNCT', '(', 17],
      ['LITERAL', '"valor de A e Impar: "', 17],
      ['PUNCT', ',', 17],
      ['ID', 'a', 17],
      ['PUNCT', ')', 17],
      ['PUNCT', ';', 17],
      // Linha 18: } else {
      ['PUNCT', '}', 18],
      ['KEYWORD', 'else', 18],
      ['PUNCT', '{', 18],
      // Linha 19: print("valor de A e Par: ", a);
      ['KEYWORD', 'print', 19],
      ['PUNCT', '(', 19],
      ['LITERAL', '"valor de A e Par: "', 19],
      ['PUNCT', ',', 19],
      ['ID', 'a', 19],
      ['PUNCT', ')', 19],
      ['PUNCT', ';', 19],
      // Linha 20: }
      ['PUNCT', '}', 20],
      // Linha 21: a = a + 1;
      ['ID', 'a', 21],
      ['ASSIGN', '=', 21],
      ['ID', 'a', 21],
      ['OP_ARIT', '+', 21],
      ['NUM', '1', 21],
      ['PUNCT', ';', 21],
      // Linha 22: } // final do while
      ['PUNCT', '}', 22],
      // Linha 23: } else {
      ['PUNCT', '}', 23],
      ['KEYWORD', 'else', 23],
      ['PUNCT', '{', 23],
      // Linha 24: if (a == b) {
      ['KEYWORD', 'if', 24],
      ['PUNCT', '(', 24],
      ['ID', 'a', 24],
      ['OP_REL', '==', 24],
      ['ID', 'b', 24],
      ['PUNCT', ')', 24],
      ['PUNCT', '{', 24],
      // Linha 25: print("A e Igual a B: ", a, b);
      ['KEYWORD', 'print', 25],
      ['PUNCT', '(', 25],
      ['LITERAL', '"A e Igual a B: "', 25],
      ['PUNCT', ',', 25],
      ['ID', 'a', 25],
      ['PUNCT', ',', 25],
      ['ID', 'b', 25],
      ['PUNCT', ')', 25],
      ['PUNCT', ';', 25],
      // Linha 26: } else {
      ['PUNCT', '}', 26],
      ['KEYWORD', 'else', 26],
      ['PUNCT', '{', 26],
      // Linha 27: print("A e Maior que B: ", a, b);
      ['KEYWORD', 'print', 27],
      ['PUNCT', '(', 27],
      ['LITERAL', '"A e Maior que B: "', 27],
      ['PUNCT', ',', 27],
      ['ID', 'a', 27],
      ['PUNCT', ',', 27],
      ['ID', 'b', 27],
      ['PUNCT', ')', 27],
      ['PUNCT', ';', 27],
      // Linha 28: }
      ['PUNCT', '}', 28],
      // Linha 29: } // final do else e do programa
      ['PUNCT', '}', 29],
      // EOF
      ['EOF', '', 30],
    ];

    const actualTokens = result.tokens.map((t) => [t.type, t.lexeme, t.line]);
    expect(actualTokens).toEqual(expectedTokens);
    expect(result.stats.totalTokens).toBe(expectedTokens.length - 1);
  });

  it('reconhece todas as 14 palavras reservadas com sensibilidade a maiúsculas', () => {
    const source = `${KEYWORD_LIST.join(' ')} string INT True FALSE`;
    const result = tokenize(source);

    expect(result.diagnostics).toEqual([]);

    for (let i = 0; i < KEYWORD_LIST.length; i += 1) {
      const token = result.tokens[i];
      expect(token?.type).toBe('KEYWORD');
      expect(token?.lexeme).toBe(KEYWORD_LIST[i]);
    }

    // Versões com caixa diferente devem ser tratadas como ID
    const trailingIds = result.tokens.slice(KEYWORD_LIST.length, -1);
    expect(trailingIds.map((t) => [t.type, t.lexeme])).toEqual([
      ['ID', 'string'],
      ['ID', 'INT'],
      ['ID', 'True'],
      ['ID', 'FALSE'],
    ]);
  });

  it('reconhece todos os operadores aritméticos, relacionais, lógicos, atribuição e pontuação', () => {
    const source = '= + - * / % < > == != <= >= && || ! ; , ( ) { } [ ]';
    const result = tokenize(source);

    expect(result.diagnostics).toEqual([]);
    expect(result.tokens.map((t) => [t.type, t.lexeme])).toEqual([
      ['ASSIGN', '='],
      ['OP_ARIT', '+'],
      ['OP_ARIT', '-'],
      ['OP_ARIT', '*'],
      ['OP_ARIT', '/'],
      ['OP_ARIT', '%'],
      ['OP_REL', '<'],
      ['OP_REL', '>'],
      ['OP_REL', '=='],
      ['OP_REL', '!='],
      ['OP_REL', '<='],
      ['OP_REL', '>='],
      ['OP_LOG', '&&'],
      ['OP_LOG', '||'],
      ['OP_LOG', '!'],
      ['PUNCT', ';'],
      ['PUNCT', ','],
      ['PUNCT', '('],
      ['PUNCT', ')'],
      ['PUNCT', '{'],
      ['PUNCT', '}'],
      ['PUNCT', '['],
      ['PUNCT', ']'],
      ['EOF', ''],
    ]);
  });

  it('reconhece números inteiros e reais distinguindo numericKind', () => {
    const result = tokenize('0 42 3.14 100.005');

    expect(result.diagnostics).toEqual([]);
    expect(result.tokens.slice(0, -1)).toEqual([
      { type: 'NUM', lexeme: '0', numericKind: 'int', line: 1, column: 1 },
      { type: 'NUM', lexeme: '42', numericKind: 'int', line: 1, column: 3 },
      {
        type: 'NUM',
        lexeme: '3.14',
        numericKind: 'double',
        line: 1,
        column: 6,
      },
      {
        type: 'NUM',
        lexeme: '100.005',
        numericKind: 'double',
        line: 1,
        column: 11,
      },
    ]);
  });

  it('decodifica escapes válidos em literais de string e preserva o lexema original', () => {
    const result = tokenize('"Linha 1\\nLinha 2\\t\\"ok\\"\\\\fim"');

    expect(result.diagnostics).toEqual([]);
    const strToken = result.tokens[0];
    expect(strToken?.type).toBe('LITERAL');
    expect(strToken?.lexeme).toBe('"Linha 1\\nLinha 2\\t\\"ok\\"\\\\fim"');
    expect(strToken?.literalValue).toBe('Linha 1\nLinha 2\t"ok"\\fim');
  });

  it('mantém rastreamento preciso de linha e coluna com CRLF (\\r\\n) e comentários', () => {
    const source = '// cabecalho\r\nint x = 10;\r\n  x = x + 1; // fim';
    const result = tokenize(source);

    expect(result.diagnostics).toEqual([]);
    expect(result.tokens.slice(0, -1)).toEqual([
      { type: 'KEYWORD', lexeme: 'int', line: 2, column: 1 },
      { type: 'ID', lexeme: 'x', line: 2, column: 5 },
      { type: 'ASSIGN', lexeme: '=', line: 2, column: 7 },
      { type: 'NUM', lexeme: '10', numericKind: 'int', line: 2, column: 9 },
      { type: 'PUNCT', lexeme: ';', line: 2, column: 11 },
      { type: 'ID', lexeme: 'x', line: 3, column: 3 },
      { type: 'ASSIGN', lexeme: '=', line: 3, column: 5 },
      { type: 'ID', lexeme: 'x', line: 3, column: 7 },
      { type: 'OP_ARIT', lexeme: '+', line: 3, column: 9 },
      { type: 'NUM', lexeme: '1', numericKind: 'int', line: 3, column: 11 },
      { type: 'PUNCT', lexeme: ';', line: 3, column: 12 },
    ]);
  });

  it('reporta erros léxicos com linha/coluna exatas e continua a tokenização (recuperação)', () => {
    const source = [
      'int x = @ 10;',
      'String s = "texto sem fechar',
      'int y = 20;',
      'boolean ok = a & b | c;',
      'double r1 = .5;',
      'double r2 = 5.;',
      'double r3 = 1.2.3;',
      'String fim = "aberto no eof',
    ].join('\n');

    const result = tokenize(source);

    expect(hasErrors(result.diagnostics)).toBe(true);
    expect(filterDiagnosticsByPhase(result.diagnostics, 'lexer')).toHaveLength(
      8,
    );
    expect(
      filterDiagnosticsBySeverity(result.diagnostics, 'error'),
    ).toHaveLength(8);

    expect(
      result.diagnostics.map((d) => ({
        code: d.code,
        line: d.line,
        column: d.column,
      })),
    ).toEqual([
      { code: 'LEX001', line: 1, column: 9 }, // @
      { code: 'LEX002', line: 2, column: 12 }, // string sem fechar antes de \n
      { code: 'LEX003', line: 4, column: 16 }, // &
      { code: 'LEX003', line: 4, column: 20 }, // |
      { code: 'LEX004', line: 5, column: 13 }, // .5
      { code: 'LEX004', line: 6, column: 13 }, // 5.
      { code: 'LEX004', line: 7, column: 13 }, // 1.2.3
      { code: 'LEX002', line: 8, column: 14 }, // string sem fechar em EOF
    ]);

    // Garante que a linha 3 (após erro de string não fechada) foi tokenizada perfeitamente
    const line3Tokens = result.tokens.filter((t) => t.line === 3);
    expect(line3Tokens.map((t) => [t.type, t.lexeme, t.column])).toEqual([
      ['KEYWORD', 'int', 1],
      ['ID', 'y', 5],
      ['ASSIGN', '=', 7],
      ['NUM', '20', 9],
      ['PUNCT', ';', 11],
    ]);

    expect(formatDiagnostic(result.diagnostics[0]!)).toContain(
      '[ERROR][lexer][LEX001] Linha 1, Coluna 9',
    );
  });

  it('lida corretamente com entrada vazia e formatação acadêmica de tokens', () => {
    const empty = tokenize('');
    expect(empty.diagnostics).toEqual([]);
    expect(empty.tokens).toEqual([
      { type: 'EOF', lexeme: '', line: 1, column: 1 },
    ]);
    expect(empty.stats.totalLines).toBe(0);
    expect(empty.stats.totalTokens).toBe(0);

    const sample = tokenize('const int X = 1;');
    expect(formatToken(sample.tokens[0]!)).toBe('<KEYWORD, const, 1>');
    expect(formatToken(sample.tokens[2]!)).toBe('<ID, X, 1>');
  });
});
