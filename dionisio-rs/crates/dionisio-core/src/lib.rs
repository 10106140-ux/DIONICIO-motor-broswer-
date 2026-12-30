pub mod config;
pub mod lifecycle;

pub use config::{EngineFlags, EnginePreset};
pub use lifecycle::{boot_capacitor, can_exit_cleanly, shutdown_zero_ram, BootContext, BootPhase};
