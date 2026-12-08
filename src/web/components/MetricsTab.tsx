import type { CompilationResult } from '../../core/compiler.js';
import {
  formatMetricsJson,
  formatMetricsMarkdown,
} from '../../core/metrics.js';
import { TOKEN_TYPES } from '../../core/tokens.js';

interface MetricsTabProps {
  readonly result: CompilationResult;
  readonly exampleLabel: string;
}

function downloadFile(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function MetricsTab({ result, exampleLabel }: MetricsTabProps) {
  const m = result.metrics;

  const phases = [
    { label: 'Analisador Léxico', ms: m.lexerTimeMs, us: m.lexerTimeUs, color: 'bg-sky-500' },
    { label: 'Analisador Sintático', ms: m.parserTimeMs, us: m.parserTimeUs, color: 'bg-violet-500' },
    { label: 'Analisador Semântico', ms: m.semanticTimeMs, us: m.semanticTimeUs, color: 'bg-amber-500' },
    { label: 'Interpretador (Execução)', ms: m.executionTimeMs, us: m.executionTimeUs, color: 'bg-emerald-500' },
  ];

  const maxPhaseMs = Math.max(0.0001, ...phases.map((p) => p.ms));

  const nonZeroTokens = TOKEN_TYPES.filter(
    (type) => type !== 'EOF' && m.tokenCountsByType[type] > 0,
  );
  const maxTokenCount = Math.max(
    1,
    ...nonZeroTokens.map((t) => m.tokenCountsByType[t]),
  );

  const handleExportMd = () => {
    const md = formatMetricsMarkdown(
      result,
      `Relatório de Compilação — ${exampleLabel}`,
    );
    downloadFile(md, 'relatorio_cascata.md', 'text/markdown;charset=utf-8');
  };

  const handleExportJson = () => {
    const json = formatMetricsJson(result);
    downloadFile(
      json,
      'relatorio_cascata.json',
      'application/json;charset=utf-8',
    );
  };

  return (
    <div className="flex flex-col gap-4 h-full overflow-y-auto pr-1 pb-2">
      {/* Barra de ações de exportação */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
          Instrumentação & Métricas (INTERUNI 2026)
        </h3>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportMd}
            className="px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-500 text-xs font-medium text-white transition-colors"
          >
            Exportar Relatório (.md)
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-200 transition-colors"
          >
            Exportar (.json)
          </button>
        </div>
      </div>

      {/* Cards de KPIs */}
      <div className="shrink-0 grid grid-cols-2 lg:grid-cols-3 gap-3">
        <div className="rounded-lg bg-slate-950/70 border border-slate-800 p-3">
          <div className="text-[11px] text-slate-400 uppercase tracking-wider">
            Tempo Total
          </div>
          <div className="text-xl font-bold font-mono text-sky-400 mt-1">
            {m.totalTimeMs.toFixed(3)} ms
          </div>
          <div className="text-[11px] font-mono text-slate-500">
            {m.totalTimeUs.toFixed(1)} µs
          </div>
        </div>

        <div className="rounded-lg bg-slate-950/70 border border-slate-800 p-3">
          <div className="text-[11px] text-slate-400 uppercase tracking-wider">
            Vazão Léxica
          </div>
          <div className="text-xl font-bold font-mono text-emerald-400 mt-1">
            {m.tokensPerSecond.toLocaleString('en-US')}
          </div>
          <div className="text-[11px] font-mono text-slate-500">
            tokens/s ({m.linesPerSecond.toLocaleString('en-US')} linhas/s)
          </div>
        </div>

        <div className="rounded-lg bg-slate-950/70 border border-slate-800 p-3">
          <div className="text-[11px] text-slate-400 uppercase tracking-wider">
            Árvore Sintática (AST)
          </div>
          <div className="text-xl font-bold font-mono text-violet-400 mt-1">
            {m.astNodeCount} nós
          </div>
          <div className="text-[11px] font-mono text-slate-500">
            Profundidade máxima: {m.astDepth}
          </div>
        </div>

        <div className="rounded-lg bg-slate-950/70 border border-slate-800 p-3">
          <div className="text-[11px] text-slate-400 uppercase tracking-wider">
            Código-Fonte
          </div>
          <div className="text-xl font-bold font-mono text-slate-100 mt-1">
            {m.codeLines} LOC
          </div>
          <div className="text-[11px] font-mono text-slate-500">
            {m.totalLines} totais • {m.commentLines} comentários
          </div>
        </div>

        <div className="rounded-lg bg-slate-950/70 border border-slate-800 p-3">
          <div className="text-[11px] text-slate-400 uppercase tracking-wider">
            Cobertura de Símbolos
          </div>
          <div className="text-xl font-bold font-mono text-amber-400 mt-1">
            {m.symbolUtilizationPercent.toFixed(1)}%
          </div>
          <div className="text-[11px] font-mono text-slate-500">
            {m.usedSymbols}/{m.totalSymbols} utilizados ({m.unusedSymbols} mortos)
          </div>
        </div>

        <div className="rounded-lg bg-slate-950/70 border border-slate-800 p-3">
          <div className="text-[11px] text-slate-400 uppercase tracking-wider">
            Passos de Execução
          </div>
          <div className="text-xl font-bold font-mono text-cyan-400 mt-1">
            {m.executionSteps}
          </div>
          <div className="text-[11px] font-mono text-slate-500">
            {m.totalTokens} tokens analisados
          </div>
        </div>
      </div>

      {/* Desempenho por Fase */}
      <section className="shrink-0 rounded-lg bg-slate-950/70 border border-slate-800 p-3.5 space-y-2.5">
        <h4 className="text-xs font-semibold text-slate-200">
          Tempo Isolado por Fase do Pipeline
        </h4>
        <div className="space-y-2">
          {phases.map((phase) => {
            const pct = Math.max(4, Math.round((phase.ms / maxPhaseMs) * 100));
            return (
              <div key={phase.label} className="space-y-1">
                <div className="flex justify-between text-xs font-mono">
                  <span className="text-slate-300 font-sans">{phase.label}</span>
                  <span className="text-slate-400">
                    {phase.ms.toFixed(4)} ms ({phase.us.toFixed(1)} µs)
                  </span>
                </div>
                <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${phase.color}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Distribuição de Tokens */}
      <section className="shrink-0 rounded-lg bg-slate-950/70 border border-slate-800 p-3.5 space-y-2.5">
        <h4 className="text-xs font-semibold text-slate-200">
          Distribuição de Tokens por Categoria
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {nonZeroTokens.map((type) => {
            const count = m.tokenCountsByType[type];
            const pct = Math.max(6, Math.round((count / maxTokenCount) * 100));
            return (
              <div key={type} className="space-y-1 text-xs font-mono">
                <div className="flex justify-between">
                  <span className="text-slate-300">{type}</span>
                  <span className="text-slate-400">{count}</span>
                </div>
                <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-sky-500/80 rounded-full"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
