/**
 * Resolución de estilos, variables CSS (`--var`), cascada, especificidad y herencia.
 * Equivalente a `crates/dionisio-dom/src/tree.rs` en el workspace Rust.
 */

import { compareSpecificity, parseCss, parseDeclarations } from './cssParser';
import type { CssRule, DomNode, MatchedRule, PropertyMap, SelectorSegment, SimpleSelector, StyledNode } from './types';

export const USER_AGENT_CSS = `
  html, body { display: block; margin: 0; padding: 0; color: #0f172a; background-color: #ffffff; font-size: 14.5px; line-height: 1.55; font-family: "DM Sans", system-ui, sans-serif; }
  head, style, script, noscript, template, meta, title, link, svg { display: none; }
  div, section, article, main, header, footer, nav, aside, figure, figcaption, form, ul, ol, dl, dd, blockquote, pre, center { display: block; }
  center { text-align: center; }
  dt { display: block; font-weight: 600; margin-top: 8px; }
  dd { display: block; margin-left: 18px; }
  h1 { display: block; font-size: 28px; font-weight: 700; line-height: 1.2; margin: 0 0 12px 0; color: #0f172a; }
  h2 { display: block; font-size: 20px; font-weight: 600; line-height: 1.3; margin: 18px 0 8px 0; color: #0f172a; }
  h3 { display: block; font-size: 16px; font-weight: 600; line-height: 1.35; margin: 12px 0 6px 0; color: #0f172a; }
  h4 { display: block; font-size: 14px; font-weight: 600; line-height: 1.4; margin: 10px 0 4px 0; color: #0f172a; }
  p { display: block; margin: 0 0 10px 0; }
  ul, ol { margin: 8px 0 12px 0; padding-left: 22px; }
  li { display: list-item; margin: 4px 0; }
  a { display: inline; color: #1a0dab; text-decoration: underline; }
  strong, b { display: inline; font-weight: 700; }
  em, i { display: inline; font-style: italic; }
  small { display: inline; font-size: 12px; }
  font { display: inline; }
  br { display: inline; }
  img { display: inline; }
  mark { display: inline; background-color: #fef08a; color: #0f172a; padding: 1px 4px; border-radius: 3px; }
  kbd { display: inline; font-family: "JetBrains Mono", monospace; font-size: 12px; background-color: #f1f5f9; border: 1px solid #cbd5e1; border-radius: 4px; padding: 1px 5px; color: #334155; }
  code { display: inline; font-family: "JetBrains Mono", monospace; font-size: 12.5px; background-color: #f1f5f9; padding: 2px 5px; border-radius: 4px; color: #9a3412; }
  pre { display: block; font-family: "JetBrains Mono", monospace; font-size: 12.5px; line-height: 1.55; background-color: #0f172a; color: #e2e8f0; padding: 14px 16px; border-radius: 8px; margin: 12px 0; }
  blockquote { display: block; margin: 14px 0; padding: 12px 16px; background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; color: #334155; font-style: italic; }
  hr { display: block; border-top: 1px solid #e2e8f0; margin: 16px 0; }
  table { display: table; width: 100%; margin: 10px 0; border: 1px solid #e2e8f0; border-radius: 6px; background-color: #ffffff; }
  thead, tbody, tfoot { display: block; }
  tr { display: table-row; }
  th { display: table-cell; font-weight: 600; text-align: left; padding: 8px 10px; background-color: #f8fafc; border-bottom: 1px solid #e2e8f0; font-size: 12.5px; color: #334155; }
  td { display: table-cell; padding: 7px 10px; border-bottom: 1px solid #f1f5f9; font-size: 13px; color: #0f172a; }
  input { display: input; background-color: #ffffff; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 12px; font-size: 14px; color: #0f172a; }
  button { display: inline-block; background-color: #f8f9fa; border: 1px solid #dadce0; color: #3c4043; padding: 8px 16px; border-radius: 4px; font-size: 13.5px; font-weight: 500; text-align: center; }
  span { display: inline; }
`;

const INHERITED_PROPERTIES = new Set([
  'color',
  'font-size',
  'font-weight',
  'font-style',
  'font-family',
  'line-height',
  'text-align',
  'text-decoration',
  'text-transform',
  'letter-spacing',
  'white-space',
]);

let cachedUaRules: CssRule[] | null = null;
function getUaRules(): CssRule[] {
  if (!cachedUaRules) {
    cachedUaRules = parseCss(USER_AGENT_CSS).map((rule) => ({
      ...rule,
      order: rule.order - 10000,
    }));
  }
  return cachedUaRules;
}

function collectRootVars(rules: CssRule[]): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const rule of rules) {
    const isRoot = rule.selectors.some((sel) =>
      sel.segments.some((seg) => seg.simple.pseudo === 'root' || seg.simple.tagName === 'html'),
    );
    if (!isRoot) continue;
    for (const decl of rule.declarations) {
      if (decl.name.startsWith('--')) {
        vars[decl.name] = decl.value;
      }
    }
  }
  return vars;
}

function resolveVars(value: string, vars: Record<string, string>): string {
  if (!value.includes('var(')) return value;
  return value.replace(/var\(\s*(--[a-zA-Z0-9_-]+)\s*(?:,\s*([^)]+))?\)/g, (_m, name: string, fallback?: string) => {
    return vars[name] ?? fallback?.trim() ?? _m;
  });
}

const IGNORED_PSEUDO_CLASSES = new Set([
  'hover', 'focus', 'focus-visible', 'focus-within', 'active', 'visited', 'checked', 'disabled',
  'enabled', 'invalid', 'valid', 'placeholder-shown', 'target', 'indeterminate', 'autofill',
  'selection', 'not', 'is', 'where', 'has', 'open', 'popover-open', 'modal', 'fullscreen',
]);

function matchesAttribute(node: DomNode, attr: { name: string; op?: string; value?: string }): boolean {
  if (!(attr.name in node.attributes)) return false;
  if (!attr.op || attr.value === undefined) return true;
  const actual = node.attributes[attr.name] ?? '';
  const target = attr.value;
  switch (attr.op) {
    case '=':
      return actual.toLowerCase() === target.toLowerCase();
    case '~=':
      return actual.split(/\s+/).includes(target);
    case '^=':
      return actual.startsWith(target);
    case '$=':
      return actual.endsWith(target);
    case '*=':
      return actual.includes(target);
    case '|=':
      return actual === target || actual.startsWith(`${target}-`);
    default:
      return false;
  }
}

function matchesSimple(node: DomNode, selector: SimpleSelector): boolean {
  if (selector.isPseudoElement) return false;
  for (const p of selector.pseudoClasses) {
    if (IGNORED_PSEUDO_CLASSES.has(p)) return false;
  }
  if (selector.pseudo === 'root') return node.tagName === 'document' || node.tagName === 'html';
  if (node.kind !== 'element') return false;
  // Ninguna regla vacía (p. ej. pseudo-elemento filtrado) debe coincidir con todos los nodos
  const hasAnyMatcher =
    Boolean(selector.tagName) ||
    Boolean(selector.id) ||
    selector.classes.length > 0 ||
    selector.attributes.length > 0 ||
    Boolean(selector.isUniversal);
  if (!hasAnyMatcher) return false;
  if (node.tagName === 'document' && !selector.isUniversal) return false;
  if (selector.tagName) {
    const matchesBodyAlias =
      selector.tagName === 'body' && node.attributes['data-dionisio-body'] === 'true';
    if (node.tagName !== selector.tagName && !matchesBodyAlias) return false;
  }
  if (selector.id && node.attributes.id !== selector.id) return false;
  if (selector.classes.length > 0) {
    const classAttr = node.attributes.class ?? '';
    const classes = classAttr.split(/\s+/).filter(Boolean);
    for (const c of selector.classes) {
      if (!classes.includes(c)) return false;
    }
  }
  if (selector.attributes.length > 0) {
    for (const attr of selector.attributes) {
      if (!matchesAttribute(node, attr)) return false;
    }
  }
  return true;
}

function matchesSegments(ancestors: DomNode[], node: DomNode, segments: SelectorSegment[]): boolean {
  const last = segments[segments.length - 1];
  if (!matchesSimple(node, last.simple)) return false;
  if (segments.length === 1) return true;

  let ancIdx = ancestors.length - 1;
  for (let s = segments.length - 1; s > 0; s--) {
    const targetSeg = segments[s - 1];
    const combinator = segments[s].combinatorToPrev ?? 'descendant';
    if (combinator === 'child') {
      if (ancIdx < 0 || !matchesSimple(ancestors[ancIdx], targetSeg.simple)) {
        return false;
      }
      ancIdx--;
    } else {
      let found = false;
      while (ancIdx >= 0) {
        if (matchesSimple(ancestors[ancIdx], targetSeg.simple)) {
          found = true;
          ancIdx--;
          break;
        }
        ancIdx--;
      }
      if (!found) return false;
    }
  }
  return true;
}

function buildStyleForNode(
  node: DomNode,
  ancestors: DomNode[],
  rules: CssRule[],
  parentValues: PropertyMap | null,
  inheritedVars: Record<string, string>,
): StyledNode {
  const specifiedValues: PropertyMap = {};
  const matchedRules: MatchedRule[] = [];
  const localVars = { ...inheritedVars };

  if (parentValues) {
    for (const prop of INHERITED_PROPERTIES) {
      if (parentValues[prop] !== undefined) {
        specifiedValues[prop] = parentValues[prop];
      }
    }
  }

  if (node.kind === 'element') {
    for (const rule of rules) {
      for (const selector of rule.selectors) {
        if (selector.segments.some((seg) => seg.simple.pseudo === 'hover')) continue;
        if (matchesSegments(ancestors, node, selector.segments)) {
          const importantCount = rule.declarations.filter((d) => d.important).length;
          matchedRules.push({
            specificity: selector.specificity,
            rule,
            selector: selector.raw,
            importantCount,
          });
          break;
        }
      }
    }

    matchedRules.sort((a, b) => {
      if (a.importantCount !== b.importantCount) return a.importantCount - b.importantCount;
      const cmp = compareSpecificity(a.specificity, b.specificity);
      if (cmp !== 0) return cmp;
      return a.rule.order - b.rule.order;
    });

    let appliedBgHint = false;
    const bgHint = node.attributes.bgcolor?.trim();
    for (const matched of matchedRules) {
      if (!appliedBgHint && bgHint && matched.rule.order >= 0) {
        specifiedValues['background-color'] = bgHint;
        appliedBgHint = true;
      }
      for (const decl of matched.rule.declarations) {
        if (decl.name.startsWith('--')) {
          localVars[decl.name] = decl.value;
        } else {
          specifiedValues[decl.name] = resolveVars(decl.value, localVars);
        }
      }
    }
    if (!appliedBgHint && bgHint) {
      specifiedValues['background-color'] = bgHint;
    }

    if (node.attributes.style) {
      const inlineDecls = parseDeclarations(node.attributes.style);
      for (const decl of inlineDecls) {
        if (decl.name.startsWith('--')) {
          localVars[decl.name] = decl.value;
        } else {
          specifiedValues[decl.name] = resolveVars(decl.value, localVars);
        }
      }
    }
  }

  if (node.tagName === 'document') {
    specifiedValues.display = 'block';
  }

  const nextAncestors = node.kind === 'element' ? [...ancestors, node] : ancestors;
  const children: StyledNode[] = [];

  if (specifiedValues.display !== 'none') {
    for (const child of node.children) {
      if (child.kind === 'comment') continue;
      children.push(buildStyleForNode(child, nextAncestors, rules, specifiedValues, localVars));
    }
  }

  return {
    node,
    specifiedValues,
    matchedRules,
    children,
  };
}

export function buildStyleTree(root: DomNode, authorRules: CssRule[]): StyledNode {
  const uaRules = getUaRules();
  const rootVars = collectRootVars(authorRules);
  const allRules = [...uaRules, ...authorRules];
  return buildStyleForNode(root, [], allRules, null, rootVars);
}
