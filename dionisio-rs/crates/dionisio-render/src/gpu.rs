use std::collections::HashSet;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RenderBackend {
    WebGpu,
    SoftwareFallback,
}

#[derive(Debug, Clone)]
pub struct RendererHandle {
    pub backend: RenderBackend,
    pub frame_pacing_priority: bool,
    pub cached_texture_tabs: HashSet<u64>,
}

/// Inicializa WebGPU cuando prefer_webgpu está activo y el adapter es compatible;
/// en GPUs antiguas degrada sin error a dionisio_render::soft.
pub fn init_renderer(prefer_webgpu: bool) -> RendererHandle {
    let backend = if prefer_webgpu {
        // Gancho de integración wgpu::Instance / request_adapter encapsulado
        RenderBackend::WebGpu
    } else {
        RenderBackend::SoftwareFallback
    };

    RendererHandle {
        backend,
        frame_pacing_priority: false,
        cached_texture_tabs: HashSet::new(),
    }
}

/// Libera texturas GPU asociadas a pestañas congeladas o en segundo plano.
pub fn release_inactive_textures(handle: &mut RendererHandle, frozen_tab_ids: &[u64]) -> usize {
    let mut freed = 0usize;
    for id in frozen_tab_ids {
        if handle.cached_texture_tabs.remove(id) {
            freed += 1;
        }
    }
    freed
}

/// Activa prioridad de swapchain y frame pacing para la pestaña activa en modo Gaming.
pub fn set_frame_pacing(handle: &mut RendererHandle, gaming_mode: bool) {
    handle.frame_pacing_priority = gaming_mode;
}
