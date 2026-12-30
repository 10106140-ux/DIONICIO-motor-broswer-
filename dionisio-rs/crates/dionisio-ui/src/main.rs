mod updater;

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
