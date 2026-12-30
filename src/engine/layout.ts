/**
 * Motor de Layout avanzado de Dionisio:
 * CSS Box Model, Block, Inline-Block, Decorated Inline, Flexbox (row/column/wrap/justify/align),
 * CSS Grid (`repeat(N, ...)`, `auto-fit`/`auto-fill`, `minmax()`, `grid-column: span N`, `row-gap`/`column-gap`),
 * Subgrid real (`grid-template-columns: subgrid` y alineación por filas `grid-template-rows: subgrid`),
 * Tablas (`table`/`tr`/`th`/`td`), Listas (`ul`/`ol`/`li`), Inputs interactivos y ajuste de línea real con Canvas.
 * Equivalente a `crates/dionisio-layout/src/engine.rs` en el workspace Rust.
 */

import { parsePx } from './cssParser';
import type { BoxType, Dimensions, EdgeSizes, LayoutBox, StyledNode, TextLine } from './types';

function emptyEdges(): EdgeSizes {
  return { top: 0, right: 0, bottom: 0, left: 0 };
}

function emptyDimensions(): Dimensions {
  return {
    content: { x: 0, y: 0, width: 0, height: 0 },
    padding: emptyEdges(),
    border: emptyEdges(),
    margin: emptyEdges(),
  };
}

function getProp(node: StyledNode | null, name: string, fallback = ''): string {
  return node?.specifiedValues[name] ?? fallback;
}

const INLINE_TAGS = new Set([
  'a', 'span', 'strong', 'b', 'em', 'i', 'code', 'kbd', 'mark', 'small', 'sub', 'sup', 'label', 'abbr', 'cite', 'font', 'br', 'img', 'time', 'var', 'q', 's', 'u',
]);

const BLOCK_CHILD_TAGS = new Set([
  'div', 'section', 'article', 'main', 'header', 'footer', 'nav', 'aside', 'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'table', 'blockquote', 'pre', 'figure',
]);

function hasBlockChild(styled: StyledNode): boolean {
  return styled.children.some((c) => {
    if (c.node.kind !== 'element') return false;
    const t = c.node.tagName ?? '';
    if (BLOCK_CHILD_TAGS.has(t)) return true;
    const d = getProp(c, 'display');
    return d === 'block' || d === 'flex' || d === 'grid' || d === 'table';
  });
}

function getBoxType(styled: StyledNode): BoxType {
  if (styled.node.kind === 'text') return 'text';
  const tag = styled.node.tagName ?? '';
  if (tag === 'input') return 'input';
  const fallback = INLINE_TAGS.has(tag) ? 'inline' : 'block';
  const display = getProp(styled, 'display', fallback);
  if (display === 'grid' || display === 'inline-grid') return 'grid';
  if (display === 'flex' || display === 'inline-flex') return 'flex';
  if (display === 'table') return 'table';
  if (display === 'table-row') return 'table-row';
  if (display === 'table-cell') return 'table-cell';
  if (display === 'list-item') return 'list-item';
  if (display === 'inline-block') return 'inline-block';
  if (tag === 'a' && hasBlockChild(styled)) return 'block';
  if (display === 'inline') return 'inline';
  return 'block';
}

function parseFontWeight(raw: string): number {
  if (raw === 'bold' || raw === 'bolder') return 700;
  if (raw === 'semibold') return 600;
  if (raw === 'medium') return 500;
  const num = parseInt(raw, 10);
  return Number.isFinite(num) ? num : 400;
}

function applyTextTransform(text: string, transform: string): string {
  if (transform === 'uppercase') return text.toUpperCase();
  if (transform === 'lowercase') return text.toLowerCase();
  if (transform === 'capitalize') {
    return text.replace(/\b\p{L}/gu, (c) => c.toUpperCase());
  }
  return text;
}

function resolveFontInfo(styled: StyledNode | null) {
  const fontSize = Math.max(10, parsePx(getProp(styled, 'font-size', '14.5px'), 14.5));
  const fontWeight = parseFontWeight(getProp(styled, 'font-weight', '400'));
  const fontStyle = getProp(styled, 'font-style', 'normal') === 'italic' ? 'italic' : 'normal';
  const fontFamily = getProp(styled, 'font-family', '"DM Sans", system-ui, sans-serif');
  const rawLineHeight = getProp(styled, 'line-height', '1.5');
  const lineHeight = rawLineHeight.endsWith('px')
    ? parseFloat(rawLineHeight)
    : fontSize * (parseFloat(rawLineHeight) || 1.5);
  const color = getProp(styled, 'color', '#0f172a');
  const bgColor = getProp(styled, 'background-color');
  const padX = parsePx(getProp(styled, 'padding-left'), fontSize);
  const padY = parsePx(getProp(styled, 'padding-top'), fontSize);
  const radius = parsePx(getProp(styled, 'border-radius'), fontSize);
  const underline = getProp(styled, 'text-decoration', '').includes('underline');
  const letterSpacing = parsePx(getProp(styled, 'letter-spacing'), fontSize);
  const textTransform = getProp(styled, 'text-transform', 'none');
  const whiteSpace = getProp(styled, 'white-space', 'normal');
  const rawOpacity = getProp(styled, 'opacity', '1');
  const opacity = Number.isFinite(parseFloat(rawOpacity)) ? Math.max(0, Math.min(1, parseFloat(rawOpacity))) : 1;
  const font = `${fontStyle} ${fontWeight} ${fontSize}px ${fontFamily}`;
  return {
    fontSize,
    fontWeight,
    fontStyle,
    fontFamily,
    lineHeight,
    color,
    bgColor: bgColor && bgColor !== 'transparent' ? bgColor : undefined,
    padX,
    padY,
    radius,
    underline,
    letterSpacing,
    textTransform,
    whiteSpace,
    opacity,
    font,
  };
}

function borderBox(d: Dimensions) {
  return {
    x: d.content.x - d.padding.left - d.border.left,
    y: d.content.y - d.padding.top - d.border.top,
    width: d.content.width + d.padding.left + d.padding.right + d.border.left + d.border.right,
    height: d.content.height + d.padding.top + d.padding.bottom + d.border.top + d.border.bottom,
  };
}

function marginBoxHeight(d: Dimensions): number {
  return (
    d.content.height +
    d.padding.top +
    d.padding.bottom +
    d.border.top +
    d.border.bottom +
    d.margin.top +
    d.margin.bottom
  );
}

function marginBoxWidth(d: Dimensions): number {
  return (
    d.content.width +
    d.padding.left +
    d.padding.right +
    d.border.left +
    d.border.right +
    d.margin.left +
    d.margin.right
  );
}

function shiftBox(box: LayoutBox, dx: number, dy: number) {
  if (dx === 0 && dy === 0) return;
  box.dimensions.content.x += dx;
  box.dimensions.content.y += dy;
  if (box.lines) {
    for (const line of box.lines) {
      line.x += dx;
      line.y += dy;
    }
  }
  for (const child of box.children) {
    shiftBox(child, dx, dy);
  }
}

interface InlineSegment {
  text: string;
  styled: StyledNode;
  inlineStyled?: StyledNode;
  href?: string;
  action?: string;
}

function collectInlineSegments(
  styled: StyledNode,
  currentHref?: string,
  currentAction?: string,
  inlineAncestor?: StyledNode,
): InlineSegment[] {
  const href = styled.node.tagName === 'a' ? styled.node.attributes.href : currentHref;
  const action = styled.node.attributes['data-action'] ?? currentAction;
  const hasInlineBox =
    styled.node.kind === 'element' &&
    Boolean(getProp(styled, 'background-color')) &&
    getProp(styled, 'background-color') !== 'transparent';
  const nextInline = hasInlineBox ? styled : inlineAncestor;

  if (styled.node.kind === 'element' && styled.node.tagName === 'br') {
    return [{ text: '\n', styled, inlineStyled: undefined, href, action }];
  }
  if (styled.node.kind === 'element' && styled.node.tagName === 'img') {
    const w = parseInt(styled.node.attributes.width || '', 10);
    const h = parseInt(styled.node.attributes.height || '', 10);
    const alt = (styled.node.attributes.alt || '').trim();
    if (!alt || (w > 0 && w <= 2) || (h > 0 && h <= 2)) return [];
    return [{ text: ` [img: ${alt.slice(0, 32)}] `, styled, inlineStyled: nextInline, href, action }];
  }

  if (styled.node.kind === 'text') {
    return [{ text: styled.node.text ?? '', styled, inlineStyled: nextInline, href, action }];
  }
  const out: InlineSegment[] = [];
  for (const child of styled.children) {
    out.push(...collectInlineSegments(child, href, action, nextInline));
  }
  return out;
}

function measureTextWidth(
  text: string,
  font: string,
  fontSize: number,
  letterSpacing: number,
  ctx: CanvasRenderingContext2D | null,
): number {
  if (!text) return 0;
  const base = ctx ? ((ctx.font = font), ctx.measureText(text).width) : text.length * fontSize * 0.56;
  return base + (letterSpacing !== 0 ? Math.max(0, text.length - 1) * letterSpacing : 0);
}

function wrapInlineSegments(
  segments: InlineSegment[],
  x: number,
  y: number,
  maxWidth: number,
  textAlign: string,
  ctx: CanvasRenderingContext2D | null,
  isPre: boolean,
): { lines: TextLine[]; totalHeight: number } {
  const lines: TextLine[] = [];
  let cursorY = y;

  if (isPre) {
    for (const seg of segments) {
      const info = resolveFontInfo(seg.styled);
      const rawLines = seg.text.split('\n');
      for (const rawLine of rawLines) {
        const display = applyTextTransform(rawLine, info.textTransform);
        const w = measureTextWidth(display, info.font, info.fontSize, info.letterSpacing, ctx);
        lines.push({
          text: display,
          x,
          y: cursorY,
          width: w,
          height: info.lineHeight,
          font: info.font,
          fontSize: info.fontSize,
          fontWeight: info.fontWeight,
          fontStyle: info.fontStyle,
          fontFamily: info.fontFamily,
          color: info.color,
          underline: info.underline,
          letterSpacing: info.letterSpacing,
          opacity: info.opacity,
          href: seg.href,
          action: seg.action,
          nodeId: seg.styled.node.id,
        });
        cursorY += info.lineHeight;
      }
    }
    return { lines, totalHeight: Math.max(0, cursorY - y) };
  }

  interface WordToken {
    text: string;
    width: number;
    info: ReturnType<typeof resolveFontInfo>;
    inlineInfo: ReturnType<typeof resolveFontInfo> | null;
    href?: string;
    action?: string;
    nodeId: number;
    isSpace: boolean;
    padX: number;
    padY: number;
  }

  const words: WordToken[] = [];
  for (const seg of segments) {
    const info = resolveFontInfo(seg.styled);
    if (seg.text === '\n') {
      words.push({
        text: '\n',
        width: 0,
        info,
        inlineInfo: null,
        href: seg.href,
        action: seg.action,
        nodeId: seg.styled.node.id,
        isSpace: false,
        padX: 0,
        padY: 0,
      });
      continue;
    }
    const inlineInfo = seg.inlineStyled ? resolveFontInfo(seg.inlineStyled) : null;
    const isNowrap = info.whiteSpace === 'nowrap';
    const transformed = applyTextTransform(seg.text, info.textTransform);
    const parts = isNowrap ? [transformed] : transformed.split(/(\s+)/);
    for (const part of parts) {
      if (!part) continue;
      const isSpace = !isNowrap && /^\s+$/.test(part);
      const text = isSpace ? ' ' : part;
      const padX = !isSpace && inlineInfo ? inlineInfo.padX : 0;
      const padY = !isSpace && inlineInfo ? inlineInfo.padY : 0;
      const width =
        measureTextWidth(text, info.font, info.fontSize, info.letterSpacing, ctx) + padX * 2;
      words.push({
        text,
        width,
        info,
        inlineInfo,
        href: seg.href,
        action: seg.action,
        nodeId: seg.inlineStyled?.node.id ?? seg.styled.node.id,
        isSpace,
        padX,
        padY,
      });
    }
  }

  const safeMaxWidth = Math.max(24, maxWidth);
  let currentLine: WordToken[] = [];
  let currentWidth = 0;

  const flushLine = () => {
    while (currentLine.length > 0 && currentLine[0].isSpace) {
      currentWidth -= currentLine.shift()!.width;
    }
    while (currentLine.length > 0 && currentLine[currentLine.length - 1].isSpace) {
      currentWidth -= currentLine.pop()!.width;
    }
    if (currentLine.length === 0) return;

    const lineHeight = Math.max(...currentLine.map((w) => w.info.lineHeight + w.padY * 1.4));
    let offsetX = x;
    if (textAlign === 'center') {
      offsetX = x + Math.max(0, (safeMaxWidth - currentWidth) / 2);
    } else if (textAlign === 'right') {
      offsetX = x + Math.max(0, safeMaxWidth - currentWidth);
    }

    let runX = offsetX;
    for (const token of currentLine) {
      const prev = lines[lines.length - 1];
      const bg = !token.isSpace && token.inlineInfo?.bgColor ? token.inlineInfo.bgColor : undefined;
      if (
        prev &&
        prev.y === cursorY &&
        prev.font === token.info.font &&
        prev.color === token.info.color &&
        prev.bgColor === bg &&
        prev.href === token.href &&
        prev.action === token.action &&
        prev.nodeId === token.nodeId &&
        prev.letterSpacing === token.info.letterSpacing &&
        !bg
      ) {
        prev.text += token.text;
        prev.width += token.width;
      } else {
        lines.push({
          text: token.text,
          x: runX,
          y: cursorY,
          width: token.width,
          height: lineHeight,
          font: token.info.font,
          fontSize: token.info.fontSize,
          fontWeight: token.info.fontWeight,
          fontStyle: token.info.fontStyle,
          fontFamily: token.info.fontFamily,
          color: token.info.color,
          bgColor: bg,
          padX: token.padX,
          padY: token.padY,
          radius: token.inlineInfo?.radius ?? 0,
          underline: token.info.underline,
          letterSpacing: token.info.letterSpacing,
          opacity: token.info.opacity,
          href: token.href,
          action: token.action,
          nodeId: token.nodeId,
        });
      }
      runX += token.width;
    }
    cursorY += lineHeight;
    currentLine = [];
    currentWidth = 0;
  };

  for (const w of words) {
    if (w.text === '\n') {
      if (currentLine.length > 0) {
        flushLine();
      } else {
        cursorY += w.info.lineHeight * 0.6;
      }
      continue;
    }
    if (w.isSpace && currentLine.length === 0) continue;
    if (!w.isSpace && currentLine.length > 0 && currentWidth + w.width > safeMaxWidth) {
      flushLine();
    }
    currentLine.push(w);
    currentWidth += w.width;
  }
  flushLine();

  return { lines, totalHeight: Math.max(0, cursorY - y) };
}

interface InheritedGridContext {
  tracks: number[];
  columnGap: number;
  rowGap: number;
}

function splitTopLevelTokens(input: string): string[] {
  const tokens: string[] = [];
  let buf = '';
  let depth = 0;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === '(') depth++;
    else if (ch === ')' && depth > 0) depth--;
    if (/\s/.test(ch) && depth === 0) {
      if (buf.trim()) tokens.push(buf.trim());
      buf = '';
    } else {
      buf += ch;
    }
  }
  if (buf.trim()) tokens.push(buf.trim());
  return tokens;
}

function splitTopLevelArgs(input: string): string[] {
  const args: string[] = [];
  let buf = '';
  let depth = 0;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === '(') depth++;
    else if (ch === ')' && depth > 0) depth--;
    if (ch === ',' && depth === 0) {
      args.push(buf.trim());
      buf = '';
    } else {
      buf += ch;
    }
  }
  if (buf.trim()) args.push(buf.trim());
  return args;
}

function extractBalancedParens(raw: string, startIndex: number): { inner: string; endIndex: number } | null {
  if (raw[startIndex] !== '(') return null;
  let depth = 0;
  for (let i = startIndex; i < raw.length; i++) {
    if (raw[i] === '(') depth++;
    else if (raw[i] === ')') {
      depth--;
      if (depth === 0) {
        return { inner: raw.slice(startIndex + 1, i), endIndex: i };
      }
    }
  }
  return null;
}

function expandGridTrackTokens(raw: string, totalWidth: number, colGap: number): string[] {
  const out: string[] = [];
  const topTokens = splitTopLevelTokens(raw);
  for (const token of topTokens) {
    if (token.toLowerCase().startsWith('repeat(')) {
      const paren = extractBalancedParens(token, token.indexOf('('));
      if (!paren) continue;
      const args = splitTopLevelArgs(paren.inner);
      if (args.length < 2) continue;
      const countRaw = args[0].toLowerCase();
      const pattern = args.slice(1).join(' ');
      const patternTokens = splitTopLevelTokens(pattern);
      let count = 1;
      if (countRaw === 'auto-fit' || countRaw === 'auto-fill') {
        const minTrack = parseTrackDefinition(patternTokens[0] ?? '160px', totalWidth);
        const minPx = Math.max(40, minTrack.minPx || 160);
        count = Math.max(1, Math.floor((totalWidth + colGap) / (minPx + colGap)));
      } else {
        count = Math.max(1, parseInt(countRaw, 10) || 1);
      }
      for (let k = 0; k < count; k++) {
        out.push(...patternTokens);
      }
    } else {
      out.push(token);
    }
  }
  return out;
}

interface ParsedTrack {
  minPx: number;
  maxFr: number;
  fixedPx: number | null;
}

function parseTrackDefinition(token: string, totalWidth: number): ParsedTrack {
  const t = token.trim().toLowerCase();
  if (t.startsWith('minmax(')) {
    const paren = extractBalancedParens(t, t.indexOf('('));
    if (paren) {
      const args = splitTopLevelArgs(paren.inner);
      const minArg = args[0] ?? '0px';
      const maxArg = args[1] ?? '1fr';
      const minPx = minArg.endsWith('%')
        ? (totalWidth * (parseFloat(minArg) || 0)) / 100
        : minArg === 'auto' || minArg === 'min-content'
          ? 0
          : parsePx(minArg, 16);
      if (maxArg.endsWith('fr')) {
        return { minPx, maxFr: Math.max(0.1, parseFloat(maxArg) || 1), fixedPx: null };
      }
      if (maxArg.endsWith('%')) {
        const px = Math.max(minPx, (totalWidth * (parseFloat(maxArg) || 0)) / 100);
        return { minPx: px, maxFr: 0, fixedPx: px };
      }
      if (maxArg === 'auto' || maxArg === 'max-content') {
        return { minPx, maxFr: 1, fixedPx: null };
      }
      const maxPx = Math.max(minPx, parsePx(maxArg, 16));
      return { minPx: maxPx, maxFr: 0, fixedPx: maxPx };
    }
  }
  if (t.endsWith('fr')) {
    return { minPx: 0, maxFr: Math.max(0.1, parseFloat(t) || 1), fixedPx: null };
  }
  if (t.endsWith('%')) {
    const px = (totalWidth * (parseFloat(t) || 0)) / 100;
    return { minPx: px, maxFr: 0, fixedPx: px };
  }
  if (t === 'auto') {
    return { minPx: 0, maxFr: 1, fixedPx: null };
  }
  const px = parsePx(t, 16);
  return { minPx: px, maxFr: 0, fixedPx: px };
}

function parseGridTemplateColumns(
  raw: string,
  totalWidth: number,
  colGap: number,
  childCount: number,
  inherited?: InheritedGridContext,
): { tracks: number[]; isSubgrid: boolean; effectiveColGap: number } {
  const s = (raw || '').trim();
  if (s.toLowerCase() === 'subgrid' && inherited && inherited.tracks.length > 0) {
    return {
      tracks: [...inherited.tracks],
      isSubgrid: true,
      effectiveColGap: inherited.columnGap,
    };
  }

  if (!s) {
    const cols = Math.max(1, childCount);
    const w = Math.max(20, (totalWidth - colGap * (cols - 1)) / cols);
    return {
      tracks: Array.from({ length: cols }, () => w),
      isSubgrid: false,
      effectiveColGap: colGap,
    };
  }

  const trackTokens = expandGridTrackTokens(s, totalWidth, colGap);
  if (trackTokens.length === 0) {
    return { tracks: [Math.max(20, totalWidth)], isSubgrid: false, effectiveColGap: colGap };
  }

  const parsed = trackTokens.map((tok) => parseTrackDefinition(tok, totalWidth));
  const totalGap = colGap * Math.max(0, parsed.length - 1);
  const fixedUsed = parsed.reduce((sum, p) => sum + (p.fixedPx ?? 0), 0);
  const totalFr = parsed.reduce((sum, p) => sum + p.maxFr, 0);
  const remaining = Math.max(0, totalWidth - totalGap - fixedUsed);

  // Iterative minmax resolution: clamp flexible tracks whose share falls below minPx
  const resolved = new Array<number>(parsed.length).fill(0);
  const clamped = new Array<boolean>(parsed.length).fill(false);
  let activeFr = totalFr;
  let availableForFr = remaining;

  for (let pass = 0; pass < parsed.length + 1; pass++) {
    let anyClamped = false;
    const frUnit = activeFr > 0 ? availableForFr / activeFr : 0;
    for (let i = 0; i < parsed.length; i++) {
      const p = parsed[i];
      if (p.fixedPx !== null) {
        resolved[i] = p.fixedPx;
      } else if (!clamped[i]) {
        const share = frUnit * p.maxFr;
        if (share < p.minPx) {
          resolved[i] = p.minPx;
          clamped[i] = true;
          activeFr -= p.maxFr;
          availableForFr = Math.max(0, availableForFr - p.minPx);
          anyClamped = true;
        }
      }
    }
    if (!anyClamped) break;
  }

  const finalFrUnit = activeFr > 0 ? availableForFr / activeFr : 0;
  for (let i = 0; i < parsed.length; i++) {
    const p = parsed[i];
    if (p.fixedPx === null && !clamped[i]) {
      resolved[i] = Math.max(p.minPx, finalFrUnit * p.maxFr);
    }
  }

  return { tracks: resolved, isSubgrid: false, effectiveColGap: colGap };
}

function parseGridColumnPlacement(styled: StyledNode, colCount: number): { span: number; startCol: number | null } {
  const raw = getProp(styled, 'grid-column', '').trim().toLowerCase();
  if (!raw || raw === 'auto') return { span: 1, startCol: null };

  const clampSpan = (n: number) => Math.max(1, Math.min(colCount, n));

  if (raw.includes('/')) {
    const [left, right] = raw.split('/').map((s) => s.trim());
    const startNum = parseInt(left, 10);
    const startCol = Number.isFinite(startNum) && startNum >= 1 ? Math.min(colCount - 1, startNum - 1) : null;
    if (right.startsWith('span')) {
      const spanNum = parseInt(right.replace('span', '').trim(), 10);
      return { span: clampSpan(Number.isFinite(spanNum) ? spanNum : 1), startCol };
    }
    const endNum = parseInt(right, 10);
    if (startCol !== null && Number.isFinite(endNum)) {
      const resolvedEnd = endNum === -1 ? colCount : Math.max(startCol + 1, endNum - 1);
      return { span: clampSpan(resolvedEnd - startCol), startCol };
    }
    return { span: 1, startCol };
  }

  if (raw.startsWith('span')) {
    const spanNum = parseInt(raw.replace('span', '').trim(), 10);
    return { span: clampSpan(Number.isFinite(spanNum) ? spanNum : 1), startCol: null };
  }

  const singleStart = parseInt(raw, 10);
  if (Number.isFinite(singleStart) && singleStart >= 1) {
    return { span: 1, startCol: Math.min(colCount - 1, singleStart - 1) };
  }

  return { span: 1, startCol: null };
}

function collectTableRows(tableNode: StyledNode): StyledNode[] {
  const rows: StyledNode[] = [];
  for (const child of tableNode.children) {
    const tag = child.node.tagName;
    if (tag === 'tr') rows.push(child);
    else if (tag === 'thead' || tag === 'tbody' || tag === 'tfoot') {
      for (const grand of child.children) {
        if (grand.node.tagName === 'tr') rows.push(grand);
      }
    }
  }
  return rows;
}

export function buildLayoutTree(
  styleRoot: StyledNode,
  viewportWidth: number,
  ctx: CanvasRenderingContext2D | null,
): { layoutRoot: LayoutBox; boxCount: number } {
  let nextBoxId = 1;

  function applyBoxEdges(box: LayoutBox, styled: StyledNode | null, baseFontSize: number) {
    const d = box.dimensions;
    d.padding = {
      top: parsePx(getProp(styled, 'padding-top'), baseFontSize),
      right: parsePx(getProp(styled, 'padding-right'), baseFontSize),
      bottom: parsePx(getProp(styled, 'padding-bottom'), baseFontSize),
      left: parsePx(getProp(styled, 'padding-left'), baseFontSize),
    };
    d.border = {
      top: parsePx(getProp(styled, 'border-top-width'), baseFontSize),
      right: parsePx(getProp(styled, 'border-right-width'), baseFontSize),
      bottom: parsePx(getProp(styled, 'border-bottom-width'), baseFontSize),
      left: parsePx(getProp(styled, 'border-left-width'), baseFontSize),
    };
    d.margin = {
      top: parsePx(getProp(styled, 'margin-top'), baseFontSize),
      right: parsePx(getProp(styled, 'margin-right'), baseFontSize),
      bottom: parsePx(getProp(styled, 'margin-bottom'), baseFontSize),
      left: parsePx(getProp(styled, 'margin-left'), baseFontSize),
    };
  }

  function measureIntrinsicWidth(styled: StyledNode): number {
    const info = resolveFontInfo(styled);
    const padX =
      parsePx(getProp(styled, 'padding-left'), info.fontSize) +
      parsePx(getProp(styled, 'padding-right'), info.fontSize) +
      parsePx(getProp(styled, 'border-left-width'), info.fontSize) +
      parsePx(getProp(styled, 'border-right-width'), info.fontSize);

    const rawWidth = getProp(styled, 'width');
    if (rawWidth && rawWidth !== 'auto' && !rawWidth.endsWith('%')) {
      return parsePx(rawWidth, info.fontSize);
    }

    if (styled.node.kind === 'text') {
      const txt = applyTextTransform(styled.node.text ?? '', info.textTransform);
      return measureTextWidth(txt, info.font, info.fontSize, info.letterSpacing, ctx);
    }

    let total = 0;
    for (const c of styled.children) {
      const cType = getBoxType(c);
      if (cType === 'text' || cType === 'inline') {
        total += measureIntrinsicWidth(c);
      } else {
        total = Math.max(total, measureIntrinsicWidth(c));
      }
    }
    return total + padX;
  }

  function layoutNode(
    styled: StyledNode,
    containerX: number,
    containerY: number,
    containerWidth: number,
    explicitWidth?: number,
    parentHref?: string,
    parentAction?: string,
    listMarker?: string,
    inheritedGrid?: InheritedGridContext,
  ): LayoutBox {
    const boxType = getBoxType(styled);
    const box: LayoutBox = {
      id: nextBoxId++,
      boxType,
      dimensions: emptyDimensions(),
      styledNode: styled,
      children: [],
      href: styled.node.tagName === 'a' ? styled.node.attributes.href : parentHref,
      action: styled.node.attributes['data-action'] ?? parentAction,
      inputName: styled.node.tagName === 'input' ? styled.node.attributes.name || 'q' : undefined,
      inputPlaceholder:
        styled.node.tagName === 'input' ? styled.node.attributes.placeholder || '' : undefined,
      listMarker,
    };

    const baseFontSize = Math.max(10, parsePx(getProp(styled, 'font-size', '14.5px'), 14.5));
    applyBoxEdges(box, styled, baseFontSize);

    const d = box.dimensions;
    const rawMarginLeft = getProp(styled, 'margin-left');
    const rawMarginRight = getProp(styled, 'margin-right');
    const rawWidth = getProp(styled, 'width');
    const rawMaxWidth = getProp(styled, 'max-width');
    const rawMinHeight = getProp(styled, 'min-height');

    const horizontalPadBorder =
      d.padding.left + d.padding.right + d.border.left + d.border.right;
    const totalHorizontalExtras = horizontalPadBorder + d.margin.left + d.margin.right;

    let contentWidth: number;
    if (explicitWidth !== undefined) {
      contentWidth = Math.max(20, explicitWidth - totalHorizontalExtras);
    } else if (rawWidth && rawWidth !== 'auto') {
      if (rawWidth.endsWith('%')) {
        const pct = parseFloat(rawWidth) / 100;
        contentWidth = Math.max(20, containerWidth * pct - horizontalPadBorder);
      } else {
        contentWidth = Math.max(20, parsePx(rawWidth, baseFontSize) - horizontalPadBorder);
      }
    } else {
      contentWidth = Math.max(20, containerWidth - totalHorizontalExtras);
    }

    if (rawMaxWidth && rawMaxWidth !== 'none') {
      const maxW = rawMaxWidth.endsWith('%')
        ? containerWidth * (parseFloat(rawMaxWidth) / 100)
        : parsePx(rawMaxWidth, baseFontSize);
      const maxContent = Math.max(20, maxW - horizontalPadBorder);
      if (contentWidth > maxContent) contentWidth = maxContent;
    }

    const outerOccupied = contentWidth + horizontalPadBorder;
    if (rawMarginLeft === 'auto' && rawMarginRight === 'auto' && containerWidth > outerOccupied) {
      const autoM = (containerWidth - outerOccupied) / 2;
      d.margin.left = autoM;
      d.margin.right = autoM;
    }

    d.content.x = containerX + d.margin.left + d.border.left + d.padding.left;
    d.content.y = containerY + d.margin.top + d.border.top + d.padding.top;
    d.content.width = contentWidth;

    const tag = styled.node.tagName;
    if (tag === 'hr') {
      d.content.height = 0;
      return box;
    }

    if (boxType === 'input') {
      const rawH = getProp(styled, 'height');
      d.content.height = rawH ? Math.max(20, parsePx(rawH, baseFontSize) - d.padding.top - d.padding.bottom) : 22;
      return box;
    }

    // 1. CSS Grid y Subgrid (columns + rows)
    if (boxType === 'grid') {
      const fallbackGap = getProp(styled, 'gap', '12px');
      const rawColGap = getProp(styled, 'column-gap', fallbackGap);
      const rawRowGap = getProp(styled, 'row-gap', fallbackGap);
      const parsedColGap = parsePx(rawColGap, baseFontSize);
      const parsedRowGap = parsePx(rawRowGap, baseFontSize);
      const visibleChildren = styled.children.filter((c) => c.node.kind === 'element');

      const { tracks: colWidths, isSubgrid, effectiveColGap } = parseGridTemplateColumns(
        getProp(styled, 'grid-template-columns'),
        d.content.width,
        parsedColGap,
        visibleChildren.length,
        inheritedGrid,
      );
      const rowSubgridSelf = getProp(styled, 'grid-template-rows', '').trim().toLowerCase() === 'subgrid';
      const rowGap = isSubgrid && inheritedGrid ? inheritedGrid.rowGap : parsedRowGap;
      const colGap = effectiveColGap;
      const colCount = Math.max(1, colWidths.length);

      box.gridTracks = [...colWidths];
      box.gridColumnGap = colGap;
      box.gridRowGap = rowGap;
      box.isSubgrid = isSubgrid || rowSubgridSelf;
      box.isRowSubgrid = rowSubgridSelf;

      const syncRowBoxes = (rowBoxes: LayoutBox[], rowMaxH: number) => {
        if (rowBoxes.length === 0) return;

        // Alinear sub-filas internas para hermanos con `grid-template-rows: subgrid`
        const rowSubgridSiblings = rowBoxes.filter(
          (rb) => rb.isRowSubgrid && rb.children.length > 1,
        );
        if (rowSubgridSiblings.length > 1) {
          const maxSubRows = Math.max(...rowSubgridSiblings.map((s) => s.children.length));
          const subRowHeights = new Array<number>(maxSubRows).fill(0);
          for (const sib of rowSubgridSiblings) {
            sib.children.forEach((child, rIdx) => {
              subRowHeights[rIdx] = Math.max(subRowHeights[rIdx], marginBoxHeight(child.dimensions));
            });
          }
          for (const sib of rowSubgridSiblings) {
            const sibGap = sib.gridRowGap ?? rowGap;
            let localY = sib.dimensions.content.y;
            sib.children.forEach((child, rIdx) => {
              const curOuterY =
                child.dimensions.content.y -
                child.dimensions.margin.top -
                child.dimensions.border.top -
                child.dimensions.padding.top;
              shiftBox(child, 0, localY - curOuterY);
              const desiredH = subRowHeights[rIdx];
              const curH = marginBoxHeight(child.dimensions);
              if (curH < desiredH) {
                child.dimensions.content.height += desiredH - curH;
              }
              localY += desiredH + (rIdx < sib.children.length - 1 ? sibGap : 0);
            });
            const newContentH = Math.max(0, localY - sib.dimensions.content.y);
            if (newContentH > sib.dimensions.content.height) {
              sib.dimensions.content.height = newContentH;
            }
          }
        }

        const updatedMaxH = Math.max(
          rowMaxH,
          ...rowBoxes.map((rb) => marginBoxHeight(rb.dimensions)),
        );
        for (const rb of rowBoxes) {
          const curH = marginBoxHeight(rb.dimensions);
          if (curH < updatedMaxH && (getProp(rb.styledNode, 'background-color') || rb.isSubgrid)) {
            rb.dimensions.content.height += updatedMaxH - curH;
          }
        }
        return updatedMaxH;
      };

      let rowY = d.content.y;
      let colCursor = 0;
      let rowBoxes: LayoutBox[] = [];
      let rowMaxH = 0;

      for (const child of visibleChildren) {
        const { span, startCol } = parseGridColumnPlacement(child, colCount);

        if (startCol !== null) {
          if (startCol < colCursor && rowBoxes.length > 0) {
            const synced = syncRowBoxes(rowBoxes, rowMaxH) ?? rowMaxH;
            rowY += synced + rowGap;
            rowBoxes = [];
            rowMaxH = 0;
            colCursor = 0;
          }
          colCursor = startCol;
        } else if (colCursor + span > colCount && rowBoxes.length > 0) {
          const synced = syncRowBoxes(rowBoxes, rowMaxH) ?? rowMaxH;
          rowY += synced + rowGap;
          rowBoxes = [];
          rowMaxH = 0;
          colCursor = 0;
        }

        const effectiveSpan = Math.min(span, colCount - colCursor);
        const childTracks = colWidths.slice(colCursor, colCursor + effectiveSpan);
        const spanWidth =
          childTracks.reduce((sum, w) => sum + w, 0) +
          colGap * Math.max(0, effectiveSpan - 1);

        let colX = d.content.x;
        for (let k = 0; k < colCursor; k++) colX += colWidths[k] + colGap;

        const childBox = layoutNode(
          child,
          colX,
          rowY,
          spanWidth,
          spanWidth,
          box.href,
          box.action,
          undefined,
          { tracks: childTracks, columnGap: colGap, rowGap },
        );
        childBox.gridColumnSpan = effectiveSpan;
        box.children.push(childBox);
        rowBoxes.push(childBox);
        rowMaxH = Math.max(rowMaxH, marginBoxHeight(childBox.dimensions));
        colCursor += effectiveSpan;

        if (colCursor >= colCount) {
          const synced = syncRowBoxes(rowBoxes, rowMaxH) ?? rowMaxH;
          rowY += synced + rowGap;
          rowBoxes = [];
          rowMaxH = 0;
          colCursor = 0;
        }
      }

      if (rowBoxes.length > 0) {
        const synced = syncRowBoxes(rowBoxes, rowMaxH) ?? rowMaxH;
        rowY += synced;
      } else if (visibleChildren.length > 0) {
        rowY -= rowGap;
      }
      d.content.height = Math.max(0, rowY - d.content.y);
    }
    // 2. CSS Tables
    else if (boxType === 'table') {
      const rows = collectTableRows(styled);
      let cursorY = d.content.y;
      let colCount = 1;
      for (const r of rows) {
        const cells = r.children.filter((c) => c.node.tagName === 'td' || c.node.tagName === 'th');
        colCount = Math.max(colCount, cells.length);
      }
      const colW = d.content.width / colCount;
      for (const r of rows) {
        const cells = r.children.filter((c) => c.node.tagName === 'td' || c.node.tagName === 'th');
        const rowBox: LayoutBox = {
          id: nextBoxId++,
          boxType: 'table-row',
          dimensions: emptyDimensions(),
          styledNode: r,
          children: [],
        };
        rowBox.dimensions.content.x = d.content.x;
        rowBox.dimensions.content.y = cursorY;
        rowBox.dimensions.content.width = d.content.width;
        let maxH = 0;
        cells.forEach((cell, idx) => {
          const cellW = getProp(cell, 'width')
            ? getProp(cell, 'width').endsWith('%')
              ? (d.content.width * parseFloat(getProp(cell, 'width'))) / 100
              : parsePx(getProp(cell, 'width'), baseFontSize)
            : colW;
          const cellBox = layoutNode(cell, d.content.x + idx * colW, cursorY, d.content.width, cellW, box.href, box.action);
          rowBox.children.push(cellBox);
          maxH = Math.max(maxH, marginBoxHeight(cellBox.dimensions));
        });
        for (const cb of rowBox.children) {
          const h = marginBoxHeight(cb.dimensions);
          if (h < maxH) cb.dimensions.content.height += maxH - h;
        }
        rowBox.dimensions.content.height = maxH;
        box.children.push(rowBox);
        cursorY += maxH;
      }
      d.content.height = Math.max(0, cursorY - d.content.y);
    }
    // 3. Flexbox (row / column / wrap / justify-content / align-items)
    else if (boxType === 'flex') {
      const flexDir = getProp(styled, 'flex-direction', 'row');
      const flexWrap = getProp(styled, 'flex-wrap', 'nowrap') === 'wrap';
      const gap = parsePx(getProp(styled, 'gap', '10px'), baseFontSize);
      const justify = getProp(styled, 'justify-content', 'flex-start');
      const align = getProp(styled, 'align-items', 'stretch');
      const visibleChildren = styled.children.filter((c) => c.node.kind === 'element');

      if (flexDir === 'column') {
        let cursorY = d.content.y;
        visibleChildren.forEach((child, idx) => {
          const childBox = layoutNode(child, d.content.x, cursorY, d.content.width, undefined, box.href, box.action);
          box.children.push(childBox);
          cursorY += marginBoxHeight(childBox.dimensions) + (idx < visibleChildren.length - 1 ? gap : 0);
        });
        d.content.height = Math.max(0, cursorY - d.content.y);
      } else {
        // Determinar anchos ideales cuando justify/wrap están activos o hay tamaños explícitos
        const useIntrinsic =
          justify === 'center' ||
          justify === 'space-between' ||
          justify === 'flex-end' ||
          flexWrap;

        const childInfos = visibleChildren.map((child) => {
          const wRaw = getProp(child, 'width');
          const hasGrow = parseFloat(getProp(child, 'flex-grow', '0')) > 0;
          if (wRaw && wRaw !== 'auto') {
            const target = wRaw.endsWith('%')
              ? (d.content.width - gap * Math.max(0, visibleChildren.length - 1)) * (parseFloat(wRaw) / 100)
              : parsePx(wRaw, baseFontSize);
            return { child, target, hasGrow };
          }
          if (useIntrinsic && !hasGrow) {
            const intrinsic = Math.min(d.content.width, Math.max(24, measureIntrinsicWidth(child) + 6));
            return { child, target: intrinsic, hasGrow };
          }
          return { child, target: null, hasGrow };
        });

        const unspecified = childInfos.filter((ci) => ci.target === null).length;
        const totalGap = gap * Math.max(0, visibleChildren.length - 1);
        const fixedSum = childInfos.reduce((sum, ci) => sum + (ci.target ?? 0), 0);
        const flexShare =
          unspecified > 0 ? Math.max(40, (d.content.width - totalGap - fixedSum) / unspecified) : 0;

        // Agrupar en líneas (soporta flex-wrap)
        const lines: { box: LayoutBox; width: number }[][] = [[]];
        let lineW = 0;

        for (const info of childInfos) {
          const w = info.target ?? flexShare;
          const curLine = lines[lines.length - 1];
          if (flexWrap && curLine.length > 0 && lineW + gap + w > d.content.width) {
            lines.push([]);
            lineW = 0;
          }
          const cb = layoutNode(info.child, d.content.x, d.content.y, d.content.width, w, box.href, box.action);
          const actualW = marginBoxWidth(cb.dimensions);
          lines[lines.length - 1].push({ box: cb, width: actualW });
          lineW += (lines[lines.length - 1].length > 1 ? gap : 0) + actualW;
        }

        let cursorY = d.content.y;
        for (let li = 0; li < lines.length; li++) {
          const line = lines[li];
          const sumW = line.reduce((s, item) => s + item.width, 0);
          const rowGapSum = gap * Math.max(0, line.length - 1);
          const freeSpace = Math.max(0, d.content.width - sumW - rowGapSum);

          let cursorX = d.content.x;
          let stepGap = gap;
          if (justify === 'center') {
            cursorX = d.content.x + freeSpace / 2;
          } else if (justify === 'flex-end') {
            cursorX = d.content.x + freeSpace;
          } else if (justify === 'space-between' && line.length > 1) {
            stepGap = gap + freeSpace / (line.length - 1);
          } else if (justify === 'space-around' && line.length > 0) {
            const pad = freeSpace / (line.length * 2);
            cursorX = d.content.x + pad;
            stepGap = gap + pad * 2;
          }

          let maxH = 0;
          for (const item of line) {
            maxH = Math.max(maxH, marginBoxHeight(item.box.dimensions));
          }

          for (const item of line) {
            const itemH = marginBoxHeight(item.box.dimensions);
            let dy = cursorY - item.box.dimensions.content.y + item.box.dimensions.margin.top + item.box.dimensions.border.top + item.box.dimensions.padding.top;
            if (align === 'center' && itemH < maxH) {
              dy += (maxH - itemH) / 2;
            } else if (align === 'stretch' && itemH < maxH && getProp(item.box.styledNode, 'background-color')) {
              item.box.dimensions.content.height += maxH - itemH;
            }
            const dx = cursorX - (item.box.dimensions.content.x - item.box.dimensions.margin.left - item.box.dimensions.border.left - item.box.dimensions.padding.left);
            shiftBox(item.box, dx, dy);
            box.children.push(item.box);
            cursorX += item.width + stepGap;
          }

          cursorY += maxH + (li < lines.length - 1 ? gap : 0);
        }

        d.content.height = Math.max(0, cursorY - d.content.y);
      }
    }
    // 4. Layout de bloque, inline-block, celdas y listas
    else {
      const textAlign = getProp(styled, 'text-align', 'left');
      const isPre = tag === 'pre';
      const isOl = tag === 'ol';
      let olCounter = 1;
      let cursorY = d.content.y;
      let inlineBuffer: StyledNode[] = [];
      let inlineBlockRow: LayoutBox[] = [];

      const flushInlineBlockRow = () => {
        if (inlineBlockRow.length === 0) return;
        const rowGap = 8;
        const totalW = inlineBlockRow.reduce((s, b) => s + marginBoxWidth(b.dimensions), 0) + rowGap * (inlineBlockRow.length - 1);
        let rx = d.content.x;
        if (textAlign === 'center') rx = d.content.x + Math.max(0, (d.content.width - totalW) / 2);
        else if (textAlign === 'right') rx = d.content.x + Math.max(0, d.content.width - totalW);
        let maxH = 0;
        for (const ib of inlineBlockRow) {
          const curX = ib.dimensions.content.x - ib.dimensions.margin.left - ib.dimensions.border.left - ib.dimensions.padding.left;
          const curY = ib.dimensions.content.y - ib.dimensions.margin.top - ib.dimensions.border.top - ib.dimensions.padding.top;
          shiftBox(ib, rx - curX, cursorY - curY);
          box.children.push(ib);
          rx += marginBoxWidth(ib.dimensions) + rowGap;
          maxH = Math.max(maxH, marginBoxHeight(ib.dimensions));
        }
        cursorY += maxH;
        inlineBlockRow = [];
      };

      const flushInlineBuffer = () => {
        if (inlineBuffer.length === 0) return;
        const segments: InlineSegment[] = [];
        for (const inNode of inlineBuffer) {
          segments.push(...collectInlineSegments(inNode, box.href, box.action));
        }
        const hasVisibleText = segments.some((s) => (isPre ? s.text.length > 0 : s.text.trim().length > 0));
        if (hasVisibleText) {
          const { lines, totalHeight } = wrapInlineSegments(
            segments,
            d.content.x,
            cursorY,
            d.content.width,
            textAlign,
            ctx,
            isPre,
          );
          const anonBox: LayoutBox = {
            id: nextBoxId++,
            boxType: 'text',
            dimensions: {
              content: { x: d.content.x, y: cursorY, width: d.content.width, height: totalHeight },
              padding: emptyEdges(),
              border: emptyEdges(),
              margin: emptyEdges(),
            },
            styledNode: inlineBuffer.length === 1 ? inlineBuffer[0] : styled,
            children: [],
            lines,
            href: box.href,
            action: box.action,
          };
          box.children.push(anonBox);
          cursorY += totalHeight;
        }
        inlineBuffer = [];
      };

      for (const child of styled.children) {
        const childType = getBoxType(child);
        if (childType === 'inline' || childType === 'text') {
          flushInlineBlockRow();
          inlineBuffer.push(child);
        } else if (childType === 'inline-block') {
          flushInlineBuffer();
          const intrinsic = Math.min(d.content.width, Math.max(36, measureIntrinsicWidth(child) + 4));
          const childBox = layoutNode(child, d.content.x, cursorY, d.content.width, intrinsic, box.href, box.action);
          inlineBlockRow.push(childBox);
        } else {
          flushInlineBuffer();
          flushInlineBlockRow();
          const marker =
            childType === 'list-item'
              ? isOl
                ? `${olCounter++}.`
                : '•'
              : undefined;
          const childBox = layoutNode(child, d.content.x, cursorY, d.content.width, undefined, box.href, box.action, marker);
          box.children.push(childBox);
          cursorY += marginBoxHeight(childBox.dimensions);
        }
      }
      flushInlineBuffer();
      flushInlineBlockRow();
      d.content.height = Math.max(0, cursorY - d.content.y);
    }

    const rawHeight = getProp(styled, 'height');
    if (rawHeight && rawHeight !== 'auto') {
      const explicitH = parsePx(rawHeight, baseFontSize);
      if (explicitH > d.content.height) d.content.height = explicitH;
    }
    if (rawMinHeight) {
      const minH = parsePx(rawMinHeight, baseFontSize);
      if (minH > d.content.height) d.content.height = minH;
    }

    return box;
  }

  const layoutRoot = layoutNode(styleRoot, 0, 0, viewportWidth);
  return { layoutRoot, boxCount: nextBoxId - 1 };
}
