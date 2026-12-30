import 'dotenv/config';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response } from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const FETCH_TIMEOUT_MS = 8000;
const CSS_TIMEOUT_MS = 4500;
const MAX_REDIRECTS = 5;
const MAX_HTML_BYTES = 1_500_000;
const MAX_CSS_BYTES = 200_000;
const MAX_EXTERNAL_STYLES = 4;

const USER_AGENT =
  'Mozilla/5.0 (compatible; DionisioEngine/0.1; +https://github.com/dionisio-rs)';

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 192 && b === 0) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a >= 224) return true;
  return false;
}

function isPrivateIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase();
  const ver = net.isIP(ip);
  if (ver === 4) return isPrivateIpv4(ip);
  if (ver === 6) {
    if (ip === '::' || ip === '::1') return true;
    if (ip.startsWith('fc') || ip.startsWith('fd')) return true;
    if (ip.startsWith('fe8') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb')) {
      return true;
    }
    if (ip.startsWith('ff')) return true;
    const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateIpv4(mapped[1]);
    return false;
  }
  return true;
}

function isBlockedHostname(hostname: string): boolean {
  const h = hostname.trim().toLowerCase().replace(/\.$/, '');
  if (!h) return true;
  if (h === 'localhost' || h.endsWith('.localhost')) return true;
  if (h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (h === 'metadata.google.internal' || h === 'metadata') return true;
  return false;
}

async function validatePublicUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('URL inválida.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Solo se permiten direcciones http:// o https://.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('No se permiten credenciales en la URL.');
  }
  if (isBlockedHostname(parsed.hostname)) {
    throw new Error('Dirección local o interna no permitida.');
  }

  const bareHost = parsed.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(bareHost)) {
    if (isPrivateIp(bareHost)) {
      throw new Error('Dirección de red privada o reservada no permitida.');
    }
    return parsed;
  }

  let records: { address: string }[];
  try {
    records = await dns.lookup(bareHost, { all: true });
  } catch {
    throw new Error(`No se pudo resolver el dominio "${bareHost}".`);
  }

  if (records.length === 0) {
    throw new Error(`El dominio "${bareHost}" no devolvió direcciones.`);
  }
  for (const rec of records) {
    if (isPrivateIp(rec.address)) {
      throw new Error('El dominio apunta a una red privada o no pública.');
    }
  }
  return parsed;
}

async function readTextCapped(response: globalThis.Response, maxBytes: number): Promise<{ text: string; byteSize: number; truncated: boolean }> {
  const reader = response.body?.getReader();
  if (!reader) {
    const text = await response.text();
    const buf = Buffer.from(text, 'utf8');
    if (buf.length > maxBytes) {
      return { text: buf.subarray(0, maxBytes).toString('utf8'), byteSize: maxBytes, truncated: true };
    }
    return { text, byteSize: buf.length, truncated: false };
  }

  const chunks: Uint8Array[] = [];
  let total = 0;
  let truncated = false;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    const remaining = maxBytes - total;
    if (value.byteLength > remaining) {
      chunks.push(value.subarray(0, remaining));
      total += remaining;
      truncated = true;
      await reader.cancel().catch(() => {});
      break;
    }
    chunks.push(value);
    total += value.byteLength;
  }
  const merged = Buffer.concat(chunks.map((c) => Buffer.from(c)));
  return { text: merged.toString('utf8'), byteSize: total, truncated };
}

async function safeFetch(
  initialUrl: string,
  accept: string,
  timeoutMs: number,
): Promise<{ response: globalThis.Response; finalUrl: string }> {
  let currentUrl = (await validatePublicUrl(initialUrl)).toString();
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const response = await fetch(currentUrl, {
      method: 'GET',
      redirect: 'manual',
      headers: {
        'User-Agent': USER_AGENT,
        Accept: accept,
        'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
      },
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (response.status >= 300 && response.status < 400) {
      const loc = response.headers.get('location');
      if (!loc) {
        return { response, finalUrl: currentUrl };
      }
      const nextUrl = new URL(loc, currentUrl).toString();
      currentUrl = (await validatePublicUrl(nextUrl)).toString();
      continue;
    }

    return { response, finalUrl: currentUrl };
  }
  throw new Error('Demasiadas redirecciones al cargar la página.');
}

function decodeBasicEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function extractTitle(html: string): string {
  const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return m ? decodeBasicEntities(m[1].replace(/\s+/g, ' ').trim()) : '';
}

function extractStylesAndLinks(html: string, baseUrl: string): { inlineCss: string; styleUrls: string[] } {
  const inlineChunks: string[] = [];
  const styleRegex = /<style\b[^>]*>([\s\S]*?)<\/style>/gi;
  let match: RegExpExecArray | null;
  while ((match = styleRegex.exec(html)) !== null) {
    if (match[1].trim()) inlineChunks.push(match[1].trim());
  }

  const styleUrls: string[] = [];
  const linkRegex = /<link\b([^>]*)>/gi;
  while ((match = linkRegex.exec(html)) !== null && styleUrls.length < MAX_EXTERNAL_STYLES) {
    const attrs = match[1];
    if (!/\brel\s*=\s*["']?[^"'>]*stylesheet/i.test(attrs)) continue;
    const hrefMatch = attrs.match(/\bhref\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i);
    const rawHref = hrefMatch ? decodeBasicEntities(hrefMatch[1] || hrefMatch[2] || hrefMatch[3] || '') : '';
    if (!rawHref) continue;
    try {
      const resolved = new URL(rawHref, baseUrl);
      if (resolved.protocol === 'http:' || resolved.protocol === 'https:') {
        styleUrls.push(resolved.toString());
      }
    } catch {
      // Ignorar URL de hoja de estilos inválida
    }
  }

  return { inlineCss: inlineChunks.join('\n'), styleUrls };
}

function sanitizeAndResolveHtml(rawHtml: string, baseUrl: string): string {
  const bodyMatch = rawHtml.match(/<body\b([^>]*)>([\s\S]*?)<\/body>/i);
  let html = bodyMatch ? `<div data-dionisio-body="true"${bodyMatch[1]}>${bodyMatch[2]}</div>` : rawHtml;

  // Eliminar bloques ejecutables o embebidos externos antes de entregar al cliente
  html = html
    .replace(/<head\b[^>]*>[\s\S]*?<\/head>/gi, '')
    .replace(/<title\b[^>]*>[\s\S]*?<\/title>/gi, '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, '')
    .replace(/<template\b[^>]*>[\s\S]*?<\/template>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi, '')
    .replace(/<object\b[^>]*>[\s\S]*?<\/object>/gi, '')
    .replace(/<embed\b[^>]*\/?>/gi, '')
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');

  // Resolver enlaces <a href="..."> respecto a la URL final y bloquear javascript:/data:
  html = html.replace(/<a\b([^>]*?)\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))([^>]*)>/gi, (_full, pre, dq, sq, uq, post) => {
    const rawHref = decodeBasicEntities(dq ?? sq ?? uq ?? '').trim();
    if (!rawHref || rawHref.startsWith('#')) {
      return `<a${pre} href="#"${post}>`;
    }
    const lower = rawHref.toLowerCase();
    if (lower.startsWith('javascript:') || lower.startsWith('data:') || lower.startsWith('vbscript:')) {
      return `<a${pre} href="#"${post}>`;
    }
    try {
      const resolved = new URL(rawHref, baseUrl);
      if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') {
        return `<a${pre} href="#"${post}>`;
      }
      const safe = resolved.toString().replace(/"/g, '&quot;');
      return `<a${pre} href="${safe}"${post}>`;
    } catch {
      return `<a${pre} href="#"${post}>`;
    }
  });

  // Resolver imágenes a URLs absolutas seguras o quitar data:/javascript:
  html = html.replace(/<img\b([^>]*?)\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))([^>]*)>/gi, (_full, pre, dq, sq, uq, post) => {
    const rawSrc = decodeBasicEntities(dq ?? sq ?? uq ?? '').trim();
    if (!rawSrc || /^(javascript|data|vbscript):/i.test(rawSrc)) {
      return `<img${pre}${post}>`;
    }
    try {
      const resolved = new URL(rawSrc, baseUrl);
      if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') {
        return `<img${pre}${post}>`;
      }
      const safe = resolved.toString().replace(/"/g, '&quot;');
      return `<img${pre} src="${safe}"${post}>`;
    } catch {
      return `<img${pre}${post}>`;
    }
  });

  return html.trim();
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function stripTags(html: string): string {
  return decodeBasicEntities(html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
}

const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function collectFilesRecursive(baseDir: string, currentDir = baseDir): { relPath: string; content: Buffer }[] {
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  const files: { relPath: string; content: Buffer }[] = [];
  for (const entry of entries) {
    const full = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectFilesRecursive(baseDir, full));
    } else if (entry.isFile()) {
      const rel = path.relative(baseDir, full).split(path.sep).join('/');
      files.push({ relPath: `dionisio-rs/${rel}`, content: fs.readFileSync(full) });
    }
  }
  return files;
}

function buildZipBufferFromDir(dirPath: string): Buffer {
  const files = collectFilesRecursive(dirPath).sort((a, b) => a.relPath.localeCompare(b.relPath));
  const localChunks: Buffer[] = [];
  const centralChunks: Buffer[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = Buffer.from(file.relPath, 'utf8');
    const dataBytes = file.content;
    const crc = crc32(dataBytes);

    const local = Buffer.alloc(30 + nameBytes.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0x5421, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(dataBytes.length, 18);
    local.writeUInt32LE(dataBytes.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    local.writeUInt16LE(0, 28);
    nameBytes.copy(local, 30);

    const central = Buffer.alloc(46 + nameBytes.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0x5421, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(dataBytes.length, 20);
    central.writeUInt32LE(dataBytes.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    nameBytes.copy(central, 46);

    localChunks.push(local, dataBytes);
    centralChunks.push(central);
    offset += local.length + dataBytes.length;
  }

  const centralBuf = Buffer.concat(centralChunks);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);

  return Buffer.concat([...localChunks, centralBuf, end]);
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '100kb' }));

app.get('/api/download/dionisio-rs.zip', (_req: Request, res: Response) => {
  const workspaceDir = path.resolve(__dirname, 'dionisio-rs');
  if (!fs.existsSync(workspaceDir)) {
    res.status(404).json({ error: 'Workspace dionisio-rs no encontrado.' });
    return;
  }
  try {
    const zipBuffer = buildZipBufferFromDir(workspaceDir);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="dionisio-rs.zip"');
    res.setHeader('Content-Length', String(zipBuffer.length));
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(zipBuffer);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error generando dionisio-rs.zip.';
    res.status(500).json({ error: msg });
  }
});

app.get('/api/fetch-page', async (req: Request, res: Response) => {
  const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
  if (!rawUrl || rawUrl.length > 2048) {
    res.status(400).json({ error: 'Proporciona una URL válida.' });
    return;
  }

  const startedAt = Date.now();
  try {
    const { response, finalUrl } = await safeFetch(
      rawUrl,
      'text/html,application/xhtml+xml,text/plain;q=0.8,*/*;q=0.1',
      FETCH_TIMEOUT_MS,
    );

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    if (
      contentType &&
      !contentType.includes('text/html') &&
      !contentType.includes('application/xhtml+xml') &&
      !contentType.includes('text/plain')
    ) {
      res.status(415).json({ error: `Tipo de contenido no soportado (${contentType.split(';')[0]}).` });
      return;
    }

    const { text: rawHtml, byteSize, truncated } = await readTextCapped(response, MAX_HTML_BYTES);
    const title = extractTitle(rawHtml) || new URL(finalUrl).hostname;
    const { inlineCss, styleUrls } = extractStylesAndLinks(rawHtml, finalUrl);

    let externalCssCount = 0;
    const cssParts: string[] = [];
    if (inlineCss) cssParts.push(inlineCss);

    const cssResults = await Promise.allSettled(
      styleUrls.map(async (cssUrl) => {
        const fetched = await safeFetch(cssUrl, 'text/css,*/*;q=0.1', CSS_TIMEOUT_MS);
        if (!fetched.response.ok) return '';
        const ct = (fetched.response.headers.get('content-type') || '').toLowerCase();
        if (ct && !ct.includes('text/css') && !ct.includes('text/plain')) return '';
        const { text } = await readTextCapped(fetched.response, MAX_CSS_BYTES);
        return text;
      }),
    );
    for (const r of cssResults) {
      if (r.status === 'fulfilled' && r.value.trim()) {
        cssParts.push(r.value);
        externalCssCount++;
      }
    }

    const cleanHtml = contentType.includes('text/plain')
      ? `<pre>${escapeHtml(rawHtml)}</pre>`
      : sanitizeAndResolveHtml(rawHtml, finalUrl);

    res.json({
      url: rawUrl,
      finalUrl,
      statusCode: response.status,
      title,
      html: cleanHtml,
      css: cssParts.join('\n'),
      byteSize,
      truncated,
      cssCount: externalCssCount,
      hasInlineCss: Boolean(inlineCss),
      elapsedMs: Date.now() - startedAt,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'No se pudo cargar la página solicitada.';
    res.status(502).json({ error: message });
  }
});

interface LiveSearchItem {
  title: string;
  url: string;
  snippet: string;
  source: string;
}

app.get('/api/search', async (req: Request, res: Response) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 180) : '';
  if (!q) {
    res.status(400).json({ error: 'Escribe un término de búsqueda.' });
    return;
  }

  const startedAt = Date.now();
  const wikiUrl = `https://es.wikipedia.org/w/api.php?action=query&list=search&format=json&utf8=1&srlimit=6&srsearch=${encodeURIComponent(q)}`;
  const hnUrl = `https://hn.algolia.com/api/v1/search?hitsPerPage=4&query=${encodeURIComponent(q)}`;

  const [wikiSettled, hnSettled] = await Promise.allSettled([
    fetch(wikiUrl, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(6000) }).then((r) =>
      r.ok ? r.json() : null,
    ),
    fetch(hnUrl, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(6000) }).then((r) =>
      r.ok ? r.json() : null,
    ),
  ]);

  const results: LiveSearchItem[] = [];

  if (wikiSettled.status === 'fulfilled' && wikiSettled.value?.query?.search) {
    for (const item of wikiSettled.value.query.search as { title?: string; snippet?: string; pageid?: number }[]) {
      if (!item.title) continue;
      results.push({
        title: item.title,
        url: `https://es.wikipedia.org/wiki/${encodeURIComponent(item.title.replace(/ /g, '_'))}`,
        snippet: stripTags(item.snippet || ''),
        source: 'Wikipedia ES',
      });
    }
  }

  if (hnSettled.status === 'fulfilled' && Array.isArray(hnSettled.value?.hits)) {
    for (const hit of hnSettled.value.hits as { title?: string; url?: string; story_text?: string; objectID?: string }[]) {
      const targetUrl = hit.url || (hit.objectID ? `https://news.ycombinator.com/item?id=${hit.objectID}` : '');
      if (!hit.title || !targetUrl) continue;
      results.push({
        title: hit.title,
        url: targetUrl,
        snippet: stripTags(hit.story_text || `Artículo enlazado desde ${targetUrl}`),
        source: 'Hacker News',
      });
    }
  }

  if (results.length === 0) {
    res.status(502).json({
      error: 'Los proveedores de búsqueda en vivo no respondieron en este momento. Puedes probar escribiendo una URL directa como https://example.com.',
    });
    return;
  }

  res.json({
    query: q,
    results,
    elapsedMs: Date.now() - startedAt,
  });
});

async function startServer() {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get(/^(?!\/api\/).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Dionisio server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
