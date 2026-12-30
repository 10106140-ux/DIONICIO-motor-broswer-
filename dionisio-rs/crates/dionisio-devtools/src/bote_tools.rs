use dionisio_core::{EngineFlags, EnginePreset};

#[derive(Debug, Clone)]
pub struct BoteToolsState {
    pub flags: EngineFlags,
}

impl BoteToolsState {
    pub fn new(flags: EngineFlags) -> Self {
        Self { flags }
    }

    pub fn apply_flag(&mut self, name: &str, value: &str) -> Result<(), String> {
        match name {
            "max_warm_tabs" => {
                self.flags.max_warm_tabs = value.parse().map_err(|_| "Entero inválido")?;
            }
            "freeze_timeout_secs" => {
                self.flags.freeze_timeout_secs = value.parse().map_err(|_| "Segundos inválidos")?;
            }
            "enable_webgpu" => {
                self.flags.enable_webgpu = value == "true";
            }
            "enable_quic" => {
                self.flags.enable_quic = value == "true";
            }
            "gaming_mode" => {
                self.flags.gaming_mode = value == "true";
            }
            "advanced_adblock" => {
                self.flags.advanced_adblock = value == "true";
            }
            "show_sponsored_tiles" => {
                self.flags.show_sponsored_tiles = value == "true";
            }
            _ => return Err(format!("Flag desconocida: {name}")),
        }
        self.flags.active_preset = None;
        Ok(())
    }

    pub fn apply_preset(&mut self, preset: EnginePreset) {
        self.flags.apply_preset(preset);
    }

    pub fn reset_factory(&mut self) {
        self.flags.reset_factory();
    }
}
