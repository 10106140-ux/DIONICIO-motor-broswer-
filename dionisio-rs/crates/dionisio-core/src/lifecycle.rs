use crate::config::EngineFlags;
use std::path::{Path, PathBuf};
use std::time::Instant;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BootPhase {
    /// Fase 1: ventana mínima, red y session.snap (~1.5 s objetivo).
    ImmediateCore,
    /// Fase 2: carga diferida (lazy) de devtools, bote_tools y extensiones.
    DeferredOptional,
}

#[derive(Debug, Clone)]
pub struct BootContext {
    pub flags: EngineFlags,
    pub flags_path: PathBuf,
    pub session_path: PathBuf,
    pub phase: BootPhase,
    pub boot_elapsed_ms: u128,
}

/// Arranque tipo capacitor: carga únicamente flags.toml y prepara la ruta de session.snap
/// antes de abrir la ventana principal. No inicializa DevTools ni extensiones en esta fase.
pub fn boot_capacitor(config_dir: &Path) -> BootContext {
    let start = Instant::now();
    let flags_path = EngineFlags::flags_path(config_dir);
    let session_path = EngineFlags::session_path(config_dir);
    let flags = EngineFlags::load(&flags_path);

    BootContext {
        flags,
        flags_path,
        session_path,
        phase: BootPhase::ImmediateCore,
        boot_elapsed_ms: start.elapsed().as_millis(),
    }
}

/// Comprueba si el navegador puede cerrarse sin interrumpir descargas o audio activo.
pub fn can_exit_cleanly(active_downloads: usize, audio_playing: bool) -> bool {
    active_downloads == 0 && !audio_playing
}

/// Cierre total a 0 procesos residentes.
/// El llamador debe haber persistido session.snap y liberado sockets/superficies GPU antes.
pub fn shutdown_zero_ram<F>(cleanup: F) -> !
where
    F: FnOnce(),
{
    cleanup();
    std::process::exit(0);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn exit_guard_blocks_when_busy() {
        assert!(can_exit_cleanly(0, false));
        assert!(!can_exit_cleanly(1, false));
        assert!(!can_exit_cleanly(0, true));
    }
}
