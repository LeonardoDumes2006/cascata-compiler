import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  filterDiagnosticsBySeverity,
  hasErrors,
} from '../src/core/diagnostics.js';
import { tokenize } from '../src/core/lexer.js';
import { parse } from '../src/core/parser.js';
import { analyzeSemantics } from '../src/core/semantic.js';
import { formatSymbolId } from '../src/core/symbolTable.js';

function analyzeSource(source: string) {
  const lexResult = tokenize(source);
  expect(lexResult.diagnostics).toEqual([]);
  const parseResult = parse(lexResult.tokens);
  expect(parseResult.diagnostics).toEqual([]);
  const semanticResult = analyzeSemantics(parseResult.ast, lexResult.tokens);
  return {
    tokens: lexResult.tokens,
    ast: parseResult.ast,
    semantic: semanticResult,
  };
}

describe('Fase 3 — Analisador Semântico e Tabela de Símbolos', () => {
  it('valida examples/par_impar.csc, constrói a Tabela de Símbolos completa e emite os 3 Dead Code Warnings esperados', () => {
    const filePath = resolve(process.cwd(), 'examples', 'par_impar.csc');
    const source = readFileSync(filePath, 'utf-8');
    const { tokens, semantic } = analyzeSource(source);

    // Zero erros semânticos; exatamente 3 warnings (c, historico, matriz)
    expect(hasErrors(semantic.diagnostics)).toBe(false);
    const warnings = filterDiagnosticsBySeverity(
      semantic.diagnostics,
      'warning',
    );
    expect(warnings).toHaveLength(3);
    expect(warnings.map((w) => w.lexeme)).toEqual(['c', 'historico', 'matriz']);
    expect(warnings.every((w) => w.code === 'SEM_WARN001')).toBe(true);

    // Tabela de Símbolos completa (7 símbolos no escopo 0)
    expect(
      semantic.symbolTable.map((s) => ({
        id: formatSymbolId(s.id),
        identificador: s.identificador,
        escopo: s.escopo,
        tipo: s.tipo,
        categoria: s.categoria,
        linhaDeclaracao: s.linhaDeclaracao,
        linhasUso: s.linhasUso,
      })),
    ).toEqual([
      {
        id: '<id, 1>',
        identificador: 'DIVISOR',
        escopo: 0,
        tipo: 'int',
        categoria: 'Constante',
        linhaDeclaracao: 2,
        linhasUso: [15],
      },
      {
        id: '<id, 2>',
        identificador: 'a',
        escopo: 0,
        tipo: 'int',
        categoria: 'Variável Simples',
        linhaDeclaracao: 3,
        linhasUso: [10, 13, 14, 15, 17, 19, 21, 24, 25, 27],
      },
      {
        id: '<id, 3>',
        identificador: 'b',
        escopo: 0,
        tipo: 'int',
        categoria: 'Variável Simples',
        linhaDeclaracao: 4,
        linhasUso: [11, 13, 14, 24, 25, 27],
      },
      {
        id: '<id, 4>',
        identificador: 'c',
        escopo: 0,
        tipo: 'int',
        categoria: 'Variável Simples',
        linhaDeclaracao: 5,
        linhasUso: [],
      },
      {
        id: '<id, 5>',
        identificador: 'd',
        escopo: 0,
        tipo: 'double',
        categoria: 'Variável Simples',
        linhaDeclaracao: 6,
        linhasUso: [15, 16],
      },
      {
        id: '<id, 6>',
        identificador: 'historico',
        escopo: 0,
        tipo: 'int[2]',
        categoria: 'Vetor 1D',
        linhaDeclaracao: 7,
        linhasUso: [],
      },
      {
        id: '<id, 7>',
        identificador: 'matriz',
        escopo: 0,
        tipo: 'int[2][2]',
        categoria: 'Matriz 2D',
        linhaDeclaracao: 8,
        linhasUso: [],
      },
    ]);

    // Garante que todos os tokens ID do programa oficial foram vinculados ao symbolId correto
    const idTokens = tokens.filter((t) => t.type === 'ID');
    expect(idTokens.length).toBeGreaterThan(0);
    expect(idTokens.every((t) => t.symbolId !== undefined)).toBe(true);
    const divisorDeclToken = idTokens.find(
      (t) => t.lexeme === 'DIVISOR' && t.line === 2,
    );
    const divisorUseToken = idTokens.find(
      (t) => t.lexeme === 'DIVISOR' && t.line === 15,
    );
    expect(divisorDeclToken?.symbolId).toBe(1);
    expect(divisorUseToken?.symbolId).toBe(1);
  });

  it('detecta uso de identificador não declarado (SEM001)', () => {
    const { semantic } = analyzeSource([
      'int a = 1;',
      'x = a + 2;',
      'input(y);',
      'print(z);',
    ].join('\n'));

    const errors = filterDiagnosticsBySeverity(semantic.diagnostics, 'error');
    expect(errors.map((e) => [e.code, e.lexeme, e.line])).toEqual([
      ['SEM001', 'x', 2],
      ['SEM001', 'y', 3],
      ['SEM001', 'z', 4],
    ]);
  });

  it('detecta redeclaração no mesmo escopo (SEM002) mas permite shadowing em escopos aninhados', () => {
    const { tokens, semantic } = analyzeSource([
      'int x = 1;',
      'int x = 2;', // erro: redeclaração no escopo 0
      'if (x > 0) {',
      '  int x = 10;', // permitido: escopo 1 (shadowing)
      '  print(x);',
      '}',
      'for (int i = 0; i < 3; i = i + 1) {',
      '  print(i);',
      '}',
      'print(i);', // erro: i fora do escopo do for
    ].join('\n'));

    const errors = filterDiagnosticsBySeverity(semantic.diagnostics, 'error');
    expect(errors.map((e) => [e.code, e.lexeme, e.line])).toEqual([
      ['SEM002', 'x', 2],
      ['SEM001', 'i', 10],
    ]);

    // Confirma vinculação de symbolId com consciência de escopo (escopo 0 vs escopo 1)
    const outerXUse = tokens.find((t) => t.lexeme === 'x' && t.line === 3);
    const innerXDecl = tokens.find((t) => t.lexeme === 'x' && t.line === 4);
    const innerXUse = tokens.find((t) => t.lexeme === 'x' && t.line === 5);
    expect(outerXUse?.symbolId).toBe(1);
    expect(innerXDecl?.symbolId).toBe(2);
    expect(innerXUse?.symbolId).toBe(2);
  });

  it('valida imutabilidade e inicialização obrigatória de constantes (SEM003 e SEM004)', () => {
    const { semantic } = analyzeSource([
      'const int LIMITE;', // erro SEM003: const sem inicializador
      'const int MAX = 10;',
      'MAX = 20;', // erro SEM004: reatribuição
      'input(MAX);', // erro SEM004: input em constante
      'const int[] VET = [1, 2];',
      'VET[0] = 9;', // erro SEM004: mutação de elemento de array const
      'print(LIMITE, MAX, VET[0]);',
    ].join('\n'));

    const errors = filterDiagnosticsBySeverity(semantic.diagnostics, 'error');
    expect(errors.map((e) => [e.code, e.lexeme, e.line])).toEqual([
      ['SEM003', 'LIMITE', 1],
      ['SEM004', 'MAX', 3],
      ['SEM004', 'MAX', 4],
      ['SEM004', 'VET', 6],
    ]);
  });

  it('garante divisão `/` retornando double, promoção implícita int->double e bloqueio de double->int sem cast', () => {
    const { semantic } = analyzeSource([
      'int a = 5;',
      'int b = 2;',
      'double r = a / b;', // válido: int / int -> double
      'double p = a;', // válido: promoção implícita int -> double
      'int trunc = int(a / b);', // válido: cast explícito double -> int
      'int errado = a / b;', // erro SEM008: double -> int sem cast
      'int modOk = a % b;', // válido: int % int -> int
      'int modBad = r % 2;', // erro SEM009: % exige int
      'String s = "ola" + " mundo";', // válido: String + String
      'String sBad = "num: " + a;', // erro SEM009: exige cast String(a)
      'String sOk = "num: " + String(a);', // válido
      'print(r, p, trunc, errado, modOk, modBad, s, sBad, sOk);',
    ].join('\n'));

    const errors = filterDiagnosticsBySeverity(semantic.diagnostics, 'error');
    expect(errors.map((e) => [e.code, e.line])).toEqual([
      ['SEM008', 6],
      ['SEM009', 8],
      ['SEM009', 10],
    ]);
  });

  it('valida condições booleanas, operadores lógicos, arrays 1D/2D e comandos input', () => {
    const { semantic } = analyzeSource([
      'int a = 1;',
      'int[] vSemTamanho;', // erro SEM005: sem tamanho e sem inicializador
      'int[2] vTamErrado = [1, 2, 3];', // erro SEM005: tamanho diverge
      'int[2][2] m = [[1, 2], [3, 4]];', // válido
      'if (a) {', // erro SEM010: condição deve ser boolean
      '  print(a[0]);', // erro SEM006: escalar não é indexável
      '}',
      'print(m[0.5][0]);', // erro SEM007: índice deve ser int
      'input(m);', // erro SEM012: input exige escalar
      'input(m[0][1]);', // válido: elemento escalar
      'boolean ok = !false && (a > 0 || a == 1);', // válido
      'int castArr = int(m);', // erro SEM011: cast em array
      'print(vSemTamanho, vTamErrado, ok, castArr);',
    ].join('\n'));

    const errors = filterDiagnosticsBySeverity(semantic.diagnostics, 'error');
    expect(errors.map((e) => [e.code, e.line])).toEqual([
      ['SEM005', 2],
      ['SEM005', 3],
      ['SEM010', 5],
      ['SEM006', 6],
      ['SEM007', 8],
      ['SEM012', 9],
      ['SEM011', 12],
    ]);
  });
});
