
import React, { useEffect, useState } from 'react';
import { PluginDefinition, ViewSchema } from '../../types';
import { Card, Badge, Button, ReasoningBadge, AIInsightBadge } from '../../ui/components/SharedUI';
import { inventoryAclService, UnifiedInventoryView } from '../../application/InventoryAclService';
import { viewSchemaAssembler } from '../../application/ViewSchemaAssembler';
import { GenericFormEngine } from '../../ui/components/GenericFormEngine';
import { causalEngine } from '../../core/CausalEngine';

const InventoryRow: React.FC<{ item: UnifiedInventoryView; onOpen: () => void }> = ({ item, onOpen }) => (
    <div className="grid grid-cols-12 py-10 px-12 items-center hover:bg-slate-50/80 transition-all group border-b border-slate-100 relative cursor-pointer" onClick={onOpen}>
        <div className="col-span-3 flex items-center gap-6">
            <div className="w-16 h-16 rounded-[1.8rem] bg-slate-900 text-white flex items-center justify-center text-3xl shadow-xl group-hover:rotate-6 transition-transform">
                {item.category === 'MATERIAL' ? '🧵' : '📦'}
            </div>
            <div className="min-w-0">
                <div className="text-base font-black text-slate-900 truncate uppercase tracking-tighter">{item.name}</div>
                <div className="flex items-center gap-3 mt-1.5">
                    <Badge status={item.category} size="sm" />
                    <span className="text-[9px] font-mono text-slate-400">ID: {item.id}</span>
                </div>
            </div>
        </div>

        <div className="col-span-1.5 text-center border-r border-slate-50">
            <div className="text-xl font-black text-slate-900 italic">{item.physicalOnHand}</div>
            <div className="text-[8px] font-black text-slate-400 uppercase mt-1">仓储实物</div>
        </div>

        <div className="col-span-1.5 text-center border-r border-slate-50">
            <div className={`text-xl font-black italic transition-all duration-500 ${item.inTransitQty > 0 ? 'text-blue-600 scale-110' : 'text-slate-300'}`}>
                {item.inTransitQty}
            </div>
            <div className="text-[8px] font-black text-slate-400 uppercase mt-1">采购在途</div>
        </div>

        <div className="col-span-1.5 text-center border-r border-slate-50">
            <div className={`text-xl font-black italic transition-all duration-500 ${item.lockedQty > 0 ? 'text-amber-600' : 'text-slate-300'}`}>
                {item.lockedQty}
            </div>
            <div className="text-[8px] font-black text-slate-400 uppercase mt-1">战略锁定</div>
        </div>

        <div className="col-span-1.5 text-center">
            <div className={`text-3xl font-black italic tracking-tighter transition-colors ${item.availableToPromise < 0 ? 'text-rose-600 animate-pulse' : 'text-emerald-600'}`}>
                {item.availableToPromise}
            </div>
            <div className="text-[8px] font-black text-indigo-600 uppercase mt-1">似然可用 (ATP)</div>
        </div>

        <div className="col-span-3 text-right">
             <ReasoningBadge surprise={item.surpriseScore} reasoning={item.surpriseScore > 0.5 ? '检测到供应脱节' : '因果链稳健'} />
        </div>
    </div>
);

const InventoryHub: React.FC = () => {
    const [data, setData] = useState<UnifiedInventoryView[]>([]);
    const [loading, setLoading] = useState(true);
    const [activeSchema, setActiveSchema] = useState<ViewSchema | null>(null);

    const refresh = async () => {
        setLoading(true);
        const snapshot = await inventoryAclService.getStableInventorySnapshot();
        setData(snapshot);
        setLoading(false);
    };

    useEffect(() => { 
        refresh(); 
        // 🧬 核心响应：当实验室切换版本或断开总线时，立刻触发本地数据投影重算
        causalEngine.onConfigChange(refresh);
    }, []);

    const openEdit = async (id: string) => {
        const schema = await viewSchemaAssembler.assembleInventorySchema(id);
        setActiveSchema(schema);
    };

    return (
        <div className="space-y-12 animate-in fade-in pb-32 h-full flex flex-col">
            {activeSchema && (
                <GenericFormEngine 
                    schema={activeSchema} 
                    onClose={() => setActiveSchema(null)} 
                    onSuccess={refresh}
                />
            )}

            <header className="flex justify-between items-end px-4">
                <div>
                    <h1 className="text-5xl font-black text-slate-900 tracking-tighter uppercase leading-none italic">全维感知库存中心</h1>
                    <p className="text-slate-400 mt-4 font-bold uppercase text-[10px] tracking-[0.4em] border-l-4 border-indigo-600 pl-6">
                        {causalEngine.activeVersion.toUpperCase() PROJECTION | {causalEngine.isBusAlive ? 'BUS_ONLINE' : 'BUS_OFFLINE'}
                    </p>
                </div>
                <div className="flex gap-4">
                    <Button variant="outline" className="h-16 px-10 rounded-2xl bg-white font-black text-xs" onClick={refresh}>🔄 强制刷新投影</Button>
                </div>
            </header>

            <Card className="flex-1 p-0 overflow-hidden border-none shadow-3xl rounded-[4rem] bg-white flex flex-col">
                <div className="grid grid-cols-12 bg-slate-950 text-white/50 px-12 py-6 text-[9px] font-black uppercase tracking-[0.4em] italic border-b border-white/5">
                    <div className="col-span-3">SKU 身份</div>
                    <div className="col-span-1.5 text-center">实物</div>
                    <div className="col-span-1.5 text-center">在途</div>
                    <div className="col-span-1.5 text-center">锁定</div>
                    <div className="col-span-1.5 text-center">似然可用 (ATP)</div>
                    <div className="col-span-3 text-right">因果归因 (AI)</div>
                </div>
                
                <div className="flex-1 overflow-y-auto custom-scrollbar">
                    {loading ? (
                        <div className="p-60 text-center flex flex-col items-center gap-6 animate-pulse font-black text-slate-300">载入状态投影中...</div>
                    ) : (
                        data.map(item => <InventoryRow key={item.id} item={item} onOpen={() => openEdit(item.id)} />)
                    )}
                </div>
            </Card>

            <AIInsightBadge text={`当前正在投影 ${causalEngine.activeVersion.toUpperCase()} 协议下的事实。若切换至 V2，所有 V1 产生的在途订单将从逻辑中消失，证明系统非硬编码，而是严格依赖因果历史。`} />
        </div>
    );
};

export const inventoryPlugin: PluginDefinition = {
    id: 'inventory',
    name: '库存中心 (WMS)',
    version: '41.1.0',
    icon: <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" /></svg>,
    component: InventoryHub
};
