# dionisio-rs

Workspace oficial en Rust del navegador **Dionisio** con arquitectura modular de 10 crates:

- `dionisio-core`: flags en `flags.toml`, arranque tipo capacitor y cierre total a 0 procesos.
- `dionisio-memory`: `session.snap` binario compacto y congelador agresivo de pestañas (`Active | Warm | Frozen`).
- `dionisio-net`: transporte TLS 1.3 / QUIC (HTTP/3) con degradación a HTTPS/2 y `shield` base + bloqueo avanzado opcional.
- `dionisio-dom`: parser HTML/CSS tolerante a fallos sobre arena `Vec`.
- `dionisio-layout`: cálculo incremental de cajas para Flexbox, CSS Grid y Subgrid.
- `dionisio-render`: backend WebGPU (`wgpu`) con control de frame pacing y fallback por software.
- `dionisio-js`: contexto JS aislado solo en la pestaña activa y shim de extensiones.
- `dionisio-rose`: Nueva Pestaña propia (`Rose Entertain`) y buscador partner sin scripts en terceros.
- `dionisio-devtools`: inspector y `Bote Tools` cargados bajo demanda con `OnceLock`.
- `dionisio-ui`: arranque mínimo, botón `toggle_gaming_mode()` y verificador SHA-256 de `latest.json`.

## Comandos principales

```bash
# Verificar y ejecutar tests del núcleo y memoria
cargo check -p dionisio-core -p dionisio-memory
cargo test --workspace

# Compilar binario release optimizado
cargo build --release -p dionisio-ui
```
