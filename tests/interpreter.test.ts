import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { hasErrors } from '../src/core/diagnostics.js';
import { interpret, type InterpreterOptions } from '../src/core/interpreter.js';
import { tokenize } from '../src/core/lexer.js';
import { parse } from '../src/core/parser.js';
import { analyzeSemantics } from '../src/core/semantic.js';

function runSource(source: string, options: InterpreterOptions = {}) {
  const lexResult = tokenize(source);
  expect(hasErrors(lexResult.diagnostics)).toBe(false);

  const parseResult = parse(lexResult.tokens);
  expect(hasErrors(parseResult.diagnostics)).toBe(false);

  const semanticResult = analyzeSemantics(parseResult.ast, lexResult.tokens);
  expect(hasErrors(semanticResult.diagnostics)).toBe(false);

  return interpret(parseResult.ast, options);
}

describe('Fase 4 — Interpretador da AST (Execução Ponta a Ponta)', () => {
  const parImparPath = resolve(process.cwd(), 'examples', 'par_impar.csc');
  const parImparSource = readFileSync(parImparPath, 'utf-8');

  it('executa examples/par_impar.csc quando a < b identificando pares e ímpares corretamente', () => {
    const printed: string[] = [];
    const result = runSource(parImparSource, {
      inputs: ['1', '5'],
      onPrint: (line) => printed.push(line),
    });

    expect(result.halted).toBe(false);
    expect(result.diagnostics).toEqual([]);
    expect(result.output).toEqual([
      'valor de A e Impar: 1',
      'valor de A e Par: 2',
      'valor de A e Impar: 3',
      'valor de A e Par: 4',
    ]);
    expect(printed).toEqual(result.output);
    expect(result.steps).toBeGreaterThan(0);
  });

  it('executa examples/par_impar.csc nos ramos a == b e a > b', () => {
    const equalRun = runSource(parImparSource, { inputs: [5, 5] });
    expect(equalRun.halted).toBe(false);
    expect(equalRun.output).toEqual(['A e Igual a B: 5 5']);

    const greaterRun = runSource(parImparSource, { inputs: [8, 3] });
    expect(greaterRun.halted).toBe(false);
    expect(greaterRun.output).toEqual(['A e Maior que B: 8 3']);
  });

  it('suporta callback onInput dinâmico informando nome e tipo esperado', () => {
    const calls: Array<[string, string]> = [];
    const source = [
      'int idade;',
      'String nome;',
      'input(nome);',
      'input(idade);',
      'print("Usuario:", nome, "Idade:", idade);',
    ].join('\n');

    const result = runSource(source, {
      onInput: (varName, expectedType) => {
        calls.push([varName, expectedType]);
        return varName === 'nome' ? 'Ana' : '22';
      },
    });

    expect(result.halted).toBe(false);
    expect(calls).toEqual([
      ['nome', 'String'],
      ['idade', 'int'],
    ]);
    expect(result.output).toEqual(['Usuario: Ana Idade: 22']);
  });

  it('executa laços for, do-while, else if e preserva shadowing de escopos', () => {
    const source = [
      'int soma = 0;',
      'for (int i = 1; i <= 5; i = i + 1) {',
      '  soma = soma + i;',
      '}',
      'int x = 100;',
      'if (soma < 10) {',
      '  print("pequeno");',
      '} else if (soma == 15) {',
      '  int x = 42;',
      '  print("interno:", x);',
      '} else {',
      '  print("grande");',
      '}',
      'int cont = 0;',
      'do {',
      '  cont = cont + 1;',
      '} while (false);',
      'print("externo:", x, "soma:", soma, "cont:", cont);',
    ].join('\n');

    const result = runSource(source);
    expect(result.halted).toBe(false);
    expect(result.diagnostics).toEqual([]);
    expect(result.output).toEqual([
      'interno: 42',
      'externo: 100 soma: 15 cont: 1',
    ]);
  });

  it('suporta vetores 1D, matrizes 2D, valores default e input indexado', () => {
    const source = [
      'int[3] v;',
      'int[2][2] m;',
      'input(v[0]);',
      'input(v[1]);',
      'v[2] = v[0] + v[1];',
      'input(m[0][1]);',
      'm[1][0] = v[2] * 2;',
      'print(v[0], v[1], v[2], m[0][0], m[0][1], m[1][0]);',
    ].join('\n');

    const result = runSource(source, { inputs: ['4', '6', '9'] });
    expect(result.halted).toBe(false);
    expect(result.output).toEqual(['4 6 10 0 9 20']);
  });

  it('avalia operadores unários, módulo, casts explícitos e short-circuit lógico', () => {
    const source = [
      'int[2] v = [10, 20];',
      'int i = 5;',
      'boolean curto = (i < 2) && (v[i] == 10);', // short-circuit evita erro de índice!
      'boolean curtoOu = true || (v[i] == 20);',
      'int neg = -7;',
      'int resto = 17 % 5;',
      'int trunc = int(3.9);',
      'String txt = String(trunc) + "!";',
      'print(curto, curtoOu, neg, resto, txt, boolean(0), boolean(1));',
    ].join('\n');

    const result = runSource(source);
    expect(result.halted).toBe(false);
    expect(result.diagnostics).toEqual([]);
    expect(result.output).toEqual(['false true -7 2 3! false true']);
  });

  it('interrompe loops infinitos ao atingir maxSteps (RUN001)', () => {
    const source = ['int x = 0;', 'while (true) {', '  x = x + 1;', '}'].join(
      '\n',
    );

    const result = runSource(source, { maxSteps: 200 });
    expect(result.halted).toBe(true);
    expect(result.diagnostics).toHaveLength(1);
    expect(result.diagnostics[0]?.code).toBe('RUN001');
    expect(result.diagnostics[0]?.phase).toBe('interpreter');
  });

  it('reporta erros de runtime: divisão por zero, bounds checking e entrada inválida/ausente', () => {
    const divZero = runSource('int a = 10; double r = a / 0; print(r);');
    expect(divZero.halted).toBe(true);
    expect(divZero.diagnostics[0]?.code).toBe('RUN002');

    const modZero = runSource('int r = 10 % 0; print(r);');
    expect(modZero.halted).toBe(true);
    expect(modZero.diagnostics[0]?.code).toBe('RUN002');

    const outOfBounds = runSource('int[2] v = [1, 2]; print(v[5]);');
    expect(outOfBounds.halted).toBe(true);
    expect(outOfBounds.diagnostics[0]?.code).toBe('RUN003');

    const missingInput = runSource('int a; input(a); print(a);');
    expect(missingInput.halted).toBe(true);
    expect(missingInput.diagnostics[0]?.code).toBe('RUN004');

    const badInput = runSource('int a; input(a); print(a);', {
      inputs: ['nao-e-numero'],
    });
    expect(badInput.halted).toBe(true);
    expect(badInput.diagnostics[0]?.code).toBe('RUN005');
  });
});
