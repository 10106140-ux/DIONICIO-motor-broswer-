#[derive(Debug, Clone)]
pub enum ExtensionCall {
    TabsQuery,
    StorageGet { key: String },
    StorageSet { key: String, value: String },
    ScriptingExecute { tab_id: u64, code: String },
}

#[derive(Debug, Clone)]
pub enum ExtensionReply {
    Ok(String),
    Denied(String),
}

pub fn dispatch_extension_api(call: ExtensionCall) -> ExtensionReply {
    match call {
        ExtensionCall::TabsQuery => ExtensionReply::Ok("tabs.query concedido (solo metadatos)".into()),
        ExtensionCall::StorageGet { key } => ExtensionReply::Ok(format!("storage.get:{key}")),
        ExtensionCall::StorageSet { key, value } => {
            ExtensionReply::Ok(format!("storage.set:{key}={value}"))
        }
        ExtensionCall::ScriptingExecute { tab_id, code } => {
            ExtensionReply::Ok(format!("scripting.execute tab#{tab_id} ({} bytes)", code.len()))
        }
    }
}
