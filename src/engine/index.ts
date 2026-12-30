/**
 * Orquestador completo del pipeline de renderizado Dionisio.
 * Mide con precisión cada fase mediante `performance.now()`.
 */

import { parseCss } from './cssParser';
import { buildDom, tokenizeHtml } from './htmlParser';
import { buildLayoutTree } from './layout';
import { buildDisplayList } from './paint';
import { buildStyleTree } from './style';
import type { RenderResult } from './types';

export function runRenderPipeline(
  html: string,
  extraCss: string,
  viewportWidth: number,
  measureCtx: CanvasRenderingContext2D | null,
): RenderResult {
  const t0 = performance.now();
  const tokens = tokenizeHtml(html);
  const t1 = performance.now();

  const { root: dom, nodeCount: domNodeCount, inlineCss } = buildDom(tokens);
  const t2 = performance.now();

  const combinedCss = [inlineCss, extraCss].filter(Boolean).join('\n');
  const rules = parseCss(combinedCss);
  const t3 = performance.now();

  const styleTree = buildStyleTree(dom, rules);
  const t4 = performance.now();

  const { layoutRoot: layoutTree, boxCount: layoutBoxCount } = buildLayoutTree(
    styleTree,
    Math.max(240, viewportWidth),
    measureCtx,
  );
  const t5 = performance.now();

  const displayList = buildDisplayList(layoutTree);
  const t6 = performance.now();

  const rawHeight = Math.ceil(
    layoutTree.dimensions.content.height +
      layoutTree.dimensions.padding.top +
      layoutTree.dimensions.padding.bottom +
      layoutTree.dimensions.margin.top +
      layoutTree.dimensions.margin.bottom,
  );
  const canvasHeight = Math.min(4800, Math.max(420, rawHeight));

  return {
    tokens,
    dom,
    inlineCss,
    rules,
    styleTree,
    layoutTree,
    displayList,
    metrics: {
      tokenizeMs: t1 - t0,
      domMs: t2 - t1,
      cssMs: t3 - t2,
      styleMs: t4 - t3,
      layoutMs: t5 - t4,
      paintMs: t6 - t5,
      totalMs: t6 - t0,
      tokenCount: tokens.length,
      domNodeCount,
      cssRuleCount: rules.length,
      layoutBoxCount,
      displayCommandCount: displayList.length,
      canvasHeight,
    },
  };
}
