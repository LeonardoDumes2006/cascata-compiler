import errosPropositaisCode from '../../examples/erros_propositais.csc?raw';
import lacosEArraysCode from '../../examples/lacos_e_arrays.csc?raw';
import parImparCode from '../../examples/par_impar.csc?raw';

export interface PlaygroundExample {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly code: string;
  readonly defaultInputs: string;
}

export const PLAYGROUND_EXAMPLES: readonly PlaygroundExample[] = [
  {
    id: 'par_impar',
    label: 'Par/Ímpar Oficial (par_impar.csc)',
    description:
      'Programa de referência oficial: testa intervalo [A, B), divisão real, cast int(d) e 3 warnings de código morto.',
    code: parImparCode,
    defaultInputs: '1\n6',
  },
  {
    id: 'lacos_e_arrays',
    label: 'Laços For/Do-While e Arrays (lacos_e_arrays.csc)',
    description:
      'Demonstra laços for, do-while, while, else if, vetores 1D, matrizes 2D e operadores lógicos.',
    code: lacosEArraysCode,
    defaultInputs: '',
  },
  {
    id: 'erros_propositais',
    label: 'Teste de Erros Semânticos (erros_propositais.csc)',
    description:
      'Injeta redeclaração, mutação de constante, variável não declarada, erro de tipo e condição inválida.',
    code: errosPropositaisCode,
    defaultInputs: '',
  },
];
