
import React, { useEffect, useState } from 'react';
import { PluginDefinition } from '../../types';
import { Card, Button, Badge, UniversalFormModal, FormField } from '../../ui/components/SharedUI';
import { assetService, AssetRow } from '../../application/AssetService';

const AssetCard: React.FC<{ asset: AssetRow }> = ({ asset }) => (
    <Card className="p-6 flex flex-col justify-between h-52 hover:shadow-2xl transition-all border-slate-100 group relative rounded-[2rem] bg-white">
        <div className="absolute top-0 right-0 p-6 opacity-[0.05] text-6xl group-hover:scale-110 transition-transform font-black italic">AST</div>
        <div>
            <div className="flex justify-between items-start mb-4 relative z-10">
                <div className="w-12 h-12 bg-slate-100 rounded-2xl flex items-center justify-center text-2xl shadow-sm">
                    {asset.id.includes('CUT') ? '✂️' : asset.id.includes('AGV') ? '🤖' : '🧵'}
                </div>
                <Badge status={asset.status} size="sm" />
            </div>
            <h4 className="font-black text-slate-900 tracking-tight">{asset.name}</h4>
            <div className="text-[10px] text-slate-400 font-mono mt-1 uppercase font-bold">{asset.model} • {asset.id}</div>
        </div>
        
        <div className="space-y-3 relative z-10">
            <div>
                <div className="flex justify-between text-[8px] font-black text-slate-400 uppercase mb-1">
                    <span>生命周期健康度</span>
                    <span className={asset.health < 60 ? 'text-rose-500' : 'text-emerald-500'}>{asset.health}%</span>
                </div>
                <div className="w-full bg-slate-100 h-1 rounded-full overflow-hidden">
                    <div className={`h-full ${asset.health < 60 ? 'bg-rose-500' : 'bg-emerald-500'}`} style={{ width: `${asset.health}%` }}></div>
                </div>
            </div>
            <div className="flex justify-between items-center text-[9px] bg-slate-50 p-2 rounded-xl border border-slate-100 font-bold">
                <span className="text-slate-400 uppercase">下次定检:</span>
                <span className={asset.nextMaint === 'TODAY' ? 'text-rose-600 animate-pulse' : 'text-slate-700'}>{asset.nextMaint}</span>
            </div>
        </div>
    </Card>
);

export const AssetView: React.FC = () => {
    const [assets, setAssets] = useState<AssetRow[]>([]);
    const [showCreate, setShowCreate] = useState(false);
    const [loading, setLoading] = useState(true);

    const refresh = async () => {
        setLoading(true);
        const data = await assetService.getAssets();
        setAssets(data);
        setLoading(false);
    };

    useEffect(() => { refresh(); }, []);

    const createFields: FormField[] = [
        { name: 'name', label: '资产名称', type: 'text', placeholder: '例如: 自动化铺布机 #3', required: true },
        { name: 'model', label: '设备型号', type: 'text', placeholder: '输入制造商型号', required: true },
        { name: 'purchasePrice', label: '预计采购单价 (¥)', type: 'number', placeholder: '0.00', required: true },
        { name: 'reason', label: '申购技术理由', type: 'textarea', placeholder: '说明扩充产能的需求背景...' }
    ];

    return (
        <div className="space-y-8 animate-in fade-in pb-12">
            {showCreate && (
                <UniversalFormModal 
                    title="固定资产采购申请" 
                    subtitle="CAPEX 流程：申请将推送至财务中心审计" 
                    fields={createFields} 
                    onClose={() => setShowCreate(false)} 
                    onSubmit={async (val) => {
                        await assetService.registerNewAsset(val);
                        setShowCreate(false);
                        refresh();
                    }} 
                />
            )}

            <header className="flex justify-between items-center">
                <div>
                    <h2 className="text-3xl font-black text-slate-900 tracking-tighter uppercase italic">核心生产资产 (EAM)</h2>
                    <p className="text-slate-400 text-xs font-bold mt-1">资产全生命周期管理：从采购申领到报废核销</p>
                </div>
                <Button variant="primary" className="bg-slate-900 rounded-2xl h-14 px-8 font-black uppercase text-xs shadow-2xl tracking-widest" onClick={() => setShowCreate(true)}>
                    + 申购新设备/资产
                </Button>
            </header>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                {assets.map(a => <AssetCard key={a.id} asset={a} />)}
            </div>
        </div>
    );
};

export const assetPlugin: PluginDefinition = {
    id: 'asset',
    name: '设备资产 (EAM)',
    version: '2.0.0',
    icon: <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /></svg>,
    component: AssetView
};
