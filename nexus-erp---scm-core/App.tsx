
import React, { useEffect, useMemo, useState } from 'react';
import { registry } from './core/Registry';
import { PluginDefinition } from './types';
import { iamService } from './application/IamService';
import { ErrorBoundary } from './components/ErrorBoundary';
import { UserAggregate } from './domains/iam/domain';
import { ToastProvider, ToastViewport } from './ui/interaction/toast/ToastContext';
import { GlobalSearchPalette } from './ui/search/GlobalSearchPalette';
import { GlobalSearchScopeId } from './ui/search/globalSearchTypes';
import { ModalProvider } from './ui/modal/ModalContext';

type SidebarMode = 'FULL' | 'FOCUS';

const UI_STORAGE_KEYS = {
  SIDEBAR_MODE: 'nexus:ui:sidebar_mode:v1',
} as const;

function safeGetStorage(key: string): string | null {
  try {
    if (typeof window === 'undefined') return null;
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSetStorage(key: string, value: string): void {
  try {
    if (typeof window !== 'undefined') window.localStorage.setItem(key, value);
  } catch {
    // ignore
  }
}

function parseSidebarMode(raw: string | null): SidebarMode {
  if (raw === 'FOCUS') return 'FOCUS';
  return 'FULL';
}

const SidebarItem: React.FC<{ 
  plugin: PluginDefinition; 
  isActive: boolean; 
  onClick: () => void 
}> = ({ plugin, isActive, onClick }) => (
  <button
    onClick={onClick}
    className={`w-full flex items-center gap-3 px-4 py-3 text-sm font-semibold transition-all duration-200 border-l-[4px] group ${
      isActive 
        ? 'bg-slate-950 text-white border-indigo-600 shadow-lg'
        : 'text-slate-500 hover:bg-slate-50 hover:text-slate-950 border-transparent'
    }`}
  >
    <div className={`transition-colors ${isActive ? 'text-indigo-400' : 'text-slate-400 group-hover:text-slate-600'}`}>
      {plugin.icon}
    </div>
    <span className="truncate">{plugin.name}</span>
  </button>
);

const SidebarSection: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
    <div className="mb-6">
        <div className="px-6 mb-2 text-[9px] font-black text-slate-400 uppercase tracking-[0.2em]">{title}</div>
        <div className="space-y-0.5">
            {children}
        </div>
    </div>
);

const App: React.FC = () => {
  const [activePluginId, setActivePluginId] = useState<string>('dashboard');
  const [plugins, setPlugins] = useState<PluginDefinition[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);
  const [employees, setEmployees] = useState<UserAggregate[]>([]);
  const [currentUser, setCurrentUser] = useState<UserAggregate | null>(null);
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const [globalSearchMode, setGlobalSearchMode] = useState<'LOCAL' | 'GLOBAL'>('LOCAL');
  const [globalSearchDefaultScopes, setGlobalSearchDefaultScopes] = useState<GlobalSearchScopeId[]>(['sales']);
  const [sidebarMode, setSidebarMode] = useState<SidebarMode>(() => parseSidebarMode(safeGetStorage(UI_STORAGE_KEYS.SIDEBAR_MODE)));
  
  useEffect(() => {
    const boot = async () => {
      try {
        const u = await iamService.login('EMP-000');
        setCurrentUser(u);
        const all = await iamService.getAllEmployees();
        setEmployees(all);
        setPlugins(registry.getAll());
      } catch (e: any) {
        const msg = e?.message || String(e);
        setBootError(msg);
        console.error('[Nexus Boot] Failed:', e);
      } finally {
        setIsLoading(false);
      }
    };
    boot();
  }, []);

  const handleNavigate = (moduleId: string) => {
    setActivePluginId(moduleId);
    const mainEl = document.querySelector('main');
    if (mainEl) mainEl.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const pluginIdToScope = (pid: string): GlobalSearchScopeId | null => {
    const id = String(pid || '').trim();
    if (id === 'sales') return 'sales';
    if (id === 'production') return 'production';
    if (id === 'procurement') return 'procurement';
    if (id === 'inventory') return 'inventory';
    if (id === 'supplier') return 'supplier';
    if (id === 'design') return 'design';
    if (id === 'customer') return 'customer';
    if (id === 'logistics') return 'logistics';
    if (id === 'planning') return 'planning';
    if (id === 'finance') return 'finance';
    if (id === 'quality') return 'quality';
    return null;
  };

  const openLocalSearch = () => {
    const sid = pluginIdToScope(activePluginId);
    setGlobalSearchMode('LOCAL');
    setGlobalSearchDefaultScopes(sid ? [sid] : ['sales']);
    setGlobalSearchOpen(true);
  };

  const openGlobalSearch = () => {
    setGlobalSearchMode('GLOBAL');
    setGlobalSearchDefaultScopes(['sales', 'production', 'procurement', 'inventory', 'supplier', 'design', 'customer', 'logistics', 'planning', 'finance', 'quality']);
    setGlobalSearchOpen(true);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const key = String((e as any).key || '').toLowerCase();
      const isK = key === 'k';
      const meta = Boolean((e as any).metaKey);
      const ctrl = Boolean((e as any).ctrlKey);
      if (isK && (ctrl || meta)) {
        e.preventDefault();
        openLocalSearch();
      }
      if (key === 'escape') {
        setGlobalSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePluginId]);

  // 🗺️ 定义业务板块分类 (精简版)
  const executionIds = [
    'dashboard', 'scm', 'planning', 'design', 'customer', 'sales', 
    'procurement', 'production', 'logistics', 'inventory', 'quality', 'inbound_ai', 'flow_runner', 'integration_hub', 'closure_map'
  ];
  
  const governanceIds = [
    'finance', 'profit_center', 'personnel', 'asset', 'twin', 'gating_lab', 'trace_center', 'skuid_trace_explorer', 'constitution', 'engineering_map', 'erp_audit'
  ];

  // SCM is the "super app" entry; hide its sub-modules from sidebar to reduce clutter.
  const scmSubModuleIds = new Set([
    'inventory',
    'production',
    'procurement',
    'supplier',
    'logistics',
    'quality',
    'inbound_ai',
  ]);

  const isScmPresent = plugins.some(p => p.id === 'scm');
  const hideFromSidebar = (pid: string) => isScmPresent && scmSubModuleIds.has(pid);

  const focusModuleIds = useMemo(() => {
    // This is the “go-live” navigation surface: stable entry points only.
    return new Set<string>(['dashboard', 'scm', 'sales', 'customer', 'finance', 'trace_center', 'erp_audit']);
  }, []);

  const executionModules = plugins.filter((p) => executionIds.includes(p.id) && !hideFromSidebar(p.id) && (sidebarMode === 'FULL' || focusModuleIds.has(p.id)));
  const governanceModules = plugins.filter((p) => governanceIds.includes(p.id) && (sidebarMode === 'FULL' || focusModuleIds.has(p.id)));
  const otherModules = plugins.filter(
    (p) =>
      !executionIds.includes(p.id) &&
      !governanceIds.includes(p.id) &&
      !hideFromSidebar(p.id) &&
      sidebarMode === 'FULL',
  );

  const activePluginDef = plugins.find(p => p.id === activePluginId);
  const ActiveComponent = activePluginDef?.component;

  if (isLoading) return <div className="h-screen w-screen flex items-center justify-center bg-slate-950 text-slate-400 font-black animate-pulse uppercase">Nexus Kernel Booting...</div>;
  if (bootError) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-[#f1f5f9] p-10">
        <div className="max-w-2xl w-full bg-white border border-rose-200 border-l-[6px] border-l-rose-500 rounded-[2rem] shadow-xl p-8">
          <div className="text-lg font-black text-slate-900">启动失败</div>
          <div className="mt-2 text-[11px] font-bold text-slate-500">请把这段错误发我（不是编译错误，是运行时）。</div>
          <pre className="mt-4 bg-slate-950 text-slate-100 p-4 rounded-2xl text-[12px] overflow-auto">{bootError}</pre>
        </div>
      </div>
    );
  }

  return (
    <ToastProvider>
      <ModalProvider>
        <div className="flex h-screen bg-[#f1f5f9] overflow-hidden font-sans">
        <aside className="w-64 bg-white flex-shrink-0 flex flex-col border-r border-slate-200 z-50 shadow-sm relative">
          <div className="h-16 flex items-center px-6 border-b border-slate-100 flex-shrink-0">
              <div className="w-8 h-8 bg-slate-950 rounded-lg flex items-center justify-center mr-3 shadow-lg">
                  <svg className="w-4 h-4 text-indigo-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
              </div>
            <div className="flex items-center justify-between gap-3 w-full">
              <span className="text-slate-900 font-black text-lg tracking-tighter uppercase">Nexus ERP</span>
              <button
                type="button"
                onClick={() => {
                  const next: SidebarMode = sidebarMode === 'FULL' ? 'FOCUS' : 'FULL';
                  setSidebarMode(next);
                  safeSetStorage(UI_STORAGE_KEYS.SIDEBAR_MODE, next);
                }}
                className={`h-9 px-4 rounded-2xl text-[10px] font-black uppercase tracking-widest border transition-colors ${
                  sidebarMode === 'FOCUS'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-slate-900 hover:text-slate-900'
                }`}
                title={sidebarMode === 'FOCUS' ? 'Focus Mode is ON' : 'Focus Mode is OFF'}
              >
                {sidebarMode === 'FOCUS' ? 'Focus' : 'Full'}
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto py-6 custom-scrollbar">
            <SidebarSection title="价值链执行 (Execution)">
              {executionModules.map(plugin => (
                <SidebarItem key={plugin.id} plugin={plugin} isActive={plugin.id === activePluginId} onClick={() => setActivePluginId(plugin.id)} />
              ))}
            </SidebarSection>
            
            <SidebarSection title="资源与资产治理 (Gov & Assets)">
              {governanceModules.map(plugin => (
                <SidebarItem key={plugin.id} plugin={plugin} isActive={plugin.id === activePluginId} onClick={() => setActivePluginId(plugin.id)} />
              ))}
            </SidebarSection>

            {otherModules.length > 0 && (
              <SidebarSection title="扩展服务 (Extensions)">
                {otherModules.map(plugin => (
                  <SidebarItem key={plugin.id} plugin={plugin} isActive={plugin.id === activePluginId} onClick={() => setActivePluginId(plugin.id)} />
                ))}
              </SidebarSection>
            )}
          </div>

          <div className="px-6 py-4 border-t border-slate-100 bg-slate-50 flex items-center gap-3">
              <div className="flex-1 min-w-0 space-y-2">
                  <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-full bg-slate-950 flex items-center justify-center text-[10px] font-black text-indigo-400">
                          {(currentUser?.master?.fullName || 'User').charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                          <div className="text-[10px] font-black text-slate-900 truncate uppercase italic">
                              {currentUser?.master?.username || 'anonymous'}
                          </div>
                          <div className="text-[9px] font-mono text-slate-400 truncate">
                              {currentUser ? `${currentUser.master.role} • ${currentUser.master.department}` : 'Not authenticated'}
                          </div>
                      </div>
                  </div>

                  <select
                      value={currentUser?.id || ''}
                      onChange={async (e) => {
                          const id = e.target.value;
                          const u = await iamService.setCurrentUser(id);
                          setCurrentUser(u);
                      }}
                      className="w-full h-9 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-black uppercase tracking-widest text-slate-700 outline-none focus:border-indigo-500"
                  >
                      {employees.map(u => (
                          <option key={u.id} value={u.id}>
                              {u.master.username} ({u.master.role})
                          </option>
                      ))}
                  </select>
                  <div className="text-[10px] font-black text-slate-900 truncate uppercase italic">Nexus Core v21.5</div>
              </div>
          </div>
        </aside>

        <main className="flex-1 flex flex-col min-w-0 overflow-hidden relative bg-[#F8FAFC]">
          <div className="absolute right-8 top-8 z-[120]">
            <button
              type="button"
              onClick={openLocalSearch}
              className="h-11 px-5 rounded-2xl bg-white border border-slate-200 hover:border-slate-900 text-slate-700 hover:text-slate-900 shadow-sm transition-colors text-[10px] font-black uppercase tracking-widest"
              title="Ctrl+K"
            >
              Search (Ctrl+K)
            </button>
          </div>
          <div className="flex-1 overflow-auto p-10 custom-scrollbar">
              <div className="max-w-[1500px] mx-auto h-full">
                  <ErrorBoundary moduleName={activePluginDef?.name}>
                      {ActiveComponent && <ActiveComponent onNavigate={handleNavigate} onOpenGlobalSearch={openGlobalSearch} />}
                  </ErrorBoundary>
              </div>
          </div>
        </main>
        </div>
        <GlobalSearchPalette
          open={globalSearchOpen}
          mode={globalSearchMode}
          defaultScopes={globalSearchDefaultScopes}
          onClose={() => setGlobalSearchOpen(false)}
          onNavigate={handleNavigate}
        />
        <ToastViewport />
      </ModalProvider>
    </ToastProvider>
  );
};

export default App;
