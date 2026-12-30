use dionisio_dom::{Document, NodeId};
use std::collections::HashSet;

#[derive(Debug, Clone, PartialEq)]
pub enum TrackSize {
    Px(f32),
    Fr(f32),
    Percent(f32),
    MinMax {
        min_px: f32,
        max_fr: Option<f32>,
        max_px: Option<f32>,
    },
    Auto,
}

#[derive(Debug, Clone, Default)]
pub struct LayoutBox {
    pub node_id: NodeId,
    pub x: f32,
    pub y: f32,
    pub width: f32,
    pub height: f32,
    pub subgrid: bool,
    pub row_subgrid: bool,
    pub column_span: usize,
    pub grid_tracks: Vec<f32>,
    pub grid_column_gap: f32,
    pub grid_row_gap: f32,
}

#[derive(Debug, Clone, Default)]
pub struct LayoutBoxTree {
    pub boxes: Vec<LayoutBox>,
    pub recomputed_count: usize,
}

#[derive(Debug, Clone)]
struct InheritedGrid {
    tracks: Vec<f32>,
    column_gap: f32,
    row_gap: f32,
}

/// Calcula el árbol de cajas desde cero para el viewport dado.
pub fn compute_layout(doc: &Document, dirty_nodes: &[NodeId], viewport_width: f32) -> LayoutBoxTree {
    let mut tree = LayoutBoxTree {
        boxes: vec![LayoutBox::default(); doc.nodes.len()],
        recomputed_count: 0,
    };
    compute_layout_incremental(doc, dirty_nodes, viewport_width, &mut tree);
    tree
}

/// Recalcula únicamente los subárboles marcados en `dirty_nodes`, preservando el caché limpio.
pub fn compute_layout_incremental(
    doc: &Document,
    dirty_nodes: &[NodeId],
    viewport_width: f32,
    tree: &mut LayoutBoxTree,
) {
    if tree.boxes.len() != doc.nodes.len() {
        tree.boxes.resize(doc.nodes.len(), LayoutBox::default());
    }
    tree.recomputed_count = 0;
    let dirty: HashSet<NodeId> = dirty_nodes.iter().copied().collect();
    layout_subtree(doc, &dirty, 0, 0.0, 0.0, viewport_width, tree, None);
}

fn split_top_level(input: &str, sep: char) -> Vec<&str> {
    let mut out = Vec::new();
    let mut depth = 0usize;
    let mut start = 0usize;
    for (idx, ch) in input.char_indices() {
        match ch {
            '(' => depth += 1,
            ')' => depth = depth.saturating_sub(1),
            c if depth == 0 && (c == sep || (sep == ' ' && c.is_whitespace())) => {
                let slice = input[start..idx].trim();
                if !slice.is_empty() {
                    out.push(slice);
                }
                start = idx + ch.len_utf8();
            }
            _ => {}
        }
    }
    let tail = input[start..].trim();
    if !tail.is_empty() {
        out.push(tail);
    }
    out
}

fn extract_call_args<'a>(raw: &'a str, prefix: &str) -> Option<&'a str> {
    let lower = raw.to_ascii_lowercase();
    if !lower.starts_with(prefix) || !raw.ends_with(')') {
        return None;
    }
    Some(&raw[prefix.len()..raw.len() - 1])
}

fn parse_single_track(token: &str, available_w: f32) -> TrackSize {
    let t = token.trim();
    if let Some(inner) = extract_call_args(t, "minmax(") {
        let args = split_top_level(inner, ',');
        let min_px = parse_len(args.first().copied().unwrap_or("0px"), available_w);
        let max_raw = args.get(1).copied().unwrap_or("1fr").trim().to_ascii_lowercase();
        if let Some(fr) = max_raw.strip_suffix("fr") {
            return TrackSize::MinMax {
                min_px,
                max_fr: Some(fr.parse::<f32>().unwrap_or(1.0).max(0.1)),
                max_px: None,
            };
        }
        return TrackSize::MinMax {
            min_px,
            max_fr: None,
            max_px: Some(parse_len(&max_raw, available_w).max(min_px)),
        };
    }
    let lower = t.to_ascii_lowercase();
    if let Some(fr) = lower.strip_suffix("fr") {
        return TrackSize::Fr(fr.parse::<f32>().unwrap_or(1.0).max(0.1));
    }
    if let Some(pct) = lower.strip_suffix('%') {
        return TrackSize::Percent(pct.parse::<f32>().unwrap_or(0.0));
    }
    if lower == "auto" {
        return TrackSize::Auto;
    }
    TrackSize::Px(parse_len(&lower, available_w))
}

fn parse_len(raw: &str, available_w: f32) -> f32 {
    let v = raw.trim().to_ascii_lowercase();
    if v == "auto" || v == "min-content" || v == "max-content" {
        return 0.0;
    }
    if let Some(pct) = v.strip_suffix('%') {
        return available_w * pct.parse::<f32>().unwrap_or(0.0) / 100.0;
    }
    if let Some(px) = v.strip_suffix("px") {
        return px.parse::<f32>().unwrap_or(0.0).max(0.0);
    }
    if let Some(rem) = v.strip_suffix("rem").or_else(|| v.strip_suffix("em")) {
        return rem.parse::<f32>().unwrap_or(0.0).max(0.0) * 16.0;
    }
    v.parse::<f32>().unwrap_or(0.0).max(0.0)
}

/// Resuelve `grid-template-columns` soportando `repeat(N, ...)`, `auto-fit`, `minmax()`,
/// `fr`, `%`, `px` y herencia directa con `subgrid`.
pub fn parse_grid_tracks(
    template: &str,
    available_w: f32,
    gap: f32,
    child_count: usize,
) -> Vec<f32> {
    let trimmed = template.trim();
    if trimmed.is_empty() {
        let count = child_count.max(1);
        let w = ((available_w - gap * (count as f32 - 1.0)) / count as f32).max(20.0);
        return vec![w; count];
    }

    let mut defs: Vec<TrackSize> = Vec::new();
    for token in split_top_level(trimmed, ' ') {
        if let Some(inner) = extract_call_args(token, "repeat(") {
            let args = split_top_level(inner, ',');
            if args.len() >= 2 {
                let pattern = split_top_level(args[1], ' ');
                let count_raw = args[0].trim().to_ascii_lowercase();
                let count = if count_raw == "auto-fit" || count_raw == "auto-fill" {
                    let first = parse_single_track(pattern.first().copied().unwrap_or("160px"), available_w);
                    let min_px = match first {
                        TrackSize::MinMax { min_px, .. } => min_px,
                        TrackSize::Px(px) => px,
                        _ => 160.0,
                    }
                    .max(40.0);
                    (((available_w + gap) / (min_px + gap)).floor() as usize).max(1)
                } else {
                    count_raw.parse::<usize>().unwrap_or(1).max(1)
                };
                for _ in 0..count {
                    for p in &pattern {
                        defs.push(parse_single_track(p, available_w));
                    }
                }
            }
        } else {
            defs.push(parse_single_track(token, available_w));
        }
    }

    if defs.is_empty() {
        return vec![available_w.max(20.0)];
    }

    let total_gap = gap * (defs.len().saturating_sub(1) as f32);
    let mut fixed_used = 0.0_f32;
    let mut active_fr = 0.0_f32;
    let mut resolved = vec![0.0_f32; defs.len()];
    let mut clamped = vec![false; defs.len()];

    for (i, d) in defs.iter().enumerate() {
        match *d {
            TrackSize::Px(px) => {
                resolved[i] = px;
                fixed_used += px;
                clamped[i] = true;
            }
            TrackSize::Percent(pct) => {
                let px = available_w * pct / 100.0;
                resolved[i] = px;
                fixed_used += px;
                clamped[i] = true;
            }
            TrackSize::Fr(fr) => active_fr += fr,
            TrackSize::Auto => active_fr += 1.0,
            TrackSize::MinMax { max_fr: Some(fr), .. } => active_fr += fr,
            TrackSize::MinMax { max_px: Some(px), .. } => {
                resolved[i] = px;
                fixed_used += px;
                clamped[i] = true;
            }
            TrackSize::MinMax { min_px, .. } => {
                resolved[i] = min_px;
                fixed_used += min_px;
                clamped[i] = true;
            }
        }
    }

    let mut remaining = (available_w - total_gap - fixed_used).max(0.0);
    // Resolución iterativa de minmax(): fija cualquier track que caiga bajo su min_px
    for _ in 0..=defs.len() {
        let mut any_clamped = false;
        let fr_unit = if active_fr > 0.0 { remaining / active_fr } else { 0.0 };
        for (i, d) in defs.iter().enumerate() {
            if clamped[i] {
                continue;
            }
            if let TrackSize::MinMax {
                min_px,
                max_fr: Some(fr),
                ..
            } = *d
            {
                if fr_unit * fr < min_px {
                    resolved[i] = min_px;
                    clamped[i] = true;
                    active_fr -= fr;
                    remaining = (remaining - min_px).max(0.0);
                    any_clamped = true;
                }
            }
        }
        if !any_clamped {
            break;
        }
    }

    let final_fr_unit = if active_fr > 0.0 { remaining / active_fr } else { 0.0 };
    for (i, d) in defs.iter().enumerate() {
        if clamped[i] {
            continue;
        }
        resolved[i] = match *d {
            TrackSize::Fr(fr) => final_fr_unit * fr,
            TrackSize::Auto => final_fr_unit,
            TrackSize::MinMax {
                min_px,
                max_fr: Some(fr),
                ..
            } => (final_fr_unit * fr).max(min_px),
            _ => resolved[i],
        };
    }

    resolved
}

fn shift_subtree(doc: &Document, tree: &mut LayoutBoxTree, node_id: NodeId, dx: f32, dy: f32) {
    if dx == 0.0 && dy == 0.0 {
        return;
    }
    tree.boxes[node_id].x += dx;
    tree.boxes[node_id].y += dy;
    for &cid in &doc.nodes[node_id].children {
        shift_subtree(doc, tree, cid, dx, dy);
    }
}

fn align_row_subgrid_siblings(doc: &Document, tree: &mut LayoutBoxTree, row_nodes: &[NodeId]) {
    let subgrid_sibs: Vec<NodeId> = row_nodes
        .iter()
        .copied()
        .filter(|&nid| tree.boxes[nid].row_subgrid && doc.nodes[nid].children.len() > 1)
        .collect();
    if subgrid_sibs.len() < 2 {
        return;
    }

    let max_rows = subgrid_sibs
        .iter()
        .map(|&nid| doc.nodes[nid].children.len())
        .max()
        .unwrap_or(0);
    let mut row_heights = vec![0.0_f32; max_rows];

    for &sib in &subgrid_sibs {
        for (r_idx, &child_id) in doc.nodes[sib].children.iter().enumerate() {
            row_heights[r_idx] = row_heights[r_idx].max(tree.boxes[child_id].height);
        }
    }

    for &sib in &subgrid_sibs {
        let pad = doc.styles[sib].padding;
        let row_gap = tree.boxes[sib].grid_row_gap;
        let mut cursor_y = tree.boxes[sib].y + pad;
        let count = doc.nodes[sib].children.len();
        for (r_idx, &child_id) in doc.nodes[sib].children.iter().enumerate() {
            let dy = cursor_y - tree.boxes[child_id].y;
            shift_subtree(doc, tree, child_id, 0.0, dy);
            tree.boxes[child_id].height = row_heights[r_idx];
            cursor_y += row_heights[r_idx] + if r_idx + 1 < count { row_gap } else { 0.0 };
        }
        let new_h = (cursor_y - tree.boxes[sib].y) + pad;
        tree.boxes[sib].height = tree.boxes[sib].height.max(new_h);
    }
}

#[allow(clippy::too_many_arguments)]
fn layout_subtree(
    doc: &Document,
    dirty: &HashSet<NodeId>,
    node_id: NodeId,
    x: f32,
    y: f32,
    available_w: f32,
    tree: &mut LayoutBoxTree,
    inherited: Option<&InheritedGrid>,
) -> f32 {
    let cached = &tree.boxes[node_id];
    if !dirty.is_empty()
        && !dirty.contains(&node_id)
        && cached.height > 0.0
        && (cached.width - available_w).abs() < 0.01
    {
        let dy = y - cached.y;
        let dx = x - cached.x;
        shift_subtree(doc, tree, node_id, dx, dy);
        return tree.boxes[node_id].height;
    }

    tree.recomputed_count += 1;
    let style = &doc.styles[node_id];
    let node = &doc.nodes[node_id];
    let content_x = x + style.padding;
    let mut cursor_y = y + style.padding;
    let inner_w = (available_w - style.padding * 2.0).max(20.0);

    let mut is_col_subgrid = false;
    let mut is_row_subgrid = false;
    let mut computed_tracks: Vec<f32> = Vec::new();
    let mut eff_col_gap = style.column_gap;
    let mut eff_row_gap = style.row_gap;

    match style.display.as_str() {
        "grid" => {
            is_row_subgrid = style.grid_template_rows.eq_ignore_ascii_case("subgrid");
            let tracks = if style.grid_template_columns.eq_ignore_ascii_case("subgrid") {
                if let Some(parent) = inherited {
                    is_col_subgrid = true;
                    eff_col_gap = parent.column_gap;
                    eff_row_gap = parent.row_gap;
                    parent.tracks.clone()
                } else {
                    parse_grid_tracks("", inner_w, eff_col_gap, node.children.len())
                }
            } else {
                parse_grid_tracks(
                    &style.grid_template_columns,
                    inner_w,
                    eff_col_gap,
                    node.children.len(),
                )
            };

            let col_count = tracks.len().max(1);
            let mut col_cursor = 0usize;
            let mut row_nodes: Vec<NodeId> = Vec::new();
            let mut row_max_h = 0.0_f32;

            for &cid in &node.children {
                let c_style = &doc.styles[cid];
                let span = c_style.grid_column_span.max(1).min(col_count);

                if let Some(start) = c_style.grid_column_start {
                    if start < col_cursor && !row_nodes.is_empty() {
                        align_row_subgrid_siblings(doc, tree, &row_nodes);
                        let synced_h = row_nodes
                            .iter()
                            .map(|&nid| tree.boxes[nid].height)
                            .fold(row_max_h, f32::max);
                        cursor_y += synced_h + eff_row_gap;
                        row_nodes.clear();
                        row_max_h = 0.0;
                        col_cursor = 0;
                    }
                    col_cursor = start.min(col_count - 1);
                } else if col_cursor + span > col_count && !row_nodes.is_empty() {
                    align_row_subgrid_siblings(doc, tree, &row_nodes);
                    let synced_h = row_nodes
                        .iter()
                        .map(|&nid| tree.boxes[nid].height)
                        .fold(row_max_h, f32::max);
                    cursor_y += synced_h + eff_row_gap;
                    row_nodes.clear();
                    row_max_h = 0.0;
                    col_cursor = 0;
                }

                let eff_span = span.min(col_count - col_cursor);
                let child_tracks: Vec<f32> = tracks[col_cursor..col_cursor + eff_span].to_vec();
                let span_w = child_tracks.iter().sum::<f32>()
                    + eff_col_gap * (eff_span.saturating_sub(1) as f32);
                let col_x = content_x
                    + tracks[..col_cursor].iter().sum::<f32>()
                    + eff_col_gap * (col_cursor as f32);

                let ctx = InheritedGrid {
                    tracks: child_tracks,
                    column_gap: eff_col_gap,
                    row_gap: eff_row_gap,
                };
                let h = layout_subtree(doc, dirty, cid, col_x, cursor_y, span_w, tree, Some(&ctx));
                tree.boxes[cid].column_span = eff_span;
                row_nodes.push(cid);
                row_max_h = row_max_h.max(h);
                col_cursor += eff_span;

                if col_cursor >= col_count {
                    align_row_subgrid_siblings(doc, tree, &row_nodes);
                    let synced_h = row_nodes
                        .iter()
                        .map(|&nid| tree.boxes[nid].height)
                        .fold(row_max_h, f32::max);
                    cursor_y += synced_h + eff_row_gap;
                    row_nodes.clear();
                    row_max_h = 0.0;
                    col_cursor = 0;
                }
            }

            if !row_nodes.is_empty() {
                align_row_subgrid_siblings(doc, tree, &row_nodes);
                let synced_h = row_nodes
                    .iter()
                    .map(|&nid| tree.boxes[nid].height)
                    .fold(row_max_h, f32::max);
                cursor_y += synced_h;
            } else if !node.children.is_empty() {
                cursor_y -= eff_row_gap;
            }

            computed_tracks = tracks;
        }
        "flex" => {
            let count = node.children.len().max(1);
            let w = ((inner_w - eff_col_gap * (count as f32 - 1.0)) / count as f32).max(24.0);
            let mut cursor_x = content_x;
            let mut max_h = 0.0_f32;
            for &cid in &node.children {
                let h = layout_subtree(doc, dirty, cid, cursor_x, cursor_y, w, tree, None);
                max_h = max_h.max(h);
                cursor_x += w + eff_col_gap;
            }
            cursor_y += max_h;
        }
        _ => {
            for &cid in &node.children {
                let h = layout_subtree(doc, dirty, cid, content_x, cursor_y, inner_w, tree, None);
                cursor_y += h;
            }
            if node.children.is_empty() {
                cursor_y += style.font_size * 1.5;
            }
        }
    }

    let height = (cursor_y - y) + style.padding;
    tree.boxes[node_id] = LayoutBox {
        node_id,
        x,
        y,
        width: available_w,
        height,
        subgrid: is_col_subgrid || is_row_subgrid,
        row_subgrid: is_row_subgrid,
        column_span: tree.boxes[node_id].column_span.max(1),
        grid_tracks: computed_tracks,
        grid_column_gap: eff_col_gap,
        grid_row_gap: eff_row_gap,
    };
    height
}

#[cfg(test)]
mod tests {
    use super::*;
    use dionisio_dom::{parse_document, recompute_styles};

    #[test]
    fn parses_repeat_and_minmax_tracks() {
        let equal = parse_grid_tracks("repeat(3, 1fr)", 628.0, 14.0, 3);
        assert_eq!(equal.len(), 3);
        assert!((equal[0] - 200.0).abs() < 0.01);

        let clamped = parse_grid_tracks("minmax(220px, 1fr) 1fr 1fr", 500.0, 10.0, 3);
        assert_eq!(clamped[0], 220.0);
        assert!((clamped[1] - 130.0).abs() < 0.01);
        assert!((clamped[2] - 130.0).abs() < 0.01);
    }

    #[test]
    fn inherits_subgrid_columns_and_spans() {
        let html = r#"
            <div class="master">
                <div class="span2">A</div>
                <div>B</div>
                <div class="sub">
                    <div>S1</div>
                    <div>S2</div>
                    <div>S3</div>
                </div>
            </div>
        "#;
        let css = r#"
            .master { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
            .span2 { grid-column: span 2; }
            .sub { display: grid; grid-column: span 3; grid-template-columns: subgrid; }
        "#;
        let mut doc = parse_document(html, css);
        recompute_styles(&mut doc, 620.0);
        let tree = compute_layout(&doc, &[], 620.0);

        let master = &tree.boxes[1];
        let span2 = &tree.boxes[2];
        let sub = &tree.boxes[6];

        assert_eq!(master.grid_tracks.len(), 3);
        assert!((master.grid_tracks[0] - 200.0).abs() < 0.01);
        assert!((span2.width - 410.0).abs() < 0.01);
        assert!(sub.subgrid);
        assert_eq!(sub.grid_tracks.len(), 3);
        assert!((sub.grid_tracks[0] - master.grid_tracks[0]).abs() < 0.01);
    }

    #[test]
    fn aligns_row_subgrid_siblings() {
        let html = r#"
            <div class="master">
                <div class="card">
                    <div class="head">H1</div>
                    <div class="body">Corto</div>
                </div>
                <div class="card">
                    <div class="head tall">H2</div>
                    <div class="body">Texto</div>
                </div>
            </div>
        "#;
        let css = r#"
            .master { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
            .card { display: grid; grid-template-columns: 1fr; grid-template-rows: subgrid; gap: 8px; }
            .tall { font-size: 32px; }
        "#;
        let mut doc = parse_document(html, css);
        recompute_styles(&mut doc, 600.0);
        let tree = compute_layout(&doc, &[], 600.0);

        // Ambas tarjetas tienen su cabecera (nodos 3 y 8) igualadas a la altura de .tall
        assert!(tree.boxes[2].row_subgrid);
        assert!(tree.boxes[7].row_subgrid);
        assert!((tree.boxes[3].height - tree.boxes[8].height).abs() < 0.01);
        assert!((tree.boxes[5].y - tree.boxes[10].y).abs() < 0.01);
    }

    #[test]
    fn skips_clean_subtrees_in_incremental_layout() {
        let mut doc = parse_document("<div><p>Uno</p><p>Dos</p></div>", "");
        recompute_styles(&mut doc, 600.0);
        let mut tree = compute_layout(&doc, &[], 600.0);
        let initial_work = tree.recomputed_count;

        doc.clear_dirty();
        doc.mark_dirty_with_ancestors(2);
        let dirty = doc.dirty_nodes();
        compute_layout_incremental(&doc, &dirty, 600.0, &mut tree);

        assert!(tree.recomputed_count < initial_work);
    }
}
