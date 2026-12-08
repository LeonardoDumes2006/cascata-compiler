import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  computeAstDepth,
  countAstNodes,
  type BinaryExprNode,
  type ForNode,
  type IfNode,
  type VarDeclNode,
} from '../src/core/ast.js';
import { hasErrors } from '../src/core/diagnostics.js';
import { tokenize } from '../src/core/lexer.js';
import { parse } from '../src/core/parser.js';

function parseSource(source: string) {
  const lexResult = tokenize(source);
  expect(lexResult.diagnostics).toEqual([]);
  return parse(lexResult.tokens);
}

describe('Fase 2 — Analisador Sintático (AST e Tabela de Códigos)', () => {
  it('analisa completamente examples/par_impar.csc e gera a Tabela de Códigos exata', () => {
    const filePath = resolve(process.cwd(), 'examples', 'par_impar.csc');
    const source = readFileSync(filePath, 'utf-8');
    const result = parseSource(source);

    expect(result.diagnostics).toEqual([]);
    expect(hasErrors(result.diagnostics)).toBe(false);

    // 7 declarações + 2 inputs + 1 if-else principal = 10 comandos no topo
    expect(result.ast.kind).toBe('Program');
    expect(result.ast.body.map((s) => s.kind)).toEqual([
      'VarDecl',
      'VarDecl',
      'VarDecl',
      'VarDecl',
      'VarDecl',
      'VarDecl',
      'VarDecl',
      'Input',
      'Input',
      'If',
    ]);

    // Verifica const int DIVISOR = 2;
    const divisorDecl = result.ast.body[0] as VarDeclNode;
    expect(divisorDecl.isConst).toBe(true);
    expect(divisorDecl.name).toBe('DIVISOR');
    expect(divisorDecl.typeAnnotation.baseType).toBe('int');
    expect(divisorDecl.typeAnnotation.dimensions).toBe(0);
    expect(divisorDecl.initializer).toMatchObject({
      kind: 'NumberLiteral',
      value: 2,
      numericKind: 'int',
    });

    // Verifica int[] historico = [0, 0];
    const historicoDecl = result.ast.body[5] as VarDeclNode;
    expect(historicoDecl.name).toBe('historico');
    expect(historicoDecl.typeAnnotation.dimensions).toBe(1);
    expect(historicoDecl.typeAnnotation.sizes).toEqual([null]);
    expect(historicoDecl.initializer?.kind).toBe('ArrayLiteral');

    // Verifica int[2][2] matriz;
    const matrizDecl = result.ast.body[6] as VarDeclNode;
    expect(matrizDecl.name).toBe('matriz');
    expect(matrizDecl.typeAnnotation.dimensions).toBe(2);
    expect(matrizDecl.typeAnnotation.sizes).toEqual([2, 2]);
    expect(matrizDecl.initializer).toBeNull();

    // Verifica expressão de cast int(d) dentro do while -> if interno
    const outerIf = result.ast.body[9] as IfNode;
    const whileStmt = outerIf.consequent.statements[0];
    expect(whileStmt?.kind).toBe('While');
    if (whileStmt?.kind === 'While') {
      const innerIf = whileStmt.body.statements[1] as IfNode;
      expect(innerIf.condition).toMatchObject({
        kind: 'BinaryExpr',
        operator: '!=',
        left: { kind: 'Identifier', name: 'd' },
        right: {
          kind: 'CastExpr',
          targetType: 'int',
          expression: { kind: 'Identifier', name: 'd' },
        },
      });
    }

    // Verifica Tabela de Códigos exata de examples/par_impar.csc
    expect(result.codeTable).toEqual([
      {
        codigo: 'AutoMain',
        tipo: 'AutoMain',
        inicioBloco1: 2,
        fimBloco1: 29,
        inicioBloco2: null,
        fimBloco2: null,
      },
      {
        codigo: 'IF1-ELSE1',
        tipo: 'IF-ELSE',
        inicioBloco1: 13,
        fimBloco1: 23,
        inicioBloco2: 23,
        fimBloco2: 29,
      },
      {
        codigo: 'WHILE1',
        tipo: 'WHILE',
        inicioBloco1: 14,
        fimBloco1: 22,
        inicioBloco2: null,
        fimBloco2: null,
      },
      {
        codigo: 'IF2-ELSE2',
        tipo: 'IF-ELSE',
        inicioBloco1: 16,
        fimBloco1: 18,
        inicioBloco2: 18,
        fimBloco2: 20,
      },
      {
        codigo: 'IF3-ELSE3',
        tipo: 'IF-ELSE',
        inicioBloco1: 24,
        fimBloco1: 26,
        inicioBloco2: 26,
        fimBloco2: 28,
      },
    ]);

    // Métricas estruturais da AST
    expect(countAstNodes(result.ast)).toBeGreaterThan(50);
    expect(computeAstDepth(result.ast)).toBeGreaterThanOrEqual(8);
  });

  it('suporta cadeias if / else if / else e registra corretamente na Tabela de Códigos', () => {
    const source = [
      'int x = 10;',
      'if (x < 0) {',
      '  print("negativo");',
      '} else if (x == 0) {',
      '  print("zero");',
      '} else {',
      '  print("positivo");',
      '}',
    ].join('\n');

    const result = parseSource(source);
    expect(result.diagnostics).toEqual([]);

    const ifNode = result.ast.body[1] as IfNode;
    expect(ifNode.kind).toBe('If');
    expect(ifNode.alternate?.kind).toBe('If');
    if (ifNode.alternate?.kind === 'If') {
      expect(ifNode.alternate.alternate?.kind).toBe('Block');
    }

    expect(result.codeTable).toEqual([
      {
        codigo: 'AutoMain',
        tipo: 'AutoMain',
        inicioBloco1: 1,
        fimBloco1: 8,
        inicioBloco2: null,
        fimBloco2: null,
      },
      {
        codigo: 'IF1-ELSE1',
        tipo: 'IF-ELSE',
        inicioBloco1: 2,
        fimBloco1: 4,
        inicioBloco2: 4,
        fimBloco2: 8,
      },
      {
        codigo: 'IF2-ELSE2',
        tipo: 'IF-ELSE',
        inicioBloco1: 4,
        fimBloco1: 6,
        inicioBloco2: 6,
        fimBloco2: 8,
      },
    ]);
  });

  it('analisa laços for (todas as variantes de cabeçalho) e do-while', () => {
    const source = [
      'int i;',
      'for (int k = 0; k < 5; k = k + 1) {',
      '  print(k);',
      '}',
      'for (i = 0; i < 3; i = i + 1) {',
      '  print(i);',
      '}',
      'for (; i > 0; ) {',
      '  i = i - 1;',
      '}',
      'do {',
      '  i = i + 1;',
      '} while (i < 2);',
    ].join('\n');

    const result = parseSource(source);
    expect(result.diagnostics).toEqual([]);

    const for1 = result.ast.body[1] as ForNode;
    expect(for1.init?.kind).toBe('VarDecl');
    expect(for1.condition?.kind).toBe('BinaryExpr');
    expect(for1.update?.kind).toBe('Assign');

    const for2 = result.ast.body[2] as ForNode;
    expect(for2.init?.kind).toBe('Assign');

    const for3 = result.ast.body[3] as ForNode;
    expect(for3.init).toBeNull();
    expect(for3.condition?.kind).toBe('BinaryExpr');
    expect(for3.update).toBeNull();

    expect(result.ast.body[4]?.kind).toBe('DoWhile');

    expect(result.codeTable.map((e) => e.codigo)).toEqual([
      'AutoMain',
      'FOR1',
      'FOR2',
      'FOR3',
      'DO_WHILE1',
    ]);
  });

  it('suporta vetores, matrizes, indexação em leitura/escrita e input indexado', () => {
    const source = [
      'int[][] mat = [[1, 2], [3, 4]];',
      'int[3] vet;',
      'input(vet[0]);',
      'input(mat[1][0]);',
      'vet[1] = mat[0][1] + vet[0];',
      'print("ok", vet[1], mat[1][0]);',
      'print();',
    ].join('\n');

    const result = parseSource(source);
    expect(result.diagnostics).toEqual([]);

    expect(result.ast.body[2]).toMatchObject({
      kind: 'Input',
      target: { name: 'vet', indices: [{ kind: 'NumberLiteral', value: 0 }] },
    });

    expect(result.ast.body[3]).toMatchObject({
      kind: 'Input',
      target: {
        name: 'mat',
        indices: [
          { kind: 'NumberLiteral', value: 1 },
          { kind: 'NumberLiteral', value: 0 },
        ],
      },
    });

    expect(result.ast.body[4]).toMatchObject({
      kind: 'Assign',
      target: { name: 'vet', indices: [{ kind: 'NumberLiteral', value: 1 }] },
      value: {
        kind: 'BinaryExpr',
        operator: '+',
        left: { kind: 'IndexExpr', target: { name: 'mat' } },
        right: { kind: 'IndexExpr', target: { name: 'vet' } },
      },
    });
  });

  it('respeita precedência e associatividade de operadores lógicos, relacionais, aritméticos e unários', () => {
    const source = [
      'boolean r = !a && b || c == d + e * f % 2;',
      'int sub = 10 - 3 - 2;',
      'int grp = -(1 + 2) * 3;',
      'String s = String(double(42));',
    ].join('\n');

    const result = parseSource(source);
    expect(result.diagnostics).toEqual([]);

    // r = (!a && b) || (c == (d + ((e * f) % 2)))
    const rExpr = (result.ast.body[0] as VarDeclNode)
      .initializer as BinaryExprNode;
    expect(rExpr.operator).toBe('||');
    expect(rExpr.left).toMatchObject({
      kind: 'BinaryExpr',
      operator: '&&',
      left: { kind: 'UnaryExpr', operator: '!', operand: { name: 'a' } },
      right: { kind: 'Identifier', name: 'b' },
    });
    expect(rExpr.right).toMatchObject({
      kind: 'BinaryExpr',
      operator: '==',
      left: { kind: 'Identifier', name: 'c' },
      right: {
        kind: 'BinaryExpr',
        operator: '+',
        left: { kind: 'Identifier', name: 'd' },
        right: {
          kind: 'BinaryExpr',
          operator: '%',
          left: {
            kind: 'BinaryExpr',
            operator: '*',
            left: { name: 'e' },
            right: { name: 'f' },
          },
          right: { kind: 'NumberLiteral', value: 2 },
        },
      },
    });

    // Associatividade à esquerda: (10 - 3) - 2
    const subExpr = (result.ast.body[1] as VarDeclNode)
      .initializer as BinaryExprNode;
    expect(subExpr.operator).toBe('-');
    expect(subExpr.left).toMatchObject({
      kind: 'BinaryExpr',
      operator: '-',
      left: { value: 10 },
      right: { value: 3 },
    });
    expect(subExpr.right).toMatchObject({ value: 2 });

    // Unário + parênteses: (-(1 + 2)) * 3
    const grpExpr = (result.ast.body[2] as VarDeclNode)
      .initializer as BinaryExprNode;
    expect(grpExpr.operator).toBe('*');
    expect(grpExpr.left).toMatchObject({
      kind: 'UnaryExpr',
      operator: '-',
      operand: { kind: 'BinaryExpr', operator: '+' },
    });

    // Cast aninhado: String(double(42))
    const sExpr = (result.ast.body[3] as VarDeclNode).initializer;
    expect(sExpr).toMatchObject({
      kind: 'CastExpr',
      targetType: 'String',
      expression: {
        kind: 'CastExpr',
        targetType: 'double',
        expression: { kind: 'NumberLiteral', value: 42 },
      },
    });
  });

  it('detecta erros sintáticos claros e recupera para continuar analisando o restante do programa', () => {
    const source = [
      'int a = 10', // linha 1: falta ';'
      'int b = 20;', // linha 2: válido (deve ser recuperado!)
      'else { print(b); }', // linha 3: else sem if
      'int[2.5] badSize;', // linha 4: tamanho real no array
      'int[2][2][2] cubo;', // linha 5: 3 dimensões
      'int(b);', // linha 6: cast como comando isolado
      'do { b = b + 1; }', // linha 7: do sem while
      'int fim = 99;', // linha 8: válido no final
    ].join('\n');

    const result = parseSource(source);

    expect(hasErrors(result.diagnostics)).toBe(true);
    expect(result.diagnostics.every((d) => d.phase === 'parser')).toBe(true);

    const codes = result.diagnostics.map((d) => d.code);
    expect(codes).toContain('SYN003'); // falta ';'
    expect(codes).toContain('SYN001'); // else sem if
    expect(codes).toContain('SYN005'); // tamanho não inteiro
    expect(codes).toContain('SYN006'); // > 2 dimensões
    expect(codes).toContain('SYN002'); // cast isolado
    expect(codes).toContain('SYN014'); // do sem while

    // Garante recuperação: tanto 'b' (linha 2) quanto 'fim' (linha 8) foram parseados!
    const declaredNames = result.ast.body
      .filter((s): s is VarDeclNode => s.kind === 'VarDecl')
      .map((d) => d.name);
    expect(declaredNames).toContain('b');
    expect(declaredNames).toContain('fim');
  });
});
