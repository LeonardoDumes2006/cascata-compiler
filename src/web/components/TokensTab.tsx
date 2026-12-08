import { useMemo, useState } from 'react';
import { formatSymbolId } from '../../core/symbolTable.js';
import {
  formatToken,
  TOKEN_TYPES,
  type Token,
  type TokenType,
} from '../../core/tokens.js';

interface TokensTabProps {
  readonly tokens: readonly Token[];
}

const BADGE_STYLE_BY_TYPE: Record<TokenType, string> = {
  KEYWORD: 'bg-violet-500/20 text-violet-300 border-violet-500/35',
  ID: 'bg-sky-500/20 text-sky-300 border-sky-500/35',
  NUM: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/35',
  LITERAL: 'bg-amber-500/20 text-amber-300 border-amber-500/35',
  ASSIGN: 'bg-pink-500/20 text-pink-300 border-pink-500/35',
  OP_ARIT: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/35',
  OP_REL: 'bg-orange-500/20 text-orange-300 border-orange-500/35',
  OP_LOG: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/35',
  PUNCT: 'bg-slate-700/60 text-slate-300 border-slate-600/60',
  EOF: 'bg-slate-800 text-slate-500 border-slate-700',
};

export function TokensTab({ tokens }: TokensTabProps) {
  const [selectedType, setSelectedType] = useState<TokenType | 'ALL'>('ALL');
  const [query, setQuery] = useState('');

  const filteredTokens = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tokens.filter((t) => {
      if (selectedType !== 'ALL' && t.type !== selectedType) {
        return false;
      }
      if (q.length > 0) {
        return (
          t.lexeme.toLowerCase().includes(q) ||
          t.type.toLowerCase().includes(q) ||
          String(t.line).includes(q)
        );
      }
      return true;
    });
  }, [tokens, selectedType, query]);

  return (
    <div className="flex flex-col gap-3 h-full min-h-0">
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filtrar por lexema, categoria ou linha..."
          className="flex-1 min-w-[12rem] rounded-md bg-slate-900 border border-slate-700/80 px-3 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
        />
        <select
          value={selectedType}
          onChange={(e) => setSelectedType(e.target.value as TokenType | 'ALL')}
          className="rounded-md bg-slate-900 border border-slate-700/80 px-2.5 py-1.5 text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
        >
          <option value="ALL">Todas categorias ({tokens.length})</option>
          {TOKEN_TYPES.map((type) => (
            <option key={type} value={type}>
              {type}
            </option>
          ))}
        </select>
      </div>

      <div className="flex-1 min-h-0 overflow-auto rounded-lg border border-slate-800 bg-slate-950/60">
        <table className="w-full text-left border-collapse text-xs font-mono">
          <thead className="sticky top-0 bg-slate-900 text-slate-400 border-b border-slate-800">
            <tr>
              <th className="py-2 px-3 w-12">#</th>
              <th className="py-2 px-3">Categoria</th>
              <th className="py-2 px-3">Lexema</th>
              <th className="py-2 px-3">Linha:Col</th>
              <th className="py-2 px-3">Formato Acadêmico</th>
              <th className="py-2 px-3">Símbolo</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {filteredTokens.map((token, idx) => (
              <tr
                key={`${token.type}-${token.line}-${token.column}-${idx}`}
                className="hover:bg-slate-900/70 transition-colors"
              >
                <td className="py-1.5 px-3 text-slate-500">{idx + 1}</td>
                <td className="py-1.5 px-3">
                  <span
                    className={`inline-block px-2 py-0.5 rounded border text-[11px] font-semibold ${BADGE_STYLE_BY_TYPE[token.type]}`}
                  >
                    {token.type}
                  </span>
                </td>
                <td className="py-1.5 px-3 text-slate-100">
                  {token.lexeme || '∅'}
                </td>
                <td className="py-1.5 px-3 text-slate-400">
                  {token.line}:{token.column}
                </td>
                <td className="py-1.5 px-3 text-slate-300">
                  {formatToken(token)}
                </td>
                <td className="py-1.5 px-3 text-sky-400">
                  {token.symbolId !== undefined
                    ? formatSymbolId(token.symbolId)
                    : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
