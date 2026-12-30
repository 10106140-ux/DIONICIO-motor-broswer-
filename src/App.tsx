/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Check, Copy, Download, ExternalLink, Github, Terminal } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ComparisonDemo } from './components/ComparisonDemo';
import { DionisioModulesPanel } from './components/DionisioModulesPanel';
import { RustExplorerView } from './components/RustExplorerView';
import { RUST_PROJECT_FILES } from './rust';

const DOWNLOAD_ZIP_URL = '/api/download/dionisio-rs.zip';

type ViewMode = 'landing' | 'code';

const CRATE_MAP = [
  {
    crate: 'dionisio-core',
    files: 'lib.rs, config.rs, lifecycle.rs',
    detail: 'Flags persistidas en flags.toml, arranque tipo capacitor en dos fases y cierre total a 0 procesos.',
  },
  {
    crate: 'dionisio-memory',
    files: 'lib.rs, snapshot.rs, freezer.rs',
    detail: 'Serialización binaria compacta de session.snap y Tab Freezer con estados Active, Warm y Frozen.',
  },
  {
    crate: 'dionisio-net',
    files: 'lib.rs, transport.rs, shield.rs',
    detail: 'Cliente HTTP/3 (QUIC) + TLS 1.3 con degradación a HTTPS/2, caché acotada y escudo malware + adblock opcional.',
  },
  {
    crate: 'dionisio-dom',
    files: 'lib.rs, parser.rs, tree.rs',
    detail: 'Parser HTML/CSS tolerante a fallos sobre arena Vec-slab, entidades, :root/var() y cascada con especificidad.',
  },
  {
    crate: 'dionisio-layout',
    files: 'lib.rs, engine.rs',
    detail: 'Motor incremental para Flexbox, CSS Grid (minmax, span N) y Subgrid (columns/rows) recalculando solo subárboles sucios.',
  },
  {
    crate: 'dionisio-render',
    files: 'lib.rs, gpu.rs, soft.rs',
    detail: 'Backend WebGPU con liberación de texturas inactivas, frame pacing y fallback por software.',
  },
  {
    crate: 'dionisio-js',
    files: 'lib.rs, runtime.rs, ext_shim.rs',
    detail: 'Contexto JS aislado solo en la pestaña activa y shim restringido para extensiones (tabs, storage, scripting).',
  },
  {
    crate: 'dionisio-rose',
    files: 'lib.rs, ntp.rs',
    detail: 'Rose Entertain: Nueva Pestaña propia y buscador partner con patrocinios declarados sin scripts en terceros.',
  },
  {
    crate: 'dionisio-devtools',
    files: 'lib.rs, inspector.rs, bote_tools.rs',
    detail: 'Inspector y Bote Tools cargados bajo demanda con OnceLock; presets y reset_factory().',
  },
  {
    crate: 'dionisio-ui',
    files: 'main.rs, updater.rs',
    detail: 'Arranque mínimo, botón toggle_gaming_mode() y verificación SHA-256 en tiempo constante de latest.json.',
  },
];

const GITHUB_STORAGE_KEY = 'dionisio_github_repo_url';

export default function App() {
  const [view, setView] = useState<ViewMode>('landing');
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);
  const [githubUrl, setGithubUrl] = useState<string>(() => {
    try {
      return localStorage.getItem(GITHUB_STORAGE_KEY) || 'https://github.com/tu-usuario/dionisio-rs';
    } catch {
      return 'https://github.com/tu-usuario/dionisio-rs';
    }
  });

  const stats = useMemo(() => {
    const rustFiles = RUST_PROJECT_FILES.filter((f) => f.language === 'rust');
    const totalLines = RUST_PROJECT_FILES.reduce((sum, f) => sum + f.content.split('\n').length, 0);
    const rustLines = rustFiles.reduce((sum, f) => sum + f.content.split('\n').length, 0);
    return {
      fileCount: RUST_PROJECT_FILES.length,
      crateCount: CRATE_MAP.length,
      totalLines,
      rustLines,
    };
  }, []);

  const handleSaveGithubUrl = (value: string) => {
    setGithubUrl(value);
    try {
      localStorage.setItem(GITHUB_STORAGE_KEY, value);
    } catch {
      // Sin almacenamiento disponible
    }
  };

  const gitPushCommand = `git init
git add .
git commit -m "dionisio-rs: workspace inicial de 10 crates"
git branch -M main
git remote add origin ${githubUrl.trim() || 'https://github.com/tu-usuario/dionisio-rs'}.git
git push -u origin main`;

  const cargoRunCommand = `unzip dionisio-rs.zip
cd dionisio-rs
cargo test --workspace
cargo build --release -p dionisio-ui`;

  const copyCommand = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCmd(id);
      setTimeout(() => setCopiedCmd(null), 1800);
    } catch {
      // Sin acceso al portapapeles
    }
  };

  const scrollToSection = (id: string) => {
    if (view !== 'landing') {
      setView('landing');
      setTimeout(() => {
        document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    } else {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F7F9] text-[#0F172A] flex flex-col">
      {/* Top Bar Contract: 3 zonas con gap-8 */}
      <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-8 border-b border-[#E2E8F0] bg-white/95 backdrop-blur px-6">
        <a
          href="#inicio"
          onClick={(e) => {
            e.preventDefault();
            setView('landing');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className="font-display text-[17px] font-bold tracking-tight text-[#0F172A] whitespace-nowrap shrink-0"
        >
          Dionisio
        </a>

        <nav className="hidden md:flex items-center gap-6" aria-label="Navegación principal">
          <button
            type="button"
            onClick={() => scrollToSection('piezas')}
            className="text-[13.5px] font-medium text-[#475569] hover:text-[#0F172A] whitespace-nowrap shrink-0 transition-colors"
          >
            Piezas propias
          </button>
          <button
            type="button"
            onClick={() => scrollToSection('demo')}
            className="text-[13.5px] font-medium text-[#475569] hover:text-[#0F172A] whitespace-nowrap shrink-0 transition-colors"
          >
            Demo vs Google
          </button>
          <button
            type="button"
            onClick={() => scrollToSection('arquitectura')}
            className="text-[13.5px] font-medium text-[#475569] hover:text-[#0F172A] whitespace-nowrap shrink-0 transition-colors"
          >
            Crates
          </button>
          <button
            type="button"
            onClick={() => setView('code')}
            className={`text-[13.5px] font-medium whitespace-nowrap shrink-0 transition-colors ${
              view === 'code' ? 'text-[#C2410C]' : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            Código Rust
          </button>
        </nav>

        <a
          href={DOWNLOAD_ZIP_URL}
          download="dionisio-rs.zip"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-[#C2410C] px-4 py-2 text-[12.5px] font-medium text-white transition-colors hover:bg-[#9A3412] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C2410C] whitespace-nowrap"
        >
          <Download className="h-3.5 w-3.5" />
          Descargar Rust
        </a>
      </header>

      {view === 'code' ? (
        <div className="flex flex-1 flex-col h-[calc(100vh-56px)] overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-[#F8FAFC] px-6 py-2.5 text-[13px]">
            <button
              type="button"
              onClick={() => setView('landing')}
              className="font-medium text-[#C2410C] hover:underline whitespace-nowrap shrink-0"
            >
              ← Volver a Dionisio
            </button>
            <span className="font-mono text-[12px] text-[#64748B] tabular-nums">
              dionisio-rs · {stats.crateCount} crates · {stats.fileCount} archivos · {stats.rustLines} líneas Rust
            </span>
          </div>
          <RustExplorerView downloadUrl={DOWNLOAD_ZIP_URL} />
        </div>
      ) : (
        <main id="inicio" className="flex-1">
          {/* Hero */}
          <section className="border-b border-[#E2E8F0] bg-white">
            <div className="mx-auto max-w-[1160px] px-6 py-16 sm:py-20">
              <div className="max-w-3xl">
                <p className="text-[13px] font-medium text-[#C2410C]">
                  Workspace Rust dionisio-rs · 10 crates compilables
                </p>
                <h1
                  className="mt-3 font-display text-[clamp(2.25rem,4.4vw,3.5rem)] font-bold leading-[1.08] tracking-tight text-[#0F172A]"
                  style={{ textWrap: 'balance' }}
                >
                  Motor de navegador Dionisio en Rust puro
                </h1>
                <p className="mt-5 max-w-2xl text-[16px] leading-[1.65] text-[#475569]">
                  Implementación exacta del workspace <code className="font-mono text-[14.5px] text-[#0F172A]">dionisio-rs</code>:
                  arranque tipo capacitor, cierre total a 0 procesos, congelador de pestañas con{' '}
                  <code className="font-mono text-[14.5px] text-[#0F172A]">session.snap</code>, botón Gaming,
                  Bote Tools con <code className="font-mono text-[14.5px] text-[#0F172A]">OnceLock</code>,
                  Rose Entertain y verificador SHA-256 en el actualizador.
                </p>

                <div className="mt-8 flex flex-wrap items-center gap-3">
                  <a
                    href={DOWNLOAD_ZIP_URL}
                    download="dionisio-rs.zip"
                    className="inline-flex items-center gap-2 rounded-md bg-[#C2410C] px-5 py-2.5 text-[13.5px] font-medium text-white transition-colors hover:bg-[#9A3412] whitespace-nowrap shrink-0"
                  >
                    <Download className="h-4 w-4" />
                    Descargar dionisio-rs.zip
                  </a>
                  <button
                    type="button"
                    onClick={() => setView('code')}
                    className="inline-flex items-center gap-2 rounded-md border border-[#CBD5E1] bg-white px-5 py-2.5 text-[13.5px] font-medium text-[#0F172A] transition-colors hover:bg-[#F8FAFC] whitespace-nowrap shrink-0"
                  >
                    Explorar 10 crates
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollToSection('descargas')}
                    className="inline-flex items-center gap-1.5 px-3 py-2.5 text-[13.5px] font-medium text-[#475569] hover:text-[#0F172A] whitespace-nowrap shrink-0"
                  >
                    <Github className="h-4 w-4" />
                    GitHub
                  </button>
                </div>
              </div>

              <div className="mt-14 grid grid-cols-2 gap-6 border-t border-[#E2E8F0] pt-8 sm:grid-cols-4">
                <div>
                  <div className="font-mono text-[26px] font-semibold text-[#0F172A] tabular-nums">
                    {stats.crateCount}
                  </div>
                  <div className="mt-1 text-[13px] text-[#64748B]">Crates del workspace</div>
                </div>
                <div>
                  <div className="font-mono text-[26px] font-semibold text-[#0F172A] tabular-nums">
                    {stats.fileCount}
                  </div>
                  <div className="mt-1 text-[13px] text-[#64748B]">Archivos reales generados</div>
                </div>
                <div>
                  <div className="font-mono text-[26px] font-semibold text-[#0F172A] tabular-nums">
                    {stats.rustLines.toLocaleString('es-ES')}
                  </div>
                  <div className="mt-1 text-[13px] text-[#64748B]">Líneas de código Rust</div>
                </div>
                <div>
                  <div className="font-mono text-[26px] font-semibold text-[#0F172A] tabular-nums">
                    opt-level=&quot;z&quot;
                  </div>
                  <div className="mt-1 text-[13px] text-[#64748B]">Perfil release con LTO y strip</div>
                </div>
              </div>
            </div>
          </section>

          {/* Piezas propias interactivas */}
          <section id="piezas" className="mx-auto max-w-[1160px] px-6 py-16">
            <DionisioModulesPanel />
          </section>

          {/* Demo interactivo vs Google */}
          <section id="demo" className="border-t border-b border-[#E2E8F0] bg-white">
            <div className="mx-auto max-w-[1220px] px-6 py-16">
              <div className="mb-8 max-w-2xl">
                <h2 className="font-display text-[28px] font-bold tracking-tight text-[#0F172A]">
                  Demo en vivo: Dionisio frente a Chromium con páginas reales
                </h2>
                <p className="mt-2 text-[15px] leading-[1.6] text-[#475569]">
                  Escribe cualquier URL real (como <code className="font-mono text-[13px] text-[#0F172A]">example.com</code> o Wikipedia) o realiza una búsqueda en vivo para comparar el HTML/CSS real en <code className="font-mono text-[13px] text-[#9A3412]">&lt;canvas&gt;</code> frente a tu navegador.
                </p>
              </div>
              <ComparisonDemo />
            </div>
          </section>

          {/* Mapa completo de los 10 crates */}
          <section id="arquitectura" className="mx-auto max-w-[1160px] px-6 py-16">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="max-w-2xl">
                <h2 className="font-display text-[28px] font-bold tracking-tight text-[#0F172A]">
                  Mapa completo de crates (dionisio-rs)
                </h2>
                <p className="mt-2 text-[15px] leading-[1.6] text-[#475569]">
                  Cada crate respeta exactamente los nombres de archivo, firmas de funciones y responsabilidades de tu especificación.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setView('code')}
                className="text-[13.5px] font-medium text-[#C2410C] hover:underline whitespace-nowrap shrink-0"
              >
                Ver todos los archivos →
              </button>
            </div>

            <div className="mt-8 divide-y divide-[#E2E8F0] border-t border-b border-[#E2E8F0] bg-white">
              {CRATE_MAP.map((item) => (
                <div
                  key={item.crate}
                  className="grid grid-cols-1 gap-1.5 px-5 py-3.5 sm:grid-cols-[190px_230px_1fr] sm:items-baseline sm:gap-4"
                >
                  <span className="font-mono text-[13px] font-medium text-[#C2410C]">
                    {item.crate}
                  </span>
                  <span className="font-mono text-[12px] text-[#475569]">{item.files}</span>
                  <p className="text-[13.5px] leading-[1.55] text-[#334155]">{item.detail}</p>
                </div>
              ))}
            </div>
          </section>

          {/* Descargas y GitHub */}
          <section id="descargas" className="border-t border-[#E2E8F0] bg-white">
            <div className="mx-auto max-w-[1160px] px-6 py-16">
              <div className="grid grid-cols-1 gap-10 lg:grid-cols-2">
                <div>
                  <h2 className="font-display text-[26px] font-bold tracking-tight text-[#0F172A]">
                    Descargar workspace
                  </h2>
                  <p className="mt-2 text-[14.5px] leading-[1.6] text-[#475569]">
                    Descarga los 10 crates de <code className="font-mono text-[13px]">dionisio-rs</code> con{' '}
                    <code className="font-mono text-[13px]">Cargo.toml</code> configurado para release optimizado.
                  </p>

                  <div className="mt-5 flex flex-wrap items-center gap-3">
                    <a
                      href={DOWNLOAD_ZIP_URL}
                      download="dionisio-rs.zip"
                      className="inline-flex items-center gap-2 rounded-md bg-[#C2410C] px-4 py-2.5 text-[13px] font-medium text-white transition-colors hover:bg-[#9A3412] whitespace-nowrap shrink-0"
                    >
                      <Download className="h-4 w-4" />
                      dionisio-rs.zip
                    </a>
                    <button
                      type="button"
                      onClick={() => setView('code')}
                      className="inline-flex items-center gap-2 rounded-md border border-[#CBD5E1] bg-white px-4 py-2.5 text-[13px] font-medium text-[#0F172A] hover:bg-[#F8FAFC] whitespace-nowrap shrink-0"
                    >
                      <Terminal className="h-4 w-4" />
                      Inspeccionar código
                    </button>
                  </div>
                  <p className="mt-2.5 text-[12.5px] text-[#64748B] tabular-nums">
                    Descarga directa desde servidor · {stats.fileCount} archivos · {stats.rustLines.toLocaleString('es-ES')} líneas de Rust reales (se compila localmente con <code className="font-mono text-[12px]">cargo</code>).
                  </p>

                  <div className="mt-5 overflow-hidden rounded-lg border border-[#E2E8F0] bg-[#0F172A]">
                    <div className="flex items-center justify-between border-b border-white/10 px-4 py-2 text-[12px] text-[#94A3B8]">
                      <span>Compilar y probar</span>
                      <button
                        type="button"
                        onClick={() => copyCommand('cargo', cargoRunCommand)}
                        className="inline-flex items-center gap-1 text-[#E2E8F0] hover:text-white"
                      >
                        {copiedCmd === 'cargo' ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-[#4ADE80]" />
                            Copiado
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            Copiar
                          </>
                        )}
                      </button>
                    </div>
                    <pre className="overflow-auto p-4 font-mono text-[12.5px] leading-[1.6] text-[#E2E8F0]">
                      {cargoRunCommand}
                    </pre>
                  </div>
                </div>

                <div>
                  <h2 className="font-display text-[26px] font-bold tracking-tight text-[#0F172A]">
                    Publicar en GitHub
                  </h2>
                  <p className="mt-2 text-[14.5px] leading-[1.6] text-[#475569]">
                    Define la URL de tu repositorio para obtener los comandos de subida listos para pegar.
                  </p>

                  <div className="mt-5 flex flex-col gap-2 sm:flex-row">
                    <input
                      type="url"
                      value={githubUrl}
                      onChange={(e) => handleSaveGithubUrl(e.target.value)}
                      placeholder="https://github.com/tu-usuario/dionisio-rs"
                      aria-label="URL del repositorio en GitHub"
                      className="flex-1 rounded-md border border-[#CBD5E1] bg-white px-3 py-2 font-mono text-[12.5px] text-[#0F172A] focus:border-[#C2410C] focus:outline-none"
                    />
                    <a
                      href="https://github.com/new"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-[13px] font-medium text-[#0F172A] hover:bg-[#F8FAFC] whitespace-nowrap shrink-0"
                    >
                      <Github className="h-4 w-4" />
                      Crear repo
                      <ExternalLink className="h-3.5 w-3.5 text-[#64748B]" />
                    </a>
                  </div>

                  <div className="mt-4 overflow-hidden rounded-lg border border-[#E2E8F0] bg-[#0F172A]">
                    <div className="flex items-center justify-between border-b border-white/10 px-4 py-2 text-[12px] text-[#94A3B8]">
                      <span>Comandos Git</span>
                      <button
                        type="button"
                        onClick={() => copyCommand('git', gitPushCommand)}
                        className="inline-flex items-center gap-1 text-[#E2E8F0] hover:text-white"
                      >
                        {copiedCmd === 'git' ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-[#4ADE80]" />
                            Copiado
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            Copiar
                          </>
                        )}
                      </button>
                    </div>
                    <pre className="overflow-auto p-4 font-mono text-[12.5px] leading-[1.6] text-[#E2E8F0]">
                      {gitPushCommand}
                    </pre>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </main>
      )}

      <footer className="border-t border-[#E2E8F0] bg-[#F6F7F9]">
        <div className="mx-auto flex max-w-[1160px] flex-wrap items-center justify-between gap-4 px-6 py-6 text-[13px] text-[#64748B]">
          <span className="font-display font-semibold text-[#0F172A]">Dionisio</span>
          <div className="flex flex-wrap items-center gap-5">
            <button type="button" onClick={() => scrollToSection('piezas')} className="hover:text-[#0F172A]">
              Piezas propias
            </button>
            <button type="button" onClick={() => scrollToSection('demo')} className="hover:text-[#0F172A]">
              Demo vs Google
            </button>
            <button type="button" onClick={() => setView('code')} className="hover:text-[#0F172A]">
              Código Rust
            </button>
            <a href={DOWNLOAD_ZIP_URL} download="dionisio-rs.zip" className="hover:text-[#0F172A]">
              Descargar .zip
            </a>
          </div>
          <span>dionisio-rs · Licencia MIT</span>
        </div>
      </footer>
    </div>
  );
}
