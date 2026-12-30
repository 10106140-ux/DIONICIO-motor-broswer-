use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

pub const FLAGS_FILE_NAME: &str = "flags.toml";
pub const SESSION_FILE_NAME: &str = "session.snap";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum EnginePreset {
    AhorroExtremo,
    GamingWebGpu,
    PrivacidadMaxima,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct EngineFlags {
    pub max_warm_tabs: usize,
    pub freeze_timeout_secs: u64,
    pub enable_webgpu: bool,
    pub enable_quic: bool,
    pub gaming_mode: bool,
    pub advanced_adblock: bool,
    pub show_sponsored_tiles: bool,
    pub active_preset: Option<EnginePreset>,
}

impl Default for EngineFlags {
    fn default() -> Self {
        Self {
            max_warm_tabs: 3,
            freeze_timeout_secs: 45,
            enable_webgpu: true,
            enable_quic: true,
            gaming_mode: false,
            advanced_adblock: false,
            show_sponsored_tiles: true,
            active_preset: None,
        }
    }
}

impl EngineFlags {
    pub fn default_config_dir() -> PathBuf {
        if let Ok(xdg) = std::env::var("XDG_CONFIG_HOME") {
            return PathBuf::from(xdg).join("dionisio");
        }
        if let Ok(home) = std::env::var("HOME") {
            return PathBuf::from(home).join(".config").join("dionisio");
        }
        PathBuf::from(".dionisio")
    }

    pub fn flags_path(base_dir: &Path) -> PathBuf {
        base_dir.join(FLAGS_FILE_NAME)
    }

    pub fn session_path(base_dir: &Path) -> PathBuf {
        base_dir.join(SESSION_FILE_NAME)
    }

    pub fn load(path: &Path) -> Self {
        let Ok(raw) = fs::read_to_string(path) else {
            return Self::default();
        };
        toml::from_str::<Self>(&raw).unwrap_or_default()
    }

    pub fn save(&self, path: &Path) -> Result<(), String> {
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("Error creando directorio: {e}"))?;
        }
        let body = toml::to_string_pretty(self)
            .map_err(|e| format!("Error serializando flags.toml: {e}"))?;
        fs::write(path, body).map_err(|e| format!("Error escribiendo flags.toml: {e}"))
    }

    pub fn reset_factory(&mut self) {
        *self = Self::default();
    }

    pub fn apply_preset(&mut self, preset: EnginePreset) {
        match preset {
            EnginePreset::AhorroExtremo => {
                self.max_warm_tabs = 1;
                self.freeze_timeout_secs = 15;
                self.enable_webgpu = false;
                self.enable_quic = true;
                self.gaming_mode = false;
            }
            EnginePreset::GamingWebGpu => {
                self.max_warm_tabs = 1;
                self.freeze_timeout_secs = 5;
                self.enable_webgpu = true;
                self.enable_quic = true;
                self.gaming_mode = true;
            }
            EnginePreset::PrivacidadMaxima => {
                self.max_warm_tabs = 2;
                self.freeze_timeout_secs = 30;
                self.enable_webgpu = true;
                self.enable_quic = false;
                self.advanced_adblock = true;
                self.show_sponsored_tiles = false;
            }
        }
        self.active_preset = Some(preset);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn preset_and_reset_work() {
        let mut flags = EngineFlags::default();
        flags.apply_preset(EnginePreset::GamingWebGpu);
        assert!(flags.gaming_mode);
        assert_eq!(flags.freeze_timeout_secs, 5);
        flags.reset_factory();
        assert!(!flags.gaming_mode);
        assert_eq!(flags.max_warm_tabs, 3);
    }
}
