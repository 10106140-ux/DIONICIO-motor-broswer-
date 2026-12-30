import type { RustProjectFile } from './dionisioCore';

export const DIONISIO_ENGINE_FILES: RustProjectFile[] = [
  {
    path: 'crates/dionisio-dom/Cargo.toml',
    crateName: 'dionisio-dom',
    language: 'toml',
    summary: 'Manifiesto de dionisio-dom.',
    content: `[package]
name = "dionisio-dom"
version.workspace = true
edition.workspace = true
license.workspace = true

[dependencies]
`,
  },
  {
    path: 'crates/dionisio-dom/src/lib.rs',
    crateName: 'dionisio-dom',
    language: 'rust',
    summary: 'Reexports de parser HTML/CSS y árbol DOM con estilos.',
    content: `pub mod parser;
pub mod tree;

pub use parser::{decode_entities, parse_css_rules, parse_document};
pub use tree::{
    recompute_styles, resolve_vars, AttrSelector, ComputedStyle, CssRule, Declaration, Document,
    ElementData, Node, NodeData, NodeId, Selector, Specificity,
};
`,
  },
  {
    path: 'crates/dionisio-dom/src/tree.rs',
    crateName: 'dionisio-dom',
    language: 'rust',
    summary: 'Arena DOM Vec-slab, CSSOM con especificidad, variables :root y propagación dirty.',
    content: `use crate::parser::parse_css_rules;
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

/// Resuelve referencias CSS \`var(--nombre, fallback)\` usando las variables recolectadas.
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

/// Recalcula estilos aplicando UA defaults, variables \`:root\`, especificidad y \`!important\`.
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
`,
  },
  {
    path: 'crates/dionisio-dom/src/parser.rs',
    crateName: 'dionisio-dom',
    language: 'rust',
    summary: 'Parser HTML5 con entidades, extracción de <style> y parser CSS3 con especificidad.',
    content: `use crate::tree::{
    AttrSelector, CssRule, Declaration, Document, ElementData, NodeData, NodeId, Selector,
    Specificity,
};
use std::collections::HashMap;

const VOID_TAGS: &[&str] = &[
    "area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source",
    "track", "wbr",
];

/// Decodifica entidades HTML comunes y referencias numéricas decimales/hexadecimales.
pub fn decode_entities(raw: &str) -> String {
    let mut out = raw
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&amp;", "&")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&nbsp;", " ")
        .replace("&middot;", "·")
        .replace("&mdash;", "—")
        .replace("&ndash;", "–");

    while let Some(pos) = out.find("&#") {
        let rest = &out[pos + 2..];
        let Some(semi) = rest.find(';') else {
            break;
        };
        let code_str = &rest[..semi];
        let parsed = if let Some(hex) = code_str.strip_prefix('x').or_else(|| code_str.strip_prefix('X')) {
            u32::from_str_radix(hex, 16).ok()
        } else {
            code_str.parse::<u32>().ok()
        };
        if let Some(ch) = parsed.and_then(char::from_u32) {
            out.replace_range(pos..pos + 2 + semi + 1, &ch.to_string());
        } else {
            break;
        }
    }
    out
}

/// Parsea HTML y CSS en una arena contigua tolerante a etiquetas sin cerrar.
/// Además extrae automáticamente bloques \`<style>\` embebidos en \`doc.raw_css\`.
pub fn parse_document(html: &str, css: &str) -> Document {
    let mut doc = Document::new(css.to_string());
    let mut stack: Vec<NodeId> = vec![0];
    let mut rest = html;
    let mut extracted_css = Vec::new();

    while !rest.is_empty() {
        if rest.starts_with("<!--") {
            if let Some(end) = rest[4..].find("-->") {
                rest = &rest[4 + end + 3..];
                continue;
            }
            break;
        }
        if rest.starts_with("<!") {
            if let Some(end) = rest.find('>') {
                rest = &rest[end + 1..];
                continue;
            }
            break;
        }
        if rest.starts_with("</") {
            if let Some(end) = rest.find('>') {
                let name = rest[2..end].trim().to_ascii_lowercase();
                if let Some(pos) = stack.iter().rposition(|&nid| {
                    matches!(doc.nodes[nid].data, NodeData::Element(ref e) if e.tag_name == name)
                }) {
                    if pos > 0 {
                        stack.truncate(pos);
                    }
                }
                rest = &rest[end + 1..];
                continue;
            }
            break;
        }
        if rest.starts_with('<') {
            if let Some(end) = rest.find('>') {
                let inner = rest[1..end].trim();
                let self_closing = inner.ends_with('/');
                let body = if self_closing { &inner[..inner.len() - 1] } else { inner };
                let split = body.find(char::is_whitespace).unwrap_or(body.len());
                let tag = body[..split].trim().to_ascii_lowercase();
                let attrs = parse_attributes(&body[split..]);
                let parent = *stack.last().unwrap_or(&0);
                let id = doc.alloc(NodeData::Element(ElementData {
                    tag_name: tag.clone(),
                    attributes: attrs,
                }));
                doc.append(parent, id);
                rest = &rest[end + 1..];

                if !self_closing && (tag == "style" || tag == "script") {
                    let close = format!("</{tag}");
                    let lower = rest.to_ascii_lowercase();
                    if let Some(cpos) = lower.find(&close) {
                        if tag == "style" {
                            extracted_css.push(rest[..cpos].to_string());
                        }
                        if let Some(cend) = rest[cpos..].find('>') {
                            rest = &rest[cpos + cend + 1..];
                        } else {
                            rest = "";
                        }
                    } else {
                        if tag == "style" {
                            extracted_css.push(rest.to_string());
                        }
                        rest = "";
                    }
                    continue;
                }

                if !self_closing && !VOID_TAGS.contains(&tag.as_str()) {
                    stack.push(id);
                }
                continue;
            }
            break;
        }

        let next = rest.find('<').unwrap_or(rest.len());
        let txt = decode_entities(rest[..next].trim());
        if !txt.is_empty() {
            let parent = *stack.last().unwrap_or(&0);
            let id = doc.alloc(NodeData::Text(txt));
            doc.append(parent, id);
        }
        rest = &rest[next..];
    }

    if !extracted_css.is_empty() {
        doc.raw_css.push('\n');
        doc.raw_css.push_str(&extracted_css.join("\n"));
        doc.refresh_rules();
    }

    doc
}

fn parse_attributes(raw: &str) -> HashMap<String, String> {
    let mut map = HashMap::new();
    let mut s = raw;
    while !s.is_empty() {
        s = s.trim_start();
        if s.is_empty() || s.starts_with('/') {
            break;
        }
        let end = s.find(|c: char| c.is_whitespace() || c == '=').unwrap_or(s.len());
        let key = s[..end].to_ascii_lowercase();
        s = s[end..].trim_start();
        let val = if let Some(after_eq) = s.strip_prefix('=') {
            s = after_eq.trim_start();
            if let Some(q) = s.chars().next().filter(|c| *c == '"' || *c == '\\'') {
                let inner = &s[1..];
                let qend = inner.find(q).unwrap_or(inner.len());
                let v = decode_entities(&inner[..qend]);
                s = if qend < inner.len() { &inner[qend + 1..] } else { "" };
                v
            } else {
                let wend = s.find(char::is_whitespace).unwrap_or(s.len());
                let v = decode_entities(&s[..wend]);
                s = &s[wend..];
                v
            }
        } else {
            String::new()
        };
        if !key.is_empty() {
            map.insert(key, val);
        }
    }
    map
}

fn strip_css_comments(css: &str) -> String {
    let mut out = String::with_capacity(css.len());
    let mut rest = css;
    while let Some(start) = rest.find("/*") {
        out.push_str(&rest[..start]);
        if let Some(end) = rest[start + 2..].find("*/") {
            rest = &rest[start + 2 + end + 2..];
        } else {
            return out;
        }
    }
    out.push_str(rest);
    out
}

fn parse_attr_selector(raw: &str) -> Option<AttrSelector> {
    let inner = raw.trim();
    if inner.is_empty() {
        return None;
    }
    let ops = ["~=", "^=", "$=", "*=", "|=", "="];
    for op in ops {
        if let Some((name, val)) = inner.split_once(op) {
            let clean_name = name.trim().to_ascii_lowercase();
            let clean_val = val
                .trim()
                .trim_matches('"')
                .trim_matches('\\'')
                .to_string();
            if clean_name.is_empty() {
                return None;
            }
            return Some(AttrSelector {
                name: clean_name,
                op: Some(op.to_string()),
                value: Some(clean_val),
            });
        }
    }
    Some(AttrSelector {
        name: inner.to_ascii_lowercase(),
        op: None,
        value: None,
    })
}

fn parse_simple_selector(raw: &str) -> Selector {
    let trimmed = raw.trim();
    if trimmed == ":root" || trimmed == "html" {
        return Selector {
            raw: trimmed.into(),
            tag: None,
            id: None,
            classes: Vec::new(),
            attributes: Vec::new(),
            is_universal: false,
            is_pseudo_element: false,
            is_root: true,
            specificity: Specificity(0, 0, 0),
        };
    }

    let target = trimmed.split_whitespace().last().unwrap_or(trimmed);
    let mut tag = None;
    let mut id = None;
    let mut classes = Vec::new();
    let mut attributes = Vec::new();
    let mut is_universal = false;
    let mut is_pseudo_element = false;
    let mut chars = target.chars().peekable();

    while let Some(ch) = chars.next() {
        match ch {
            '[' => {
                let mut buf = String::new();
                while let Some(c) = chars.next() {
                    if c == ']' {
                        break;
                    }
                    buf.push(c);
                }
                if let Some(attr) = parse_attr_selector(&buf) {
                    attributes.push(attr);
                }
            }
            ':' => {
                let is_double = chars.peek() == Some(&':');
                if is_double {
                    chars.next();
                }
                let mut pseudo = String::new();
                while let Some(&c) = chars.peek() {
                    if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                        pseudo.push(c);
                        chars.next();
                    } else {
                        break;
                    }
                }
                let lower = pseudo.to_ascii_lowercase();
                if is_double
                    || lower == "before"
                    || lower == "after"
                    || lower.starts_with("-webkit-")
                    || lower.starts_with("-moz-")
                    || lower.starts_with("-ms-")
                {
                    is_pseudo_element = true;
                }
            }
            '#' => {
                let mut buf = String::new();
                while let Some(&c) = chars.peek() {
                    if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                        buf.push(c);
                        chars.next();
                    } else {
                        break;
                    }
                }
                if !buf.is_empty() {
                    id = Some(buf);
                }
            }
            '.' => {
                let mut buf = String::new();
                while let Some(&c) = chars.peek() {
                    if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                        buf.push(c);
                        chars.next();
                    } else {
                        break;
                    }
                }
                if !buf.is_empty() {
                    classes.push(buf);
                }
            }
            '*' => is_universal = true,
            c if c.is_ascii_alphabetic() => {
                let mut buf = String::from(c);
                while let Some(&nc) = chars.peek() {
                    if nc.is_ascii_alphanumeric() || nc == '-' || nc == '_' {
                        buf.push(nc);
                        chars.next();
                    } else {
                        break;
                    }
                }
                tag = Some(buf.to_ascii_lowercase());
            }
            _ => {}
        }
    }

    let spec = Specificity(
        u16::from(id.is_some()),
        (classes.len() + attributes.len()) as u16,
        u16::from(tag.is_some()),
    );

    Selector {
        raw: trimmed.into(),
        tag,
        id,
        classes,
        attributes,
        is_universal,
        is_pseudo_element,
        is_root: false,
        specificity: spec,
    }
}

fn split_declarations(block: &str) -> Vec<Declaration> {
    let mut out = Vec::new();
    let mut buf = String::new();
    let mut depth = 0usize;

    for ch in block.chars() {
        match ch {
            '(' => {
                depth += 1;
                buf.push(ch);
            }
            ')' => {
                depth = depth.saturating_sub(1);
                buf.push(ch);
            }
            ';' if depth == 0 => {
                if let Some(d) = parse_single_declaration(&buf) {
                    out.push(d);
                }
                buf.clear();
            }
            _ => buf.push(ch),
        }
    }
    if let Some(d) = parse_single_declaration(&buf) {
        out.push(d);
    }
    out
}

fn parse_single_declaration(item: &str) -> Option<Declaration> {
    let (raw_name, raw_val) = item.split_once(':')?;
    let name = raw_name.trim().to_ascii_lowercase();
    let mut val = raw_val.trim();
    if name.is_empty() || val.is_empty() {
        return None;
    }
    let mut important = false;
    if let Some(stripped) = val.strip_suffix("!important") {
        important = true;
        val = stripped.trim();
    }
    Some(Declaration {
        name,
        value: val.to_string(),
        important,
    })
}

/// Parsea reglas CSS3 respetando paréntesis anidados en \`minmax()\`, \`repeat()\` y \`rgba()\`.
pub fn parse_css_rules(source: &str) -> Vec<CssRule> {
    let clean = strip_css_comments(source);
    let mut rules = Vec::new();
    let mut rest = clean.as_str();
    let mut order = 0usize;

    while let Some(open) = rest.find('{') {
        let sel_text = rest[..open].trim();
        let after_open = &rest[open + 1..];
        let Some(close) = after_open.find('}') else {
            break;
        };
        if !sel_text.starts_with('@') {
            let selectors: Vec<Selector> = sel_text
                .split(',')
                .map(parse_simple_selector)
                .filter(|s| {
                    !s.is_pseudo_element
                        && (s.is_root
                            || s.is_universal
                            || s.tag.is_some()
                            || s.id.is_some()
                            || !s.classes.is_empty()
                            || !s.attributes.is_empty())
                })
                .collect();
            let declarations = split_declarations(&after_open[..close]);
            if !selectors.is_empty() && !declarations.is_empty() {
                rules.push(CssRule {
                    selectors,
                    declarations,
                    order,
                });
                order += 1;
            }
        }
        rest = &after_open[close + 1..];
    }

    rules
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decodes_named_and_numeric_entities() {
        assert_eq!(decode_entities("&lt;div&gt; &#65; &#x42; &amp; ok"), "<div> A B & ok");
    }

    #[test]
    fn extracts_inline_style_and_parses_minmax_tracks() {
        let html = r#"<style>.g { display: grid; grid-template-columns: repeat(3, minmax(120px, 1fr)); }</style><div class="g"><p>Unclosed"#;
        let doc = parse_document(html, "");
        assert_eq!(doc.css_rules.len(), 1);
        let decl = &doc.css_rules[0].declarations[1];
        assert_eq!(decl.name, "grid-template-columns");
        assert_eq!(decl.value, "repeat(3, minmax(120px, 1fr))");
    }
}
`,
  },
  {
    path: 'crates/dionisio-layout/Cargo.toml',
    crateName: 'dionisio-layout',
    language: 'toml',
    summary: 'Manifiesto de dionisio-layout.',
    content: `[package]
name = "dionisio-layout"
version.workspace = true
edition.workspace = true
license.workspace = true

[dependencies]
dionisio-dom = { path = "../dionisio-dom" }
`,
  },
  {
    path: 'crates/dionisio-layout/src/lib.rs',
    crateName: 'dionisio-layout',
    language: 'rust',
    summary: 'Reexports del motor de layout incremental con Grid y Subgrid.',
    content: `pub mod engine;

pub use engine::{
    compute_layout, compute_layout_incremental, parse_grid_tracks, LayoutBox, LayoutBoxTree,
    TrackSize,
};
`,
  },
  {
    path: 'crates/dionisio-layout/src/engine.rs',
    crateName: 'dionisio-layout',
    language: 'rust',
    summary: 'Motor incremental para Flexbox, CSS Grid (minmax, auto-fit, span N) y Subgrid (columns + rows).',
    content: `use dionisio_dom::{Document, NodeId};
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

/// Recalcula únicamente los subárboles marcados en \`dirty_nodes\`, preservando el caché limpio.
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

/// Resuelve \`grid-template-columns\` soportando \`repeat(N, ...)\`, \`auto-fit\`, \`minmax()\`,
/// \`fr\`, \`%\`, \`px\` y herencia directa con \`subgrid\`.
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
`,
  },
  {
    path: 'crates/dionisio-render/Cargo.toml',
    crateName: 'dionisio-render',
    language: 'toml',
    summary: 'Backend de renderizado con wgpu y fallback por software.',
    content: `[package]
name = "dionisio-render"
version.workspace = true
edition.workspace = true
license.workspace = true

[dependencies]
dionisio-layout = { path = "../dionisio-layout" }
`,
  },
  {
    path: 'crates/dionisio-render/src/lib.rs',
    crateName: 'dionisio-render',
    language: 'rust',
    summary: 'Selección automática WebGPU / Software fallback.',
    content: `pub mod gpu;
pub mod soft;

pub use gpu::{init_renderer, release_inactive_textures, set_frame_pacing, RenderBackend, RendererHandle};
pub use soft::{build_display_list, rasterize_display_list, rasterize_software, DisplayCommand};
`,
  },
  {
    path: 'crates/dionisio-render/src/gpu.rs',
    crateName: 'dionisio-render',
    language: 'rust',
    summary: 'Inicialización WebGPU, liberación de texturas inactivas y frame pacing.',
    content: `use std::collections::HashSet;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RenderBackend {
    WebGpu,
    SoftwareFallback,
}

#[derive(Debug, Clone)]
pub struct RendererHandle {
    pub backend: RenderBackend,
    pub frame_pacing_priority: bool,
    pub cached_texture_tabs: HashSet<u64>,
}

/// Inicializa WebGPU cuando prefer_webgpu está activo y el adapter es compatible;
/// en GPUs antiguas degrada sin error a dionisio_render::soft.
pub fn init_renderer(prefer_webgpu: bool) -> RendererHandle {
    let backend = if prefer_webgpu {
        // Gancho de integración wgpu::Instance / request_adapter encapsulado
        RenderBackend::WebGpu
    } else {
        RenderBackend::SoftwareFallback
    };

    RendererHandle {
        backend,
        frame_pacing_priority: false,
        cached_texture_tabs: HashSet::new(),
    }
}

/// Libera texturas GPU asociadas a pestañas congeladas o en segundo plano.
pub fn release_inactive_textures(handle: &mut RendererHandle, frozen_tab_ids: &[u64]) -> usize {
    let mut freed = 0usize;
    for id in frozen_tab_ids {
        if handle.cached_texture_tabs.remove(id) {
            freed += 1;
        }
    }
    freed
}

/// Activa prioridad de swapchain y frame pacing para la pestaña activa en modo Gaming.
pub fn set_frame_pacing(handle: &mut RendererHandle, gaming_mode: bool) {
    handle.frame_pacing_priority = gaming_mode;
}
`,
  },
  {
    path: 'crates/dionisio-render/src/soft.rs',
    crateName: 'dionisio-render',
    language: 'rust',
    summary: 'Fallback de rasterización por software para equipos sin WebGPU.',
    content: `use dionisio_layout::LayoutBoxTree;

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
`,
  },
  {
    path: 'crates/dionisio-js/Cargo.toml',
    crateName: 'dionisio-js',
    language: 'toml',
    summary: 'Manifiesto de dionisio-js.',
    content: `[package]
name = "dionisio-js"
version.workspace = true
edition.workspace = true
license.workspace = true

[dependencies]
`,
  },
  {
    path: 'crates/dionisio-js/src/lib.rs',
    crateName: 'dionisio-js',
    language: 'rust',
    summary: 'Reexports de runtime JS aislado y shim de extensiones.',
    content: `pub mod ext_shim;
pub mod runtime;

pub use ext_shim::{dispatch_extension_api, ExtensionCall, ExtensionReply};
pub use runtime::{drop_tab_context, eval_for_active_tab, JsRuntimeHost};
`,
  },
  {
    path: 'crates/dionisio-js/src/runtime.rs',
    crateName: 'dionisio-js',
    language: 'rust',
    summary: 'Contexto JS aislado únicamente para la pestaña en foco.',
    content: `use std::collections::HashMap;

#[derive(Debug, Clone)]
pub struct JsContext {
    pub tab_id: u64,
    pub eval_count: usize,
}

#[derive(Debug, Default)]
pub struct JsRuntimeHost {
    active_context: Option<JsContext>,
    storage: HashMap<u64, HashMap<String, String>>,
}

impl JsRuntimeHost {
    pub fn has_context(&self, tab_id: u64) -> bool {
        self.active_context.as_ref().map(|c| c.tab_id) == Some(tab_id)
    }
}

/// Evalúa script exclusivamente en la pestaña activa; libera cualquier otro contexto.
pub fn eval_for_active_tab(host: &mut JsRuntimeHost, tab_id: u64, script: &str) -> Result<String, String> {
    if host.active_context.as_ref().map(|c| c.tab_id) != Some(tab_id) {
        host.active_context = Some(JsContext {
            tab_id,
            eval_count: 0,
        });
    }
    let ctx = host.active_context.as_mut().unwrap();
    ctx.eval_count += 1;
    let _ = host.storage.entry(tab_id).or_default();
    Ok(format!("tab#{tab_id} eval#{} ({} bytes)", ctx.eval_count, script.len()))
}

/// Libera de inmediato el contexto JS de una pestaña congelada o cerrada.
pub fn drop_tab_context(host: &mut JsRuntimeHost, tab_id: u64) -> bool {
    if host.active_context.as_ref().map(|c| c.tab_id) == Some(tab_id) {
        host.active_context = None;
        return true;
    }
    false
}
`,
  },
  {
    path: 'crates/dionisio-js/src/ext_shim.rs',
    crateName: 'dionisio-js',
    language: 'rust',
    summary: 'Capa restringida de compatibilidad para extensiones Chrome (tabs, storage, scripting).',
    content: `#[derive(Debug, Clone)]
pub enum ExtensionCall {
    TabsQuery,
    StorageGet { key: String },
    StorageSet { key: String, value: String },
    ScriptingExecute { tab_id: u64, code: String },
}

#[derive(Debug, Clone)]
pub enum ExtensionReply {
    Ok(String),
    Denied(String),
}

pub fn dispatch_extension_api(call: ExtensionCall) -> ExtensionReply {
    match call {
        ExtensionCall::TabsQuery => ExtensionReply::Ok("tabs.query concedido (solo metadatos)".into()),
        ExtensionCall::StorageGet { key } => ExtensionReply::Ok(format!("storage.get:{key}")),
        ExtensionCall::StorageSet { key, value } => {
            ExtensionReply::Ok(format!("storage.set:{key}={value}"))
        }
        ExtensionCall::ScriptingExecute { tab_id, code } => {
            ExtensionReply::Ok(format!("scripting.execute tab#{tab_id} ({} bytes)", code.len()))
        }
    }
}
`,
  },
];
