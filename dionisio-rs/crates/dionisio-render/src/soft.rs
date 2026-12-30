use dionisio_layout::LayoutBoxTree;

/// Comandos de pintura generados a partir del árbol de cajas de layout.
#[derive(Debug, Clone, PartialEq)]
pub enum DisplayCommand {
    FillRect {
        x: f32,
        y: f32,
        width: f32,
        height: f32,
        argb: u32,
    },
    StrokeRect {
        x: f32,
        y: f32,
        width: f32,
        height: f32,
        argb: u32,
    },
    SubgridGuide {
        x: f32,
        y: f32,
        width: f32,
        height: f32,
        tracks: Vec<f32>,
        column_gap: f32,
    },
}

/// Construye la lista de comandos de pintura para backends WebGPU y software.
pub fn build_display_list(tree: &LayoutBoxTree, show_grid_guides: bool) -> Vec<DisplayCommand> {
    let mut cmds = Vec::with_capacity(tree.boxes.len() * 2);
    for b in &tree.boxes {
        if b.width <= 0.0 || b.height <= 0.0 {
            continue;
        }
        if b.subgrid {
            cmds.push(DisplayCommand::FillRect {
                x: b.x,
                y: b.y,
                width: b.width,
                height: b.height,
                argb: 0x10C2_410C,
            });
        }
        cmds.push(DisplayCommand::StrokeRect {
            x: b.x,
            y: b.y,
            width: b.width,
            height: b.height,
            argb: if b.subgrid { 0xFFC2_410C } else { 0xFFE2_E8F0 },
        });
        if show_grid_guides && !b.grid_tracks.is_empty() {
            cmds.push(DisplayCommand::SubgridGuide {
                x: b.x,
                y: b.y,
                width: b.width,
                height: b.height,
                tracks: b.grid_tracks.clone(),
                column_gap: b.grid_column_gap,
            });
        }
    }
    cmds
}

fn blend_pixel(dst: u32, src: u32) -> u32 {
    let sa = (src >> 24) & 0xFF;
    if sa == 0 {
        return dst;
    }
    if sa == 255 {
        return src;
    }
    let inv = 255 - sa;
    let r = (((src >> 16) & 0xFF) * sa + ((dst >> 16) & 0xFF) * inv) / 255;
    let g = (((src >> 8) & 0xFF) * sa + ((dst >> 8) & 0xFF) * inv) / 255;
    let b = ((src & 0xFF) * sa + (dst & 0xFF) * inv) / 255;
    0xFF00_0000 | (r << 16) | (g << 8) | b
}

/// Rasteriza una lista de comandos en un framebuffer ARGB de respaldo.
pub fn rasterize_display_list(
    commands: &[DisplayCommand],
    buf: &mut [u32],
    width: usize,
    height: usize,
) {
    buf.fill(0xFFFF_FFFF);
    for cmd in commands {
        match cmd {
            DisplayCommand::FillRect {
                x,
                y,
                width: w,
                height: h,
                argb,
            } => {
                let x0 = x.max(0.0).min(width as f32) as usize;
                let x1 = (x + w).max(0.0).min(width as f32) as usize;
                let y0 = y.max(0.0).min(height as f32) as usize;
                let y1 = (y + h).max(0.0).min(height as f32) as usize;
                for py in y0..y1 {
                    let row = py * width;
                    for px in x0..x1 {
                        buf[row + px] = blend_pixel(buf[row + px], *argb);
                    }
                }
            }
            DisplayCommand::StrokeRect {
                x,
                y,
                width: w,
                height: h,
                argb,
            } => {
                let x0 = x.max(0.0).min(width as f32) as usize;
                let x1 = (x + w).max(0.0).min(width as f32) as usize;
                let y0 = y.max(0.0).min(height as f32) as usize;
                let y1 = (y + h).max(0.0).min(height as f32) as usize;
                for py in y0..y1 {
                    let row = py * width;
                    if py == y0 || py + 1 == y1 {
                        for px in x0..x1 {
                            buf[row + px] = blend_pixel(buf[row + px], *argb);
                        }
                    } else {
                        if x0 < x1 {
                            buf[row + x0] = blend_pixel(buf[row + x0], *argb);
                            buf[row + x1 - 1] = blend_pixel(buf[row + x1 - 1], *argb);
                        }
                    }
                }
            }
            DisplayCommand::SubgridGuide {
                x,
                y,
                height: h,
                tracks,
                column_gap,
                ..
            } => {
                let y0 = y.max(0.0).min(height as f32) as usize;
                let y1 = (y + h).max(0.0).min(height as f32) as usize;
                let mut cursor = *x;
                for tw in tracks {
                    let line_x = cursor.max(0.0).min((width.saturating_sub(1)) as f32) as usize;
                    for py in (y0..y1).step_by(2) {
                        buf[py * width + line_x] = 0xFFEA_580C;
                    }
                    cursor += tw + column_gap;
                }
            }
        }
    }
}

/// Rasterizador CPU de respaldo que dibuja rectángulos de layout en un framebuffer ARGB.
pub fn rasterize_software(tree: &LayoutBoxTree, buf: &mut [u32], width: usize, height: usize) {
    let list = build_display_list(tree, false);
    rasterize_display_list(&list, buf, width, height);
}

#[cfg(test)]
mod tests {
    use super::*;
    use dionisio_layout::LayoutBox;

    #[test]
    fn builds_display_list_and_rasterizes_subgrid_box() {
        let tree = LayoutBoxTree {
            boxes: vec![LayoutBox {
                node_id: 1,
                x: 4.0,
                y: 4.0,
                width: 40.0,
                height: 20.0,
                subgrid: true,
                row_subgrid: false,
                column_span: 2,
                grid_tracks: vec![18.0, 18.0],
                grid_column_gap: 4.0,
                grid_row_gap: 0.0,
            }],
            recomputed_count: 1,
        };
        let list = build_display_list(&tree, true);
        assert_eq!(list.len(), 3);

        let mut fb = vec![0u32; 64 * 32];
        rasterize_display_list(&list, &mut fb, 64, 32);
        assert_eq!(fb[4 * 64 + 4], 0xFFEA_580C);
        assert_ne!(fb[10 * 64 + 10], 0xFFFF_FFFF);
    }
}
