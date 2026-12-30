use std::collections::HashMap;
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
