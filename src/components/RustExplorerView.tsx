import { Download, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { RUST_PROJECT_FILES } from '../rust';
import { CodeViewer } from './CodeViewer';

interface RustExplorerViewProps {
  downloadUrl: string;
}

export function RustExplorerView({ downloadUrl }: RustExplorerViewProps) {
  const [selectedPath, setSelectedPath] = useState('crates/dionisio-core/src/lifecycle.rs');
  const [query, setQuery] = useState('');

  const filteredFiles = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return RUST_PROJECT_FILES;
    return RUST_PROJECT_FILES.filter(
      (f) =>
        f.path.toLowerCase().includes(q) ||
        f.summary.toLowerCase().includes(q) ||
        f.content.toLowerCase().includes(q),
    );
  }, [query]);

  const activeFile =
    RUST_PROJECT_FILES.find((f) => f.path === selectedPath) ?? RUST_PROJECT_FILES[0];

  const totalLines = useMemo(
    () => RUST_PROJECT_FILES.reduce((sum, f) => sum + f.content.split('\n').length, 0),
    [],
  );

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-white lg:flex-row">
      <aside className="flex w-full shrink-0 flex-col border-b border-[#E2E8F0] bg-[#F8FAFC] lg:w-[290px] lg:border-b-0 lg:border-r">
        <div className="border-b border-[#E2E8F0] p-4">
          <h2 className="font-display text-[14px] font-semibold text-[#0F172A]">
            Proyecto Cargo en Rust
          </h2>
          <p className="mt-1 text-[12px] text-[#64748B] tabular-nums">
            {RUST_PROJECT_FILES.length} archivos · {totalLines} líneas de código
          </p>

          <div className="relative mt-3">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#94A3B8]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar archivo o símbolo..."
              className="w-full rounded-md border border-[#CBD5E1] bg-white py-1.5 pr-3 pl-8 text-[12.5px] text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#C2410C] focus:outline-none"
            />
          </div>
        </div>

        <nav className="flex-1 overflow-auto py-2" aria-label="Archivos del proyecto Rust">
          {filteredFiles.length === 0 ? (
            <p className="px-4 py-6 text-center text-[12.5px] text-[#64748B]">
              Sin coincidencias para “{query}”.
            </p>
          ) : (
            filteredFiles.map((file) => {
              const active = file.path === activeFile.path;
              return (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => setSelectedPath(file.path)}
                  className={`flex w-full flex-col border-b border-[#F1F5F9] px-4 py-2.5 text-left transition-colors ${
                    active ? 'bg-white text-[#C2410C]' : 'text-[#334155] hover:bg-white/70'
                  }`}
                >
                  <span className="truncate font-mono text-[12.5px] font-medium">
                    {file.path}
                  </span>
                  <span className="mt-0.5 line-clamp-1 text-[11.5px] text-[#64748B]">
                    {file.summary}
                  </span>
                </button>
              );
            })
          )}
        </nav>

        <div className="border-t border-[#E2E8F0] p-4">
          <div className="mb-3 rounded-md border border-[#E2E8F0] bg-white px-3 py-2 font-mono text-[11.5px] text-[#334155]">
            cargo run --release
          </div>
          <a
            href={downloadUrl}
            download="dionisio-rs.zip"
            className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-[#C2410C] px-4 py-2 text-[12.5px] font-medium text-white transition-colors hover:bg-[#9A3412] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C2410C]"
          >
            <Download className="h-3.5 w-3.5" />
            Descargar proyecto (.zip)
          </a>
        </div>
      </aside>

      <main className="min-w-0 flex-1 overflow-hidden">
        <CodeViewer
          filename={activeFile.path}
          summary={activeFile.summary}
          code={activeFile.content}
          language={activeFile.language}
        />
      </main>
    </div>
  );
}
