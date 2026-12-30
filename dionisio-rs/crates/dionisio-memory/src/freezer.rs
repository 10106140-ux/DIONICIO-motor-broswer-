use std::collections::HashMap;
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
