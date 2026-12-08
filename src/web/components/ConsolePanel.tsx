import { useState } from 'react';
import type { CompilationResult } from '../../core/compiler.js';

interface ConsolePanelProps {
  readonly result: CompilationResult;
  readonly inputQueueText: string;
  readonly onInputQueueChange: (value: string) => void;
  readonly useBrowserPrompt: boolean;
  readonly onToggleBrowserPrompt: (enabled: boolean) => void;
}

export function ConsolePanel({
  result,
  inputQueueText,
  onInputQueueChange,
  useBrowserPrompt,
  onToggleBrowserPrompt,
}: ConsolePanelProps) {
  const [expandedOutput, setExpandedOutput] = useState(false);

  return (
    <div className="flex flex-col gap-3.5 h-full overflow-y-auto pr-1">
      {/* Seção de Entrada (input) */}
      <section className="shrink-0 bg-slate-950/60 border border-slate-800 rounded-lg p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-sky-400">
              Fila de Entradas — input(...)
            </h3>
            <p className="text-[11px] text-slate-400">
              Um valor por linha na ordem das chamadas{' '}
              <code className="text-slate-200">input(...)</code>.
            </p>
          </div>
          <label className="flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={useBrowserPrompt}
              onChange={(e) => onToggleBrowserPrompt(e.target.checked)}
              className="rounded border-slate-700 bg-slate-900 accent-sky-500"
            />
            Prompt do navegador se esgotar
          </label>
        </div>

        <textarea
          value={inputQueueText}
          onChange={(e) => onInputQueueChange(e.target.value)}
          rows={2}
          placeholder="Ex:\n1\n6"
          className="w-full rounded-md bg-slate-900 border border-slate-700/80 px-3 py-1.5 font-mono text-xs text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none resize-y"
        />
      </section>

      {/* Seção de Saída (print) */}
      <section className="shrink-0 bg-slate-950/80 border border-slate-800 rounded-lg overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 bg-slate-900/80 border-b border-slate-800">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
            Saída do Console — print(...)
          </h3>
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono text-slate-400">
              {result.output.length} linha(s) • {result.steps} passos
            </span>
            {result.output.length > 0 && (
              <button
                type="button"
                onClick={() => setExpandedOutput((prev) => !prev)}
                className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] text-slate-200 transition-colors cursor-pointer"
              >
                {expandedOutput ? 'Compactar' : 'Expandir'}
              </button>
            )}
          </div>
        </div>

        <div
          className={`p-3.5 font-mono text-xs space-y-1 overflow-y-auto resize-y ${
            expandedOutput ? 'min-h-[12rem] max-h-none' : 'min-h-[9rem] max-h-60'
          }`}
        >
          {result.output.length === 0 ? (
            <p className="text-slate-500 italic">
              {result.success
                ? 'Programa finalizado sem saída no console.'
                : 'Execução interrompida devido a erros de compilação/runtime.'}
            </p>
          ) : (
            result.output.map((line, index) => (
              <div key={index} className="flex gap-3 leading-5">
                <span className="text-slate-600 select-none w-6 text-right shrink-0">
                  {index + 1}
                </span>
                <span className="text-emerald-300 whitespace-pre-wrap break-words">
                  {line}
                </span>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Seção de Diagnósticos (Erros e Warnings) */}
      <section className="shrink-0 space-y-2 pb-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Diagnósticos (Erros e Warnings)
          </h3>
          <div className="flex items-center gap-2 text-xs font-mono">
            <span className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/30">
              {result.errors.length} erro(s)
            </span>
            <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
              {result.warnings.length} warning(s)
            </span>
          </div>
        </div>

        {result.diagnostics.length === 0 ? (
          <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-300">
            Nenhum erro ou warning encontrado. Código 100% limpo!
          </div>
        ) : (
          <div className="space-y-2">
            {result.diagnostics.map((diag, idx) => {
              const isError = diag.severity === 'error';
              return (
                <div
                  key={`${diag.code}-${diag.line}-${diag.column}-${idx}`}
                  className={`rounded-lg border px-3.5 py-2.5 text-xs ${
                    isError
                      ? 'bg-rose-950/40 border-rose-500/40 text-rose-200'
                      : 'bg-amber-950/35 border-amber-500/40 text-amber-200'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2 mb-1 font-mono">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[11px] font-bold uppercase ${
                        isError
                          ? 'bg-rose-500/25 text-rose-300'
                          : 'bg-amber-500/25 text-amber-300'
                      }`}
                    >
                      {diag.severity}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 text-[11px]">
                      {diag.phase}
                    </span>
                    <span className="font-semibold">{diag.code}</span>
                    <span className="text-slate-400">
                      Linha {diag.line}, Coluna {diag.column}
                    </span>
                  </div>
                  <p className="leading-relaxed">{diag.message}</p>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
