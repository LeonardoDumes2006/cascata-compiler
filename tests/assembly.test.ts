import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { compile } from '../src/core/compiler.js';
import { executeAssembly } from '../src/core/vm.js';

function readExample(filename: string): string {
  return readFileSync(resolve(process.cwd(), 'examples', filename), 'utf-8');
}

describe('Geração de Assembly (Registradores) e Máquina Virtual (CascataVM)', () => {
  it('gera Assembly estilo registradores para examples/par_impar.csc com paridade total ao Interpretador AST', () => {
    const source = readExample('par_impar.csc');

    const scenarios = [
      { inputs: ['1', '6'] },
      { inputs: ['5', '5'] },
      { inputs: ['9', '2'] },
    ];

    for (const scenario of scenarios) {
      const astRun = compile(source, {
        inputs: scenario.inputs,
        backend: 'interpreter',
      });
      const vmRun = compile(source, {
        inputs: scenario.inputs,
        backend: 'vm',
      });

      expect(astRun.success).toBe(true);
      expect(vmRun.success).toBe(true);
      expect(vmRun.assembly).not.toBeNull();
      expect(vmRun.vmResult).not.toBeNull();
      expect(vmRun.output).toEqual(astRun.output);
    }

    const compiled = compile(source, { inputs: ['1', '4'] });
    const asmText = compiled.assembly!.text;
    expect(asmText).toContain('.data');
    expect(asmText).toContain('.text');
    expect(asmText).toContain('DIV   ');
    expect(asmText).toContain('CAST  ');
    expect(asmText).toContain('CMPNE ');
    expect(asmText).toContain('JZ    ');
    expect(asmText).toContain('JMP   ');
    expect(asmText).toContain('IN    ');
    expect(asmText).toContain('OUT   ');
    expect(asmText).toContain('HALT');
    expect(compiled.assembly!.registerCount).toBeGreaterThanOrEqual(2);
  });

  it('executa examples/lacos_e_arrays.csc na VM (for, do-while, while, vetor 1D e matriz 2D) com estado final exato', () => {
    const source = readExample('lacos_e_arrays.csc');
    const astRun = compile(source, { backend: 'interpreter' });
    const vmRun = compile(source, { backend: 'vm' });

    expect(vmRun.success).toBe(true);
    expect(vmRun.output).toEqual(astRun.output);
    expect(vmRun.output).toEqual(['Aprovado! Media: 8 Soma Matriz: 10']);

    const memoryBySlot = new Map(
      vmRun.vmResult!.memory.map((entry) => [entry.slot, entry.value]),
    );
    expect(memoryBySlot.get('somaVetor')).toBe(24);
    expect(memoryBySlot.get('somaMatriz')).toBe(10);
    expect(memoryBySlot.get('media')).toBe(8);
  });

  it('suporta escrita em vetores/matrizes (ASTORE/MSTORE) e sombreamento de escopo em blocos aninhados', () => {
    const source = `
      int x = 10;
      int[] v = [1, 2, 3];
      int[2][2] m;
      v[1] = 20;
      m[1][0] = 7;
      if (x == 10) {
        int x = 99;
        print("interno:", x);
      }
      print("externo:", x, "v1:", v[1], "m10:", m[1][0]);
    `;

    const astRun = compile(source, { backend: 'interpreter' });
    const vmRun = compile(source, { backend: 'vm' });

    expect(vmRun.success).toBe(true);
    expect(vmRun.output).toEqual(astRun.output);
    expect(vmRun.output).toEqual([
      'interno: 99',
      'externo: 10 v1: 20 m10: 7',
    ]);
    expect(vmRun.assembly!.text).toContain('ASTORE');
    expect(vmRun.assembly!.text).toContain('MSTORE');
  });

  it('preserva curto-circuito em && e || no código Assembly gerado', () => {
    const source = `
      int zero = 0;
      boolean a = (zero != 0) && (10 / zero > 1);
      boolean b = (zero == 0) || (10 / zero > 1);
      print(a, b);
    `;

    const astRun = compile(source, { backend: 'interpreter' });
    const vmRun = compile(source, { backend: 'vm' });

    expect(vmRun.success).toBe(true);
    expect(vmRun.output).toEqual(astRun.output);
    expect(vmRun.output).toEqual(['false true']);
  });

  it('reporta erros de runtime na VM (RUN001 loop infinito, RUN002 divisão por zero, RUN003 índice inválido, RUN004 falta de input)', () => {
    const divZero = compile(
      `
        int x = 0;
        double r = 10 / x;
        print(r);
      `,
      { backend: 'vm' },
    );
    expect(divZero.success).toBe(false);
    expect(divZero.errors[0]?.code).toBe('RUN002');

    const outOfBounds = compile(
      `
        int[] v = [1, 2];
        print(v[5]);
      `,
      { backend: 'vm' },
    );
    expect(outOfBounds.success).toBe(false);
    expect(outOfBounds.errors[0]?.code).toBe('RUN003');

    const missingInput = compile(
      `
        int n;
        input(n);
      `,
      { backend: 'vm', inputs: [] },
    );
    expect(missingInput.success).toBe(false);
    expect(missingInput.errors[0]?.code).toBe('RUN004');

    const infiniteLoop = compile(
      `
        while (true) {
          int k = 1;
        }
      `,
      { backend: 'vm', maxSteps: 200 },
    );
    expect(infiniteLoop.success).toBe(false);
    expect(infiniteLoop.halted).toBe(true);
    expect(infiniteLoop.errors[0]?.code).toBe('RUN001');
  });

  it('não gera Assembly quando há erros léxicos/sintáticos/semânticos e permite reexecução direta via executeAssembly', () => {
    const erroSource = readExample('erros_propositais.csc');
    const erroResult = compile(erroSource);
    expect(erroResult.success).toBe(false);
    expect(erroResult.assembly).toBeNull();

    const okResult = compile('int a = 3; int b = 4; print(a + b);', {
      execute: false,
    });
    expect(okResult.success).toBe(true);
    expect(okResult.assembly).not.toBeNull();

    const directVm = executeAssembly(okResult.assembly!);
    expect(directVm.diagnostics).toEqual([]);
    expect(directVm.output).toEqual(['7']);
    expect(directVm.cycles).toBeGreaterThan(0);
  });
});
