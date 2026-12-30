import { RotateCcw, Shield, Snowflake, Zap } from 'lucide-react';
import { useState } from 'react';

type TabState = 'Active' | 'Warm' | 'Frozen';
type PresetId = 'ahorro' | 'gaming' | 'privacidad';

interface SimTab {
  id: number;
  title: string;
  url: string;
  state: TabState;
  gpuAttached: boolean;
  jsAttached: boolean;
}

interface EngineFlagsState {
  max_warm_tabs: number;
  freeze_timeout_secs: number;
  enable_webgpu: boolean;
  enable_quic: boolean;
  gaming_mode: boolean;
  advanced_adblock: boolean;
  show_sponsored_tiles: boolean;
  active_preset: PresetId | null;
}

const DEFAULT_FLAGS: EngineFlagsState = {
  max_warm_tabs: 3,
  freeze_timeout_secs: 45,
  enable_webgpu: true,
  enable_quic: true,
  gaming_mode: false,
  advanced_adblock: false,
  show_sponsored_tiles: true,
  active_preset: null,
};

const INITIAL_TABS: SimTab[] = [
  { id: 1, title: 'Rose Entertain', url: 'dionisio://ntp', state: 'Active', gpuAttached: true, jsAttached: true },
  { id: 2, title: 'Google Búsqueda', url: 'https://google.com', state: 'Warm', gpuAttached: true, jsAttached: true },
  { id: 3, title: 'Documentación Rust', url: 'https://doc.rust-lang.org', state: 'Warm', gpuAttached: true, jsAttached: false },
  { id: 4, title: 'Referencia WebGPU', url: 'https://wgpu.rs', state: 'Frozen', gpuAttached: false, jsAttached: false },
];

const MALWARE_LIST = ['malware-test.invalid', 'phishing-login.invalid', 'cryptominer-drop.invalid'];
const ADVANCED_ADBLOCK_LIST = [
  'ads.doubleclick.net',
  'tracking.example',
  'analytics-beacon.invalid',
  'popunder-network.invalid',
];

const SESSION_KEY = 'dionisio_session_snap_preview';

function evaluateShield(host: string, advancedAdblock: boolean): { verdict: string; detail: string } {
  const normalized = host.trim().toLowerCase();
  if (!normalized) return { verdict: 'Allow', detail: 'Introduce un dominio para evaluar.' };
  if (MALWARE_LIST.some((d) => normalized === d || normalized.endsWith(`.${d}`))) {
    return { verdict: 'BlockMalware', detail: 'Bloqueado siempre por malware_list.' };
  }
  if (advancedAdblock && ADVANCED_ADBLOCK_LIST.some((d) => normalized === d || normalized.endsWith(`.${d}`))) {
    return { verdict: 'BlockTracker', detail: 'Bloqueado porque advanced_adblock está activo en Bote Tools.' };
  }
  if (ADVANCED_ADBLOCK_LIST.some((d) => normalized === d || normalized.endsWith(`.${d}`))) {
    return { verdict: 'Allow', detail: 'Rastreador permitido hasta activar advanced_adblock en Bote Tools.' };
  }
  return { verdict: 'Allow', detail: 'Sin coincidencias en listas de bloqueo.' };
}

export function DionisioModulesPanel() {
  const [flags, setFlags] = useState<EngineFlagsState>(DEFAULT_FLAGS);
  const [tabs, setTabs] = useState<SimTab[]>(() => {
    try {
      const saved = localStorage.getItem(SESSION_KEY);
      if (saved) return JSON.parse(saved) as SimTab[];
    } catch {
      // Sin almacenamiento previo
    }
    return INITIAL_TABS;
  });
  const [snapshotNotice, setSnapshotNotice] = useState<string>('');
  const [hostInput, setHostInput] = useState<string>('ads.doubleclick.net');

  const shieldResult = evaluateShield(hostInput, flags.advanced_adblock);

  const activateTab = (tabId: number) => {
    setTabs((prev) =>
      prev.map((t) => {
        if (t.id === tabId) return { ...t, state: 'Active', gpuAttached: true, jsAttached: true };
        if (t.state === 'Active') return { ...t, state: 'Warm' };
        return t;
      }),
    );
  };

  const freezeBackground = () => {
    setTabs((prev) =>
      prev.map((t) =>
        t.state === 'Active' ? t : { ...t, state: 'Frozen', gpuAttached: false, jsAttached: false },
      ),
    );
  };

  const thawTab = (tabId: number) => {
    setTabs((prev) =>
      prev.map((t) => (t.id === tabId && t.state === 'Frozen' ? { ...t, state: 'Warm', gpuAttached: true } : t)),
    );
  };

  const toggleGamingMode = () => {
    const next = !flags.gaming_mode;
    setFlags((prev) => ({
      ...prev,
      gaming_mode: next,
      active_preset: next ? 'gaming' : null,
    }));
    if (next) {
      freezeBackground();
    }
  };

  const applyPreset = (preset: PresetId) => {
    if (preset === 'ahorro') {
      setFlags((p) => ({
        ...p,
        max_warm_tabs: 1,
        freeze_timeout_secs: 15,
        enable_webgpu: false,
        enable_quic: true,
        gaming_mode: false,
        active_preset: 'ahorro',
      }));
      freezeBackground();
    } else if (preset === 'gaming') {
      setFlags((p) => ({
        ...p,
        max_warm_tabs: 1,
        freeze_timeout_secs: 5,
        enable_webgpu: true,
        enable_quic: true,
        gaming_mode: true,
        active_preset: 'gaming',
      }));
      freezeBackground();
    } else {
      setFlags((p) => ({
        ...p,
        max_warm_tabs: 2,
        freeze_timeout_secs: 30,
        enable_webgpu: true,
        enable_quic: false,
        advanced_adblock: true,
        show_sponsored_tiles: false,
        active_preset: 'privacidad',
      }));
    }
  };

  const resetFactory = () => {
    setFlags(DEFAULT_FLAGS);
    setTabs(INITIAL_TABS);
    setSnapshotNotice('Flags restauradas a valores de fábrica.');
    setTimeout(() => setSnapshotNotice(''), 2200);
  };

  const saveSnapshot = () => {
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify(tabs));
      setSnapshotNotice(`session.snap guardado (${tabs.length} pestañas).`);
      setTimeout(() => setSnapshotNotice(''), 2400);
    } catch {
      setSnapshotNotice('No se pudo guardar session.snap en este navegador.');
    }
  };

  const warmCount = tabs.filter((t) => t.state === 'Warm').length;
  const frozenCount = tabs.filter((t) => t.state === 'Frozen').length;
  const activeGpuCount = tabs.filter((t) => t.gpuAttached).length;

  return (
    <div className="space-y-8">
      {/* Cabecera de acción Gaming Mode */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E2E8F0] pb-6">
        <div>
          <h3 className="font-display text-[20px] font-semibold text-[#0F172A]">
            Banco interactivo de piezas propias
          </h3>
          <p className="mt-1 text-[14px] text-[#475569]">
            Simulación fiel de <code className="font-mono text-[12.5px] text-[#9A3412]">TabFreezer</code>,{' '}
            <code className="font-mono text-[12.5px] text-[#9A3412]">BoteToolsState</code>,{' '}
            <code className="font-mono text-[12.5px] text-[#9A3412]">Rose Entertain</code> y{' '}
            <code className="font-mono text-[12.5px] text-[#9A3412]">shield::check_url</code>.
          </p>
        </div>

        <button
          type="button"
          onClick={toggleGamingMode}
          className={`inline-flex items-center gap-2 rounded-md px-4 py-2 text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 ${
            flags.gaming_mode
              ? 'bg-[#C2410C] text-white hover:bg-[#9A3412]'
              : 'border border-[#CBD5E1] bg-white text-[#0F172A] hover:bg-[#F8FAFC]'
          }`}
        >
          <Zap className="h-4 w-4" />
          {flags.gaming_mode ? 'Gaming Mode activo' : 'Activar Gaming Mode'}
        </button>
      </div>

      {/* Grid de 2 columnas: Tab Freezer + Bote Tools */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        {/* Congelador de pestañas */}
        <div className="rounded-lg border border-[#E2E8F0] bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-[15px] font-semibold text-[#0F172A]">
                Congelador de pestañas (freezer.rs)
              </h4>
              <p className="mt-0.5 text-[12.5px] text-[#64748B] tabular-nums">
                {warmCount} en Warm · {frozenCount} en Frozen · {activeGpuCount} con superficie GPU
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={freezeBackground}
                className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-[12px] font-medium text-[#334155] hover:bg-[#F8FAFC] whitespace-nowrap"
              >
                <Snowflake className="h-3.5 w-3.5" />
                Congelar fondo
              </button>
              <button
                type="button"
                onClick={saveSnapshot}
                className="rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-[12px] font-medium text-[#334155] hover:bg-[#F8FAFC] whitespace-nowrap"
              >
                Guardar snapshot
              </button>
            </div>
          </div>

          <div className="mt-4 divide-y divide-[#F1F5F9] border-t border-b border-[#E2E8F0]">
            {tabs.map((tab) => (
              <div key={tab.id} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <div className="truncate text-[13.5px] font-medium text-[#0F172A]">{tab.title}</div>
                  <div className="truncate font-mono text-[11.5px] text-[#64748B]">
                    {tab.url} · {tab.state} · GPU {tab.gpuAttached ? 'on' : 'off'} · JS {tab.jsAttached ? 'on' : 'off'}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {tab.state === 'Frozen' && (
                    <button
                      type="button"
                      onClick={() => thawTab(tab.id)}
                      className="rounded border border-[#CBD5E1] px-2 py-1 text-[11.5px] font-medium text-[#334155] hover:bg-[#F8FAFC]"
                    >
                      Descongelar
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => activateTab(tab.id)}
                    disabled={tab.state === 'Active'}
                    className="rounded bg-[#0F172A] px-2.5 py-1 text-[11.5px] font-medium text-white disabled:bg-[#E2E8F0] disabled:text-[#64748B]"
                  >
                    {tab.state === 'Active' ? 'Activa' : 'Enfocar'}
                  </button>
                </div>
              </div>
            ))}
          </div>
          {snapshotNotice && (
            <p className="mt-3 text-[12px] font-medium text-[#C2410C]">{snapshotNotice}</p>
          )}
        </div>

        {/* Bote Tools */}
        <div className="rounded-lg border border-[#E2E8F0] bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-[15px] font-semibold text-[#0F172A]">
                Bote Tools (bote_tools.rs)
              </h4>
              <p className="mt-0.5 text-[12.5px] text-[#64748B]">
                Cargado bajo demanda con <code className="font-mono">OnceLock</code> · flags.toml
              </p>
            </div>
            <button
              type="button"
              onClick={resetFactory}
              className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-[12px] font-medium text-[#334155] hover:bg-[#F8FAFC] whitespace-nowrap"
            >
              <RotateCcw className="h-3 w-3" />
              Restaurar fábrica
            </button>
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5">
            {(
              [
                { id: 'ahorro', label: 'Ahorro extremo' },
                { id: 'gaming', label: 'Gaming / WebGPU' },
                { id: 'privacidad', label: 'Privacidad máxima' },
              ] as { id: PresetId; label: string }[]
            ).map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset.id)}
                className={`rounded-md border px-2.5 py-1 text-[12px] font-medium transition-colors whitespace-nowrap ${
                  flags.active_preset === preset.id
                    ? 'border-[#C2410C] bg-[#FFF7ED] text-[#9A3412]'
                    : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#334155] hover:bg-white'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="mt-4 divide-y divide-[#F1F5F9] border-t border-b border-[#E2E8F0] text-[13px]">
            {(
              [
                { key: 'enable_webgpu', label: 'enable_webgpu', desc: 'Backend WebGPU con fallback software' },
                { key: 'enable_quic', label: 'enable_quic', desc: 'HTTP/3 (QUIC) con degradación a HTTPS/2' },
                { key: 'advanced_adblock', label: 'advanced_adblock', desc: 'Bloqueo avanzado opcional en shield.rs' },
                { key: 'show_sponsored_tiles', label: 'show_sponsored_tiles', desc: 'Patrocinios declarados en Rose Entertain' },
              ] as const
            ).map((item) => (
              <label key={item.key} className="flex cursor-pointer items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <div className="font-mono text-[12px] font-medium text-[#0F172A]">{item.label}</div>
                  <div className="text-[11.5px] text-[#64748B]">{item.desc}</div>
                </div>
                <input
                  type="checkbox"
                  checked={flags[item.key]}
                  onChange={(e) =>
                    setFlags((prev) => ({
                      ...prev,
                      [item.key]: e.target.checked,
                      active_preset: null,
                    }))
                  }
                  className="h-4 w-4 shrink-0 accent-[#C2410C]"
                />
              </label>
            ))}
            <div className="flex items-center justify-between gap-3 py-2.5">
              <div>
                <div className="font-mono text-[12px] font-medium text-[#0F172A]">
                  max_warm_tabs / freeze_timeout_secs
                </div>
                <div className="text-[11.5px] text-[#64748B]">Límite de pestañas tibias y espera en segundos</div>
              </div>
              <span className="font-mono text-[12.5px] text-[#0F172A] tabular-nums">
                {flags.max_warm_tabs} / {flags.freeze_timeout_secs}s
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Shield + Rose Entertain */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        <div className="rounded-lg border border-[#E2E8F0] bg-white p-5">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-[#C2410C]" />
            <h4 className="text-[15px] font-semibold text-[#0F172A]">
              Verificador de escudo (shield.rs)
            </h4>
          </div>
          <p className="mt-1 text-[12.5px] text-[#64748B]">
            Prueba un dominio contra <code className="font-mono">malware_list</code> y la lista opcional{' '}
            <code className="font-mono">advanced_adblock</code>.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <input
              type="text"
              value={hostInput}
              onChange={(e) => setHostInput(e.target.value)}
              placeholder="Ej. ads.doubleclick.net"
              className="flex-1 min-w-[180px] rounded-md border border-[#CBD5E1] px-3 py-1.5 font-mono text-[12.5px] text-[#0F172A] focus:border-[#C2410C] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setHostInput('phishing-login.invalid')}
              className="rounded border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5 text-[11.5px] text-[#334155] hover:bg-white"
            >
              Malware
            </button>
            <button
              type="button"
              onClick={() => setHostInput('ads.doubleclick.net')}
              className="rounded border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5 text-[11.5px] text-[#334155] hover:bg-white"
            >
              Rastreador
            </button>
          </div>
          <div className="mt-3 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-[12.5px]">
            <span className="font-mono font-semibold text-[#0F172A]">{shieldResult.verdict}</span>
            <span className="mx-2 text-[#94A3B8]">·</span>
            <span className="text-[#475569]">{shieldResult.detail}</span>
          </div>
        </div>

        <div className="rounded-lg border border-[#E2E8F0] bg-white p-5">
          <h4 className="text-[15px] font-semibold text-[#0F172A]">
            Rose Entertain (dionisio-rose/src/ntp.rs)
          </h4>
          <p className="mt-1 text-[12.5px] text-[#64748B]">
            Nueva Pestaña propia sin scripts ocultos en páginas de terceros.
          </p>
          <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
            <div className="rounded border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <div className="text-[12.5px] font-medium text-[#0F172A]">Búsqueda partner</div>
              <div className="mt-0.5 text-[11px] text-[#64748B]">Integrado en NTP</div>
            </div>
            <div className="rounded border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <div className="text-[12.5px] font-medium text-[#0F172A]">Documentación Rust</div>
              <div className="mt-0.5 text-[11px] text-[#64748B]">Enlace directo</div>
            </div>
            {flags.show_sponsored_tiles ? (
              <div className="rounded border border-[#FED7AA] bg-[#FFF7ED] p-3">
                <div className="text-[12.5px] font-medium text-[#9A3412]">Espacio patrocinado</div>
                <div className="mt-0.5 text-[11px] text-[#7C2D12]">Declarado en NTP</div>
              </div>
            ) : (
              <div className="rounded border border-dashed border-[#CBD5E1] p-3">
                <div className="text-[12.5px] font-medium text-[#64748B]">Patrocinios ocultos</div>
                <div className="mt-0.5 text-[11px] text-[#94A3B8]">Desactivado en Bote Tools</div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
