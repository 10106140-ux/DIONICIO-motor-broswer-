import type { RustProjectFile } from './dionisioCore';

export const DIONISIO_APP_FILES: RustProjectFile[] = [
  {
    path: 'crates/dionisio-rose/Cargo.toml',
    crateName: 'dionisio-rose',
    language: 'toml',
    summary: 'Manifiesto de dionisio-rose (Nueva Pestaña propia).',
    content: `[package]
name = "dionisio-rose"
version.workspace = true
edition.workspace = true
license.workspace = true

[dependencies]
dionisio-core = { path = "../dionisio-core" }
serde.workspace = true
`,
  },
  {
    path: 'crates/dionisio-rose/src/lib.rs',
    crateName: 'dionisio-rose',
    language: 'rust',
    summary: 'Reexports de Rose Entertain.',
    content: `pub mod ntp;

pub use ntp::{build_new_tab_state, NewTabPayload, PartnerLink};
`,
  },
  {
    path: 'crates/dionisio-rose/src/ntp.rs',
    crateName: 'dionisio-rose',
    language: 'rust',
    summary: 'Nueva Pestaña propia, buscador partner y patrocinios declarados.',
    content: `use dionisio_core::EngineFlags;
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
`,
  },
  {
    path: 'crates/dionisio-devtools/Cargo.toml',
    crateName: 'dionisio-devtools',
    language: 'toml',
    summary: 'Manifiesto de dionisio-devtools y Bote Tools.',
    content: `[package]
name = "dionisio-devtools"
version.workspace = true
edition.workspace = true
license.workspace = true

[dependencies]
dionisio-core = { path = "../dionisio-core" }
`,
  },
  {
    path: 'crates/dionisio-devtools/src/lib.rs',
    crateName: 'dionisio-devtools',
    language: 'rust',
    summary: 'Reexports de inspector bajo demanda y Bote Tools.',
    content: `pub mod bote_tools;
pub mod inspector;

pub use bote_tools::BoteToolsState;
pub use inspector::{close_devtools, open_devtools, DevToolsHandle};
`,
  },
  {
    path: 'crates/dionisio-devtools/src/inspector.rs',
    crateName: 'dionisio-devtools',
    language: 'rust',
    summary: 'Inspector DOM, consola, red y profiler cargado bajo demanda.',
    content: `use std::sync::mpsc::Receiver;
use std::sync::{Mutex, OnceLock};

pub struct DevToolsHandle {
    pub active: bool,
    pub captured_events: Vec<String>,
}

static DEVTOOLS_SLOT: OnceLock<Mutex<Option<DevToolsHandle>>> = OnceLock::new();

/// Abre DevTools bajo demanda usando OnceLock para consumir 0 RAM en reposo.
pub fn open_devtools(bus_rx: Option<Receiver<String>>) {
    let lock = DEVTOOLS_SLOT.get_or_init(|| Mutex::new(None));
    if let Ok(mut guard) = lock.lock() {
        let mut handle = DevToolsHandle {
            active: true,
            captured_events: Vec::new(),
        };
        if let Some(rx) = bus_rx {
            while let Ok(evt) = rx.try_recv() {
                handle.captured_events.push(evt);
            }
        }
        *guard = Some(handle);
    }
}

/// Cierra DevTools y libera su handle de memoria sin inicializar si nunca se abrió.
pub fn close_devtools() {
    if let Some(lock) = DEVTOOLS_SLOT.get() {
        if let Ok(mut guard) = lock.lock() {
            *guard = None;
        }
    }
}
`,
  },
  {
    path: 'crates/dionisio-devtools/src/bote_tools.rs',
    crateName: 'dionisio-devtools',
    language: 'rust',
    summary: 'Sandbox de flags y presets en vivo (Ahorro extremo, Gaming / WebGPU, Privacidad máxima).',
    content: `use dionisio_core::{EngineFlags, EnginePreset};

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
`,
  },
  {
    path: 'crates/dionisio-ui/Cargo.toml',
    crateName: 'dionisio-ui',
    language: 'toml',
    summary: 'Binario principal dionisio-ui con sha2 y todos los crates internos.',
    content: `[package]
name = "dionisio-ui"
version.workspace = true
edition.workspace = true
license.workspace = true

[dependencies]
dionisio-core = { path = "../dionisio-core" }
dionisio-memory = { path = "../dionisio-memory" }
dionisio-net = { path = "../dionisio-net" }
dionisio-dom = { path = "../dionisio-dom" }
dionisio-layout = { path = "../dionisio-layout" }
dionisio-render = { path = "../dionisio-render" }
dionisio-js = { path = "../dionisio-js" }
dionisio-rose = { path = "../dionisio-rose" }
dionisio-devtools = { path = "../dionisio-devtools" }
serde.workspace = true
sha2.workspace = true
hex.workspace = true
`,
  },
  {
    path: 'crates/dionisio-ui/src/updater.rs',
    crateName: 'dionisio-ui',
    language: 'rust',
    summary: 'Lectura de latest.json y verificación SHA-256 en tiempo constante.',
    content: `use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReleaseManifest {
    pub version: String,
    pub sha256: String,
    pub download_url: String,
}

/// Compara dos slices en tiempo constante para evitar fugas por timing.
fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for (&x, &y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

/// Calcula SHA-256 sobre los bytes descargados y lo compara con latest.json
/// antes de aceptar el binario actualizado.
pub fn verify_and_stage_release(manifest: &ReleaseManifest, bytes: &[u8]) -> Result<String, String> {
    let mut hasher = Sha256::new();
    hasher.update(bytes);
    let actual_hex = hex::encode(hasher.finalize());
    let expected_hex = manifest.sha256.trim().to_ascii_lowercase();

    if !constant_time_eq(actual_hex.as_bytes(), expected_hex.as_bytes()) {
        return Err(format!(
            "Verificación SHA-256 fallida para {} (esperado {expected_hex}, recibido {actual_hex})",
            manifest.version
        ));
    }

    Ok(actual_hex)
}
`,
  },
  {
    path: 'crates/dionisio-ui/src/main.rs',
    crateName: 'dionisio-ui',
    language: 'rust',
    summary: 'Arranque mínimo capacitor, toggle_gaming_mode() y cierre total a 0 procesos.',
    content: `mod updater;

use dionisio_core::lifecycle::{boot_capacitor, can_exit_cleanly, shutdown_zero_ram};
use dionisio_core::EngineFlags;
use dionisio_js::{drop_tab_context, JsRuntimeHost};
use dionisio_memory::{load_session, save_session, FreezePolicy, TabFreezer, TabMeta};
use dionisio_render::{init_renderer, release_inactive_textures, set_frame_pacing, RendererHandle};
use dionisio_rose::build_new_tab_state;
use std::time::Duration;

struct DionisioShell {
    flags: EngineFlags,
    freezer: TabFreezer,
    renderer: RendererHandle,
    js_host: JsRuntimeHost,
    tabs: Vec<TabMeta>,
}

/// Botón Gaming de un clic: congela pestañas en segundo plano, libera texturas GPU
/// y activa frame pacing prioritario para la pestaña activa.
fn toggle_gaming_mode(shell: &mut DionisioShell) {
    shell.flags.gaming_mode = !shell.flags.gaming_mode;
    if shell.flags.gaming_mode {
        let actions = shell.freezer.freeze_background_tabs(FreezePolicy {
            max_warm_tabs: 1,
            freeze_timeout: Duration::from_secs(5),
            force_freeze_all_background: true,
        });
        release_inactive_textures(&mut shell.renderer, &actions.release_gpu_for);
        for tab_id in actions.drop_js_for {
            drop_tab_context(&mut shell.js_host, tab_id);
        }
    }
    set_frame_pacing(&mut shell.renderer, shell.flags.gaming_mode);
}

fn run_event_loop() {
    let config_dir = EngineFlags::default_config_dir();
    let boot = boot_capacitor(&config_dir);

    let mut tabs = load_session(&boot.session_path);
    if tabs.is_empty() {
        let ntp = build_new_tab_state(&boot.flags);
        tabs.push(TabMeta {
            id: 1,
            url: "dionisio://ntp".into(),
            title: ntp.title,
            scroll_y: 0.0,
        });
    }

    let mut freezer = TabFreezer::new();
    freezer.mark_active(tabs[0].id);

    let mut shell = DionisioShell {
        flags: boot.flags.clone(),
        freezer,
        renderer: init_renderer(boot.flags.enable_webgpu),
        js_host: JsRuntimeHost::default(),
        tabs,
    };

    toggle_gaming_mode(&mut shell);

    if can_exit_cleanly(0, false) {
        let session_path = boot.session_path.clone();
        let flags_path = boot.flags_path.clone();
        let tabs_snapshot = shell.tabs.clone();
        let flags_snapshot = shell.flags.clone();
        shutdown_zero_ram(|| {
            let _ = save_session(&session_path, &tabs_snapshot);
            let _ = flags_snapshot.save(&flags_path);
            dionisio_net::purge_cache();
        });
    }
}

fn main() {
    run_event_loop();
}
`,
  },
];
