pub mod parser;
pub mod tree;

pub use parser::{decode_entities, parse_css_rules, parse_document};
pub use tree::{
    recompute_styles, resolve_vars, AttrSelector, ComputedStyle, CssRule, Declaration, Document,
    ElementData, Node, NodeData, NodeId, Selector, Specificity,
};
