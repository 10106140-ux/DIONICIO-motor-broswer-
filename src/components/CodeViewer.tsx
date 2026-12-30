import { Check, Copy } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';

const RUST_KEYWORDS = new Set([
  'fn', 'pub', 'struct', 'enum', 'impl', 'let', 'mut', 'const', 'use', 'mod',
  'match', 'if', 'else', 'for', 'in', 'while', 'loop', 'return', 'break',
  'continue', 'ref', 'where', 'as', 'self', 'Self', 'true', 'false', 'trait',
  'type', 'crate', 'super', 'move', 'unsafe', 'extern',
]);

const RUST_TYPES = new Set([
  'String', 'Vec', 'Option', 'Result', 'HashMap', 'HashSet', 'Rc', 'Box',
  'Some', 'None', 'Ok', 'Err', 'usize', 'isize', 'i32', 'u32', 'u8', 'f32',
  'bool', 'char', 'str', 'Node', 'NodeType', 'ElementData', 'AttrMap',
  'Stylesheet', 'Rule', 'Selector', 'SimpleSelector', 'Declaration', 'Value',
  'Unit', 'Color', 'StyledNode', 'Display', 'PropertyMap', 'Rect', 'EdgeSizes',
  'Dimensions', 'LayoutBox', 'TextRun', 'DisplayCommand', 'Window', 'WindowId',
  'WindowEvent', 'ActiveEventLoop', 'EventLoop', 'NonZeroU32', 'BrowserApp',
]);

function highlightRustLine(line: string, lineKey: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let i = 0;
  let part = 0;

  while (i < line.length) {
    // Comentario de línea
    if (line[i] === '/' && line[i + 1] === '/') {
      nodes.push(
        <span key={`${lineKey}-${part++}`} className="text-[#64748B] italic">
          {line.slice(i)}
        </span>,
      );
      break;
    }

    // Cadena de texto
    if (line[i] === '"') {
      let j = i + 1;
      while (j < line.length) {
        if (line[j] === '\\' && j + 1 < line.length) {
          j += 2;
          continue;
        }
        if (line[j] === '"') {
          j++;
          break;
        }
        j++;
      }
      nodes.push(
        <span key={`${lineKey}-${part++}`} className="text-[#0F766E]">
          {line.slice(i, j)}
        </span>,
      );
      i = j;
      continue;
    }

    // Atributos #[...]
    if (line[i] === '#' && (line[i + 1] === '[' || line[i + 1] === '!')) {
      const end = line.indexOf(']', i);
      const j = end === -1 ? line.length : end + 1;
      nodes.push(
        <span key={`${lineKey}-${part++}`} className="text-[#6D28D9]">
          {line.slice(i, j)}
        </span>,
      );
      i = j;
      continue;
    }

    // Números y hex
    if (/\d/.test(line[i]) && (i === 0 || !/[a-zA-Z_]/.test(line[i - 1]))) {
      let j = i;
      if (line[i] === '0' && (line[i + 1] === 'x' || line[i + 1] === 'X')) {
        j += 2;
        while (j < line.length && /[0-9a-fA-F_]/.test(line[j])) j++;
      } else {
        while (j < line.length && /[\d._]/.test(line[j])) j++;
      }
      nodes.push(
        <span key={`${lineKey}-${part++}`} className="text-[#B45309]">
          {line.slice(i, j)}
        </span>,
      );
      i = j;
      continue;
    }

    // Identificadores / palabras clave / macros
    if (/[a-zA-Z_]/.test(line[i])) {
      let j = i;
      while (j < line.length && /[a-zA-Z0-9_]/.test(line[j])) j++;
      const word = line.slice(i, j);
      if (line[j] === '!' && /[a-z_]/.test(word[0])) {
        nodes.push(
          <span key={`${lineKey}-${part++}`} className="text-[#9A3412] font-medium">
            {word}!
          </span>,
        );
        i = j + 1;
        continue;
      }
      if (RUST_KEYWORDS.has(word)) {
        nodes.push(
          <span key={`${lineKey}-${part++}`} className="text-[#C2410C] font-medium">
            {word}
          </span>,
        );
      } else if (RUST_TYPES.has(word)) {
        nodes.push(
          <span key={`${lineKey}-${part++}`} className="text-[#1D4ED8]">
            {word}
          </span>,
        );
      } else {
        nodes.push(
          <span key={`${lineKey}-${part++}`} className="text-[#0F172A]">
            {word}
          </span>,
        );
      }
      i = j;
      continue;
    }

    // Texto restante
    let j = i + 1;
    while (
      j < line.length &&
      !/[a-zA-Z_0-9"#/]/.test(line[j])
    ) {
      j++;
    }
    nodes.push(
      <span key={`${lineKey}-${part++}`} className="text-[#334155]">
        {line.slice(i, j)}
      </span>,
    );
    i = j;
  }

  return nodes;
}

interface CodeViewerProps {
  filename: string;
  summary?: string;
  code: string;
  language: 'rust' | 'toml' | 'markdown' | 'html' | 'bash';
}

export function CodeViewer({ filename, summary, code, language }: CodeViewerProps) {
  const [copied, setCopied] = useState(false);
  const lines = useMemo(() => code.split('\n'), [code]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Sin acceso al portapapeles
    }
  };

  return (
    <div className="flex h-full flex-col bg-white">
      <div className="flex items-center justify-between gap-4 border-b border-[#E2E8F0] px-5 py-3">
        <div className="min-w-0">
          <div className="truncate font-mono text-[13px] font-medium text-[#0F172A]">
            {filename}
          </div>
          {summary && (
            <p className="mt-0.5 truncate text-[12px] text-[#64748B]">
              {summary} · <span className="tabular-nums">{lines.length}</span> líneas
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-white px-3 py-1.5 text-[12px] font-medium text-[#334155] transition-colors hover:bg-[#F8FAFC] hover:text-[#0F172A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C2410C] whitespace-nowrap"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-[#16A34A]" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? 'Copiado' : 'Copiar archivo'}
        </button>
      </div>

      <div className="flex-1 overflow-auto bg-[#FAFBFC] p-4 font-mono text-[12.5px] leading-[1.6]">
        <table className="w-full border-collapse">
          <tbody>
            {lines.map((line, idx) => (
              <tr key={idx} className="hover:bg-[#F1F5F9]/70">
                <td className="w-11 select-none pr-4 text-right align-top text-[#94A3B8] tabular-nums">
                  {idx + 1}
                </td>
                <td className="whitespace-pre text-[#0F172A]">
                  {language === 'rust'
                    ? highlightRustLine(line, String(idx))
                    : line || ' '}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
