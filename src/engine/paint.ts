/**
 * Generador de Display List avanzado, rasterizador sobre HTML5 Canvas y Hit-Testing.
 * Soporta box-shadow, linear-gradient, bordes por lado con color propio,
 * marcadores de lista, badges/code inline con fondo, controles <input> interactivos,
 * overlay de Box Model y guías diferenciadas de Grid y Subgrid.
 * Equivalente a `crates/dionisio-render/src/soft.rs` en el workspace Rust.
 */

import { parseBoxShadow, parseLinearGradient, parsePx } from './cssParser';
import type {
  Dimensions,
  DisplayCommand,
  EngineInteractiveState,
  HitResult,
  LayoutBox,
  PaintLayers,
  Rect,
} from './types';

function borderBox(d: Dimensions): Rect {
  return {
    x: d.content.x - d.padding.left - d.border.left,
    y: d.content.y - d.padding.top - d.border.top,
    width: d.content.width + d.padding.left + d.padding.right + d.border.left + d.border.right,
    height: d.content.height + d.padding.top + d.padding.bottom + d.border.top + d.border.bottom,
  };
}

function boxLabel(box: LayoutBox): string {
  const node = box.styledNode?.node;
  if (!node) return box.boxType;
  if (node.kind === 'text') return '#text';
  const id = node.attributes.id ? `#${node.attributes.id}` : '';
  const cls = node.attributes.class
    ? '.' + node.attributes.class.split(/\s+/).filter(Boolean).slice(0, 2).join('.')
    : '';
  return `<${node.tagName}${id}${cls}>`;
}

export function buildDisplayList(root: LayoutBox): DisplayCommand[] {
  const commands: DisplayCommand[] = [];

  function walk(box: LayoutBox) {
    const styled = box.styledNode;
    const node = styled?.node;
    const nodeId = node?.id ?? 0;
    const label = boxLabel(box);

    if (node?.kind === 'element') {
      const rect = borderBox(box.dimensions);
      const sv = styled?.specifiedValues ?? {};
      const bg = sv['background-color'];
      const bgImage = sv['background-image'];
      const radius = parsePx(sv['border-radius'], 14);
      const rawOpacity = sv.opacity;
      const opacity = rawOpacity ? Math.max(0, Math.min(1, parseFloat(rawOpacity) || 1)) : 1;
      const b = box.dimensions.border;
      const colors = {
        top: sv['border-top-color'] ?? sv['border-color'] ?? '#cbd5e1',
        right: sv['border-right-color'] ?? sv['border-color'] ?? '#cbd5e1',
        bottom: sv['border-bottom-color'] ?? sv['border-color'] ?? '#cbd5e1',
        left: sv['border-left-color'] ?? sv['border-color'] ?? '#cbd5e1',
      };

      if (box.boxType === 'input') {
        const inputShadow = parseBoxShadow(sv['box-shadow']);
        if (inputShadow) {
          commands.push({
            kind: 'shadow',
            rect,
            radius,
            shadow: inputShadow,
            nodeId,
            label,
          });
        }
        const fontSize = parsePx(sv['font-size'], 14) || 14;
        const fontFamily = sv['font-family'] ?? '"DM Sans", system-ui, sans-serif';
        commands.push({
          kind: 'inputBox',
          rect,
          name: box.inputName ?? 'q',
          placeholder: box.inputPlaceholder ?? '',
          radius,
          bgColor: bg ?? '#ffffff',
          borderColor: colors.top,
          borderWidth: Math.max(1, b.top),
          font: `400 ${fontSize}px ${fontFamily}`,
          fontSize,
          color: sv.color ?? '#0f172a',
          nodeId,
          label,
        });
        return;
      }

      if (node.tagName === 'hr') {
        commands.push({
          kind: 'rule',
          x: box.dimensions.content.x,
          y: box.dimensions.content.y,
          width: box.dimensions.content.width,
          color: colors.top,
          thickness: Math.max(1, b.top),
          nodeId,
          label,
        });
        return;
      }

      const shadow = parseBoxShadow(sv['box-shadow']);
      if (shadow) {
        commands.push({
          kind: 'shadow',
          rect,
          radius,
          shadow,
          nodeId,
          label,
        });
      }

      const gradient = parseLinearGradient(bgImage);
      if (gradient) {
        commands.push({
          kind: 'gradientRect',
          rect,
          gradient,
          radius,
          opacity,
          nodeId,
          label,
        });
      } else if (bg && bg !== 'transparent' && bg !== 'none') {
        commands.push({
          kind: 'solidRect',
          rect,
          color: bg,
          radius,
          opacity,
          nodeId,
          label,
        });
      }

      if (b.top > 0 || b.right > 0 || b.bottom > 0 || b.left > 0) {
        commands.push({
          kind: 'border',
          rect,
          widths: b,
          colors,
          radius,
          opacity,
          nodeId,
          label,
        });
      }

      if (box.listMarker) {
        commands.push({
          kind: 'textRun',
          text: box.listMarker,
          x: box.dimensions.content.x - (box.listMarker.length > 1 ? 20 : 14),
          y: box.dimensions.content.y + 1,
          width: 14,
          height: 20,
          font: '500 13.5px "DM Sans", system-ui, sans-serif',
          fontSize: 13.5,
          color: '#64748b',
          underline: false,
          letterSpacing: 0,
          opacity: 1,
          nodeId,
          label: `marker:${box.listMarker}`,
        });
      }
    }

    if (box.lines && box.lines.length > 0) {
      for (const line of box.lines) {
        commands.push({
          kind: 'textRun',
          text: line.text,
          x: line.x,
          y: line.y,
          width: line.width,
          height: line.height,
          font: line.font,
          fontSize: line.fontSize,
          color: line.color,
          bgColor: line.bgColor,
          padX: line.padX,
          padY: line.padY,
          radius: line.radius,
          underline: line.underline,
          letterSpacing: line.letterSpacing,
          opacity: line.opacity,
          nodeId: line.nodeId,
          label: line.text.slice(0, 28),
        });
      }
    }

    for (const child of box.children) {
      walk(child);
    }
  }

  walk(root);
  return commands;
}

function traceRoundedRect(ctx: CanvasRenderingContext2D, r: Rect, radius: number) {
  const rad = Math.max(0, Math.min(radius, r.width / 2, r.height / 2));
  ctx.beginPath();
  if (rad === 0) {
    ctx.rect(r.x, r.y, r.width, r.height);
    return;
  }
  ctx.moveTo(r.x + rad, r.y);
  ctx.lineTo(r.x + r.width - rad, r.y);
  ctx.quadraticCurveTo(r.x + r.width, r.y, r.x + r.width, r.y + rad);
  ctx.lineTo(r.x + r.width, r.y + r.height - rad);
  ctx.quadraticCurveTo(r.x + r.width, r.y + r.height, r.x + r.width - rad, r.y + r.height);
  ctx.lineTo(r.x + rad, r.y + r.height);
  ctx.quadraticCurveTo(r.x, r.y + r.height, r.x, r.y + r.height - rad);
  ctx.lineTo(r.x, r.y + rad);
  ctx.quadraticCurveTo(r.x, r.y, r.x + rad, r.y);
  ctx.closePath();
}

export function findBoxByNodeId(root: LayoutBox, nodeId: number): LayoutBox | null {
  if (root.styledNode?.node.id === nodeId && root.styledNode.node.kind === 'element') {
    return root;
  }
  for (const child of root.children) {
    const found = findBoxByNodeId(child, nodeId);
    if (found) return found;
  }
  return null;
}

export function hitTestBox(root: LayoutBox, x: number, y: number): HitResult | null {
  let result: HitResult | null = null;

  function walk(box: LayoutBox) {
    if (box.lines) {
      for (const line of box.lines) {
        if (x >= line.x && x <= line.x + line.width && y >= line.y && y <= line.y + line.height) {
          if (line.href || line.action) {
            result = { box, href: line.href, action: line.action };
            return;
          }
          result = { box };
        }
      }
    }

    const r = borderBox(box.dimensions);
    const inside = x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height;
    if (!inside) return;

    if (box.boxType === 'input' && box.inputName) {
      result = { box, inputName: box.inputName };
      return;
    }

    if (box.styledNode?.node.kind === 'element' && box.styledNode.node.tagName !== 'document') {
      result = { box, href: box.href, action: box.action };
    }

    for (const child of box.children) {
      walk(child);
    }
  }

  walk(root);
  return result;
}

function drawTextWithSpacing(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  letterSpacing: number,
) {
  if (!letterSpacing) {
    ctx.fillText(text, x, y);
    return;
  }
  let cx = x;
  for (const ch of text) {
    ctx.fillText(ch, cx, y);
    cx += ctx.measureText(ch).width + letterSpacing;
  }
}

function drawBoxModelOverlay(ctx: CanvasRenderingContext2D, box: LayoutBox) {
  const d = box.dimensions;
  const b = borderBox(d);
  const mRect: Rect = {
    x: b.x - d.margin.left,
    y: b.y - d.margin.top,
    width: b.width + d.margin.left + d.margin.right,
    height: b.height + d.margin.top + d.margin.bottom,
  };
  const pRect: Rect = {
    x: d.content.x - d.padding.left,
    y: d.content.y - d.padding.top,
    width: d.content.width + d.padding.left + d.padding.right,
    height: d.content.height + d.padding.top + d.padding.bottom,
  };

  ctx.fillStyle = 'rgba(245, 158, 11, 0.2)';
  ctx.fillRect(mRect.x, mRect.y, mRect.width, mRect.height);

  ctx.fillStyle = 'rgba(234, 179, 8, 0.24)';
  ctx.fillRect(b.x, b.y, b.width, b.height);

  ctx.fillStyle = 'rgba(34, 197, 94, 0.2)';
  ctx.fillRect(pRect.x, pRect.y, pRect.width, pRect.height);

  ctx.fillStyle = 'rgba(59, 130, 246, 0.22)';
  ctx.fillRect(d.content.x, d.content.y, d.content.width, d.content.height);

  ctx.strokeStyle = 'rgba(37, 99, 235, 0.9)';
  ctx.lineWidth = 1;
  ctx.strokeRect(d.content.x + 0.5, d.content.y + 0.5, d.content.width, d.content.height);

  const label = `${boxLabel(box)}  ${Math.round(b.width)} × ${Math.round(b.height)}`;
  ctx.font = '500 11px "JetBrains Mono", monospace';
  const tw = ctx.measureText(label).width;
  const tagY = b.y > 24 ? b.y - 22 : b.y + 4;
  const tagX = Math.max(4, Math.min(b.x, (ctx.canvas.clientWidth || 700) - tw - 16));
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(tagX, tagY, tw + 12, 18);
  ctx.fillStyle = '#f8fafc';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, tagX + 6, tagY + 9);
}

function drawLayoutGrid(ctx: CanvasRenderingContext2D, box: LayoutBox) {
  const b = borderBox(box.dimensions);
  if (box.styledNode?.node.kind === 'element' && box.styledNode.node.tagName !== 'document') {
    ctx.save();
    if (box.isSubgrid) {
      ctx.strokeStyle = 'rgba(194, 65, 12, 0.85)';
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 1.25;
      ctx.strokeRect(b.x + 0.5, b.y + 0.5, b.width, b.height);
      if (b.width > 96) {
        ctx.setLineDash([]);
        ctx.font = '600 9.5px "JetBrains Mono", monospace';
        const tag = box.isRowSubgrid ? 'subgrid (cols+rows)' : 'subgrid';
        const tw = ctx.measureText(tag).width;
        ctx.fillStyle = 'rgba(194, 65, 12, 0.92)';
        ctx.fillRect(b.x + 1, b.y + 1, tw + 8, 13);
        ctx.fillStyle = '#ffffff';
        ctx.textBaseline = 'middle';
        ctx.fillText(tag, b.x + 5, b.y + 7.5);
      }
    } else if (box.boxType === 'grid') {
      ctx.strokeStyle = 'rgba(124, 58, 237, 0.72)';
      ctx.lineWidth = 1.25;
      ctx.strokeRect(b.x + 0.5, b.y + 0.5, b.width, b.height);
    } else if (box.boxType === 'flex') {
      ctx.strokeStyle = 'rgba(234, 88, 12, 0.5)';
      ctx.lineWidth = 1;
      ctx.strokeRect(b.x + 0.5, b.y + 0.5, b.width, b.height);
    } else if (box.boxType === 'table') {
      ctx.strokeStyle = 'rgba(22, 163, 74, 0.55)';
      ctx.lineWidth = 1;
      ctx.strokeRect(b.x + 0.5, b.y + 0.5, b.width, b.height);
    } else {
      ctx.strokeStyle = 'rgba(59, 130, 246, 0.28)';
      ctx.lineWidth = 1;
      ctx.strokeRect(b.x + 0.5, b.y + 0.5, b.width, b.height);
    }

    // Dibujar líneas guía verticales de los tracks calculados de Grid y Subgrid
    if (box.boxType === 'grid' && box.gridTracks && box.gridTracks.length > 1) {
      const gap = box.gridColumnGap ?? 0;
      let tx = box.dimensions.content.x;
      ctx.strokeStyle = box.isSubgrid ? 'rgba(194, 65, 12, 0.35)' : 'rgba(124, 58, 237, 0.25)';
      ctx.setLineDash([2, 3]);
      ctx.lineWidth = 1;
      for (let i = 0; i < box.gridTracks.length - 1; i++) {
        tx += box.gridTracks[i];
        ctx.beginPath();
        ctx.moveTo(tx + 0.5, box.dimensions.content.y);
        ctx.lineTo(tx + 0.5, box.dimensions.content.y + box.dimensions.content.height);
        ctx.stroke();
        if (gap > 0) {
          tx += gap;
          ctx.beginPath();
          ctx.moveTo(tx + 0.5, box.dimensions.content.y);
          ctx.lineTo(tx + 0.5, box.dimensions.content.y + box.dimensions.content.height);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }
  for (const child of box.children) {
    drawLayoutGrid(ctx, child);
  }
}

export function paintToCanvas(
  ctx: CanvasRenderingContext2D,
  displayList: DisplayCommand[],
  layoutRoot: LayoutBox,
  width: number,
  height: number,
  layers: PaintLayers,
  highlightedNodeId: number | null,
  interactive?: EngineInteractiveState,
) {
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.textBaseline = 'top';

  for (const cmd of displayList) {
    if (cmd.kind === 'shadow' && layers.shadows) {
      ctx.save();
      ctx.shadowColor = cmd.shadow.color;
      ctx.shadowBlur = cmd.shadow.blur;
      ctx.shadowOffsetX = cmd.shadow.offsetX;
      ctx.shadowOffsetY = cmd.shadow.offsetY;
      traceRoundedRect(ctx, cmd.rect, cmd.radius);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.restore();
    } else if (cmd.kind === 'gradientRect' && layers.backgrounds) {
      ctx.save();
      ctx.globalAlpha = cmd.opacity;
      const rad = ((cmd.gradient.angleDeg - 90) * Math.PI) / 180;
      const cx = cmd.rect.x + cmd.rect.width / 2;
      const cy = cmd.rect.y + cmd.rect.height / 2;
      const len = Math.max(cmd.rect.width, cmd.rect.height) * 0.55;
      const grad = ctx.createLinearGradient(
        cx - Math.cos(rad) * len,
        cy - Math.sin(rad) * len,
        cx + Math.cos(rad) * len,
        cy + Math.sin(rad) * len,
      );
      cmd.gradient.stops.forEach((stop, idx) => {
        grad.addColorStop(idx / Math.max(1, cmd.gradient.stops.length - 1), stop);
      });
      traceRoundedRect(ctx, cmd.rect, cmd.radius);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.restore();
    } else if (cmd.kind === 'solidRect' && layers.backgrounds) {
      ctx.save();
      ctx.globalAlpha = cmd.opacity;
      traceRoundedRect(ctx, cmd.rect, cmd.radius);
      ctx.fillStyle = cmd.color;
      ctx.fill();
      ctx.restore();
    } else if (cmd.kind === 'border' && layers.borders) {
      const { rect, widths, colors, radius, opacity } = cmd;
      ctx.save();
      ctx.globalAlpha = opacity;
      const uniform =
        widths.top === widths.right &&
        widths.right === widths.bottom &&
        widths.bottom === widths.left &&
        colors.top === colors.right &&
        colors.right === colors.bottom &&
        colors.bottom === colors.left &&
        widths.top > 0;
      if (uniform) {
        traceRoundedRect(
          ctx,
          {
            x: rect.x + widths.top / 2,
            y: rect.y + widths.top / 2,
            width: Math.max(0, rect.width - widths.top),
            height: Math.max(0, rect.height - widths.top),
          },
          Math.max(0, radius - widths.top / 2),
        );
        ctx.strokeStyle = colors.top;
        ctx.lineWidth = widths.top;
        ctx.stroke();
      } else {
        if (widths.top > 0) {
          ctx.fillStyle = colors.top;
          ctx.fillRect(rect.x, rect.y, rect.width, widths.top);
        }
        if (widths.bottom > 0) {
          ctx.fillStyle = colors.bottom;
          ctx.fillRect(rect.x, rect.y + rect.height - widths.bottom, rect.width, widths.bottom);
        }
        if (widths.left > 0) {
          ctx.fillStyle = colors.left;
          ctx.fillRect(rect.x, rect.y, widths.left, rect.height);
        }
        if (widths.right > 0) {
          ctx.fillStyle = colors.right;
          ctx.fillRect(rect.x + rect.width - widths.right, rect.y, widths.right, rect.height);
        }
      }
      ctx.restore();
    } else if (cmd.kind === 'rule' && layers.borders) {
      ctx.fillStyle = cmd.color;
      ctx.fillRect(cmd.x, cmd.y, cmd.width, cmd.thickness);
    } else if (cmd.kind === 'inputBox') {
      const focused = interactive?.focusedInput === cmd.name;
      const val = interactive?.inputValues[cmd.name] ?? '';
      if (layers.backgrounds) {
        traceRoundedRect(ctx, cmd.rect, cmd.radius);
        ctx.fillStyle = cmd.bgColor;
        ctx.fill();
      }
      if (layers.borders) {
        traceRoundedRect(
          ctx,
          {
            x: cmd.rect.x + 0.5,
            y: cmd.rect.y + 0.5,
            width: Math.max(0, cmd.rect.width - 1),
            height: Math.max(0, cmd.rect.height - 1),
          },
          cmd.radius,
        );
        ctx.strokeStyle = focused ? '#1a73e8' : cmd.borderColor;
        ctx.lineWidth = focused ? 1.5 : cmd.borderWidth;
        ctx.stroke();
      }
      if (layers.text) {
        ctx.font = cmd.font;
        ctx.fillStyle = val ? cmd.color : '#80868b';
        const display = val || cmd.placeholder;
        const textY = cmd.rect.y + (cmd.rect.height - cmd.fontSize) / 2;
        ctx.fillText(display, cmd.rect.x + 14, textY);
        if (focused) {
          const textW = ctx.measureText(val).width;
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(cmd.rect.x + 15 + textW, cmd.rect.y + 9, 1.5, Math.max(14, cmd.rect.height - 18));
        }
      }
    } else if (cmd.kind === 'textRun' && layers.text) {
      ctx.save();
      ctx.globalAlpha = cmd.opacity;
      if (cmd.bgColor) {
        const px = cmd.padX ?? 0;
        const py = cmd.padY ?? 0;
        traceRoundedRect(
          ctx,
          {
            x: cmd.x,
            y: cmd.y + Math.max(0, (cmd.height - cmd.fontSize - py * 2) / 2),
            width: cmd.width,
            height: cmd.fontSize + py * 2,
          },
          cmd.radius ?? 3,
        );
        ctx.fillStyle = cmd.bgColor;
        ctx.fill();
        ctx.font = cmd.font;
        ctx.fillStyle = cmd.color;
        const yOffset = (cmd.height - cmd.fontSize) / 2;
        drawTextWithSpacing(ctx, cmd.text, cmd.x + px, cmd.y + yOffset, cmd.letterSpacing);
      } else {
        ctx.font = cmd.font;
        ctx.fillStyle = cmd.color;
        const yOffset = (cmd.height - cmd.fontSize) / 2;
        drawTextWithSpacing(ctx, cmd.text, cmd.x, cmd.y + yOffset, cmd.letterSpacing);
        if (cmd.underline) {
          ctx.fillRect(cmd.x, cmd.y + yOffset + cmd.fontSize + 1, cmd.width, 1);
        }
      }
      ctx.restore();
    }
  }

  if (layers.layoutGrid) {
    drawLayoutGrid(ctx, layoutRoot);
  }

  if (layers.boxOverlay && highlightedNodeId !== null) {
    const target = findBoxByNodeId(layoutRoot, highlightedNodeId);
    if (target) {
      drawBoxModelOverlay(ctx, target);
    }
  }
}
