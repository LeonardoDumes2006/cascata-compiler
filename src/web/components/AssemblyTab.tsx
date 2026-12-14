import { useEffect, useState } from 'react';
import {
  formatInstruction,
  type AssemblyOpcode,
  type AssemblyProgram,
} from '../../core/assembly.js';
import type { CompilationResult } from '../../core/compiler.js';
import { executeAssembly, type VmExecutionResult } from '../../core/vm.js';

interface AssemblyTabProps {
  readonly result: CompilationResult;
  readonly inputQueueText: string;
  readonly useBrowserPrompt: boolean;
}

function parseInputQueue(raw: string): string[] {
  return raw
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

function downloadAsm(content: string, filename: string) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function getOpcodeColor(op: AssemblyOpcode): string {
  switch (op) {
    case 'JMP':
    case 'JZ':
    case 'JNZ':
      return 'text-amber-300';
    case 'HALT':
      return 'text-rose-400';
    case 'IN':
    case 'OUT':
      return 'text-emerald-300';
    case 'ALLOC':
    case 'MOV':
    case 'LOAD':
    case 'STORE':
    case 'MKARR':
    case 'ALOAD':
    case 'ASTORE':
    case 'MLOAD':
    case 'MSTORE':
      return 'text-sky-300';
    default:
      return 'text-violet-300';
  }
}

function runVmWithInputs(
  assembly: AssemblyProgram,
  inputQueueText: string,
  allowPrompt: boolean,
): VmExecutionResult {
  const inputs = parseInputQueue(inputQueueText);
  return executeAssembly(assembly, {
    inputs,
    maxSteps: 200_000,
    ...(allowPrompt
      ? {
          onInput: (varName, expectedType) => {
            const answer = window.prompt(
              `[VM Assembly] Entrada para '${varName}' (tipo ${expectedType}):`,
              '',
            );
            return answer ?? '';
          },
        }
      : {}),
  });
}

function outputsMatch(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) {
    return false;
  }
  return a.every((line, idx) => line === b[idx]);
}

export function AssemblyTab({
  result,
  inputQueueText,
  useBrowserPrompt,
}: AssemblyTabProps) {
  const assembly = result.assembly;
  const [copied, setCopied] = useState(false);
  const [vmRun, setVmRun] = useState<VmExecutionResult | null>(() => {
    if (!assembly || useBrowserPrompt) {
      return null;
    }
    return runVmWithInputs(assembly, inputQueueText, false);
  });

  useEffect(() => {
    if (!assembly) {
      setVmRun(null);
      return;
    }
    if (useBrowserPrompt) {
      // Aguarda clique explícito para não disparar window.prompt automaticamente
      setVmRun(null);
      return;
    }
    setVmRun(runVmWithInputs(assembly, inputQueueText, false));
  }, [assembly, inputQueueText, useBrowserPrompt]);

  if (!assembly) {
    return (
      <div className="h-full flex items-center justify-center rounded-lg border border-slate-800 bg-slate-950/60 p-6 text-center">
        <div className="space-y-1.5 max-w-md">
          <p className="text-sm font-medium text-slate-300">
            Código Assembly não gerado
          </p>
          <p className="text-xs text-slate-500">
            Corrija os erros léxicos, sintáticos ou semânticos para gerar o
            Assembly estilo registradores e executá-lo na Máquina Virtual.
          </p>
        </div>
      </div>
    );
  }

  const handleRunVm = () => {
    setVmRun(runVmWithInputs(assembly, inputQueueText, useBrowserPrompt));
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(assembly.text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback silencioso se clipboard não estiver disponível
    }
  };

  const isParityOk =
    vmRun !== null &&
    vmRun.diagnostics.length === 0 &&
    result.errors.length === 0 &&
    outputsMatch(vmRun.output, result.output);

  return (
    <div className="flex flex-col gap-3 h-full min-h-0 overflow-y-auto pr-1">
      {/* Barra superior com resumo e ações */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold uppercase tracking-wider text-slate-300">
            Assembly (Registradores)
          </span>
          <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 font-mono text-[11px] text-sky-300">
            {assembly.instructions.length} instruções
          </span>
          <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 font-mono text-[11px] text-cyan-300">
            {assembly.registerCount > 0
              ? `R0–R${assembly.registerCount - 1}`
              : '0 regs'}
          </span>
          <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 font-mono text-[11px] text-slate-300">
            codegen: {result.codegenTimeMs.toFixed(3)} ms
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleRunVm}
            className="px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-xs font-medium text-white transition-colors cursor-pointer"
          >
            ▶ Executar na VM
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-200 transition-colors cursor-pointer"
          >
            {copied ? 'Copiado!' : 'Copiar .asm'}
          </button>
          <button
            type="button"
            onClick={() => downloadAsm(assembly.text, 'programa_cascata.asm')}
            className="px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-200 transition-colors cursor-pointer"
          >
            Baixar .asm
          </button>
        </div>
      </div>

      {/* Listagem do Assembly (.data + .text) */}
      <section className="shrink-0 rounded-lg border border-slate-800 bg-slate-950/80 overflow-hidden">
        <div className="flex items-center justify-between px-3.5 py-2 bg-slate-900/80 border-b border-slate-800 text-xs">
          <span className="font-mono text-sky-400 font-semibold">
            CascataVM ISA v1 (.data &amp; .text)
          </span>
          <span className="font-mono text-[11px] text-slate-400">
            {assembly.dataSection.length} slot(s) de memória
          </span>
        </div>

        <div className="max-h-72 overflow-auto p-3 font-mono text-xs leading-5">
          {/* Seção .data */}
          {assembly.dataSection.length > 0 && (
            <div className="mb-3">
              <div className="text-pink-400 font-semibold">.data</div>
              {assembly.dataSection.map((entry) => {
                const dims =
                  entry.dimensions === 0
                    ? ''
                    : entry.sizes
                        .map((s) => (s !== null ? `[${s}]` : '[]'))
                        .join('');
                return (
                  <div
                    key={entry.slot}
                    className="flex gap-3 hover:bg-slate-900/70 px-1 rounded"
                  >
                    <span className="w-10 text-right text-slate-600 select-none shrink-0">
                      L{entry.line}
                    </span>
                    <span className="text-slate-200">
                      <span className="text-cyan-300">{entry.slot}</span>:{' '}
                      <span className="text-amber-300">
                        {entry.isConst ? '.const' : '.var'}
                      </span>{' '}
                      <span className="text-emerald-300">
                        {entry.baseType}
                        {dims}
                      </span>
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {/* Seção .text */}
          <div>
            <div className="text-pink-400 font-semibold">.text</div>
            <div className="text-amber-400 font-semibold">_start:</div>
            {assembly.listing.map((item, idx) => {
              if (item.kind === 'comment') {
                return (
                  <div
                    key={`c-${idx}`}
                    className="flex gap-3 text-slate-500 italic px-1 mt-1"
                  >
                    <span className="w-10 shrink-0 select-none" />
                    <span>; {item.text}</span>
                  </div>
                );
              }

              if (item.kind === 'label') {
                return (
                  <div
                    key={`l-${idx}`}
                    className="flex gap-3 px-1 mt-1 font-semibold text-amber-400"
                  >
                    <span className="w-10 text-right text-slate-600 select-none shrink-0 font-normal">
                      {String(item.instructionIndex).padStart(4, '0')}
                    </span>
                    <span>{item.name}:</span>
                  </div>
                );
              }

              const formatted = formatInstruction(item.instruction);
              const spaceIdx = formatted.indexOf(' ');
              const opPart =
                spaceIdx === -1 ? formatted : formatted.slice(0, spaceIdx);
              const operandsPart =
                spaceIdx === -1 ? '' : formatted.slice(spaceIdx);

              return (
                <div
                  key={`i-${item.instructionIndex}`}
                  className="flex gap-3 hover:bg-slate-900/80 px-1 rounded"
                >
                  <span className="w-10 text-right text-slate-600 select-none shrink-0">
                    {String(item.instructionIndex).padStart(4, '0')}
                  </span>
                  <span className="whitespace-pre">
                    {'  '}
                    <span
                      className={`font-semibold ${getOpcodeColor(item.instruction.op)}`}
                    >
                      {opPart.padEnd(6, ' ')}
                    </span>
                    <span className="text-slate-200">
                      {operandsPart.trimStart()}
                    </span>
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Painel de Execução da Máquina Virtual de Registradores */}
      <section className="shrink-0 rounded-lg border border-slate-800 bg-slate-950/70 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 bg-slate-900/80 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
              Execução na Máquina Virtual (VM)
            </h3>
            {isParityOk && (
              <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[11px] font-mono">
                ✓ Saída idêntica ao Interpretador AST
              </span>
            )}
          </div>
          {vmRun && (
            <span className="text-xs font-mono text-slate-400">
              {vmRun.cycles} ciclos • {vmRun.executionTimeMs.toFixed(3)} ms
            </span>
          )}
        </div>

        {!vmRun ? (
          <div className="p-3.5 text-xs text-slate-400">
            Clique em{' '}
            <strong className="text-emerald-300">▶ Executar na VM</strong> para
            rodar o código Assembly gerado usando a fila de entradas/prompt.
          </div>
        ) : (
          <div className="p-3.5 space-y-3">
            {/* Erros de runtime da VM, se houver */}
            {vmRun.diagnostics.length > 0 && (
              <div className="space-y-1.5">
                {vmRun.diagnostics.map((d, idx) => (
                  <div
                    key={`${d.code}-${idx}`}
                    className="rounded border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-200 font-mono"
                  >
                    [{d.code}] Linha {d.line}: {d.message}
                  </div>
                ))}
              </div>
            )}

            {/* Saída da VM */}
            <div>
              <div className="text-[11px] uppercase tracking-wider text-slate-400 mb-1.5 font-semibold">
                Saída da VM (OUT)
              </div>
              <div className="rounded-md bg-slate-900/90 border border-slate-800 p-2.5 font-mono text-xs space-y-1 max-h-36 overflow-y-auto">
                {vmRun.output.length === 0 ? (
                  <span className="text-slate-500 italic">
                    Nenhuma saída emitida pela VM.
                  </span>
                ) : (
                  vmRun.output.map((line, idx) => (
                    <div key={idx} className="flex gap-2.5">
                      <span className="text-slate-600 select-none w-5 text-right shrink-0">
                        {idx + 1}
                      </span>
                      <span className="text-emerald-300 whitespace-pre-wrap break-words">
                        {line}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Registradores Finais */}
            {vmRun.registers.length > 0 && (
              <div>
                <div className="text-[11px] uppercase tracking-wider text-slate-400 mb-1.5 font-semibold">
                  Estado Final dos Registradores
                </div>
                <div className="flex flex-wrap gap-2">
                  {vmRun.registers.map((r) => (
                    <div
                      key={r.register}
                      className="px-2.5 py-1 rounded-md bg-slate-900 border border-slate-800 font-mono text-xs flex items-center gap-1.5"
                    >
                      <span className="text-cyan-400 font-semibold">
                        {r.register}
                      </span>
                      <span className="text-slate-500">=</span>
                      <span className="text-slate-100">{r.formattedValue}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Memória Final */}
            {vmRun.memory.length > 0 && (
              <div>
                <div className="text-[11px] uppercase tracking-wider text-slate-400 mb-1.5 font-semibold">
                  Estado Final da Memória (.data)
                </div>
                <div className="rounded-md border border-slate-800 bg-slate-900/70 overflow-auto max-h-40">
                  <table className="w-full text-left border-collapse text-xs font-mono">
                    <thead className="bg-slate-900 text-slate-400 border-b border-slate-800">
                      <tr>
                        <th className="py-1.5 px-2.5">Slot</th>
                        <th className="py-1.5 px-2.5">Tipo</th>
                        <th className="py-1.5 px-2.5">Valor Final</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {vmRun.memory.map((entry) => (
                        <tr key={entry.slot} className="hover:bg-slate-900/80">
                          <td className="py-1.5 px-2.5 text-cyan-300 font-semibold">
                            {entry.slot}
                            {entry.isConst && (
                              <span className="ml-1.5 text-[10px] px-1 py-0.5 rounded bg-amber-500/15 text-amber-300">
                                const
                              </span>
                            )}
                          </td>
                          <td className="py-1.5 px-2.5 text-slate-400">
                            {entry.baseType}
                            {entry.dimensions === 1
                              ? '[]'
                              : entry.dimensions === 2
                                ? '[][]'
                                : ''}
                          </td>
                          <td className="py-1.5 px-2.5 text-emerald-300 break-all">
                            {entry.formattedValue}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
