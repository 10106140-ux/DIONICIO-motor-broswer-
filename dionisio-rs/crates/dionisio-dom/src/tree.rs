use crate::parser::parse_css_rules;
use std::collections::HashMap;

pub type NodeId = usize;

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub struct Specificity(pub u16, pub u16, pub u16);

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AttrSelector {
    pub name: String,
    pub op: Option<String>,
    pub value: Option<String>,
}

#[derive(Debug, Clone)]
pub struct Selector {
    pub raw: String,
    pub tag: Option<String>,
    pub id: Option<String>,
    pub classes: Vec<String>,
    pub attributes: Vec<AttrSelector>,
    pub is_universal: bool,
    pub is_pseudo_element: bool,
    pub is_root: bool,
    pub specificity: Specificity,
}

#[derive(Debug, Clone)]
pub struct Declaration {
    pub name: String,
    pub value: String,
    pub important: bool,
}

#[derive(Debug, Clone)]
pub struct CssRule {
    pub selectors: Vec<Selector>,
    pub declarations: Vec<Declaration>,
    pub order: usize,
}

#[derive(Debug, Clone)]
pub struct ElementData {
    pub tag_name: String,
    pub attributes: HashMap<String, String>,
}

#[derive(Debug, Clone)]
pub enum NodeData {
    Root,
    Element(ElementData),
    Text(String),
}

#[derive(Debug, Clone)]
pub struct Node {
    pub id: NodeId,
    pub parent: Option<NodeId>,
    pub children: Vec<NodeId>,
    pub data: NodeData,
    pub dirty: bool,
}

#[derive(Debug, Clone)]
pub struct ComputedStyle {
    pub display: String,
    pub color: String,
    pub background_color: Option<String>,
    pub font_size: f32,
    pub padding: f32,
    pub margin: f32,
    pub gap: f32,
    pub row_gap: f32,
    pub column_gap: f32,
    pub grid_template_columns: String,
    pub grid_template_rows: String,
    pub grid_column_span: usize,
    pub grid_column_start: Option<usize>,
}

impl Default for ComputedStyle {
    fn default() -> Self {
        Self {
            display: "block".into(),
            color: "#0f172a".into(),
            background_color: None,
            font_size: 15.0,
            padding: 0.0,
            margin: 0.0,
            gap: 0.0,
            row_gap: 0.0,
            column_gap: 0.0,
            grid_template_columns: String::new(),
            grid_template_rows: String::new(),
            grid_column_span: 1,
            grid_column_start: None,
        }
    }
}

#[derive(Debug, Clone)]
pub struct Document {
    pub nodes: Vec<Node>,
    pub styles: Vec<ComputedStyle>,
    pub raw_css: String,
    pub css_rules: Vec<CssRule>,
}

impl Document {
    pub fn new(raw_css: String) -> Self {
        let css_rules = parse_css_rules(&raw_css);
        Self {
            nodes: vec![Node {
                id: 0,
                parent: None,
                children: Vec::new(),
                data: NodeData::Root,
                dirty: true,
            }],
            styles: vec![ComputedStyle::default()],
            raw_css,
            css_rules,
        }
    }

    pub fn alloc(&mut self, data: NodeData) -> NodeId {
        let id = self.nodes.len();
        self.nodes.push(Node {
            id,
            parent: None,
            children: Vec::new(),
            data,
            dirty: true,
        });
        self.styles.push(ComputedStyle::default());
        id
    }

    pub fn append(&mut self, parent: NodeId, child: NodeId) {
        self.nodes[child].parent = Some(parent);
        self.nodes[parent].children.push(child);
        self.mark_dirty_with_ancestors(parent);
    }

    /// Marca un nodo y todos sus ancestros como sucios para layout incremental.
    pub fn mark_dirty_with_ancestors(&mut self, start: NodeId) {
        let mut current = Some(start);
        while let Some(nid) = current {
            self.nodes[nid].dirty = true;
            current = self.nodes[nid].parent;
        }
    }

    pub fn clear_dirty(&mut self) {
        for node in &mut self.nodes {
            node.dirty = false;
        }
    }

    pub fn dirty_nodes(&self) -> Vec<NodeId> {
        self.nodes.iter().filter(|n| n.dirty).map(|n| n.id).collect()
    }

    pub fn refresh_rules(&mut self) {
        self.css_rules = parse_css_rules(&self.raw_css);
    }
}

/// Resuelve referencias CSS `var(--nombre, fallback)` usando las variables recolectadas.
pub fn resolve_vars(value: &str, vars: &HashMap<String, String>) -> String {
    let mut result = value.to_string();
    let mut guard = 0;
    while guard < 8 {
        let Some(start) = result.find("var(") else {
            break;
        };
        let after = &result[start + 4..];
        let Some(end_rel) = after.find(')') else {
            break;
        };
        let inner = after[..end_rel].trim();
        let (var_name, fallback) = match inner.split_once(',') {
            Some((n, fb)) => (n.trim(), Some(fb.trim())),
            None => (inner, None),
        };
        let replacement = vars
            .get(var_name)
            .map(String::as_str)
            .or(fallback)
            .unwrap_or("")
            .to_string();
        result.replace_range(start..start + 4 + end_rel + 1, &replacement);
        guard += 1;
    }
    result
}

fn parse_px(raw: &str, base_font: f32) -> f32 {
    let v = raw.trim().to_ascii_lowercase();
    if v == "auto" || v == "none" || v == "0" {
        return 0.0;
    }
    if let Some(num) = v.strip_suffix("px") {
        return num.trim().parse::<f32>().unwrap_or(0.0);
    }
    if let Some(num) = v.strip_suffix("rem").or_else(|| v.strip_suffix("em")) {
        return num.trim().parse::<f32>().unwrap_or(0.0) * base_font;
    }
    v.parse::<f32>().unwrap_or(0.0)
}

fn parse_grid_column(raw: &str) -> (usize, Option<usize>) {
    let v = raw.trim().to_ascii_lowercase();
    if let Some((left, right)) = v.split_once('/') {
        let start = left.trim().parse::<usize>().ok().filter(|&n| n >= 1).map(|n| n - 1);
        let right = right.trim();
        let span = if let Some(rest) = right.strip_prefix("span") {
            rest.trim().parse::<usize>().unwrap_or(1).max(1)
        } else if let (Some(s), Ok(end)) = (start, right.parse::<usize>()) {
            end.saturating_sub(1).saturating_sub(s).max(1)
        } else {
            1
        };
        return (span, start);
    }
    if let Some(rest) = v.strip_prefix("span") {
        return (rest.trim().parse::<usize>().unwrap_or(1).max(1), None);
    }
    if let Ok(single) = v.parse::<usize>() {
        if single >= 1 {
            return (1, Some(single - 1));
        }
    }
    (1, None)
}

fn matches_attribute(el: &ElementData, attr: &AttrSelector) -> bool {
    let Some(actual) = el.attributes.get(&attr.name) else {
        return false;
    };
    let (Some(op), Some(target)) = (attr.op.as_deref(), attr.value.as_deref()) else {
        return true;
    };
    match op {
        "=" => actual.eq_ignore_ascii_case(target),
        "~=" => actual.split_whitespace().any(|tok| tok == target),
        "^=" => actual.starts_with(target),
        "$=" => actual.ends_with(target),
        "*=" => actual.contains(target),
        "|=" => actual == target || actual.starts_with(&format!("{target}-")),
        _ => false,
    }
}

fn matches_selector(el: &ElementData, sel: &Selector) -> bool {
    if sel.is_root || sel.is_pseudo_element {
        return false;
    }
    let has_matcher = sel.tag.is_some()
        || sel.id.is_some()
        || !sel.classes.is_empty()
        || !sel.attributes.is_empty()
        || sel.is_universal;
    if !has_matcher {
        return false;
    }
    if let Some(ref tag) = sel.tag {
        if el.tag_name != *tag {
            return false;
        }
    }
    if let Some(ref id) = sel.id {
        if el.attributes.get("id").map(String::as_str) != Some(id.as_str()) {
            return false;
        }
    }
    if !sel.classes.is_empty() {
        let class_attr = el.attributes.get("class").map(String::as_str).unwrap_or("");
        let node_classes: Vec<&str> = class_attr.split_whitespace().collect();
        for c in &sel.classes {
            if !node_classes.contains(&c.as_str()) {
                return false;
            }
        }
    }
    for attr in &sel.attributes {
        if !matches_attribute(el, attr) {
            return false;
        }
    }
    true
}

fn apply_declaration(style: &mut ComputedStyle, name: &str, value: &str) {
    match name {
        "display" => style.display = value.trim().to_ascii_lowercase(),
        "color" => style.color = value.trim().to_string(),
        "background-color" | "background" => {
            if !value.trim().eq_ignore_ascii_case("transparent") {
                style.background_color = Some(value.trim().to_string());
            }
        }
        "font-size" => style.font_size = parse_px(value, 15.0).max(10.0),
        "padding" => style.padding = parse_px(value.split_whitespace().next().unwrap_or("0"), style.font_size),
        "margin" => style.margin = parse_px(value.split_whitespace().next().unwrap_or("0"), style.font_size),
        "gap" => {
            let mut parts = value.split_whitespace();
            let row = parse_px(parts.next().unwrap_or("0"), style.font_size);
            let col = parts.next().map(|s| parse_px(s, style.font_size)).unwrap_or(row);
            style.gap = row;
            style.row_gap = row;
            style.column_gap = col;
        }
        "row-gap" => style.row_gap = parse_px(value, style.font_size),
        "column-gap" => style.column_gap = parse_px(value, style.font_size),
        "grid-template-columns" => style.grid_template_columns = value.trim().to_string(),
        "grid-template-rows" => style.grid_template_rows = value.trim().to_string(),
        "grid-column" => {
            let (span, start) = parse_grid_column(value);
            style.grid_column_span = span;
            style.grid_column_start = start;
        }
        _ => {}
    }
}

/// Recalcula estilos aplicando UA defaults, variables `:root`, especificidad y `!important`.
pub fn recompute_styles(doc: &mut Document, viewport_width: f32) {
    let compact = viewport_width < 640.0;
    let mut root_vars: HashMap<String, String> = HashMap::new();
    for rule in &doc.css_rules {
        if rule.selectors.iter().any(|s| s.is_root) {
            for d in &rule.declarations {
                if d.name.starts_with("--") {
                    root_vars.insert(d.name.clone(), d.value.clone());
                }
            }
        }
    }

    let rules_snapshot = doc.css_rules.clone();
    for idx in 0..doc.nodes.len() {
        let mut style = ComputedStyle::default();
        if let NodeData::Element(ref el) = doc.nodes[idx].data {
            match el.tag_name.as_str() {
                "h1" => style.font_size = if compact { 24.0 } else { 32.0 },
                "h2" => style.font_size = if compact { 18.0 } else { 22.0 },
                "span" | "a" | "code" | "strong" | "em" | "kbd" | "mark" => {
                    style.display = "inline".into();
                }
                "style" | "script" | "meta" | "link" | "head" => {
                    style.display = "none".into();
                }
                _ => {}
            }

            let mut matched: Vec<(bool, Specificity, usize, &Declaration)> = Vec::new();
            for rule in &rules_snapshot {
                let best_spec = rule
                    .selectors
                    .iter()
                    .filter(|s| matches_selector(el, s))
                    .map(|s| s.specificity)
                    .max();
                if let Some(spec) = best_spec {
                    for decl in &rule.declarations {
                        matched.push((decl.important, spec, rule.order, decl));
                    }
                }
            }
            matched.sort_by(|a, b| (a.0, a.1, a.2).cmp(&(b.0, b.1, b.2)));

            for (_, _, _, decl) in matched {
                if !decl.name.starts_with("--") {
                    let resolved = resolve_vars(&decl.value, &root_vars);
                    apply_declaration(&mut style, &decl.name, &resolved);
                }
            }
        } else if let NodeData::Text(_) = doc.nodes[idx].data {
            if let Some(pid) = doc.nodes[idx].parent {
                style.font_size = doc.styles[pid].font_size;
                style.color = doc.styles[pid].color.clone();
            }
        }
        doc.styles[idx] = style;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::parser::parse_document;

    #[test]
    fn resolves_root_vars_and_subgrid_specificity() {
        let html = r#"<div class="grid"><div id="sub" class="inner"></div></div>"#;
        let css = r#"
            :root { --pad: 16px; --gap: 10px 14px; }
            .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--gap); padding: var(--pad); }
            .inner { display: block; }
            #sub { display: grid; grid-template-columns: subgrid; grid-column: span 2; }
        "#;
        let mut doc = parse_document(html, css);
        recompute_styles(&mut doc, 960.0);

        let grid_style = &doc.styles[1];
        assert_eq!(grid_style.display, "grid");
        assert_eq!(grid_style.padding, 16.0);
        assert_eq!(grid_style.row_gap, 10.0);
        assert_eq!(grid_style.column_gap, 14.0);

        let sub_style = &doc.styles[2];
        assert_eq!(sub_style.display, "grid");
        assert_eq!(sub_style.grid_template_columns, "subgrid");
        assert_eq!(sub_style.grid_column_span, 2);
    }

    #[test]
    fn propagates_dirty_flag_up_to_root() {
        let mut doc = parse_document("<div><section><p>Hola</p></section></div>", "");
        doc.clear_dirty();
        assert!(doc.dirty_nodes().is_empty());
        doc.mark_dirty_with_ancestors(3);
        let dirty = doc.dirty_nodes();
        assert!(dirty.contains(&0));
        assert!(dirty.contains(&1));
        assert!(dirty.contains(&2));
        assert!(dirty.contains(&3));
    }

    #[test]
    fn handles_attribute_selectors_without_hiding_document() {
        let html = r#"<main><p>Visible</p><div hidden="hidden">Oculto</div><button type="submit">Ir</button></main>"#;
        let css = r#"
            [hidden] { display: none; }
            button[type="submit"] { color: #c2410c; }
            button::-moz-focus-inner { display: none; }
        "#;
        let mut doc = parse_document(html, css);
        recompute_styles(&mut doc, 900.0);

        assert_eq!(doc.styles[0].display, "block");
        assert_eq!(doc.styles[1].display, "block");
        assert_eq!(doc.styles[4].display, "none");
        assert_eq!(doc.styles[6].display, "block");
        assert_eq!(doc.styles[6].color, "#c2410c");
    }
}
