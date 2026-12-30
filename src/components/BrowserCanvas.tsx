import { useEffect, useRef, useState } from 'react';
import { hitTestBox, paintToCanvas } from '../engine/paint';
import type { EngineInteractiveState, PaintLayers, RenderResult } from '../engine/types';

interface BrowserCanvasProps {
  renderResult: RenderResult;
  viewportWidth: number;
  layers: PaintLayers;
  selectedNodeId: number | null;
  inputValues: Record<string, string>;
  onInputChange: (name: string, value: string) => void;
  onSubmitSearch: (query: string) => void;
  onSelectNode: (nodeId: number | null) => void;
  onNavigate: (url: string) => void;
  frameless?: boolean;
}

export function BrowserCanvas({
  renderResult,
  viewportWidth,
  layers,
  selectedNodeId,
  inputValues,
  onInputChange,
  onSubmitSearch,
  onSelectNode,
  onNavigate,
  frameless = false,
}: BrowserCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hoveredNodeId, setHoveredNodeId] = useState<number | null>(null);
  const [hoveredHref, setHoveredHref] = useState<string | null>(null);
  const [hoveredKind, setHoveredKind] = useState<'default' | 'link' | 'input'>('default');
  const [focusedInput, setFocusedInput] = useState<string | null>(null);

  const activeHighlight = hoveredNodeId ?? selectedNodeId;
  const canvasHeight = renderResult.metrics.canvasHeight;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(viewportWidth * dpr);
    canvas.height = Math.round(canvasHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const interactive: EngineInteractiveState = {
      inputValues,
      focusedInput,
      hoveredNodeId,
    };

    paintToCanvas(
      ctx,
      renderResult.displayList,
      renderResult.layoutTree,
      viewportWidth,
      canvasHeight,
      layers,
      activeHighlight,
      interactive,
    );
  }, [renderResult, viewportWidth, canvasHeight, layers, activeHighlight, inputValues, focusedInput, hoveredNodeId]);

  const getPointerCoords = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = viewportWidth / rect.width;
    const scaleY = canvasHeight / rect.height;
    return {
      x: (event.clientX - rect.left) * scaleX,
      y: (event.clientY - rect.top) * scaleY,
    };
  };

  const handleMouseMove = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const { x, y } = getPointerCoords(event);
    const hit = hitTestBox(renderResult.layoutTree, x, y);
    setHoveredNodeId(hit?.box.styledNode?.node.id ?? null);
    setHoveredHref(hit?.href ?? null);
    if (hit?.inputName) {
      setHoveredKind('input');
    } else if (hit?.href || hit?.action) {
      setHoveredKind('link');
    } else {
      setHoveredKind('default');
    }
  };

  const handleMouseLeave = () => {
    setHoveredNodeId(null);
    setHoveredHref(null);
    setHoveredKind('default');
  };

  const handleClick = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const { x, y } = getPointerCoords(event);
    const hit = hitTestBox(renderResult.layoutTree, x, y);
    if (hit?.inputName) {
      setFocusedInput(hit.inputName);
      canvasRef.current?.focus();
      return;
    }
    setFocusedInput(null);
    if (hit?.action === 'search') {
      onSubmitSearch(inputValues.q ?? '');
      return;
    }
    if (hit?.href) {
      onNavigate(hit.href);
      return;
    }
    if (hit?.box.styledNode?.node.id) {
      onSelectNode(hit.box.styledNode.node.id);
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLCanvasElement>) => {
    if (!focusedInput) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      onSubmitSearch(inputValues[focusedInput] ?? '');
      return;
    }
    if (event.key === 'Backspace') {
      event.preventDefault();
      const cur = inputValues[focusedInput] ?? '';
      onInputChange(focusedInput, cur.slice(0, -1));
      return;
    }
    if (event.key === 'Escape') {
      setFocusedInput(null);
      return;
    }
    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      const cur = inputValues[focusedInput] ?? '';
      onInputChange(focusedInput, cur + event.key);
    }
  };

  const cursor =
    hoveredKind === 'input'
      ? 'text'
      : hoveredKind === 'link'
        ? 'pointer'
        : layers.boxOverlay
          ? 'crosshair'
          : 'default';

  const canvasElement = (
    <canvas
      ref={canvasRef}
      tabIndex={0}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      onBlur={() => setFocusedInput(null)}
      style={{
        width: '100%',
        maxWidth: `${viewportWidth}px`,
        height: 'auto',
        aspectRatio: `${viewportWidth} / ${canvasHeight}`,
        display: 'block',
        cursor,
      }}
      className="outline-none"
      aria-label="Lienzo de renderizado interactivo del motor Dionisio"
    />
  );

  if (frameless) {
    return (
      <div className="relative w-full bg-white">
        {canvasElement}
        {hoveredHref && (
          <div className="pointer-events-none absolute bottom-2 left-2 rounded bg-[#0F172A] px-2 py-0.5 font-mono text-[11px] text-[#F8FAFC]">
            {hoveredHref}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="relative flex flex-1 flex-col overflow-auto bg-[#EEF0F3] p-4 sm:p-6">
      <div className="mx-auto w-fit max-w-full overflow-hidden rounded-lg border border-[#CBD5E1] bg-white shadow-sm">
        {canvasElement}
      </div>
      {hoveredHref && (
        <div className="pointer-events-none sticky bottom-2 left-2 mt-3 w-fit rounded border border-[#CBD5E1] bg-[#0F172A] px-2.5 py-1 font-mono text-[11px] text-[#F8FAFC]">
          {hoveredHref}
        </div>
      )}
    </div>
  );
}
