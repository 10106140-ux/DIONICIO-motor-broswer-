use std::collections::HashMap;

#[derive(Debug, Clone)]
pub struct JsContext {
    pub tab_id: u64,
    pub eval_count: usize,
}

#[derive(Debug, Default)]
pub struct JsRuntimeHost {
    active_context: Option<JsContext>,
    storage: HashMap<u64, HashMap<String, String>>,
}

impl JsRuntimeHost {
    pub fn has_context(&self, tab_id: u64) -> bool {
        self.active_context.as_ref().map(|c| c.tab_id) == Some(tab_id)
    }
}

/// Evalúa script exclusivamente en la pestaña activa; libera cualquier otro contexto.
pub fn eval_for_active_tab(host: &mut JsRuntimeHost, tab_id: u64, script: &str) -> Result<String, String> {
    if host.active_context.as_ref().map(|c| c.tab_id) != Some(tab_id) {
        host.active_context = Some(JsContext {
            tab_id,
            eval_count: 0,
        });
    }
    let ctx = host.active_context.as_mut().unwrap();
    ctx.eval_count += 1;
    let _ = host.storage.entry(tab_id).or_default();
    Ok(format!("tab#{tab_id} eval#{} ({} bytes)", ctx.eval_count, script.len()))
}

/// Libera de inmediato el contexto JS de una pestaña congelada o cerrada.
pub fn drop_tab_context(host: &mut JsRuntimeHost, tab_id: u64) -> bool {
    if host.active_context.as_ref().map(|c| c.tab_id) == Some(tab_id) {
        host.active_context = None;
        return true;
    }
    false
}
