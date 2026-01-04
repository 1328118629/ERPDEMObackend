
import React, { useEffect, useState } from 'react';
import { PluginDefinition } from '../../types';
import { Card, Badge, Button, SearchInput } from '../../ui/components/SharedUI';

// 🟡 Master Table: 资产主档
interface GarmentAsset {
    id: string;
    name: string;
    thumbnail: string;
    releaseDate: Date;
    totalSmv: number;
    bomCount: number;
    lastCost: number;
    version: string;
}

const GarmentAssetCard: React.FC<{ asset: GarmentAsset }> = ({ asset }) => (
    <Card className="p-0 overflow-hidden border-none shadow-xl hover:shadow-2xl transition-all rounded-[2.5rem] bg-white group">
        <div className="h-56 bg-slate-100 relative overflow-hidden">
            <img src={asset.thumbnail} className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-700" />
            <div className="absolute top-4 left-4"><Badge status="RELEASED" size="sm" /></div>
            <div className="absolute bottom-4 right-4 bg-white/90 backdrop-blur px-3 py-1 rounded-lg text-[10px] font-black text-slate-900 shadow-xl">
                REV {asset.version}
            </div>
        </div>
        <div className="p-8">
            <div className="flex justify-between items-start mb-4">
                <div>
                    <h4 className="font-black text-slate-900 text-lg leading-tight truncate w-40">{asset.name}</h4>
                    <div className="text-[10px] text-slate-400 font-mono mt-1">ASSET_ID: {asset.id}</div>
                </div>
                <div className="text-right">
                    <div className="text-[8px] text-slate-400 uppercase font-black">历史核价</div>
                    <div className="text-xl font-black text-emerald-600 italic">¥{asset.lastCost}</div>
                </div>
            </div>
            
            <div className="grid grid-cols-2 gap-3 mb-6">
                <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100">
                    <div className="text-[8px] text-slate-400 uppercase font-black mb-1">工艺标工 (SMV)</div>
                    <div className="text-sm font-black text-slate-800">{asset.totalSmv} Min</div>
                </div>
                <div className="p-3 bg-slate-50 rounded-2xl border border-slate-100">
                    <div className="text-[8px] text-slate-400 uppercase font-black mb-1">物料组件</div>
                    <div className="text-sm font-black text-slate-800">{asset.bomCount} SKUs</div>
                </div>
            </div>

            <Button variant="primary" className="w-full h-12 rounded-2xl bg-slate-900 text-white font-black uppercase text-[10px] tracking-widest shadow-xl">
                📥 获取全套技术包 (Inherit)
            </Button>
        </div>
    </Card>
);

const AssetHub: React.FC = () => {
    const assets: GarmentAsset[] = [
        { 
            id: 'ASSET-2023-T01', name: '240g 重磅落肩短袖T', version: 'V2.1', totalSmv: 12.5, bomCount: 4, lastCost: 45.0, releaseDate: new Date(), 
            thumbnail: 'https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&q=80&w=400' 
        },
        { 
            id: 'ASSET-2023-P05', name: '工装风锥形大口袋长裤', version: 'V1.0', totalSmv: 38.0, bomCount: 12, lastCost: 112.0, releaseDate: new Date(),
            thumbnail: 'https://images.unsplash.com/photo-1594633312681-425c7b97ccd1?auto=format&fit=crop&q=80&w=400'
        },
        { 
            id: 'ASSET-2024-H02', name: '极简主义连帽拉链卫衣', version: 'V1.4', totalSmv: 24.5, bomCount: 8, lastCost: 88.5, releaseDate: new Date(),
            thumbnail: 'https://images.unsplash.com/photo-1556821840-3a63f95609a7?auto=format&fit=crop&q=80&w=400'
        }
    ];

    return (
        <div className="space-y-8 animate-in fade-in pb-24">
            <header className="flex justify-between items-end">
                <div>
                    <h1 className="text-4xl font-black text-slate-900 tracking-tighter uppercase">服装资产库 (Asset Hub)</h1>
                    <p className="text-slate-400 text-xs font-bold mt-2 uppercase">已释放成品款式数字化资产 | 跨项目重用引擎</p>
                </div>
                <div className="flex gap-4">
                    <SearchInput placeholder="全局资产编号或关键字检索..." className="w-80" />
                    <Button variant="outline" className="h-14 px-8 rounded-2xl bg-white font-black text-xs uppercase shadow-sm">批量资产清查</Button>
                </div>
            </header>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-8">
                {assets.map(a => <GarmentAssetCard key={a.id} asset={a} />)}
            </div>
        </div>
    );
};

export const garmentAssetPlugin: PluginDefinition = {
    id: 'garment_assets',
    name: '服装资产库 (Lib)',
    version: '1.0.0',
    icon: <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" /></svg>,
    component: AssetHub
};
