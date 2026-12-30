import { ArrowLeft, ArrowRight, ExternalLink, Loader2, RotateCcw, Scan } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { runRenderPipeline } from '../engine';
import { DEMO_PAGES, buildLiveSearchPage, type LiveSearchResult } from '../engine/pages';
import type { PaintLayers } from '../engine/types';
import { BrowserCanvas } from './BrowserCanvas';

type DemoMode = 'compare' | 'dionisio' | 'editor';

interface FetchMeta {
  kind: 'live' | 'search' | 'local';
  statusCode?: number;
  byteSize?: number;
  cssCount?: number;
  elapsedMs?: number;
  truncated?: boolean;
  title?: string;
}

interface HistoryEntry {
  target: string;
  title: string;
  html: string;
  css: string;
  meta: FetchMeta;
}

const LIVE_BOOKMARKS = [
  { label: 'example.com', target: 'https://example.com' },
  { label: 'Wikipedia Rust', target: 'https://es.wikipedia.org/wiki/Rust_(lenguaje_de_programaci%C3%B3n)' },
  { label: 'Hacker News', target: 'https://news.ycombinator.com' },
  { label: 'rust-lang.org', target: 'https://www.rust-lang.org' },
];

const LAB_BOOKMARKS = DEMO_PAGES.filter((p) => p.id === 'google' || p.id === 'grid-subgrid' || p.id === 'tablas');

function normalizeAddressInput(raw: string): { type: 'local' | 'url' | 'search'; value: string } {
  const s = raw.trim();
  if (!s) return { type: 'url', value: 'https://example.com' };
  if (s.startsWith('dionisio://')) {
    return { type: 'local', value: s };
  }
  if (/^https?:\/\//i.test(s)) {
    return { type: 'url', value: s };
  }
  // Detectar dominios escritos sin protocolo (p. ej. "example.com" o "www.rust-lang.org/learn")
  if (!/\s/.test(s) && /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(s)) {
    return { type: 'url', value: `https://${s}` };
  }
  return { type: 'search', value: s };
}

/**
 * Renderiza el mismo HTML y CSS usando el motor real del navegador (Chromium/Gecko/WebKit)
 * dentro de un Shadow DOM aislado, interceptando enlaces reales para navegar en ambos lados.
 */
function ChromiumShadowReference({
  html,
  css,
  searchValue,
  onSearchChange,
  onSubmitSearch,
  onNavigate,
}: {
  html: string;
  css: string;
  searchValue: string;
  onSearchChange: (val: string) => void;
  onSubmitSearch: (query: string) => void;
  onNavigate: (url: string) => void;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const shadowRef = useRef<ShadowRoot | null>(null);
  const callbacksRef = useRef({ onSearchChange, onSubmitSearch, onNavigate });
  callbacksRef.current = { onSearchChange, onSubmitSearch, onNavigate };

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    if (!shadowRef.current) {
      shadowRef.current = host.attachShadow({ mode: 'open' });
    }
    const root = shadowRef.current;

    // Construir contenido mediante DOMParser seguro y eliminar scripts/eventos embebidos
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll('script, noscript, iframe, object, embed, svg').forEach((el) => el.remove());
    doc.querySelectorAll('*').forEach((el) => {
      for (const attr of Array.from(el.attributes)) {
        if (attr.name.toLowerCase().startsWith('on')) {
          el.removeAttribute(attr.name);
        }
      }
    });

    root.replaceChildren();
    const styleEl = document.createElement('style');
    styleEl.textContent = `
      :host { display: block; background: #fff; color: #0f172a; font-family: "DM Sans", system-ui, -apple-system, sans-serif; font-size: 14.5px; line-height: 1.5; overflow-wrap: anywhere; }
      * { box-sizing: border-box; }
      img { max-width: 100%; height: auto; }
      h1 { font-size: 28px; margin: 0 0 12px 0; }
      h2 { font-size: 20px; margin: 18px 0 8px 0; }
      h3 { font-size: 16px; margin: 12px 0 6px 0; }
      p { margin: 0 0 10px 0; }
      code { font-family: "JetBrains Mono", monospace; font-size: 12.5px; background: #f1f5f9; padding: 2px 5px; border-radius: 4px; color: #9a3412; }
      mark { background: #fef08a; padding: 1px 4px; border-radius: 3px; }
      kbd { font-family: "JetBrains Mono", monospace; font-size: 12px; background: #f1f5f9; border: 1px solid #cbd5e1; border-radius: 4px; padding: 1px 5px; }
      table { width: 100%; border-collapse: collapse; border: 1px solid #e2e8f0; border-radius: 6px; margin: 10px 0; }
      th { text-align: left; padding: 8px 10px; background: #f8fafc; border-bottom: 1px solid #e2e8f0; font-size: 12.5px; color: #334155; }
      td { padding: 7px 10px; border-bottom: 1px solid #f1f5f9; font-size: 13px; }
      ul, ol { padding-left: 22px; margin: 8px 0 12px 0; }
      li { margin: 4px 0; }
      hr { border: none; border-top: 1px solid #e2e8f0; margin: 16px 0; }
      input { font-family: inherit; font-size: 14px; outline: none; }
      button { font-family: inherit; cursor: pointer; }
      a { cursor: pointer; }
      ${css}
    `;
    root.appendChild(styleEl);

    Array.from(doc.body.childNodes).forEach((node) => {
      root.appendChild(document.importNode(node, true));
    });

    root.querySelectorAll('input').forEach((input) => {
      input.value = searchValue;
      input.addEventListener('input', (evt) => {
        callbacksRef.current.onSearchChange((evt.target as HTMLInputElement).value);
      });
      input.addEventListener('keydown', (evt) => {
        if ((evt as KeyboardEvent).key === 'Enter') {
          evt.preventDefault();
          callbacksRef.current.onSubmitSearch((evt.target as HTMLInputElement).value);
        }
      });
    });

    root.querySelectorAll('a').forEach((anchor) => {
      anchor.addEventListener('click', (evt) => {
        const href = anchor.getAttribute('href')?.trim();
        if (!href || href === '#') {
          evt.preventDefault();
          return;
        }
        if (href.startsWith('dionisio://') || /^https?:\/\//i.test(href)) {
          evt.preventDefault();
          callbacksRef.current.onNavigate(href);
        }
      });
    });

    root.querySelectorAll('button[data-action="search"]').forEach((btn) => {
      btn.addEventListener('click', (evt) => {
        evt.preventDefault();
        const input = root.querySelector('input');
        callbacksRef.current.onSubmitSearch(input?.value ?? '');
      });
    });
  }, [html, css]);

  useEffect(() => {
    const input = shadowRef.current?.querySelector('input');
    if (input && input.value !== searchValue && document.activeElement !== shadowRef.current?.host) {
      input.value = searchValue;
    }
  }, [searchValue]);

  return <div ref={hostRef} className="w-full min-h-[420px] bg-white p-0" />;
}

export function ComparisonDemo() {
  const initialLab = DEMO_PAGES[0];
  const [mode, setMode] = useState<DemoMode>('compare');
  const [addressInput, setAddressInput] = useState<string>('https://www.rust-lang.org');
  const [html, setHtml] = useState<string>(initialLab.html);
  const [css, setCss] = useState<string>(initialLab.css);
  const [currentUrl, setCurrentUrl] = useState<string>(initialLab.url);
  const [pageTitle, setPageTitle] = useState<string>(initialLab.title);
  const [meta, setMeta] = useState<FetchMeta>({ kind: 'local' });
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [historyIndex, setHistoryIndex] = useState<number>(-1);
  const [inputValues, setInputValues] = useState<Record<string, string>>({ q: '' });
  const [selectedNodeId, setSelectedNodeId] = useState<number | null>(null);
  const [editorTab, setEditorTab] = useState<'html' | 'css'>('html');
  const [layers, setLayers] = useState<PaintLayers>({
    backgrounds: true,
    borders: true,
    shadows: true,
    text: true,
    boxOverlay: false,
    layoutGrid: false,
  });

  const measureRef = useRef<HTMLCanvasElement | null>(null);
  const [measureCtx, setMeasureCtx] = useState<CanvasRenderingContext2D | null>(null);
  const activeReqRef = useRef<number>(0);

  useEffect(() => {
    const c = document.createElement('canvas');
    measureRef.current = c;
    setMeasureCtx(c.getContext('2d'));
  }, []);

  const pushEntry = (entry: HistoryEntry, replace = false) => {
    setCurrentUrl(entry.target);
    setAddressInput(entry.target);
    setPageTitle(entry.title);
    setHtml(entry.html);
    setCss(entry.css);
    setMeta(entry.meta);
    setSelectedNodeId(null);
    setErrorMsg(null);
    setHistory((prev) => {
      if (replace) {
        const next = [...prev];
        if (next.length === 0) {
          setHistoryIndex(0);
          return [entry];
        }
        next[Math.max(0, historyIndex)] = entry;
        return next;
      }
      const trimmed = prev.slice(0, historyIndex + 1);
      const next = [...trimmed, entry].slice(-20);
      setHistoryIndex(next.length - 1);
      return next;
    });
  };

  const loadLocalPage = (url: string, replace = false) => {
    const found = DEMO_PAGES.find((p) => p.url === url) ?? DEMO_PAGES[0];
    pushEntry(
      {
        target: found.url,
        title: found.title,
        html: found.html,
        css: found.css,
        meta: { kind: 'local' },
      },
      replace,
    );
  };

  const fetchLivePage = async (url: string, replace = false) => {
    const reqId = ++activeReqRef.current;
    setLoading(true);
    setErrorMsg(null);
    setAddressInput(url);
    try {
      const resp = await fetch(`/api/fetch-page?url=${encodeURIComponent(url)}`);
      const data = await resp.json();
      if (reqId !== activeReqRef.current) return;
      if (!resp.ok) {
        throw new Error(data?.error || `Error HTTP ${resp.status} al cargar la página.`);
      }
      pushEntry(
        {
          target: data.finalUrl || url,
          title: data.title || url,
          html: data.html || '<p>Página sin contenido HTML visible.</p>',
          css: data.css || '',
          meta: {
            kind: 'live',
            statusCode: data.statusCode,
            byteSize: data.byteSize,
            cssCount: data.cssCount,
            elapsedMs: data.elapsedMs,
            truncated: data.truncated,
            title: data.title,
          },
        },
        replace,
      );
    } catch (err) {
      if (reqId !== activeReqRef.current) return;
      const msg = err instanceof Error ? err.message : 'No se pudo descargar la página real.';
      setErrorMsg(msg);
    } finally {
      if (reqId === activeReqRef.current) setLoading(false);
    }
  };

  const runLiveSearch = async (rawQuery: string) => {
    const q = rawQuery.trim() || 'motor de renderizado en rust';
    const reqId = ++activeReqRef.current;
    setLoading(true);
    setErrorMsg(null);
    setInputValues((p) => ({ ...p, q }));
    setAddressInput(q);
    try {
      const resp = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
      const data = await resp.json();
      if (reqId !== activeReqRef.current) return;
      if (!resp.ok) {
        throw new Error(data?.error || 'No se pudo completar la búsqueda en vivo.');
      }
      const results: LiveSearchResult[] = Array.isArray(data.results) ? data.results : [];
      const page = buildLiveSearchPage(q, results, Number(data.elapsedMs) || 0);
      pushEntry({
        target: `https://es.wikipedia.org/w/index.php?search=${encodeURIComponent(q)}`,
        title: `Búsqueda: ${q}`,
        html: page.html,
        css: page.css,
        meta: {
          kind: 'search',
          elapsedMs: Number(data.elapsedMs) || 0,
        },
      });
    } catch (err) {
      if (reqId !== activeReqRef.current) return;
      const msg = err instanceof Error ? err.message : 'Error al consultar búsqueda en vivo.';
      setErrorMsg(msg);
    } finally {
      if (reqId === activeReqRef.current) setLoading(false);
    }
  };

  const navigateTo = (raw: string) => {
    const parsed = normalizeAddressInput(raw);
    if (parsed.type === 'local') {
      activeReqRef.current++;
      setLoading(false);
      loadLocalPage(parsed.value);
    } else if (parsed.type === 'url') {
      void fetchLivePage(parsed.value);
    } else {
      void runLiveSearch(parsed.value);
    }
  };

  // Al iniciar, cargar una página web real desde internet para demostrar el motor en vivo
  useEffect(() => {
    void fetchLivePage('https://www.rust-lang.org', true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const canGoBack = historyIndex > 0;
  const canGoForward = historyIndex >= 0 && historyIndex < history.length - 1;

  const goBack = () => {
    if (!canGoBack) return;
    const nextIdx = historyIndex - 1;
    const entry = history[nextIdx];
    setHistoryIndex(nextIdx);
    setCurrentUrl(entry.target);
    setAddressInput(entry.target);
    setPageTitle(entry.title);
    setHtml(entry.html);
    setCss(entry.css);
    setMeta(entry.meta);
    setErrorMsg(null);
    setSelectedNodeId(null);
  };

  const goForward = () => {
    if (!canGoForward) return;
    const nextIdx = historyIndex + 1;
    const entry = history[nextIdx];
    setHistoryIndex(nextIdx);
    setCurrentUrl(entry.target);
    setAddressInput(entry.target);
    setPageTitle(entry.title);
    setHtml(entry.html);
    setCss(entry.css);
    setMeta(entry.meta);
    setErrorMsg(null);
    setSelectedNodeId(null);
  };

  const handleReload = () => {
    if (meta.kind === 'live' && /^https?:\/\//i.test(currentUrl)) {
      void fetchLivePage(currentUrl, true);
    } else if (meta.kind === 'local') {
      loadLocalPage(currentUrl, true);
    } else if (history[historyIndex]) {
      const entry = history[historyIndex];
      setHtml(entry.html);
      setCss(entry.css);
    }
  };

  const viewportWidth = mode === 'compare' ? 620 : 880;

  const renderResult = useMemo(
    () => runRenderPipeline(html, css, viewportWidth, measureCtx),
    [html, css, viewportWidth, measureCtx],
  );

  const externalOpenUrl = /^https?:\/\//i.test(currentUrl)
    ? currentUrl
    : `https://www.google.com/search?q=${encodeURIComponent(inputValues.q?.trim() || 'motor de renderizado en rust')}`;

  return (
    <div className="overflow-hidden rounded-xl border border-[#CBD5E1] bg-white shadow-sm">
      {/* Barra de navegador real: navegación + dirección URL + modos */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5">
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={goBack}
            disabled={!canGoBack}
            title="Atrás"
            aria-label="Atrás"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#F1F5F9] disabled:opacity-40"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={goForward}
            disabled={!canGoForward}
            title="Adelante"
            aria-label="Adelante"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#F1F5F9] disabled:opacity-40"
          >
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleReload}
            title="Recargar"
            aria-label="Recargar"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#F1F5F9]"
          >
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            navigateTo(addressInput);
          }}
          className="flex min-w-[240px] flex-1 items-center gap-1.5"
        >
          <input
            type="text"
            value={addressInput}
            onChange={(e) => setAddressInput(e.target.value)}
            placeholder="Escribe una URL real (ej. https://example.com) o busca en vivo..."
            aria-label="Barra de dirección o búsqueda real"
            className="h-8 flex-1 rounded-md border border-[#CBD5E1] bg-white px-3 font-mono text-[12px] text-[#0F172A] focus:border-[#C2410C] focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading}
            className="inline-flex h-8 items-center rounded-md bg-[#C2410C] px-3 text-[12px] font-medium text-white hover:bg-[#9A3412] disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            {loading ? 'Cargando' : 'Ir'}
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <div className="flex items-center gap-0.5 rounded-md bg-[#E2E8F0]/80 p-0.5">
            {(
              [
                { id: 'compare', label: 'Dionisio vs Chromium' },
                { id: 'dionisio', label: 'Solo Dionisio' },
                { id: 'editor', label: 'HTML / CSS real' },
              ] as { id: DemoMode; label: string }[]
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setMode(item.id)}
                className={`rounded px-2.5 py-1 text-[11.5px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                  mode === item.id
                    ? 'bg-white text-[#0F172A] shadow-xs'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setLayers((prev) => ({ ...prev, boxOverlay: !prev.boxOverlay }))}
            className={`inline-flex h-7 items-center gap-1 rounded border px-2 text-[11.5px] font-medium whitespace-nowrap shrink-0 transition-colors ${
              layers.boxOverlay
                ? 'border-[#C2410C] bg-[#FFF7ED] text-[#9A3412]'
                : 'border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#F1F5F9]'
            }`}
          >
            <Scan className="h-3 w-3" />
            Cajas
          </button>

          <button
            type="button"
            onClick={() => setLayers((prev) => ({ ...prev, layoutGrid: !prev.layoutGrid }))}
            className={`inline-flex h-7 items-center rounded border px-2 text-[11.5px] font-medium whitespace-nowrap shrink-0 transition-colors ${
              layers.layoutGrid
                ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]'
                : 'border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#F1F5F9]'
            }`}
          >
            Rejilla
          </button>
        </div>
      </div>

      {/* Accesos rápidos a sitios reales y laboratorios locales */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] bg-white px-4 py-2 text-[12px]">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[#64748B]">Web real:</span>
          {LIVE_BOOKMARKS.map((bm) => (
            <button
              key={bm.target}
              type="button"
              onClick={() => navigateTo(bm.target)}
              className={`rounded px-2 py-1 font-medium whitespace-nowrap shrink-0 transition-colors ${
                currentUrl.startsWith(bm.target)
                  ? 'bg-[#0F172A] text-white'
                  : 'text-[#334155] hover:bg-[#F1F5F9]'
              }`}
            >
              {bm.label}
            </button>
          ))}
          <span className="mx-1.5 text-[#CBD5E1]">|</span>
          <span className="mr-1 text-[#64748B]">Labs:</span>
          {LAB_BOOKMARKS.map((lab) => (
            <button
              key={lab.id}
              type="button"
              onClick={() => navigateTo(lab.url)}
              className={`rounded px-2 py-1 font-medium whitespace-nowrap shrink-0 transition-colors ${
                currentUrl === lab.url
                  ? 'bg-[#C2410C] text-white'
                  : 'text-[#475569] hover:bg-[#FFF7ED] hover:text-[#9A3412]'
              }`}
            >
              {lab.shortLabel}
            </button>
          ))}
        </div>

        <a
          href={externalOpenUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-medium text-[#1A73E8] hover:underline whitespace-nowrap shrink-0"
        >
          Abrir sitio real
          <ExternalLink className="h-3 w-3" />
        </a>
      </div>

      {/* Información de la carga real o error */}
      {errorMsg && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#FECACA] bg-[#FEF2F2] px-4 py-2 text-[12.5px] text-[#991B1B]">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => navigateTo('https://example.com')}
            className="font-medium underline hover:text-[#7F1D1D]"
          >
            Probar example.com
          </button>
        </div>
      )}

      {layers.layoutGrid && (
        <div className="flex flex-wrap items-center gap-4 border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-1.5 text-[11.5px] text-[#475569]">
          <span className="font-medium text-[#0F172A]">Guías de rejilla:</span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-[2px] border border-[#7C3AED] bg-[#7C3AED]/10" />
            Grid padre
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-[2px] border border-dashed border-[#C2410C] bg-[#C2410C]/10" />
            Subgrid heredado
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-[2px] border border-[#EA580C]/70" />
            Flex
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-[2px] border border-[#16A34A]/80" />
            Tabla
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-[2px] border border-[#3B82F6]/60" />
            Bloque
          </span>
        </div>
      )}

      {/* Área principal */}
      {mode === 'compare' && (
        <div className="grid grid-cols-1 divide-y divide-[#E2E8F0] lg:grid-cols-2 lg:divide-y-0 lg:divide-x">
          <div className="flex flex-col min-w-0">
            <div className="flex items-center justify-between gap-2 border-b border-[#E2E8F0] bg-[#FFF7ED]/70 px-4 py-2 text-[12px]">
              <span className="font-semibold text-[#9A3412] truncate">
                Dionisio (Canvas propio) · {pageTitle}
              </span>
              <span className="font-mono text-[#9A3412]/80 tabular-nums shrink-0">
                {renderResult.metrics.totalMs.toFixed(1)} ms · {renderResult.metrics.displayCommandCount} cmds
              </span>
            </div>
            <div className="max-h-[680px] overflow-auto bg-white">
              <BrowserCanvas
                renderResult={renderResult}
                viewportWidth={viewportWidth}
                layers={layers}
                selectedNodeId={selectedNodeId}
                inputValues={inputValues}
                onInputChange={(name, value) => setInputValues((p) => ({ ...p, [name]: value }))}
                onSubmitSearch={(q) => void runLiveSearch(q)}
                onSelectNode={setSelectedNodeId}
                onNavigate={navigateTo}
                frameless
              />
            </div>
          </div>

          <div className="flex flex-col min-w-0">
            <div className="flex items-center justify-between gap-2 border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2 text-[12px]">
              <span className="font-semibold text-[#0F172A] truncate">
                Chromium (Motor real del navegador)
              </span>
              <span className="text-[#64748B] shrink-0">Shadow DOM con el mismo HTML/CSS</span>
            </div>
            <div className="max-h-[680px] overflow-auto bg-white">
              <ChromiumShadowReference
                html={html}
                css={css}
                searchValue={inputValues.q ?? ''}
                onSearchChange={(val) => setInputValues((p) => ({ ...p, q: val }))}
                onSubmitSearch={(q) => void runLiveSearch(q)}
                onNavigate={navigateTo}
              />
            </div>
          </div>
        </div>
      )}

      {mode === 'dionisio' && (
        <div className="bg-[#EEF0F3] p-4 sm:p-6">
          <div className="mx-auto max-h-[720px] max-w-[880px] overflow-auto rounded-lg border border-[#CBD5E1] bg-white shadow-sm">
            <BrowserCanvas
              renderResult={renderResult}
              viewportWidth={880}
              layers={layers}
              selectedNodeId={selectedNodeId}
              inputValues={inputValues}
              onInputChange={(name, value) => setInputValues((p) => ({ ...p, [name]: value }))}
              onSubmitSearch={(q) => void runLiveSearch(q)}
              onSelectNode={setSelectedNodeId}
              onNavigate={navigateTo}
              frameless
            />
          </div>
        </div>
      )}

      {mode === 'editor' && (
        <div className="grid grid-cols-1 divide-y divide-[#E2E8F0] lg:grid-cols-2 lg:divide-y-0 lg:divide-x">
          <div className="flex flex-col min-h-[480px]">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setEditorTab('html')}
                  className={`rounded px-2.5 py-1 text-[12px] font-medium ${
                    editorTab === 'html' ? 'bg-white text-[#0F172A] shadow-xs' : 'text-[#64748B]'
                  }`}
                >
                  HTML recibido ({html.length.toLocaleString('es-ES')} chars)
                </button>
                <button
                  type="button"
                  onClick={() => setEditorTab('css')}
                  className={`rounded px-2.5 py-1 text-[12px] font-medium ${
                    editorTab === 'css' ? 'bg-white text-[#0F172A] shadow-xs' : 'text-[#64748B]'
                  }`}
                >
                  CSS recibido ({css.length.toLocaleString('es-ES')} chars)
                </button>
              </div>
              <span className="text-[11px] text-[#64748B]">Edita en vivo</span>
            </div>
            <textarea
              value={editorTab === 'html' ? html : css}
              onChange={(e) =>
                editorTab === 'html' ? setHtml(e.target.value) : setCss(e.target.value)
              }
              spellCheck={false}
              className="flex-1 resize-none bg-[#FAFBFC] p-4 font-mono text-[12px] leading-[1.6] text-[#0F172A] focus:outline-none min-h-[440px]"
            />
          </div>

          <div className="max-h-[680px] overflow-auto bg-white">
            <BrowserCanvas
              renderResult={renderResult}
              viewportWidth={620}
              layers={layers}
              selectedNodeId={selectedNodeId}
              inputValues={inputValues}
              onInputChange={(name, value) => setInputValues((p) => ({ ...p, [name]: value }))}
              onSubmitSearch={(q) => void runLiveSearch(q)}
              onSelectNode={setSelectedNodeId}
              onNavigate={navigateTo}
              frameless
            />
          </div>
        </div>
      )}

      {/* Métricas reales de red y del pipeline de renderizado */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2.5 text-[12px] text-[#475569] tabular-nums">
        <div className="flex flex-wrap items-center gap-4">
          {meta.kind === 'live' && (
            <>
              <span>
                HTTP <strong className="text-[#0F172A]">{meta.statusCode}</strong>
              </span>
              <span>
                Descarga:{' '}
                <strong className="text-[#0F172A]">
                  {((meta.byteSize ?? 0) / 1024).toFixed(1)} KB
                </strong>
              </span>
              <span>
                CSS externos: <strong className="text-[#0F172A]">{meta.cssCount ?? 0}</strong>
              </span>
              <span>
                Red: <strong className="text-[#0F172A]">{meta.elapsedMs ?? 0} ms</strong>
              </span>
            </>
          )}
          {meta.kind === 'search' && (
            <span>
              Búsqueda en vivo: <strong className="text-[#0F172A]">{meta.elapsedMs ?? 0} ms</strong>
            </span>
          )}
          <span>
            Tokens: <strong className="text-[#0F172A]">{renderResult.metrics.tokenCount}</strong>
          </span>
          <span>
            DOM: <strong className="text-[#0F172A]">{renderResult.metrics.domNodeCount}</strong>
          </span>
          <span>
            CSS: <strong className="text-[#0F172A]">{renderResult.metrics.cssRuleCount}</strong>
          </span>
          <span>
            Cajas: <strong className="text-[#0F172A]">{renderResult.metrics.layoutBoxCount}</strong>
          </span>
          <span>
            Cmds: <strong className="text-[#0F172A]">{renderResult.metrics.displayCommandCount}</strong>
          </span>
        </div>
        <span className="font-mono text-[#0F172A]">
          Render Dionisio: {renderResult.metrics.totalMs.toFixed(2)} ms
        </span>
      </div>
    </div>
  );
}
