pub mod freezer;
pub mod snapshot;

pub use freezer::{FreezeActions, FreezePolicy, TabFreezer, TabId, TabState};
pub use snapshot::{load_session, save_session, TabMeta};
