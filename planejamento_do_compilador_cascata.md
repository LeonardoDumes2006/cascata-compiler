# 🚀 Planejamento e Especificação do Compilador: Linguagem "Cascata"

> **Nota para o Agente de IA:** Este documento é a fonte única de verdade (*Single Source of Truth*) para o desenvolvimento do compilador da linguagem **Cascata** em **TypeScript**. Siga rigorosamente as especificações léxicas, sintáticas, semânticas e de instrumentação descritas abaixo. Desenvolva o projeto de forma modular, fase por fase, sempre criando testes automatizados (Vitest) para validar cada etapa antes de avançar para a próxima.

---

## 1. Visão Geral e Objetivos do Projeto

O objetivo é construir um compilador completo, auditável e visualmente apresentável para a linguagem **Cascata** — uma linguagem imperativa de tipagem estática e fluxo de execução *Top-Down* (*Auto-Main*).

O projeto atenderá a dois propósitos simultâneos:
1. **Demonstração Prática (Apresentação):** Um *Playground* Web interativo onde é possível escrever/colar código Cascata, executar o programa em tempo real e inspecionar visualmente a Tabela de Tokens, Tabela de Símbolos, Tabela de Códigos, AST, avisos semânticos e saída do console.
2. **Base Empírica (Artigo INTERUNI 2026):** Uma interface de linha de comando (CLI) com suporte a *benchmarks* e coleta de métricas detalhadas, exportáveis em JSON/CSV/Markdown para gerar tabelas e gráficos científicos diretamente para o artigo.

### Stack Tecnológica Oficial

* **Linguagem:** **TypeScript** (strict mode ativado) — ideal pela tipagem forte na modelagem de Tokens, nós da AST e Tabela de Símbolos.
* **Runtime / Ferramentas:** Node.js (v20+), `tsx` para execução rápida da CLI.
* **Testes Automatizados:** **Vitest** (rápido, nativo para TS).
* **Frontend (Playground):** **Vite + React + Tailwind CSS** (consumindo o núcleo do compilador diretamente no navegador, sem precisar de backend).
* **Arquitetura Desacoplada:** O núcleo do compilador (`src/core/`) **não deve depender de APIs exclusivas do Node.js** (como `fs` ou `process`), garantindo que o mesmo código rode tanto na CLI quanto no navegador.

---

## 2. Especificação Oficial da Linguagem "Cascata"

### 2.1. Características Fundamentais

* **Fluxo de Execução (*Auto-Main Top-Down*):** Não há função `main()`. O código é lido e executado da primeira à última linha dentro de um bloco principal implícito (Escopo `0`).
* **Blocos e Instruções:** Blocos delimitados por `{` e `}`. Instruções finalizadas obrigatoriamente por ponto e vírgula `;`.
* **Comentários:** Comentários de linha única iniciados por `//` até o fim da linha.
* **Tipagem Estática (Estilo Java/C):** Declaração com o tipo antes do identificador:
  * `int` (Inteiro — 32 bits)
  * `double` (Real — 64 bits)
  * `String` (Texto)
  * `boolean` (Lógico: `true` / `false`)
* **Constantes:** Palavra reservada `const` antes do tipo (ex: `const int DIVISOR = 2;`). Somente leitura após a inicialização obrigatória.
* **Arrays (Vetores e Matrizes):**
  * Vetor (1D): `int[] historico = [0, 0];` ou `int[5] vetor;`
  * Matriz (2D): `int[2][2] matriz;`
* **Conversão de Tipo (*Cast*):** Estilo chamada de função, ex: `int(d)`, `double(a)`.
* **Estruturas de Controle:**
  * Condicionais: `if (condicao) { ... } else { ... }`
  * Repetição: `while (condicao) { ... }`, `for (init; cond; inc) { ... }`, `do { ... } while (condicao);`
* **Entrada e Saída (I/O):**
  * Entrada: `input(variavel);` (no *Playground*, deve usar uma fila de entradas pré-definidas ou *prompt* assíncrono/modal).
  * Saída: `print(arg1, arg2, ...);` (suporta múltiplos argumentos separados por vírgula).

### 2.2. Operadores e Pontuação

* **Atribuição:** `=`
* **Aritméticos:** `+`, `-`, `*`, `/`
* **Relacionais:** `<`, `>`, `==`, `!=` *(extensão recomendada: `<=`, `>=`)*
* **Pontuação:** `;`, `,`, `(`, `)`, `{`, `}`, `[`, `]`

### 2.3. Código de Referência (Teste Principal Oficial)

O compilador deve analisar, validar e executar corretamente o programa abaixo (extraído da especificação original):

```text
// Programa Exemplo em Cascata: verifica pares e impares no intervalo de A e B
const int DIVISOR = 2;
int a;
int b;
int c;
double d;
int[] historico = [0, 0];
int[2][2] matriz;

input(a);
input(b);

if (a < b) {
    while (a < b) {
        d = a / DIVISOR;
        if (d != int(d)) {
            print("valor de A e Impar: ", a);
        } else {
            print("valor de A e Par: ", a);
        }
        a = a + 1;
    } // final do while
} else {
    if (a == b) {
        print("A e Igual a B: ", a, b);
    } else {
        print("A e Maior que B: ", a, b);
    }
} // final do else e do programa
```

---

## 3. Arquitetura do Compilador (Pipeline em 4 Fases + Instrumentação)

O núcleo (`src/core/`) deve ser composto por um *pipeline* sequencial e totalmente tipado:

### Fase 1: Analisador Léxico (`lexer.ts` e `tokens.ts`)
Lê o código-fonte caractere por caractere, ignora espaços em branco e comentários (`//`), e gera a lista de **Tokens**.
* **Estrutura do Token:** `{ type, lexeme, line, column, symbolId? }`
* **Categorias:**
  * `KEYWORD`: `const`, `int`, `double`, `String`, `boolean`, `input`, `print`, `if`, `else`, `while`, `for`, `do`, `true`, `false`
  * `ID`: Identificadores (`[a-zA-Z_][a-zA-Z0-9_]*`)
  * `NUM`: Constantes numéricas inteiras e reais
  * `LITERAL`: Strings entre aspas duplas (`"..."`)
  * `ASSIGN`: `=`
  * `OP_ARIT`: `+`, `-`, `*`, `/`
  * `OP_REL`: `<`, `>`, `==`, `!=`, `<=`, `>=`
  * `PUNCT`: `;`, `,`, `(`, `)`, `{`, `}`, `[`, `]`
  * `EOF`: Fim de arquivo
* **Tratamento de Erros Léxicos:** Detectar caracteres inválidos e strings não fechadas, reportando linha e coluna exatas sem travar imediatamente (modo de recuperação simples).

### Fase 2: Analisador Sintático (`parser.ts` e `ast.ts`)
Implementado como **Recursive Descent Parser** (Descendente Recursivo) para garantir mensagens de erro claras e controle total sobre a construção da árvore.
* **Saídas:**
  1. **AST (Árvore Sintática Abstrata):** Nós fortemente tipados usando *Discriminated Unions* do TypeScript (`ProgramNode`, `VarDeclNode`, `AssignNode`, `IfNode`, `WhileNode`, `ForNode`, `DoWhileNode`, `InputNode`, `PrintNode`, `BinaryExprNode`, `CastExprNode`, etc.).
  2. **Tabela de Códigos (Mapa de Blocos):** Registra automaticamente cada estrutura de controle (`AutoMain`, `IF1-ELSE1`, `WHILE1`, `IF2-ELSE2`, etc.) com `inicioBloco1`, `fimBloco1`, `inicioBloco2` e `fimBloco2`.
* **Gramática Base (EBNF):**
  ```ebnf
  Programa     ::= { Declaracao | Comando }
  Declaracao   ::= ["const"] Tipo ["[" [NUM] "]" ["[" [NUM] "]"]] ID ["=" Expressao] ";"
  Tipo         ::= "int" | "double" | "String" | "boolean"
  Comando      ::= Atribuicao | ComandoIf | ComandoWhile | ComandoFor | ComandoDo | ComandoIO
  Atribuicao   ::= ID ["[" Expressao "]" ["[" Expressao "]"]] "=" Expressao ";"
  ComandoIf    ::= "if" "(" Expressao ")" Bloco ["else" Bloco]
  ComandoWhile ::= "while" "(" Expressao ")" Bloco
  ComandoFor   ::= "for" "(" (Declaracao | Atribuicao | ";") [Expressao] ";" [AtribuicaoSemPontoVirgula] ")" Bloco
  ComandoDo    ::= "do" Bloco "while" "(" Expressao ")" ";"
  ComandoIO    ::= ("input" "(" ID ")" | "print" "(" ListaArgs ")") ";"
  Bloco        ::= "{" { Declaracao | Comando } "}"
  ```

### Fase 3: Analisador Semântico e Tabela de Símbolos (`semantic.ts` e `symbolTable.ts`)
Percorre a AST validando regras de escopo e tipos, e constrói a **Tabela de Símbolos** completa.
* **Colunas da Tabela de Símbolos:**
  `id` (`<id, N>`) | `identificador` | `escopo` | `tipo` | `categoria` (Constante, Variável Simples, Vetor 1D, Matriz 2D) | `linhaDeclaracao` | `linhasUso[]`
* **Regras Semânticas Obrigatórias:**
  1. Uso de identificador não declarado $\rightarrow$ **Erro Semântico**.
  2. Redeclaração de identificador no mesmo escopo $\rightarrow$ **Erro Semântico**.
  3. Tentativa de reatribuição a uma constante (`const`) $\rightarrow$ **Erro Semântico**.
  4. Incompatibilidade de tipos em atribuições, condições e operações (respeitando *casts* explícitos como `int(d)` e promoção implícita `int` $\rightarrow$ `double` quando aplicável).
  5. **Análise de Código Morto (*Dead Code Warning*):** Emitir *Warning* para variáveis declaradas que nunca foram utilizadas (ex: `c`, `historico` e `matriz` no código exemplo).

### Fase 4: Backend — Execução e Transpilação (`interpreter.ts` / `transpiler.ts`)
* **Interpretador da AST (Principal):** Executa a AST diretamente em um ambiente isolado (*Environment*) com suporte a:
  * Injeção de *callbacks* para `onPrint(text)` e `onInput(varName)` (permitindo rodar tanto no terminal quanto no *Playground* Web).
  * Limite configurável de iterações (ex: `maxSteps = 100_000`) para evitar *loops* infinitos travando o navegador durante a apresentação.
* **Transpilador para JavaScript (Opcional/Bônus):** Gera código JS limpo equivalente ao código Cascata, útil para exibir na aba "Código Gerado" do *Playground*.

---

## 4. Camada de Métricas e Instrumentação (Foco no Artigo INTERUNI 2026)

Para enriquecer a seção de **Resultados e Discussões** do artigo científico, o compilador deve possuir um módulo dedicado (`metrics.ts`) que mede e consolida automaticamente os seguintes indicadores a cada compilação:

1. **Desempenho por Fase (Tempo em $ms$ e $\mu s$):**
   * Usando `performance.now()` (compatível com Node.js e navegador).
   * Medição isolada: `lexerTimeMs`, `parserTimeMs`, `semanticTimeMs`, `executionTimeMs`, `totalTimeMs`.
2. **Vazão (*Throughput*):**
   * Tokens processados por segundo (`tokensPerSecond`).
   * Linhas de código processadas por segundo (`linesPerSecond`).
3. **Estatísticas Léxicas e Estruturais (AST):**
   * Total de linhas, linhas de código efetivas (LOC), linhas de comentário.
   * Contagem de tokens agrupada por categoria (`KEYWORD`, `ID`, `NUM`, `OP_REL`, etc.).
   * Total de nós da AST e profundidade máxima da árvore (`astDepth`).
4. **Cobertura da Tabela de Símbolos:**
   * Total de símbolos declarados vs. símbolos efetivamente utilizados (% de utilização) e lista de *warnings* de variáveis não usadas.
5. **Suíte de *Benchmark* e Estresse (CLI):**
   * Script (`scripts/benchmark.ts`) que gera programas Cascata sintéticos de diferentes tamanhos (ex: **50, 500, 2.000 e 5.000 linhas**), executa múltiplas rodadas (ex: 20x) calculando média e desvio padrão, e exporta os resultados em **JSON**, **CSV** e **tabelas Markdown** prontas para virar gráficos no artigo.
6. **Suíte de Detecção de Erros:**
   * Conjunto de casos de teste com erros propositais (léxicos, sintáticos e semânticos) gerando um relatório tabular (`Erro Injetado` | `Fase` | `Linha` | `Mensagem Emitida` | `Status`).

---

## 5. Interface Web (*Playground* para Apresentação)

Uma aplicação limpa em React + Tailwind CSS (tema escuro estilo IDE) contendo:
* **Editor de Código à esquerda:** Com numeração de linhas, seletor de exemplos prontos (*Par/Ímpar Oficial*, *Teste de Erros*, *Laços For/While*) e botão **"Compilar e Executar"**.
* **Painel de Inspeção à direita (em abas):**
  1. **Console (Saída & Entrada):** Inputs interativos e saída do `print()`, além de erros/warnings destacados em vermelho/amarelo.
  2. **Tabela de Tokens:** Exibição limpa de todos os tokens gerados (`<categoria, lexema, linha>`).
  3. **Tabela de Símbolos:** Exatamente no formato acadêmico (Identificador, Escopo, Tipo, Categoria, Declaração, Usos).
  4. **Tabela de Códigos:** Mapeamento de início e fim de cada bloco (`AutoMain`, `IF`, `ELSE`, `WHILE`).
  5. **Árvore Sintática (AST):** Visualização em árvore expansível (JSON/Tree View).
  6. **Métricas:** Cards com tempo de cada fase, vazão léxica, profundidade da AST e botão **"Exportar Relatório (MD/JSON)"**.

---

## 6. Estrutura de Diretórios

```text
compilador-cascata/
├── docs/
│   └── PLANO_COMPILADOR_CASCATA.md   # Este documento
├── examples/
│   ├── par_impar.csc                 # Programa de referência oficial
│   ├── lacos_e_arrays.csc            # Teste de for, do-while, vetores e matrizes
│   └── erros_propositais.csc         # Teste de detecção de erros
├── src/
│   ├── core/                         # Núcleo puro (agnóstico de ambiente)
│   │   ├── tokens.ts                 # Tipos e categorias de Tokens
│   │   ├── lexer.ts                  # Fase 1: Analisador Léxico
│   │   ├── ast.ts                    # Definição dos nós da AST
│   │   ├── parser.ts                 # Fase 2: Analisador Sintático + Tabela de Códigos
│   │   ├── symbolTable.ts            # Estrutura da Tabela de Símbolos
│   │   ├── semantic.ts               # Fase 3: Analisador Semântico
│   │   ├── interpreter.ts            # Fase 4: Interpretador da AST
│   │   ├── metrics.ts                # Coletor de métricas e performance
│   │   ├── diagnostics.ts            # Padronização de Erros e Warnings
│   │   └── compiler.ts               # Orquestrador do Pipeline completo
│   ├── cli/
│   │   ├── index.ts                  # CLI (--dump-tables, --metrics, --export-md)
│   │   └── benchmark.ts              # Gerador de testes de estresse para o artigo
│   └── web/                          # Playground Interativo (React + Tailwind)
│       ├── App.tsx
│       └── components/               # Editor, Console, Abas de Tabelas e Métricas
├── tests/
│   ├── lexer.test.ts
│   ├── parser.test.ts
│   ├── semantic.test.ts
│   ├── interpreter.test.ts
│   └── errors.test.ts
├── package.json
├── tsconfig.json
└── vite.config.ts
```

---

## 7. Roadmap de Execução (Checklist para o Agente)

Trabalhe em **uma etapa por vez**. Só avance após todos os testes da etapa atual passarem com `npm test`.

* [ ] **Etapa 0 — Setup do Projeto:** Inicializar Node + TypeScript + Vitest + Vite/React/Tailwind. Criar a estrutura de pastas e salvar `examples/par_impar.csc`.
* [ ] **Etapa 1 — Léxico:** Implementar `tokens.ts`, `diagnostics.ts` e `lexer.ts`. Validar com `tests/lexer.test.ts` garantindo que todos os tokens do programa exemplo batam com a especificação.
* [ ] **Etapa 2 — Sintático:** Implementar `ast.ts` e `parser.ts` (incluindo geração da Tabela de Códigos). Validar com `tests/parser.test.ts`.
* [ ] **Etapa 3 — Semântico:** Implementar `symbolTable.ts` e `semantic.ts` (validação de tipos, constantes, escopos e *warnings* de variáveis não usadas). Validar com `tests/semantic.test.ts`.
* [ ] **Etapa 4 — Interpretador:** Implementar `interpreter.ts` com suporte a `input`/`print` via callbacks e proteção contra loop infinito. Validar executando `examples/par_impar.csc` de ponta a ponta em `tests/interpreter.test.ts`.
* [ ] **Etapa 5 — Orquestrador, Métricas e CLI:** Implementar `metrics.ts`, `compiler.ts`, `src/cli/index.ts` e `src/cli/benchmark.ts` (com exportação em Markdown/CSV/JSON para o artigo).
* [ ] **Etapa 6 — Playground Web:** Construir a interface em `src/web/` conectada ao `compiler.ts`, exibindo editor, console, todas as tabelas e o painel de métricas em tempo real.

---

## 8. Exemplos de Prompts para Guiar o Agente

* **Para começar:**
  > *"Leia o arquivo `docs/PLANO_COMPILADOR_CASCATA.md` e execute a **Etapa 0 (Setup do Projeto)**. Configure TypeScript, Vitest, Vite com React/Tailwind e crie o arquivo `examples/par_impar.csc`."*
* **Para cada fase seguinte:**
  > *"Com base no `docs/PLANO_COMPILADOR_CASCATA.md`, implemente a **Etapa 1 (Analisador Léxico)** em `src/core/tokens.ts`, `src/core/diagnostics.ts` e `src/core/lexer.ts`. Crie os testes em `tests/lexer.test.ts` usando `examples/par_impar.csc` e rode `npm test` para validar."*
* **Para gerar os dados do artigo:**
  > *"Execute a **Etapa 5**, crie o script de benchmark em `src/cli/benchmark.ts` testando códigos de 50, 500, 2000 e 5000 linhas, e gere um arquivo `benchmark_results.md` com as tabelas prontas para o meu artigo."*