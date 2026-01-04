
import React, { useState, useEffect } from 'react';
import { registry } from './core/Registry';
import { PluginDefinition } from './types';
import { iamService } from './application/IamService';
import { ErrorBoundary } from './components/ErrorBoundary';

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
  
  useEffect(() => {
    const boot = async () => {
      await iamService.login('EMP-000'); 
      setPlugins(registry.getAll());
      setIsLoading(false);
    };
    boot();
  }, []);

  const handleNavigate = (moduleId: string) => {
    setActivePluginId(moduleId);
    const mainEl = document.querySelector('main');
    if (mainEl) mainEl.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // 🗺️ 定义业务板块分类 (精简版)
  const executionIds = [
    'dashboard', 'scm', 'planning', 'design', 'sales', 
    'procurement', 'production', 'logistics', 'inventory', 'quality', 'inbound_ai'
  ];
  
  const governanceIds = [
    'finance', 'profit_center', 'personnel', 'asset', 'twin'
  ];

  const executionModules = plugins.filter(p => executionIds.includes(p.id));
  const governanceModules = plugins.filter(p => governanceIds.includes(p.id));
  const otherModules = plugins.filter(p => !executionIds.includes(p.id) && !governanceIds.includes(p.id));

  const activePluginDef = plugins.find(p => p.id === activePluginId);
  const ActiveComponent = activePluginDef?.component;

  if (isLoading) return <div className="h-screen w-screen flex items-center justify-center bg-slate-950 text-slate-400 font-black animate-pulse uppercase">Nexus Kernel Booting...</div>;

  return (
    <div className="flex h-screen bg-[#f1f5f9] overflow-hidden font-sans">
      <aside className="w-64 bg-white flex-shrink-0 flex flex-col border-r border-slate-200 z-50 shadow-sm relative">
        <div className="h-16 flex items-center px-6 border-b border-slate-100 flex-shrink-0">
            <div className="w-8 h-8 bg-slate-950 rounded-lg flex items-center justify-center mr-3 shadow-lg">
                <svg className="w-4 h-4 text-indigo-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
            </div>
          <span className="text-slate-900 font-black text-lg tracking-tighter uppercase">Nexus ERP</span>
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
            <div className="w-8 h-8 rounded-full bg-slate-950 flex items-center justify-center text-[10px] font-black text-indigo-400">AD</div>
            <div className="flex-1 min-w-0">
                <div className="text-[10px] font-black text-slate-900 truncate uppercase mt-1 italic">Nexus Core v21.5</div>
            </div>
        </div>
      </aside>

      <main className="flex-1 flex flex-col min-w-0 overflow-hidden relative bg-[#F8FAFC]">
        <div className="flex-1 overflow-auto p-10 custom-scrollbar">
            <div className="max-w-[1500px] mx-auto h-full">
                <ErrorBoundary moduleName={activePluginDef?.name}>
                    {ActiveComponent && <ActiveComponent onNavigate={handleNavigate} />}
                </ErrorBoundary>
            </div>
        </div>
      </main>
    </div>
  );
};

export default App;
