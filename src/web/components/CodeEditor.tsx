import { useMemo, useRef, type KeyboardEvent, type UIEvent } from 'react';
import type { Diagnostic } from '../../core/diagnostics.js';

interface CodeEditorProps {
  readonly code: string;
  readonly onChange: (nextCode: string) => void;
  readonly onRun: () => void;
  readonly diagnostics: readonly Diagnostic[];
}

export function CodeEditor({
  code,
  onChange,
  onRun,
  diagnostics,
}: CodeEditorProps) {
  const gutterRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const lineCount = useMemo(() => {
    const split = code.replace(/\r\n/g, '\n').split('\n');
    return Math.max(1, split.length);
  }, [code]);

  const diagnosticsByLine = useMemo(() => {
    const map = new Map<number, 'error' | 'warning'>();
    for (const d of diagnostics) {
      const current = map.get(d.line);
      if (d.severity === 'error' || current === undefined) {
        map.set(d.line, d.severity);
      }
    }
    return map;
  }, [diagnostics]);

  const handleScroll = (e: UIEvent<HTMLTextAreaElement>) => {
    if (gutterRef.current) {
      gutterRef.current.scrollTop = e.currentTarget.scrollTop;
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      onRun();
      return;
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const next = `${code.slice(0, start)}    ${code.slice(end)}`;
      onChange(next);
      requestAnimationFrame(() => {
        if (textareaRef.current) {
          textareaRef.current.selectionStart = start + 4;
          textareaRef.current.selectionEnd = start + 4;
        }
      });
    }
  };

  return (
    <div className="flex flex-col h-full bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-lg">
      <div className="flex items-center justify-between px-4 py-2.5 bg-slate-900/90 border-b border-slate-800 text-xs text-slate-400">
        <div className="flex items-center gap-2">
          <span className="inline-block w-2.5 h-2.5 rounded-full bg-sky-400" />
          <span className="font-mono font-medium text-slate-200">
            editor.csc
          </span>
          <span className="text-slate-500">• Linguagem Cascata</span>
        </div>
        <span className="text-slate-500 hidden sm:inline">
          Ctrl + Enter para executar • Tab = 4 espaços
        </span>
      </div>

      <div className="relative flex flex-1 min-h-0 overflow-hidden font-mono text-sm leading-6">
        <div
          ref={gutterRef}
          aria-hidden="true"
          className="select-none overflow-hidden bg-slate-950/70 border-r border-slate-800 py-3 px-2.5 text-right text-slate-500 min-w-[3.5rem]"
        >
          {Array.from({ length: lineCount }, (_, idx) => {
            const lineNum = idx + 1;
            const severity = diagnosticsByLine.get(lineNum);
            const rowClass =
              severity === 'error'
                ? 'text-rose-400 font-semibold'
                : severity === 'warning'
                  ? 'text-amber-400 font-semibold'
                  : 'text-slate-500';
            return (
              <div
                key={lineNum}
                className={`h-6 flex items-center justify-end gap-1.5 ${rowClass}`}
              >
                {severity === 'error' && (
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-rose-500"
                    title="Erro nesta linha"
                  />
                )}
                {severity === 'warning' && (
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-amber-400"
                    title="Warning nesta linha"
                  />
                )}
                <span>{lineNum}</span>
              </div>
            );
          })}
        </div>

        <textarea
          ref={textareaRef}
          value={code}
          onChange={(e) => onChange(e.target.value)}
          onScroll={handleScroll}
          onKeyDown={handleKeyDown}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          aria-label="Editor de código Cascata"
          className="flex-1 w-full h-full resize-none bg-slate-950/40 text-slate-100 p-3 outline-none overflow-auto whitespace-pre leading-6 caret-sky-400 selection:bg-sky-500/30"
        />
      </div>

      <div className="flex items-center justify-between px-4 py-1.5 bg-slate-950/80 border-t border-slate-800 text-xs text-slate-500 font-mono">
        <span>{lineCount} linhas</span>
        <span>{code.length} caracteres</span>
      </div>
    </div>
  );
}
