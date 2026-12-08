import { formatSymbolId, type SymbolEntry } from '../../core/symbolTable.js';

interface SymbolTableTabProps {
  readonly symbolTable: readonly SymbolEntry[];
  readonly utilizationPercent: number;
}

export function SymbolTableTab({
  symbolTable,
  utilizationPercent,
}: SymbolTableTabProps) {
  const usedCount = symbolTable.filter((s) => s.linhasUso.length > 0).length;

  return (
    <div className="flex flex-col gap-3 h-full min-h-0">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-slate-950/60 border border-slate-800 text-xs">
        <span className="text-slate-300">
          Utilização da Tabela de Símbolos:{' '}
          <strong className="text-sky-400 font-mono">
            {usedCount}/{symbolTable.length} ({utilizationPercent.toFixed(2)}%)
          </strong>
        </span>
        <div className="w-40 h-2 bg-slate-800 rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-sky-500 to-emerald-400 transition-all"
            style={{ width: `${Math.min(100, Math.max(0, utilizationPercent))}%` }}
          />
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-auto rounded-lg border border-slate-800 bg-slate-950/60">
        {symbolTable.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            Nenhum símbolo registrado (corrija erros léxicos/sintáticos ou
            declare variáveis).
          </div>
        ) : (
          <table className="w-full text-left border-collapse text-xs font-mono">
            <thead className="sticky top-0 bg-slate-900 text-slate-400 border-b border-slate-800">
              <tr>
                <th className="py-2 px-3">ID</th>
                <th className="py-2 px-3">Identificador</th>
                <th className="py-2 px-3">Escopo</th>
                <th className="py-2 px-3">Tipo</th>
                <th className="py-2 px-3">Categoria</th>
                <th className="py-2 px-3">Declaração</th>
                <th className="py-2 px-3">Linhas de Uso</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {symbolTable.map((entry) => {
                const isUnused = entry.linhasUso.length === 0;
                return (
                  <tr
                    key={entry.id}
                    className={`hover:bg-slate-900/70 transition-colors ${
                      isUnused ? 'bg-amber-950/15' : ''
                    }`}
                  >
                    <td className="py-2 px-3 text-sky-400 font-semibold">
                      {formatSymbolId(entry.id)}
                    </td>
                    <td className="py-2 px-3 text-slate-100 font-semibold">
                      {entry.identificador}
                    </td>
                    <td className="py-2 px-3 text-slate-300">{entry.escopo}</td>
                    <td className="py-2 px-3 text-violet-300">{entry.tipo}</td>
                    <td className="py-2 px-3 font-sans">
                      <span className="inline-block px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-200 text-[11px]">
                        {entry.categoria}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-slate-400">
                      Linha {entry.linhaDeclaracao}
                    </td>
                    <td className="py-2 px-3">
                      {isUnused ? (
                        <span className="inline-block px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-300 font-sans text-[11px]">
                          Não utilizada (Dead Code)
                        </span>
                      ) : (
                        <span className="text-emerald-300">
                          {entry.linhasUso.join(', ')}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
