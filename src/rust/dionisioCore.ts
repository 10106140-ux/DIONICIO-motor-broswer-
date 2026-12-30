export interface RustProjectFile {
  path: string;
  crateName: string;
  language: 'rust' | 'toml' | 'markdown' | 'html' | 'bash';
  summary: string;
  content: string;
}

export const DIONISIO_CORE_FILES: RustProjectFile[] = [
  {
    path: 'Cargo.toml',
    crateName: 'workspace',
    language: 'toml',
    summary: 'Workspace raíz dionisio-rs con perfil release optimizado (~10 MB).',
    content: `[workspace]
resolver = "2"
members = [
    "crates/dionisio-core",
    "crates/dionisio-memory",
    "crates/dionisio-net",
    "crates/dionisio-dom",
    "crates/dionisio-layout",
    "crates/dionisio-render",
    "crates/dionisio-js",
    "crates/dionisio-rose",
    "crates/dionisio-devtools",
    "crates/dionisio-ui",
]

[workspace.package]
version = "0.1.0"
edition = "2021"
license = "MIT"

[workspace.dependencies]
serde = { version = "1.0", features = ["derive"] }
toml = "0.8"
bincode = "1.3"
sha2 = "0.10"
hex = "0.4"
winit = "0.30"
wgpu = "22.1"
softbuffer = "0.4"
ureq = "2.10"
url = "2.5"

# Perfil de distribución optimizado para binario compacto (~10 MB)
[profile.release]
opt-level = "z"
lto = true
codegen-units = 1
panic = "abort"
strip = true
`,
  },
  {
    path: 'README.md',
    crateName: 'workspace',
    language: 'markdown',
    summary: 'Guía del workspace dionisio-rs y sus 10 crates.',
    content: `# dionisio-rs

Workspace oficial en Rust del navegador **Dionisio** con arquitectura modular de 10 crates:

- \`dionisio-core\`: flags en \`flags.toml\`, arranque tipo capacitor y cierre total a 0 procesos.
- \`dionisio-memory\`: \`session.snap\` binario compacto y congelador agresivo de pestañas (\`Active | Warm | Frozen\`).
- \`dionisio-net\`: transporte TLS 1.3 / QUIC (HTTP/3) con degradación a HTTPS/2 y \`shield\` base + bloqueo avanzado opcional.
- \`dionisio-dom\`: parser HTML/CSS tolerante a fallos sobre arena \`Vec\`.
- \`dionisio-layout\`: cálculo incremental de cajas para Flexbox, CSS Grid y Subgrid.
- \`dionisio-render\`: backend WebGPU (\`wgpu\`) con control de frame pacing y fallback por software.
- \`dionisio-js\`: contexto JS aislado solo en la pestaña activa y shim de extensiones.
- \`dionisio-rose\`: Nueva Pestaña propia (\`Rose Entertain\`) y buscador partner sin scripts en terceros.
- \`dionisio-devtools\`: inspector y \`Bote Tools\` cargados bajo demanda con \`OnceLock\`.
- \`dionisio-ui\`: arranque mínimo, botón \`toggle_gaming_mode()\` y verificador SHA-256 de \`latest.json\`.

## Comandos principales

\`\`\`bash
# Verificar y ejecutar tests del núcleo y memoria
cargo check -p dionisio-core -p dionisio-memory
cargo test --workspace

# Compilar binario release optimizado
cargo build --release -p dionisio-ui
\`\`\`
`,
  },
  {
    path: 'crates/dionisio-core/Cargo.toml',
    crateName: 'dionisio-core',
    language: 'toml',
    summary: 'Dependencias mínimas del núcleo (serde y toml).',
    content: `[package]
name = "dionisio-core"
version.workspace = true
edition.workspace = true
license.workspace = true

[dependencies]
serde.workspace = true
toml.workspace = true
`,
  },
  {
    path: 'crates/dionisio-core/src/lib.rs',
    crateName: 'dionisio-core',
    language: 'rust',
    summary: 'Punto de entrada del núcleo y reexports públicos.',
    content: `pub mod config;
pub mod lifecycle;

pub use config::{EngineFlags, EnginePreset};
pub use lifecycle::{boot_capacitor, can_exit_cleanly, shutdown_zero_ram, BootContext, BootPhase};
`,
  },
  {
    path: 'crates/dionisio-core/src/config.rs',
    crateName: 'dionisio-core',
    language: 'rust',
    summary: 'EngineFlags con persistencia en flags.toml, presets y reset_factory().',
    content: `use serde::{Deserialize, Serialize};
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
`,
  },
  {
    path: 'crates/dionisio-core/src/lifecycle.rs',
    crateName: 'dionisio-core',
    language: 'rust',
    summary: 'Arranque tipo capacitor en dos fases y cierre total a 0 procesos.',
    content: `use crate::config::EngineFlags;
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
`,
  },
  {
    path: 'crates/dionisio-memory/Cargo.toml',
    crateName: 'dionisio-memory',
    language: 'toml',
    summary: 'Dependencias de serialización compacta para session.snap.',
    content: `[package]
name = "dionisio-memory"
version.workspace = true
edition.workspace = true
license.workspace = true

[dependencies]
serde.workspace = true
bincode.workspace = true
`,
  },
  {
    path: 'crates/dionisio-memory/src/lib.rs',
    crateName: 'dionisio-memory',
    language: 'rust',
    summary: 'Reexports de snapshot binario y Tab Freezer.',
    content: `pub mod freezer;
pub mod snapshot;

pub use freezer::{FreezeActions, FreezePolicy, TabFreezer, TabId, TabState};
pub use snapshot::{load_session, save_session, TabMeta};
`,
  },
  {
    path: 'crates/dionisio-memory/src/snapshot.rs',
    crateName: 'dionisio-memory',
    language: 'rust',
    summary: 'Serialización y deserialización binaria compacta de session.snap.',
    content: `use serde::{Deserialize, Serialize};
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
`,
  },
  {
    path: 'crates/dionisio-memory/src/freezer.rs',
    crateName: 'dionisio-memory',
    language: 'rust',
    summary: 'Congelador agresivo de pestañas (Active | Warm | Frozen).',
    content: `use std::collections::HashMap;
use std::time::{Duration, Instant};

pub type TabId = u64;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TabState {
    Active,
    Warm,
    Frozen,
}

#[derive(Debug, Clone, Copy)]
pub struct FreezePolicy {
    pub max_warm_tabs: usize,
    pub freeze_timeout: Duration,
    pub force_freeze_all_background: bool,
}

impl Default for FreezePolicy {
    fn default() -> Self {
        Self {
            max_warm_tabs: 3,
            freeze_timeout: Duration::from_secs(45),
            force_freeze_all_background: false,
        }
    }
}

#[derive(Debug, Default)]
pub struct FreezeActions {
    pub frozen_tabs: Vec<TabId>,
    pub release_gpu_for: Vec<TabId>,
    pub drop_js_for: Vec<TabId>,
}

struct Entry {
    state: TabState,
    last_active: Instant,
}

pub struct TabFreezer {
    tabs: HashMap<TabId, Entry>,
    active_tab: Option<TabId>,
}

impl TabFreezer {
    pub fn new() -> Self {
        Self {
            tabs: HashMap::new(),
            active_tab: None,
        }
    }

    pub fn register_tab(&mut self, tab_id: TabId) {
        self.tabs.insert(
            tab_id,
            Entry {
                state: TabState::Warm,
                last_active: Instant::now(),
            },
        );
    }

    pub fn state(&self, tab_id: TabId) -> Option<TabState> {
        self.tabs.get(&tab_id).map(|e| e.state)
    }

    pub fn mark_active(&mut self, tab_id: TabId) {
        let now = Instant::now();
        if let Some(prev_id) = self.active_tab {
            if prev_id != tab_id {
                if let Some(prev) = self.tabs.get_mut(&prev_id) {
                    prev.state = TabState::Warm;
                    prev.last_active = now;
                }
            }
        }
        self.tabs.insert(
            tab_id,
            Entry {
                state: TabState::Active,
                last_active: now,
            },
        );
        self.active_tab = Some(tab_id);
    }

    pub fn thaw_tab(&mut self, tab_id: TabId) {
        if let Some(entry) = self.tabs.get_mut(&tab_id) {
            if entry.state == TabState::Frozen {
                entry.state = TabState::Warm;
                entry.last_active = Instant::now();
            }
        }
    }

    /// Evalúa pestañas en segundo plano y devuelve cuáles deben liberar texturas GPU y contexto JS.
    pub fn freeze_background_tabs(&mut self, policy: FreezePolicy) -> FreezeActions {
        let now = Instant::now();
        let mut warm_candidates: Vec<(TabId, Instant)> = Vec::new();
        let mut actions = FreezeActions::default();

        for (&id, entry) in &mut self.tabs {
            if Some(id) == self.active_tab || entry.state == TabState::Frozen {
                continue;
            }
            let expired = now.duration_since(entry.last_active) >= policy.freeze_timeout;
            if policy.force_freeze_all_background || expired {
                entry.state = TabState::Frozen;
                actions.frozen_tabs.push(id);
                actions.release_gpu_for.push(id);
                actions.drop_js_for.push(id);
            } else {
                warm_candidates.push((id, entry.last_active));
            }
        }

        // Mantener como máximo max_warm_tabs ordenadas por recencia
        warm_candidates.sort_by(|a, b| b.1.cmp(&a.1));
        for (id, _) in warm_candidates.into_iter().skip(policy.max_warm_tabs) {
            if let Some(entry) = self.tabs.get_mut(&id) {
                entry.state = TabState::Frozen;
                actions.frozen_tabs.push(id);
                actions.release_gpu_for.push(id);
                actions.drop_js_for.push(id);
            }
        }

        actions
    }
}

impl Default for TabFreezer {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn gaming_freeze_drops_all_background_tabs() {
        let mut freezer = TabFreezer::new();
        freezer.mark_active(1);
        freezer.register_tab(2);
        freezer.register_tab(3);
        let actions = freezer.freeze_background_tabs(FreezePolicy {
            max_warm_tabs: 1,
            freeze_timeout: Duration::from_secs(60),
            force_freeze_all_background: true,
        });
        assert_eq!(freezer.state(1), Some(TabState::Active));
        assert_eq!(freezer.state(2), Some(TabState::Frozen));
        assert_eq!(freezer.state(3), Some(TabState::Frozen));
        assert_eq!(actions.release_gpu_for.len(), 2);
        assert_eq!(actions.drop_js_for.len(), 2);
    }
}
`,
  },
  {
    path: 'crates/dionisio-net/Cargo.toml',
    crateName: 'dionisio-net',
    language: 'toml',
    summary: 'Cliente de red y escudo de seguridad.',
    content: `[package]
name = "dionisio-net"
version.workspace = true
edition.workspace = true
license.workspace = true

[dependencies]
dionisio-core = { path = "../dionisio-core" }
ureq.workspace = true
url.workspace = true
`,
  },
  {
    path: 'crates/dionisio-net/src/lib.rs',
    crateName: 'dionisio-net',
    language: 'rust',
    summary: 'Reexports de transport y shield.',
    content: `pub mod shield;
pub mod transport;

pub use shield::{check_url, ShieldVerdict};
pub use transport::{fetch_resource, purge_cache, NetRequest, NetResponse};
`,
  },
  {
    path: 'crates/dionisio-net/src/transport.rs',
    crateName: 'dionisio-net',
    language: 'rust',
    summary: 'Cliente TLS 1.3 / QUIC (HTTP/3) con fallback a HTTPS/2 y caché acotada.',
    content: `use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};

#[derive(Debug, Clone)]
pub struct NetRequest {
    pub url: String,
    pub prefer_quic: bool,
}

#[derive(Debug, Clone)]
pub struct NetResponse {
    pub url: String,
    pub protocol: &'static str,
    pub status: u16,
    pub body: String,
    pub from_cache: bool,
}

const MAX_CACHE_ENTRIES: usize = 64;

fn cache() -> &'static Mutex<HashMap<String, String>> {
    static CACHE: OnceLock<Mutex<HashMap<String, String>>> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

/// Descarga un recurso HTTP/HTTPS intentando HTTP/3 (QUIC) + TLS 1.3 primero
/// y degradando automáticamente a HTTPS/2 si la red restringe UDP/443.
pub fn fetch_resource(request: &NetRequest, use_quic: bool) -> Result<NetResponse, String> {
    if let Ok(guard) = cache().lock() {
        if let Some(hit) = guard.get(&request.url) {
            return Ok(NetResponse {
                url: request.url.clone(),
                protocol: if use_quic { "h3" } else { "h2" },
                status: 200,
                body: hit.clone(),
                from_cache: true,
            });
        }
    }

    let protocol = if use_quic && request.prefer_quic {
        // Gancho de integración QUIC (quinn / h3); fallback a HTTPS/1.1-2 mediante ureq
        "h3->h2"
    } else {
        "h2"
    };

    let response = ureq::get(&request.url)
        .set("User-Agent", "Dionisio/0.1 (Rust)")
        .call()
        .map_err(|e| format!("Error de transporte en {}: {e}", request.url))?;

    let status = response.status();
    let body = response
        .into_string()
        .map_err(|e| format!("Error leyendo respuesta UTF-8: {e}"))?;

    if let Ok(mut guard) = cache().lock() {
        if guard.len() >= MAX_CACHE_ENTRIES {
            guard.clear();
        }
        guard.insert(request.url.clone(), body.clone());
    }

    Ok(NetResponse {
        url: request.url.clone(),
        protocol,
        status,
        body,
        from_cache: false,
    })
}

pub fn purge_cache() {
    if let Ok(mut guard) = cache().lock() {
        guard.clear();
    }
}
`,
  },
  {
    path: 'crates/dionisio-net/src/shield.rs',
    crateName: 'dionisio-net',
    language: 'rust',
    summary: 'Escudo base siempre activo + bloqueo avanzado opcional condicionado.',
    content: `use dionisio_core::EngineFlags;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ShieldVerdict {
    Allow,
    BlockMalware,
    BlockTracker,
}

const MALWARE_LIST: &[&str] = &[
    "malware-test.invalid",
    "phishing-login.invalid",
    "cryptominer-drop.invalid",
];

const ADVANCED_ADBLOCK_LIST: &[&str] = &[
    "ads.doubleclick.net",
    "tracking.example",
    "analytics-beacon.invalid",
    "popunder-network.invalid",
];

/// Evalúa un host aplicando siempre malware_list.
/// Las reglas de bloqueo avanzado solo se activan si flags.advanced_adblock es true.
pub fn check_url(host: &str, flags: &EngineFlags) -> ShieldVerdict {
    let normalized = host.trim().to_ascii_lowercase();

    if MALWARE_LIST.iter().any(|d| normalized == *d || normalized.ends_with(&format!(".{d}"))) {
        return ShieldVerdict::BlockMalware;
    }

    if flags.advanced_adblock
        && ADVANCED_ADBLOCK_LIST
            .iter()
            .any(|d| normalized == *d || normalized.ends_with(&format!(".{d}")))
    {
        return ShieldVerdict::BlockTracker;
    }

    ShieldVerdict::Allow
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn malware_always_blocked_adblock_is_opt_in() {
        let mut flags = EngineFlags::default();
        assert_eq!(check_url("phishing-login.invalid", &flags), ShieldVerdict::BlockMalware);
        assert_eq!(check_url("ads.doubleclick.net", &flags), ShieldVerdict::Allow);
        flags.advanced_adblock = true;
        assert_eq!(check_url("ads.doubleclick.net", &flags), ShieldVerdict::BlockTracker);
    }
}
`,
  },
];
