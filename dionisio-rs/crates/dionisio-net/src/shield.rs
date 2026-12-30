use dionisio_core::EngineFlags;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ShieldVerdict {
    Allow,
    BlockMalware,
    BlockTracker,
}

const MALWARE_LIST: &[&str] = &[
    "malware-test.invalid",
    "phishing-login.invalid",
    "cryptominer-drop.invalid",
];

const ADVANCED_ADBLOCK_LIST: &[&str] = &[
    "ads.doubleclick.net",
    "tracking.example",
    "analytics-beacon.invalid",
    "popunder-network.invalid",
];

/// Evalúa un host aplicando siempre malware_list.
/// Las reglas de bloqueo avanzado solo se activan si flags.advanced_adblock es true.
pub fn check_url(host: &str, flags: &EngineFlags) -> ShieldVerdict {
    let normalized = host.trim().to_ascii_lowercase();

    if MALWARE_LIST.iter().any(|d| normalized == *d || normalized.ends_with(&format!(".{d}"))) {
        return ShieldVerdict::BlockMalware;
    }

    if flags.advanced_adblock
        && ADVANCED_ADBLOCK_LIST
            .iter()
            .any(|d| normalized == *d || normalized.ends_with(&format!(".{d}")))
    {
        return ShieldVerdict::BlockTracker;
    }

    ShieldVerdict::Allow
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn malware_always_blocked_adblock_is_opt_in() {
        let mut flags = EngineFlags::default();
        assert_eq!(check_url("phishing-login.invalid", &flags), ShieldVerdict::BlockMalware);
        assert_eq!(check_url("ads.doubleclick.net", &flags), ShieldVerdict::Allow);
        flags.advanced_adblock = true;
        assert_eq!(check_url("ads.doubleclick.net", &flags), ShieldVerdict::BlockTracker);
    }
}
