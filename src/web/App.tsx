import { useCallback, useState } from 'react';
import { compile, type CompilationResult } from '../core/compiler.js';
import { AssemblyTab } from './components/AssemblyTab.js';
import { AstTreeTab } from './components/AstTreeTab.js';
import { CodeEditor } from './components/CodeEditor.js';
import { CodeTableTab } from './components/CodeTableTab.js';
import { ConsolePanel } from './components/ConsolePanel.js';
import { MetricsTab } from './components/MetricsTab.js';
import { SymbolTableTab } from './components/SymbolTableTab.js';
import { TokensTab } from './components/TokensTab.js';
import { PLAYGROUND_EXAMPLES } from './examples.js';

type InspectorTabId =
  | 'console'
  | 'tokens'
  | 'symbols'
  | 'codeTable'
  | 'ast'
  | 'assembly'
  | 'metrics';

function parseInputQueue(raw: string): string[] {
  return raw
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

function executeProgram(
  source: string,
  inputQueueText: string,
  useBrowserPrompt: boolean,
): CompilationResult {
  const inputs = parseInputQueue(inputQueueText);
  return compile(source, {
    inputs,
    maxSteps: 100_000,
    ...(useBrowserPrompt
      ? {
          onInput: (varName, expectedType) => {
            const answer = window.prompt(
              `Entrada para '${varName}' (tipo ${expectedType}):`,
              '',
            );
            return answer ?? '';
          },
        }
      : {}),
  });
}

export function App() {
  const initialExample = PLAYGROUND_EXAMPLES[0]!;
  const [selectedExampleId, setSelectedExampleId] = useState(initialExample.id);
  const [code, setCode] = useState(initialExample.code);
  const [inputQueueText, setInputQueueText] = useState(
    initialExample.defaultInputs,
  );
  const [useBrowserPrompt, setUseBrowserPrompt] = useState(false);
  const [activeTab, setActiveTab] = useState<InspectorTabId>('console');
  const [result, setResult] = useState<CompilationResult>(() =>
    executeProgram(initialExample.code, initialExample.defaultInputs, false),
  );

  const selectedExample =
    PLAYGROUND_EXAMPLES.find((ex) => ex.id === selectedExampleId) ??
    initialExample;

  const handleRun = useCallback(() => {
    const nextResult = executeProgram(code, inputQueueText, useBrowserPrompt);
    setResult(nextResult);
  }, [code, inputQueueText, useBrowserPrompt]);

  const handleSelectExample = (exampleId: string) => {
    const found = PLAYGROUND_EXAMPLES.find((ex) => ex.id === exampleId);
    if (!found) {
      return;
    }
    setSelectedExampleId(found.id);
    setCode(found.code);
    setInputQueueText(found.defaultInputs);
    setResult(executeProgram(found.code, found.defaultInputs, false));
  };

  const tabs: Array<{
    id: InspectorTabId;
    label: string;
    badge?: string | number | undefined;
  }> = [
    {
      id: 'console',
      label: 'Console',
      badge:
        result.errors.length > 0
          ? `${result.errors.length} err`
          : result.warnings.length > 0
            ? `${result.warnings.length} warn`
            : undefined,
    },
    {
      id: 'tokens',
      label: 'Tokens',
      badge: result.metrics.totalTokens,
    },
    {
      id: 'symbols',
      label: 'Símbolos',
      badge: result.symbolTable.length,
    },
    {
      id: 'codeTable',
      label: 'Códigos',
      badge: result.codeTable.length,
    },
    {
      id: 'ast',
      label: 'AST',
      badge: result.metrics.astNodeCount,
    },
    {
      id: 'assembly',
      label: 'Assembly',
      badge: result.assembly ? result.assembly.instructions.length : undefined,
    },
    {
      id: 'metrics',
      label: 'Métricas',
    },
  ];

  return (
    <div className="min-h-screen lg:h-screen flex flex-col bg-slate-950 text-slate-100">
      {/* Cabeçalho IDE */}
      <header className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3 bg-slate-900/95 border-b border-slate-800">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-sky-500 to-indigo-600 flex items-center justify-center font-mono font-bold text-white shadow-md shadow-sky-500/20">
            {'{}'}
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-bold tracking-tight text-white leading-tight">
              Compilador Cascata{' '}
              <span className="text-xs font-mono font-normal px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30 align-middle ml-1">
                Playground
              </span>
            </h1>
            <p className="text-xs text-slate-400">
              Pipeline 4 Fases em TypeScript • Execução local no navegador
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Seletor de Exemplos */}
          <label className="flex items-center gap-2 text-xs text-slate-400">
            <span className="hidden sm:inline">Exemplo:</span>
            <select
              value={selectedExampleId}
              onChange={(e) => handleSelectExample(e.target.value)}
              className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
            >
              {PLAYGROUND_EXAMPLES.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.label}
                </option>
              ))}
            </select>
          </label>

          {/* Status Pill */}
          <span
            className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-mono border ${
              result.success
                ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                : 'bg-rose-500/10 text-rose-300 border-rose-500/30'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                result.success ? 'bg-emerald-400' : 'bg-rose-400'
              }`}
            />
            {result.success
              ? `OK (${result.metrics.totalTimeMs.toFixed(2)} ms)`
              : `${result.errors.length} erro(s)`}
          </span>

          {/* Botão Compilar e Executar */}
          <button
            type="button"
            onClick={handleRun}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 active:bg-sky-700 text-xs sm:text-sm font-semibold text-white shadow-md shadow-sky-600/25 transition-colors cursor-pointer"
          >
            <span>▶</span>
            <span>Compilar e Executar</span>
          </button>
        </div>
      </header>

      {/* Área Principal Split-Pane */}
      <main className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4 p-4">
        {/* Esquerda: Editor */}
        <section className="lg:col-span-5 flex flex-col min-h-[26rem] lg:min-h-0">
          <CodeEditor
            code={code}
            onChange={setCode}
            onRun={handleRun}
            diagnostics={result.diagnostics}
          />
        </section>

        {/* Direita: Painel de Inspeção em 6 Abas */}
        <section className="lg:col-span-7 flex flex-col min-h-[28rem] lg:min-h-0 bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-lg">
          <nav
            aria-label="Painel de inspeção do compilador"
            className="flex items-center gap-1 px-2 pt-2 bg-slate-950/70 border-b border-slate-800 overflow-x-auto"
          >
            {tabs.map((tab) => {
              const isActive = tab.id === activeTab;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-t-lg border-b-2 whitespace-nowrap transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-slate-900 text-sky-400 border-sky-400'
                      : 'text-slate-400 border-transparent hover:text-slate-200 hover:bg-slate-900/50'
                  }`}
                >
                  <span>{tab.label}</span>
                  {tab.badge !== undefined && (
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono ${
                        isActive
                          ? 'bg-sky-500/20 text-sky-300'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex-1 min-h-0 p-4 overflow-hidden">
            {activeTab === 'console' && (
              <ConsolePanel
                result={result}
                inputQueueText={inputQueueText}
                onInputQueueChange={setInputQueueText}
                useBrowserPrompt={useBrowserPrompt}
                onToggleBrowserPrompt={setUseBrowserPrompt}
              />
            )}
            {activeTab === 'tokens' && <TokensTab tokens={result.tokens} />}
            {activeTab === 'symbols' && (
              <SymbolTableTab
                symbolTable={result.symbolTable}
                utilizationPercent={result.metrics.symbolUtilizationPercent}
              />
            )}
            {activeTab === 'codeTable' && (
              <CodeTableTab codeTable={result.codeTable} />
            )}
            {activeTab === 'ast' && (
              <AstTreeTab
                ast={result.ast}
                nodeCount={result.metrics.astNodeCount}
                depth={result.metrics.astDepth}
              />
            )}
            {activeTab === 'assembly' && (
              <AssemblyTab
                result={result}
                inputQueueText={inputQueueText}
                useBrowserPrompt={useBrowserPrompt}
              />
            )}
            {activeTab === 'metrics' && (
              <MetricsTab
                result={result}
                exampleLabel={selectedExample.label}
              />
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
