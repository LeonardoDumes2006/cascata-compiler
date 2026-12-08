import { useState } from 'react';
import type { ProgramNode } from '../../core/ast.js';

interface AstTreeTabProps {
  readonly ast: ProgramNode | null;
  readonly nodeCount: number;
  readonly depth: number;
}

interface TreeNodeProps {
  readonly label?: string;
  readonly value: unknown;
  readonly defaultExpanded?: boolean;
  readonly expansionEpoch: number;
  readonly forceExpanded: boolean | null;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function TreeNode({
  label,
  value,
  defaultExpanded = true,
  expansionEpoch,
  forceExpanded,
}: TreeNodeProps) {
  const [localExpanded, setLocalExpanded] = useState(defaultExpanded);
  const [lastEpoch, setLastEpoch] = useState(expansionEpoch);

  let expanded = localExpanded;
  if (lastEpoch !== expansionEpoch) {
    setLastEpoch(expansionEpoch);
    if (forceExpanded !== null) {
      setLocalExpanded(forceExpanded);
      expanded = forceExpanded;
    }
  }

  if (Array.isArray(value)) {
    if (value.length === 0) {
      return (
        <div className="pl-3 py-0.5 text-xs font-mono text-slate-400">
          {label ? <span className="text-slate-400">{label}: </span> : null}
          <span className="text-slate-500">[]</span>
        </div>
      );
    }

    return (
      <div className="pl-3 border-l border-slate-800/80">
        <button
          type="button"
          onClick={() => setLocalExpanded((prev) => !prev)}
          className="flex items-center gap-1.5 py-0.5 text-xs font-mono text-slate-300 hover:text-sky-300"
        >
          <span className="text-slate-500 w-3">{expanded ? '▾' : '▸'}</span>
          {label ? <span className="text-slate-300">{label}</span> : null}
          <span className="text-slate-500">[{value.length}]</span>
        </button>
        {expanded && (
          <div className="ml-2">
            {value.map((item, idx) => (
              <TreeNode
                key={idx}
                label={`[${idx}]`}
                value={item}
                defaultExpanded={defaultExpanded}
                expansionEpoch={expansionEpoch}
                forceExpanded={forceExpanded}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  if (isPlainRecord(value)) {
    const kind = typeof value['kind'] === 'string' ? value['kind'] : null;
    const line = typeof value['line'] === 'number' ? value['line'] : null;
    const entries = Object.entries(value).filter(
      ([k]) =>
        k !== 'kind' &&
        k !== 'line' &&
        k !== 'column' &&
        k !== 'endLine' &&
        k !== 'nameLine' &&
        k !== 'nameColumn',
    );

    const inlineSummaryParts: string[] = [];
    for (const key of ['name', 'operator', 'targetType', 'baseType', 'raw']) {
      const v = value[key];
      if (typeof v === 'string' || typeof v === 'number') {
        inlineSummaryParts.push(`${key}=${String(v)}`);
      }
    }

    return (
      <div className="pl-3 border-l border-slate-800/80">
        <button
          type="button"
          onClick={() => setLocalExpanded((prev) => !prev)}
          className="flex flex-wrap items-center gap-1.5 py-0.5 text-xs font-mono text-left hover:text-sky-300"
        >
          <span className="text-slate-500 w-3">{expanded ? '▾' : '▸'}</span>
          {label ? <span className="text-slate-400">{label}:</span> : null}
          {kind ? (
            <span className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-sky-300 font-semibold text-[11px]">
              {kind}
            </span>
          ) : (
            <span className="text-slate-300">{'{...}'}</span>
          )}
          {inlineSummaryParts.length > 0 && (
            <span className="text-emerald-300 text-[11px]">
              ({inlineSummaryParts.join(', ')})
            </span>
          )}
          {line !== null && (
            <span className="text-slate-500 text-[11px]">L{line}</span>
          )}
        </button>
        {expanded && (
          <div className="ml-2">
            {entries.map(([k, v]) => (
              <TreeNode
                key={k}
                label={k}
                value={v}
                defaultExpanded={defaultExpanded}
                expansionEpoch={expansionEpoch}
                forceExpanded={forceExpanded}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  let formattedVal = String(value);
  let valColor = 'text-slate-300';
  if (typeof value === 'string') {
    formattedVal = JSON.stringify(value);
    valColor = 'text-amber-300';
  } else if (typeof value === 'number') {
    valColor = 'text-emerald-300';
  } else if (typeof value === 'boolean') {
    valColor = 'text-violet-300';
  } else if (value === null) {
    valColor = 'text-slate-500 italic';
  }

  return (
    <div className="pl-6 py-0.5 text-xs font-mono">
      {label ? <span className="text-slate-400">{label}: </span> : null}
      <span className={valColor}>{formattedVal}</span>
    </div>
  );
}

export function AstTreeTab({ ast, nodeCount, depth }: AstTreeTabProps) {
  const [viewMode, setViewMode] = useState<'tree' | 'json'>('tree');
  const [expansionEpoch, setExpansionEpoch] = useState(0);
  const [forceExpanded, setForceExpanded] = useState<boolean | null>(null);

  if (!ast) {
    return (
      <div className="p-6 text-center text-xs text-slate-500">
        AST indisponível.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 h-full min-h-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-mono text-slate-400">
          <span className="px-2 py-1 rounded bg-slate-900 border border-slate-800">
            Nós: <strong className="text-sky-400">{nodeCount}</strong>
          </span>
          <span className="px-2 py-1 rounded bg-slate-900 border border-slate-800">
            Profundidade: <strong className="text-violet-400">{depth}</strong>
          </span>
        </div>

        <div className="flex items-center gap-1.5 text-xs">
          {viewMode === 'tree' && (
            <>
              <button
                type="button"
                onClick={() => {
                  setForceExpanded(true);
                  setExpansionEpoch((n) => n + 1);
                }}
                className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
              >
                Expandir Tudo
              </button>
              <button
                type="button"
                onClick={() => {
                  setForceExpanded(false);
                  setExpansionEpoch((n) => n + 1);
                }}
                className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
              >
                Recolher Tudo
              </button>
            </>
          )}
          <div className="flex rounded-md overflow-hidden border border-slate-700">
            <button
              type="button"
              onClick={() => setViewMode('tree')}
              className={`px-2.5 py-1 transition-colors ${
                viewMode === 'tree'
                  ? 'bg-sky-600 text-white'
                  : 'bg-slate-900 text-slate-400 hover:text-slate-200'
              }`}
            >
              Árvore
            </button>
            <button
              type="button"
              onClick={() => setViewMode('json')}
              className={`px-2.5 py-1 transition-colors ${
                viewMode === 'json'
                  ? 'bg-sky-600 text-white'
                  : 'bg-slate-900 text-slate-400 hover:text-slate-200'
              }`}
            >
              JSON
            </button>
          </div>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-auto rounded-lg border border-slate-800 bg-slate-950/60 p-3">
        {viewMode === 'tree' ? (
          <TreeNode
            value={ast}
            defaultExpanded={true}
            expansionEpoch={expansionEpoch}
            forceExpanded={forceExpanded}
          />
        ) : (
          <pre className="text-xs font-mono text-slate-200 whitespace-pre">
            {JSON.stringify(ast, null, 2)}
          </pre>
        )}
      </div>
    </div>
  );
}
