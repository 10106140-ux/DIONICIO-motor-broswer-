use crate::tree::{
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
        .replace("&quot;", """)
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
/// Además extrae automáticamente bloques `<style>` embebidos en `doc.raw_css`.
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
        doc.raw_css.push('
');
        doc.raw_css.push_str(&extracted_css.join("
"));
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
            if let Some(q) = s.chars().next().filter(|c| *c == '"' || *c == '\'') {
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
                .trim_matches('\'')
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

/// Parsea reglas CSS3 respetando paréntesis anidados en `minmax()`, `repeat()` y `rgba()`.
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
