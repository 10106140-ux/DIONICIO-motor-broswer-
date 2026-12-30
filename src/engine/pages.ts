/**
 * Páginas de prueba y demostración para comparar el motor Dionisio contra Google / Chromium.
 */

export interface DemoPage {
  id: string;
  url: string;
  title: string;
  shortLabel: string;
  html: string;
  css: string;
}

export interface LiveSearchResult {
  title: string;
  url: string;
  snippet: string;
  source: string;
}

function escapeHtmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildLiveSearchPage(
  query: string,
  results: LiveSearchResult[],
  elapsedMs: number,
): { html: string; css: string } {
  const safeQuery = escapeHtmlText(query.trim());
  const itemsHtml = results
    .map(
      (r) => `<div class="live-result">
        <p class="lr-url">${escapeHtmlText(r.source)} · ${escapeHtmlText(r.url.slice(0, 72))}</p>
        <h3><a href="${escapeHtmlText(r.url)}">${escapeHtmlText(r.title)}</a></h3>
        <p class="lr-desc">${escapeHtmlText(r.snippet)}</p>
      </div>`,
    )
    .join('\n');

  const html = `<div class="live-serp">
  <div class="ls-header">
    <h1>Resultados en vivo para &ldquo;${safeQuery}&rdquo;</h1>
    <p class="ls-meta">${results.length} resultados reales obtenidos de Wikipedia ES y Hacker News en ${elapsedMs} ms · Haz clic en cualquier enlace para cargar la página real en Dionisio.</p>
  </div>
  <div class="ls-list">
    ${itemsHtml}
  </div>
</div>`;

  const css = `.live-serp {
  padding: 20px 24px 28px 24px;
  background-color: #ffffff;
}
.ls-header {
  border-bottom: 1px solid #e2e8f0;
  padding-bottom: 12px;
  margin-bottom: 16px;
}
.ls-header h1 {
  font-size: 20px;
  margin: 0 0 6px 0;
  color: #0f172a;
}
.ls-meta {
  font-size: 12.5px;
  color: #64748b;
  margin: 0;
}
.live-result {
  margin-bottom: 18px;
}
.lr-url {
  font-size: 11.5px;
  color: #475569;
  margin: 0 0 2px 0;
}
.live-result h3 {
  margin: 0 0 4px 0;
  font-size: 16px;
  font-weight: 600;
}
.live-result h3 a {
  color: #1a0dab;
  text-decoration: none;
}
.lr-desc {
  margin: 0;
  font-size: 13px;
  line-height: 1.5;
  color: #334155;
}`;

  return { html, css };
}

export function buildGoogleSerp(query: string): { html: string; css: string } {
  const safeQuery = (query.trim() || 'motor de renderizado en rust')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  const html = `<div class="serp">
  <div class="serp-header">
    <div class="serp-brand">
      <a class="g-mini" href="dionisio://google"><span class="g-b">G</span><span class="g-r">o</span><span class="g-y">o</span><span class="g-b">g</span><span class="g-g">l</span><span class="g-r">e</span></a>
    </div>
    <div class="serp-search-wrap">
      <input name="q" placeholder="${safeQuery}" />
    </div>
    <button class="serp-btn" data-action="search">Buscar</button>
  </div>

  <div class="serp-tabs">
    <a class="tab active" href="dionisio://resultados">Todo</a>
    <a class="tab" href="dionisio://grid-subgrid">Grid y Subgrid</a>
    <a class="tab" href="dionisio://tablas">Tablas</a>
    <a class="tab" href="dionisio://google">Inicio Google</a>
  </div>

  <div class="serp-body">
    <div class="serp-main">
      <p class="serp-stats">Aproximadamente 1.420.000 resultados para <strong>${safeQuery}</strong> (0,04 segundos)</p>

      <div class="result">
        <p class="r-url">https://dionisio-rs.dev › docs › arquitectura</p>
        <h3><a href="dionisio://grid-subgrid">Dionisio — Navegador y motor de renderizado en Rust</a></h3>
        <p class="r-desc">Arquitectura modular de 10 crates escrita en Rust seguro: <code>dionisio-dom</code>, <code>dionisio-layout</code>, <code>dionisio-render</code> y <code>dionisio-memory</code>. Incluye Flexbox, CSS Grid, Subgrid incremental y variables.</p>
      </div>

      <div class="result">
        <p class="r-url">https://doc.rust-lang.org › book › ch01-00</p>
        <h3><a href="dionisio://tablas">El lenguaje de programación Rust — Rendimiento y seguridad</a></h3>
        <p class="r-desc">Rust ofrece control de memoria en tiempo de compilación sin recolector de basura, ideal para construir navegadores, compiladores y motores gráficos.</p>
      </div>

      <div class="result">
        <p class="r-url">https://servo.org › arquitectura</p>
        <h3><a href="dionisio://google">Cómo funciona un motor web moderno desde HTML hasta píxeles</a></h3>
        <p class="r-desc">Comparativa entre motores independientes escritos en Rust frente a Chromium/Blink: parseo en arena, árbol de estilos, layout por cajas y Display List.</p>
      </div>

      <div class="result">
        <p class="r-url">https://github.com › topics › browser-engine</p>
        <h3><a href="dionisio://grid-subgrid">CSS Grid y Subgrid incremental en motores propios</a></h3>
        <p class="r-desc">Explora resolución de tracks con <code>minmax()</code>, expansión <code>grid-column: span</code> y propagación real de líneas hacia contenedores Subgrid.</p>
      </div>
    </div>

    <aside class="serp-card">
      <h4>Ficha técnica</h4>
      <p class="card-title">dionisio-rs</p>
      <p class="card-sub">Motor de renderizado experimental</p>
      <hr />
      <p class="card-row"><strong>Lenguaje:</strong> Rust (edición 2021)</p>
      <p class="card-row"><strong>Crates:</strong> 10 módulos en workspace</p>
      <p class="card-row"><strong>Layout:</strong> Flex, Grid y Subgrid</p>
      <p class="card-row"><strong>Render:</strong> WebGPU + fallback CPU</p>
      <p class="card-row"><strong>Licencia:</strong> MIT / código abierto</p>
      <div class="card-cta-wrap">
        <a class="card-link" href="dionisio://google">Nueva búsqueda</a>
      </div>
    </aside>
  </div>
</div>`;

  const css = `.serp {
  background-color: #ffffff;
  min-height: 520px;
}
.serp-header {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 16px 24px;
  border-bottom: 1px solid #e2e8f0;
}
.serp-brand {
  width: 96px;
}
.g-mini {
  font-size: 23px;
  font-weight: 700;
  text-decoration: none;
  letter-spacing: -0.5px;
}
.g-b { color: #4285f4; }
.g-r { color: #ea4335; }
.g-y { color: #fbbc05; }
.g-g { color: #34a853; }
.serp-search-wrap {
  flex: 1;
}
.serp-search-wrap input {
  width: 100%;
  border-radius: 22px;
  border: 1px solid #dadce0;
  padding: 9px 16px;
  box-shadow: 0 1px 4px rgba(32, 33, 36, 0.08);
}
.serp-btn {
  width: 86px;
  background-color: #1a73e8;
  border: 1px solid #1a73e8;
  color: #ffffff;
  border-radius: 6px;
  padding: 9px 14px;
  font-size: 13px;
  font-weight: 600;
}
.serp-tabs {
  display: flex;
  gap: 20px;
  padding: 10px 24px 0 24px;
  border-bottom: 1px solid #e2e8f0;
}
.tab {
  display: inline-block;
  padding: 0 2px 10px 2px;
  font-size: 13px;
  color: #5f6368;
  text-decoration: none;
  font-weight: 500;
}
.tab.active {
  color: #1a73e8;
  border-bottom: 2px solid #1a73e8;
  font-weight: 600;
}
.serp-body {
  display: grid;
  grid-template-columns: minmax(220px, 1fr) 210px;
  gap: 22px;
  padding: 18px 24px 28px 24px;
}
.serp-stats {
  font-size: 12px;
  color: #70757a;
  margin-bottom: 16px;
}
.result {
  margin-bottom: 20px;
}
.r-url {
  font-size: 12px;
  color: #202124;
  margin: 0 0 2px 0;
}
.result h3 {
  margin: 0 0 4px 0;
  font-size: 17px;
  font-weight: 500;
}
.result h3 a {
  color: #1a0dab;
  text-decoration: none;
}
.r-desc {
  font-size: 13px;
  line-height: 1.5;
  color: #4d5156;
  margin: 0;
}
.serp-card {
  background-color: #ffffff;
  border: 1px solid #dadce0;
  border-radius: 10px;
  padding: 14px 16px;
  box-shadow: 0 2px 8px rgba(15, 23, 42, 0.06);
}
.serp-card h4 {
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.6px;
  color: #64748b;
  margin: 0 0 6px 0;
}
.card-title {
  font-size: 19px;
  font-weight: 700;
  color: #0f172a;
  margin: 0 0 2px 0;
}
.card-sub {
  font-size: 12.5px;
  color: #475569;
  margin: 0;
}
.card-row {
  font-size: 12.5px;
  color: #334155;
  margin: 0 0 7px 0;
}
.card-cta-wrap {
  margin-top: 12px;
}
.card-link {
  display: block;
  background-color: #f1f5f9;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  padding: 7px 10px;
  font-size: 12.5px;
  font-weight: 600;
  color: #0f172a;
  text-align: center;
  text-decoration: none;
}`;

  return { html, css };
}

export const DEMO_PAGES: DemoPage[] = [
  {
    id: 'google',
    url: 'dionisio://google',
    title: 'Google Búsqueda',
    shortLabel: 'Google',
    html: `<div class="google-page">
  <div class="g-top">
    <a class="g-top-link" href="dionisio://resultados">Resultados</a>
    <a class="g-top-link" href="dionisio://grid-subgrid">Grid y Subgrid</a>
    <a class="g-top-link" href="dionisio://tablas">Tablas</a>
    <span class="g-avatar">D</span>
  </div>

  <div class="g-center">
    <div class="g-logo">
      <span class="g-blue">G</span><span class="g-red">o</span><span class="g-yellow">o</span><span class="g-blue">g</span><span class="g-green">l</span><span class="g-red">e</span>
    </div>

    <div class="g-search-box">
      <input name="q" placeholder="Escribe una búsqueda y pulsa Buscar..." />
    </div>

    <div class="g-buttons">
      <button class="g-btn" data-action="search">Buscar con Google</button>
      <a class="g-btn g-link-btn" href="dionisio://grid-subgrid">Voy a tener suerte</a>
    </div>

    <p class="g-lang">Motor propio <strong>Dionisio</strong> · Compara en vivo con <a href="dionisio://resultados">resultados simulados</a></p>
  </div>

  <div class="g-footer">
    <div class="g-footer-top">
      <p>Prueba interactiva local · Renderizado sin Chromium ni WebKit en el lienzo izquierdo</p>
    </div>
    <div class="g-footer-links">
      <a href="dionisio://grid-subgrid">Grid y Subgrid</a>
      <a href="dionisio://tablas">Prueba de Tablas</a>
      <a href="dionisio://resultados">Ver SERP</a>
    </div>
  </div>
</div>`,
    css: `:root {
  --g-border: #dfe1e5;
  --g-bg-btn: #f8f9fa;
  --g-text: #202124;
  --g-muted: #5f6368;
}
.google-page {
  background-color: #ffffff;
  min-height: 500px;
}
.g-top {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 16px;
  padding: 16px 24px;
}
.g-top-link {
  font-size: 13px;
  color: #3c4043;
  text-decoration: none;
}
.g-avatar {
  display: inline-block;
  width: 30px;
  background-color: #c2410c;
  color: #ffffff;
  font-weight: 700;
  font-size: 13px;
  padding: 5px 0;
  border-radius: 99px;
  text-align: center;
}
.g-center {
  max-width: 540px;
  margin: 0 auto;
  padding: 52px 20px 88px 20px;
  text-align: center;
}
.g-logo {
  font-size: 64px;
  font-weight: 700;
  line-height: 1.1;
  letter-spacing: -2px;
  margin-bottom: 26px;
}
.g-blue { color: #4285f4; }
.g-red { color: #ea4335; }
.g-yellow { color: #fbbc05; }
.g-green { color: #34a853; }
.g-search-box {
  margin: 0 auto 24px auto;
  max-width: 480px;
}
.g-search-box input {
  width: 100%;
  border-radius: 24px;
  border: 1px solid var(--g-border);
  padding: 12px 18px;
  font-size: 14.5px;
  box-shadow: 0 2px 8px rgba(32, 33, 36, 0.1);
}
.g-buttons {
  display: flex;
  justify-content: center;
  gap: 12px;
  margin-bottom: 24px;
}
.g-btn {
  display: inline-block;
  background-color: var(--g-bg-btn);
  border: 1px solid #dadce0;
  color: #3c4043;
  font-size: 13.5px;
  font-weight: 500;
  padding: 9px 18px;
  border-radius: 4px;
  text-decoration: none;
}
.g-lang {
  font-size: 12.5px;
  color: var(--g-muted);
}
.g-lang a {
  color: #1a0dab;
  text-decoration: none;
}
.g-footer {
  background-color: #f2f2f2;
  border-top: 1px solid #dadce0;
  padding: 12px 24px;
  font-size: 12.5px;
  color: #70757a;
}
.g-footer-top {
  border-bottom: 1px solid #dadce0;
  padding-bottom: 8px;
  margin-bottom: 10px;
}
.g-footer-top p {
  margin: 0;
}
.g-footer-links {
  display: flex;
  gap: 20px;
}
.g-footer-links a {
  color: #70757a;
  text-decoration: none;
}`,
  },
  {
    id: 'resultados',
    url: 'dionisio://resultados',
    title: 'Resultados Google',
    shortLabel: 'SERP Google',
    ...buildGoogleSerp('motor de renderizado en rust'),
  },
  {
    id: 'grid-subgrid',
    url: 'dionisio://grid-subgrid',
    title: 'CSS Grid, Subgrid y Tracks Heredados',
    shortLabel: 'Grid y Subgrid',
    html: `<div class="lab">
  <div class="lab-banner">
    <p class="eyebrow">Laboratorio de geometría · dionisio-layout</p>
    <h1>CSS Grid, span y Subgrid real</h1>
    <p class="lead">Activa el botón <strong>Rejilla</strong> para ver los tracks padre (violeta) y los contenedores <code>subgrid</code> heredados (naranja discontinuo).</p>
  </div>

  <div class="master-grid">
    <div class="featured-card">
      <p class="card-kicker">grid-column: span 2</p>
      <h3>Tracks mixtos y expansión de columnas</h3>
      <p>La rejilla padre define <code>repeat(3, minmax(0, 1fr))</code>. Esta tarjeta ocupa 2 columnas completas incluyendo el <code>column-gap</code> interior.</p>
    </div>

    <div class="side-card">
      <p class="card-kicker">1fr · Col 3</p>
      <h3>Cálculo incremental</h3>
      <p><code>dionisio-layout</code> evita recalcular subárboles limpios en cada frame.</p>
    </div>

    <div class="subgrid-band">
      <div class="band-cell band-accent">
        <strong>Col 1 heredada</strong>
        <p>Alineada al track padre vía <code>subgrid</code></p>
      </div>
      <div class="band-cell">
        <strong>Col 2 heredada</strong>
        <p>Mismo ancho exacto y mismo gap</p>
      </div>
      <div class="band-cell">
        <strong>Col 3 heredada</strong>
        <p>Sin duplicar definiciones</p>
      </div>
    </div>

    <div class="subrow-card">
      <div class="sr-head">
        <h3>Parser HTML5</h3>
      </div>
      <div class="sr-body">
        <p>Entidades numéricas, recuperación de cierres y extracción de hojas <code>&lt;style&gt;</code>.</p>
      </div>
      <div class="sr-foot">
        <span class="tag">dionisio-dom</span>
      </div>
    </div>

    <div class="subrow-card">
      <div class="sr-head">
        <h3>Cascada CSS3 y Subgrid</h3>
      </div>
      <div class="sr-body">
        <p>Resuelve <code>:root</code>, variables, <code>minmax()</code>, <code>span N</code> y alineación de sub-filas entre tarjetas vecinas con textos de distinta longitud.</p>
      </div>
      <div class="sr-foot">
        <span class="tag">dionisio-layout</span>
      </div>
    </div>

    <div class="subrow-card">
      <div class="sr-head">
        <h3>WebGPU / CPU</h3>
      </div>
      <div class="sr-body">
        <p>Frame pacing y fallback por software con guías visuales de rejilla.</p>
      </div>
      <div class="sr-foot">
        <span class="tag">dionisio-render</span>
      </div>
    </div>
  </div>

  <div class="lab-links">
    <a href="dionisio://google">← Volver a Google Búsqueda</a>
    <a href="dionisio://tablas">Ver Tablas y Listas →</a>
  </div>
</div>`,
    css: `:root {
  --ink: #0f172a;
  --muted: #475569;
  --accent: #c2410c;
  --border: #e2e8f0;
}
.lab {
  padding: 20px 22px 24px 22px;
  background-color: #f8fafc;
}
.lab-banner {
  background: linear-gradient(135deg, #0f172a, #1e293b);
  color: #f8fafc;
  padding: 22px 24px;
  border-radius: 10px;
  margin-bottom: 16px;
  box-shadow: 0 8px 20px rgba(15, 23, 42, 0.14);
}
.eyebrow {
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.7px;
  color: #fdba74;
  font-weight: 600;
  margin: 0 0 6px 0;
}
.lab-banner h1 {
  color: #ffffff;
  font-size: 24px;
  margin: 0 0 6px 0;
}
.lead {
  color: #cbd5e1;
  font-size: 13px;
  margin: 0;
}
.lab-banner code {
  background-color: rgba(255, 255, 255, 0.14);
  color: #fed7aa;
}
.master-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px 14px;
}
.featured-card {
  grid-column: span 2;
  background-color: #fff7ed;
  border: 1px solid #fed7aa;
  border-radius: 9px;
  padding: 14px 16px;
}
.side-card {
  background-color: #eff6ff;
  border: 1px solid #bfdbfe;
  border-radius: 9px;
  padding: 14px 16px;
}
.card-kicker {
  font-family: "JetBrains Mono", monospace;
  font-size: 10.5px;
  color: #9a3412;
  font-weight: 600;
  margin: 0 0 5px 0;
}
.side-card .card-kicker {
  color: #1d4ed8;
}
.featured-card h3, .side-card h3 {
  margin: 0 0 5px 0;
  font-size: 14.5px;
  color: var(--ink);
}
.featured-card p, .side-card p {
  margin: 0;
  font-size: 12.5px;
  color: #334155;
}
.subgrid-band {
  grid-column: span 3;
  display: grid;
  grid-template-columns: subgrid;
  background-color: #f1f5f9;
  border: 1px solid #cbd5e1;
  border-radius: 9px;
  padding: 10px 0;
}
.band-cell {
  background-color: #ffffff;
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 10px 12px;
}
.band-accent {
  border-color: #fdba74;
  background-color: #fffaf5;
}
.band-cell strong {
  font-size: 12.5px;
  color: var(--ink);
}
.band-cell p {
  margin: 3px 0 0 0;
  font-size: 11.5px;
  color: var(--muted);
}
.subrow-card {
  display: grid;
  grid-row: span 3;
  grid-template-columns: 1fr;
  grid-template-rows: subgrid;
  gap: 8px;
  background-color: #ffffff;
  border: 1px solid var(--border);
  border-radius: 9px;
  padding: 14px;
  box-shadow: 0 2px 5px rgba(15, 23, 42, 0.04);
}
.sr-head h3 {
  margin: 0;
  font-size: 14px;
  color: var(--ink);
}
.sr-body p {
  margin: 0;
  font-size: 12px;
  color: var(--muted);
}
.sr-foot {
  border-top: 1px solid #f1f5f9;
  padding-top: 8px;
}
.tag {
  background-color: #fff7ed;
  color: #9a3412;
  font-family: "JetBrains Mono", monospace;
  font-size: 10.5px;
  padding: 2px 6px;
  border-radius: 4px;
}
.lab-links {
  display: flex;
  justify-content: space-between;
  margin-top: 16px;
  font-size: 12.5px;
}
.lab-links a {
  color: #c2410c;
  text-decoration: none;
  font-weight: 500;
}`,
  },
  {
    id: 'tablas',
    url: 'dionisio://tablas',
    title: 'Tablas, Listas y Tipografía',
    shortLabel: 'Tablas',
    html: `<div class="doc">
  <h1>Tablas, listas ordenadas y estilos inline</h1>
  <p>Prueba directa de <code>&lt;table&gt;</code>, <code>&lt;ul&gt;</code>, <code>&lt;ol&gt;</code>, <mark>resaltados</mark> y atajos <kbd>Ctrl+Enter</kbd> dentro del rasterizador Dionisio.</p>

  <table>
    <thead>
      <tr>
        <th>Crate Rust</th>
        <th>Etapa</th>
        <th>Responsabilidad principal</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td>dionisio-dom</td>
        <td>Parsing</td>
        <td>Arena DOM, HTML5, entidades y CSSOM</td>
      </tr>
      <tr>
        <td>dionisio-layout</td>
        <td>Geometría</td>
        <td>Flexbox, CSS Grid, span y Subgrid incremental</td>
      </tr>
      <tr>
        <td>dionisio-render</td>
        <td>Píxeles</td>
        <td>WebGPU con frame pacing y fallback CPU</td>
      </tr>
      <tr>
        <td>dionisio-memory</td>
        <td>Memoria</td>
        <td>session.snap y Tab Freezer agresivo</td>
      </tr>
    </tbody>
  </table>

  <div class="lists">
    <div class="list-box">
      <h3>Características activas</h3>
      <ul>
        <li>Variables CSS con herencia</li>
        <li>Subgrid y spans de columna</li>
        <li>Inputs interactivos en canvas</li>
      </ul>
    </div>
    <div class="list-box">
      <h3>Orden de ejecución</h3>
      <ol>
        <li>Tokenizar bytes UTF-8</li>
        <li>Resolver cascada CSS</li>
        <li>Calcular cajas y pintar</li>
      </ol>
    </div>
  </div>
</div>`,
    css: `.doc {
  padding: 24px 28px;
  background-color: #ffffff;
}
.doc h1 {
  font-size: 24px;
  margin-bottom: 8px;
}
.doc p {
  font-size: 13.5px;
  color: #475569;
  margin-bottom: 16px;
}
.lists {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
  margin-top: 18px;
}
.list-box {
  background-color: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 14px 16px;
}
.list-box h3 {
  margin: 0 0 8px 0;
  font-size: 14.5px;
}
.list-box li {
  font-size: 13px;
  color: #334155;
}`,
  },
];

export const BUILT_IN_PAGES = Object.fromEntries(DEMO_PAGES.map((p) => [p.url, p]));
export const DEFAULT_PAGE_URL = 'dionisio://google';
