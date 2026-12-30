use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct TabMeta {
    pub id: u64,
    pub url: String,
    pub title: String,
    pub scroll_y: f32,
}

/// Guarda el estado mínimo de pestañas en formato binario compacto (session.snap).
pub fn save_session(path: &Path, tabs: &[TabMeta]) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Error creando ruta de sesión: {e}"))?;
    }
    let encoded = bincode::serialize(tabs)
        .map_err(|e| format!("Error serializando session.snap: {e}"))?;
    fs::write(path, encoded).map_err(|e| format!("Error escribiendo session.snap: {e}"))
}

/// Carga session.snap; si no existe o está dañado devuelve una lista vacía segura.
pub fn load_session(path: &Path) -> Vec<TabMeta> {
    let Ok(bytes) = fs::read(path) else {
        return Vec::new();
    };
    bincode::deserialize::<Vec<TabMeta>>(&bytes).unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn roundtrip_session_snapshot() {
        let tmp = std::env::temp_dir().join("dionisio_test_session.snap");
        let tabs = vec![
            TabMeta {
                id: 1,
                url: "dionisio://ntp".into(),
                title: "Nueva pestaña".into(),
                scroll_y: 0.0,
            },
            TabMeta {
                id: 2,
                url: "https://example.org".into(),
                title: "Example".into(),
                scroll_y: 240.5,
            },
        ];
        save_session(&tmp, &tabs).unwrap();
        let loaded = load_session(&tmp);
        assert_eq!(loaded, tabs);
        let _ = fs::remove_file(&tmp);
    }
}
