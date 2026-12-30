/**
 * Parser CSS3 mejorado en TypeScript.
 * Soporta variables `:root` / `var()`, combinadores descendientes e hijo directo (`>`),
 * especificidad (id, class/pseudo, tag), shorthands (incluido `gap`), gradientes, sombras y `!important`.
 * Equivalente a `crates/dionisio-dom/src/parser.rs` en el workspace Rust.
 */

import type {
  AttributeSelector,
  Combinator,
  CssRule,
  Declaration,
  ParsedGradient,
  ParsedShadow,
  Selector,
  SelectorSegment,
  SimpleSelector,
  Specificity,
} from './types';

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

function parseAttributeSelector(raw: string): AttributeSelector | null {
  const inner = raw.trim();
  if (!inner) return null;
  const match = inner.match(/^([a-zA-Z0-9_:-]+)\s*(?:(\|=|~=|\^=|\$=|\*=|=)\s*(?:"([^"]*)"|'([^']*)'|([^\s\]i]+)))?/);
  if (!match) return null;
  const name = match[1].toLowerCase();
  if (!match[2]) return { name };
  const op = match[2] as AttributeSelector['op'];
  const value = match[3] ?? match[4] ?? match[5] ?? '';
  return { name, op, value };
}

export function parseSimpleSelector(raw: string): SimpleSelector {
  const selector: SimpleSelector = { classes: [], attributes: [], pseudoClasses: [] };
  let i = 0;
  const s = raw.trim();

  while (i < s.length) {
    const ch = s[i];
    if (ch === '[') {
      const end = s.indexOf(']', i);
      const attrRaw = end === -1 ? s.slice(i + 1) : s.slice(i + 1, end);
      const parsedAttr = parseAttributeSelector(attrRaw);
      if (parsedAttr) selector.attributes.push(parsedAttr);
      i = end === -1 ? s.length : end + 1;
    } else if (ch === '#') {
      i++;
      let id = '';
      while (i < s.length && /[a-zA-Z0-9_-]/.test(s[i])) id += s[i++];
      if (id) selector.id = id;
    } else if (ch === '.') {
      i++;
      let cls = '';
      while (i < s.length && /[a-zA-Z0-9_-]/.test(s[i])) cls += s[i++];
      if (cls) selector.classes.push(cls);
    } else if (ch === ':') {
      const isDouble = s[i + 1] === ':';
      i += isDouble ? 2 : 1;
      let pseudo = '';
      while (i < s.length && /[a-zA-Z0-9_-]/.test(s[i])) pseudo += s[i++];
      if (s[i] === '(') {
        let depth = 1;
        i++;
        while (i < s.length && depth > 0) {
          if (s[i] === '(') depth++;
          else if (s[i] === ')') depth--;
          i++;
        }
      }
      const pLower = pseudo.toLowerCase();
      if (pLower) {
        if (
          isDouble ||
          pLower === 'before' ||
          pLower === 'after' ||
          pLower.startsWith('-webkit-') ||
          pLower.startsWith('-moz-') ||
          pLower.startsWith('-ms-')
        ) {
          selector.isPseudoElement = true;
        }
        selector.pseudo = pLower;
        selector.pseudoClasses.push(pLower);
      }
    } else if (ch === '*') {
      selector.isUniversal = true;
      i++;
    } else if (/[a-zA-Z0-9_-]/.test(ch)) {
      let tag = '';
      while (i < s.length && /[a-zA-Z0-9_-]/.test(s[i])) tag += s[i++];
      if (tag) selector.tagName = tag.toLowerCase();
    } else {
      i++;
    }
  }

  return selector;
}

export function computeSpecificity(segments: SelectorSegment[]): Specificity {
  let a = 0;
  let b = 0;
  let c = 0;
  for (const seg of segments) {
    if (seg.simple.id) a += 1;
    b += seg.simple.classes.length;
    b += seg.simple.attributes.length;
    if (seg.simple.pseudo && seg.simple.pseudo !== 'root') b += 1;
    if (seg.simple.tagName) c += 1;
  }
  return [a, b, c];
}

export function compareSpecificity(x: Specificity, y: Specificity): number {
  if (x[0] !== y[0]) return x[0] - y[0];
  if (x[1] !== y[1]) return x[1] - y[1];
  return x[2] - y[2];
}

function splitSelectorSegments(raw: string): SelectorSegment[] {
  const normalized = raw.replace(/\s*>\s*/g, ' > ').trim();
  const tokens = normalized.split(/\s+/).filter(Boolean);
  const segments: SelectorSegment[] = [];
  let pendingCombinator: Combinator = 'descendant';

  for (const token of tokens) {
    if (token === '>') {
      pendingCombinator = 'child';
      continue;
    }
    if (token === '+' || token === '~') {
      pendingCombinator = 'descendant';
      continue;
    }
    const simple = parseSimpleSelector(token);
    segments.push({
      simple,
      combinatorToPrev: segments.length > 0 ? pendingCombinator : undefined,
    });
    pendingCombinator = 'descendant';
  }
  return segments;
}

export function parseSelectorList(raw: string): Selector[] {
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const segments = splitSelectorSegments(s);
      return {
        raw: s,
        segments,
        specificity: computeSpecificity(segments),
      };
    })
    .filter((sel) => sel.segments.length > 0);
}

function parseBorderShorthandValue(val: string): { width: string; color: string } {
  const tokens = val.trim().split(/\s+/).filter(Boolean);
  let width = '1px';
  let color = '#cbd5e1';
  for (const t of tokens) {
    if (/^\d+(\.\d+)?(px|em|rem)?$/.test(t)) {
      width = t.endsWith('px') || t.endsWith('em') || t.endsWith('rem') ? t : `${t}px`;
    } else if (t !== 'solid' && t !== 'dashed' && t !== 'dotted' && t !== 'double') {
      color = t;
    }
  }
  return { width, color };
}

export function expandShorthand(name: string, value: string): Declaration[] {
  const prop = name.trim().toLowerCase();
  const val = value.trim();

  if (prop === 'margin' || prop === 'padding') {
    const parts = val.split(/\s+/).filter(Boolean);
    const [t, r = t, b = t, l = r] = parts;
    if (!t) return [];
    return [
      { name: `${prop}-top`, value: t },
      { name: `${prop}-right`, value: r },
      { name: `${prop}-bottom`, value: b },
      { name: `${prop}-left`, value: l },
    ];
  }

  if (prop === 'border') {
    if (val === 'none' || val === '0') {
      return [
        { name: 'border-top-width', value: '0px' },
        { name: 'border-right-width', value: '0px' },
        { name: 'border-bottom-width', value: '0px' },
        { name: 'border-left-width', value: '0px' },
      ];
    }
    const { width, color } = parseBorderShorthandValue(val);
    return [
      { name: 'border-top-width', value: width },
      { name: 'border-right-width', value: width },
      { name: 'border-bottom-width', value: width },
      { name: 'border-left-width', value: width },
      { name: 'border-top-color', value: color },
      { name: 'border-right-color', value: color },
      { name: 'border-bottom-color', value: color },
      { name: 'border-left-color', value: color },
    ];
  }

  if (
    prop === 'border-top' ||
    prop === 'border-right' ||
    prop === 'border-bottom' ||
    prop === 'border-left'
  ) {
    const side = prop.replace('border-', '');
    if (val === 'none' || val === '0') {
      return [{ name: `border-${side}-width`, value: '0px' }];
    }
    const { width, color } = parseBorderShorthandValue(val);
    return [
      { name: `border-${side}-width`, value: width },
      { name: `border-${side}-color`, value: color },
    ];
  }

  if (prop === 'border-color') {
    const parts = val.split(/\s+/).filter(Boolean);
    const [t, r = t, b = t, l = r] = parts;
    return [
      { name: 'border-top-color', value: t },
      { name: 'border-right-color', value: r },
      { name: 'border-bottom-color', value: b },
      { name: 'border-left-color', value: l },
    ];
  }

  if (prop === 'border-width') {
    const parts = val.split(/\s+/).filter(Boolean);
    const [t, r = t, b = t, l = r] = parts;
    return [
      { name: 'border-top-width', value: t },
      { name: 'border-right-width', value: r },
      { name: 'border-bottom-width', value: b },
      { name: 'border-left-width', value: l },
    ];
  }

  if (prop === 'background') {
    if (val.includes('gradient(')) {
      return [{ name: 'background-image', value: val }];
    }
    const ldMatch = val.match(/light-dark\(\s*([^,]+)\s*,/i);
    if (ldMatch) {
      return [{ name: 'background-color', value: ldMatch[1].trim() }];
    }
    const colorMatch = val.match(/rgba?\([^)]+\)|#[0-9a-fA-F]{3,8}|\b(?:white|black|transparent|inherit|gray|grey|red|blue|green|orange|yellow|purple)\b/i);
    if (colorMatch) {
      return [{ name: 'background-color', value: colorMatch[0] }];
    }
    if (!val.includes('url(')) {
      return [{ name: 'background-color', value: val }];
    }
    return [];
  }

  if (prop === 'font') {
    const out: Declaration[] = [];
    const sizeMatch = val.match(/(\d+(?:\.\d+)?(?:px|pt|rem|em))(?:\s*\/\s*(\d+(?:\.\d+)?(?:px|em|rem)?))?/i);
    if (sizeMatch) {
      const sz = sizeMatch[1].endsWith('pt')
        ? `${(parseFloat(sizeMatch[1]) * 1.333).toFixed(1)}px`
        : sizeMatch[1];
      out.push({ name: 'font-size', value: sz });
      if (sizeMatch[2]) out.push({ name: 'line-height', value: sizeMatch[2] });
      const after = val.slice((sizeMatch.index ?? 0) + sizeMatch[0].length).trim();
      if (after) out.push({ name: 'font-family', value: after });
    }
    if (/\bbold\b|\b700\b/i.test(val)) out.push({ name: 'font-weight', value: '700' });
    else if (/\b600\b/i.test(val)) out.push({ name: 'font-weight', value: '600' });
    return out;
  }

  if (prop === 'flex') {
    return [{ name: 'flex-grow', value: val.split(/\s+/)[0] || '1' }];
  }

  if (prop === 'gap') {
    const parts = val.split(/\s+/).filter(Boolean);
    const rowGap = parts[0] ?? '0px';
    const colGap = parts[1] ?? rowGap;
    return [
      { name: 'gap', value: rowGap },
      { name: 'row-gap', value: rowGap },
      { name: 'column-gap', value: colGap },
    ];
  }

  return [{ name: prop, value: val }];
}

export function parseDeclarations(block: string): Declaration[] {
  const result: Declaration[] = [];
  // Dividir por ';' ignorando paréntesis (p. ej. rgba / linear-gradient)
  const items: string[] = [];
  let buf = '';
  let parenDepth = 0;
  for (let i = 0; i < block.length; i++) {
    const ch = block[i];
    if (ch === '(') parenDepth++;
    else if (ch === ')' && parenDepth > 0) parenDepth--;
    if (ch === ';' && parenDepth === 0) {
      items.push(buf);
      buf = '';
    } else {
      buf += ch;
    }
  }
  if (buf.trim()) items.push(buf);

  for (const item of items) {
    const colon = item.indexOf(':');
    if (colon === -1) continue;
    const rawName = item.slice(0, colon).trim().toLowerCase();
    let rawValue = item.slice(colon + 1).trim();
    if (!rawName || !rawValue) continue;
    let important = false;
    if (rawValue.endsWith('!important')) {
      important = true;
      rawValue = rawValue.slice(0, -10).trim();
    }
    if (rawName.startsWith('--')) {
      result.push({ name: rawName, value: rawValue, important });
    } else {
      for (const decl of expandShorthand(rawName, rawValue)) {
        result.push({ ...decl, important });
      }
    }
  }
  return result;
}

export function parseCss(source: string): CssRule[] {
  const clean = stripComments(source);
  const rules: CssRule[] = [];
  let i = 0;
  let order = 0;

  while (i < clean.length && rules.length < 3000) {
    while (i < clean.length && /\s/.test(clean[i])) i++;
    if (i >= clean.length) break;

    const openBrace = clean.indexOf('{', i);
    if (openBrace === -1) break;
    const selectorText = clean.slice(i, openBrace).trim();

    if (selectorText.startsWith('@')) {
      let depth = 1;
      i = openBrace + 1;
      while (i < clean.length && depth > 0) {
        if (clean[i] === '{') depth++;
        else if (clean[i] === '}') depth--;
        i++;
      }
      continue;
    }

    const closeBrace = clean.indexOf('}', openBrace + 1);
    if (closeBrace === -1) break;
    const declText = clean.slice(openBrace + 1, closeBrace);
    const selectors = parseSelectorList(selectorText);
    const declarations = parseDeclarations(declText);

    if (selectors.length > 0 && declarations.length > 0) {
      rules.push({ selectors, declarations, order: order++ });
    }
    i = closeBrace + 1;
  }

  return rules;
}

export function parsePx(value: string | undefined, base = 16): number {
  if (!value) return 0;
  const v = value.trim().toLowerCase();
  if (v === 'auto' || v === 'none' || v === '0') return 0;
  if (v.startsWith('calc(')) return 0;
  if (v.endsWith('px')) return parseFloat(v) || 0;
  if (v.endsWith('pt')) return (parseFloat(v) || 0) * 1.333;
  if (v.endsWith('vw')) return ((parseFloat(v) || 0) * 6.2);
  if (v.endsWith('vh')) return ((parseFloat(v) || 0) * 5.0);
  if (v.endsWith('rem') || v.endsWith('em')) return (parseFloat(v) || 0) * base;
  const num = parseFloat(v);
  return Number.isFinite(num) ? num : 0;
}

export function parseBoxShadow(raw: string | undefined): ParsedShadow | null {
  if (!raw || raw === 'none') return null;
  const s = raw.trim();
  // Extraer color rgba/rgb/hex al final o inicio
  const colorMatch = s.match(/rgba?\([^)]+\)|#[0-9a-fA-F]{3,8}/);
  const color = colorMatch ? colorMatch[0] : 'rgba(15, 23, 42, 0.12)';
  const withoutColor = s.replace(color, '').trim();
  const nums = withoutColor
    .split(/\s+/)
    .map((t) => parsePx(t, 16))
    .filter((n) => Number.isFinite(n));
  return {
    offsetX: nums[0] ?? 0,
    offsetY: nums[1] ?? 2,
    blur: nums[2] ?? 6,
    color,
  };
}

export function parseLinearGradient(raw: string | undefined): ParsedGradient | null {
  if (!raw || !raw.includes('linear-gradient(')) return null;
  const start = raw.indexOf('linear-gradient(') + 16;
  const end = raw.lastIndexOf(')');
  if (end <= start) return null;
  const inner = raw.slice(start, end);

  // Separar por ',' respetando rgba(...)
  const parts: string[] = [];
  let buf = '';
  let depth = 0;
  for (const ch of inner) {
    if (ch === '(') depth++;
    else if (ch === ')' && depth > 0) depth--;
    if (ch === ',' && depth === 0) {
      parts.push(buf.trim());
      buf = '';
    } else {
      buf += ch;
    }
  }
  if (buf.trim()) parts.push(buf.trim());
  if (parts.length < 2) return null;

  let angleDeg = 180;
  let stopStart = 0;
  const first = parts[0].toLowerCase();
  if (first.endsWith('deg')) {
    angleDeg = parseFloat(first) || 180;
    stopStart = 1;
  } else if (first === 'to right') {
    angleDeg = 90;
    stopStart = 1;
  } else if (first === 'to bottom') {
    angleDeg = 180;
    stopStart = 1;
  } else if (first === 'to left') {
    angleDeg = 270;
    stopStart = 1;
  } else if (first === 'to top') {
    angleDeg = 0;
    stopStart = 1;
  }

  const stops = parts
    .slice(stopStart)
    .map((st) => st.replace(/\s+\d+%$/, '').trim())
    .filter(Boolean);

  if (stops.length < 2) return null;
  return { angleDeg, stops };
}
