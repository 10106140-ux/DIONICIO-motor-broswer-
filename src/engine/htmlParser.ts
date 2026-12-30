/**
 * Tokenizador y parser HTML5 simplificado en TypeScript.
 * Equivalente directo a `crates/dionisio-dom/src/parser.rs` en el workspace Rust.
 */

import type { DomNode, HtmlToken } from './types';

const VOID_ELEMENTS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
  'link', 'meta', 'param', 'source', 'track', 'wbr',
]);

const RAW_TEXT_ELEMENTS = new Set(['style', 'script', 'noscript', 'template']);

const BLOCK_CLOSES_P = new Set([
  'address', 'article', 'aside', 'blockquote', 'details', 'div', 'dl', 'fieldset', 'figcaption',
  'figure', 'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hr', 'main', 'nav',
  'ol', 'p', 'pre', 'section', 'table', 'ul',
]);

const MAX_DOM_NODES = 1800;

function decodeEntities(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&middot;/g, '·')
    .replace(/&mdash;/g, '—')
    .replace(/&ndash;/g, '–')
    .replace(/&rarr;/g, '→')
    .replace(/&larr;/g, '←')
    .replace(/&copy;/g, '©')
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : _m;
    })
    .replace(/&#(\d+);/g, (_m, dec: string) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : _m;
    });
}

function parseAttributes(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  let i = 0;
  const len = raw.length;

  while (i < len) {
    while (i < len && /\s/.test(raw[i])) i++;
    if (i >= len || raw[i] === '/') break;

    let name = '';
    while (i < len && !/[\s=/>]/.test(raw[i])) {
      name += raw[i++];
    }
    name = name.toLowerCase();
    if (!name) {
      i++;
      continue;
    }

    while (i < len && /\s/.test(raw[i])) i++;
    let value = '';
    if (i < len && raw[i] === '=') {
      i++;
      while (i < len && /\s/.test(raw[i])) i++;
      if (i < len && (raw[i] === '"' || raw[i] === "'")) {
        const quote = raw[i++];
        while (i < len && raw[i] !== quote) {
          value += raw[i++];
        }
        if (i < len) i++;
      } else {
        while (i < len && !/[\s>]/.test(raw[i])) {
          value += raw[i++];
        }
      }
    }
    attrs[name] = decodeEntities(value);
  }
  return attrs;
}

export function tokenizeHtml(source: string): HtmlToken[] {
  const tokens: HtmlToken[] = [];
  let i = 0;
  const len = source.length;

  while (i < len) {
    if (source[i] === '<') {
      // Doctype
      if (source.slice(i, i + 9).toLowerCase() === '<!doctype') {
        const end = source.indexOf('>', i);
        i = end === -1 ? len : end + 1;
        continue;
      }

      // Comentario
      if (source.slice(i, i + 4) === '<!--') {
        const end = source.indexOf('-->', i + 4);
        const value = end === -1 ? source.slice(i + 4) : source.slice(i + 4, end);
        tokens.push({ type: 'comment', value: value.trim() });
        i = end === -1 ? len : end + 3;
        continue;
      }

      // Etiqueta de cierre
      if (source[i + 1] === '/') {
        const end = source.indexOf('>', i + 2);
        const name = (end === -1 ? source.slice(i + 2) : source.slice(i + 2, end)).trim().toLowerCase();
        if (name) {
          tokens.push({ type: 'endTag', name });
        }
        i = end === -1 ? len : end + 1;
        continue;
      }

      // Etiqueta de apertura o autocierre
      const end = source.indexOf('>', i + 1);
      if (end === -1) break;
      const inner = source.slice(i + 1, end).trim();
      const selfClosing = inner.endsWith('/');
      const content = selfClosing ? inner.slice(0, -1).trim() : inner;

      let nameEnd = 0;
      while (nameEnd < content.length && !/[\s/]/.test(content[nameEnd])) {
        nameEnd++;
      }
      const tagName = content.slice(0, nameEnd).toLowerCase();
      const attrRaw = content.slice(nameEnd);

      if (tagName) {
        const attributes = parseAttributes(attrRaw);
        const isVoid = selfClosing || VOID_ELEMENTS.has(tagName);
        tokens.push({
          type: isVoid ? 'selfClosing' : 'startTag',
          name: tagName,
          attributes,
        });
        i = end + 1;

        // Para <style> y <script>, leer texto crudo hasta la etiqueta de cierre
        if (!isVoid && RAW_TEXT_ELEMENTS.has(tagName)) {
          const closePattern = `</${tagName}`;
          const lowerSource = source.toLowerCase();
          const closeIdx = lowerSource.indexOf(closePattern, i);
          if (closeIdx !== -1) {
            const rawText = source.slice(i, closeIdx);
            if (rawText.trim()) {
              tokens.push({ type: 'text', value: rawText });
            }
            const closeEnd = source.indexOf('>', closeIdx);
            tokens.push({ type: 'endTag', name: tagName });
            i = closeEnd === -1 ? len : closeEnd + 1;
          } else {
            const rawText = source.slice(i);
            if (rawText.trim()) {
              tokens.push({ type: 'text', value: rawText });
            }
            i = len;
          }
        }
        continue;
      }
      i = end + 1;
    } else {
      const nextTag = source.indexOf('<', i);
      const raw = nextTag === -1 ? source.slice(i) : source.slice(i, nextTag);
      i = nextTag === -1 ? len : nextTag;
      if (raw.length > 0) {
        tokens.push({ type: 'text', value: decodeEntities(raw) });
      }
    }
  }

  return tokens;
}

export function buildDom(tokens: HtmlToken[]): { root: DomNode; nodeCount: number; inlineCss: string } {
  let nextId = 1;
  const cssChunks: string[] = [];

  const root: DomNode = {
    id: nextId++,
    kind: 'element',
    tagName: 'document',
    attributes: {},
    children: [],
  };

  const stack: DomNode[] = [root];

  for (const token of tokens) {
    const parent = stack[stack.length - 1];

    if (token.type === 'comment') {
      parent.children.push({
        id: nextId++,
        kind: 'comment',
        attributes: {},
        text: token.value ?? '',
        children: [],
      });
      continue;
    }

    if (token.type === 'text') {
      if (nextId > MAX_DOM_NODES) continue;
      const value = token.value ?? '';
      if (parent.tagName === 'style') {
        cssChunks.push(value);
        parent.children.push({
          id: nextId++,
          kind: 'text',
          attributes: {},
          text: value,
          children: [],
        });
        continue;
      }
      if (parent.tagName === 'script' || parent.tagName === 'noscript' || parent.tagName === 'template') {
        continue;
      }
      // Colapsar nodos de puro espacio en blanco fuera de <pre>
      const inPre = stack.some((n) => n.tagName === 'pre' || n.tagName === 'code');
      const normalized = inPre ? value : value.replace(/\s+/g, ' ');
      if (inPre ? normalized.length > 0 : normalized.trim().length > 0) {
        parent.children.push({
          id: nextId++,
          kind: 'text',
          attributes: {},
          text: normalized,
          children: [],
        });
      }
      continue;
    }

    if (token.type === 'startTag' || token.type === 'selfClosing') {
      if (nextId > MAX_DOM_NODES) continue;
      const tag = token.name ?? 'div';

      // Cierre implícito HTML5 común en páginas reales
      if (BLOCK_CLOSES_P.has(tag)) {
        for (let j = stack.length - 1; j > 0; j--) {
          if (stack[j].tagName === 'p') {
            stack.length = j;
            break;
          }
          if (stack[j].tagName === 'div' || stack[j].tagName === 'td' || stack[j].tagName === 'th') {
            break;
          }
        }
      }
      if (tag === 'li' && stack[stack.length - 1].tagName === 'li') {
        stack.pop();
      } else if ((tag === 'td' || tag === 'th') && (stack[stack.length - 1].tagName === 'td' || stack[stack.length - 1].tagName === 'th')) {
        stack.pop();
      } else if (tag === 'tr') {
        for (let j = stack.length - 1; j > 0; j--) {
          if (stack[j].tagName === 'tr') {
            stack.length = j;
            break;
          }
          if (stack[j].tagName === 'table') break;
        }
      }

      const activeParent = stack[stack.length - 1];
      const node: DomNode = {
        id: nextId++,
        kind: 'element',
        tagName: tag,
        attributes: token.attributes ?? {},
        children: [],
      };
      activeParent.children.push(node);
      if (token.type === 'startTag') {
        stack.push(node);
      }
      continue;
    }

    if (token.type === 'endTag' && token.name) {
      // Buscar el elemento abierto correspondiente desde la cima
      for (let j = stack.length - 1; j > 0; j--) {
        if (stack[j].tagName === token.name) {
          stack.length = j;
          break;
        }
      }
    }
  }

  return {
    root,
    nodeCount: nextId - 1,
    inlineCss: cssChunks.join('\n'),
  };
}
