use serde::{Deserialize, Serialize};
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
