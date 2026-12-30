use std::sync::mpsc::Receiver;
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
