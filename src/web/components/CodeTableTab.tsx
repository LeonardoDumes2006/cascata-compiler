import type { CodeTableEntry } from '../../core/ast.js';

interface CodeTableTabProps {
  readonly codeTable: readonly CodeTableEntry[];
}

export function CodeTableTab({ codeTable }: CodeTableTabProps) {
  return (
    <div className="flex flex-col gap-3 h-full min-h-0">
      <p className="text-xs text-slate-400">
        Mapeamento automático das estruturas de controle e intervalos de linhas
        gerados pelo Analisador Sintático.
      </p>

      <div className="flex-1 min-h-0 overflow-auto rounded-lg border border-slate-800 bg-slate-950/60">
        <table className="w-full text-left border-collapse text-xs font-mono">
          <thead className="sticky top-0 bg-slate-900 text-slate-400 border-b border-slate-800">
            <tr>
              <th className="py-2 px-3">Código</th>
              <th className="py-2 px-3">Estrutura</th>
              <th className="py-2 px-3">Início Bloco 1</th>
              <th className="py-2 px-3">Fim Bloco 1</th>
              <th className="py-2 px-3">Início Bloco 2</th>
              <th className="py-2 px-3">Fim Bloco 2</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {codeTable.map((entry, idx) => (
              <tr
                key={`${entry.codigo}-${idx}`}
                className="hover:bg-slate-900/70 transition-colors"
              >
                <td className="py-2 px-3 text-sky-400 font-semibold">
                  {entry.codigo}
                </td>
                <td className="py-2 px-3">
                  <span className="inline-block px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-200 text-[11px]">
                    {entry.tipo}
                  </span>
                </td>
                <td className="py-2 px-3 text-emerald-300">
                  Linha {entry.inicioBloco1}
                </td>
                <td className="py-2 px-3 text-emerald-300">
                  Linha {entry.fimBloco1}
                </td>
                <td className="py-2 px-3 text-amber-300">
                  {entry.inicioBloco2 !== null
                    ? `Linha ${entry.inicioBloco2}`
                    : '—'}
                </td>
                <td className="py-2 px-3 text-amber-300">
                  {entry.fimBloco2 !== null ? `Linha ${entry.fimBloco2}` : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
