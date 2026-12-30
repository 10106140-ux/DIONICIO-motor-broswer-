use dionisio_core::EngineFlags;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PartnerLink {
    pub label: String,
    pub url: String,
    pub sponsored: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NewTabPayload {
    pub title: String,
    pub search_partner_url: String,
    pub quick_links: Vec<PartnerLink>,
    pub sponsored_tiles_visible: bool,
}

/// Construye el estado de la Nueva Pestaña (Rose Entertain).
/// Los bloques patrocinados se declaran explícitamente y nunca inyectan scripts en sitios terceros.
pub fn build_new_tab_state(flags: &EngineFlags) -> NewTabPayload {
    let mut quick_links = vec![
        PartnerLink {
            label: "Búsqueda partner".into(),
            url: "https://duckduckgo.com/?q=".into(),
            sponsored: false,
        },
        PartnerLink {
            label: "Documentación Rust".into(),
            url: "https://doc.rust-lang.org".into(),
            sponsored: false,
        },
    ];

    if flags.show_sponsored_tiles {
        quick_links.push(PartnerLink {
            label: "Espacio patrocinado declarado".into(),
            url: "dionisio://rose/info".into(),
            sponsored: true,
        });
    }

    NewTabPayload {
        title: "Rose Entertain — Nueva Pestaña".into(),
        search_partner_url: "https://duckduckgo.com/?q=".into(),
        quick_links,
        sponsored_tiles_visible: flags.show_sponsored_tiles,
    }
}
