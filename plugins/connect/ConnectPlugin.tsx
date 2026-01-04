import React, { useEffect, useState } from 'react';
import { PluginDefinition } from '../../types';
import { Card, Button, Badge, SearchInput } from '../../ui/components/SharedUI';
import { connectService, NetworkDashboardData, PartnerRow, FulfillmentRow } from '../../application/ConnectService';

// ============================================================================
// 🧩 Safe UI Components (Dumb Renderers)
// ============================================================================

const PartnerCard: React.FC<{ partner: PartnerRow }> = ({ partner }) => (
    <div className={`group bg-white border rounded-xl p-4 transition-all hover:shadow-lg flex items-center gap-4 ${partner.riskAlert ? 'border-rose-200 bg-rose-50/10' : 'border-slate-200'}`}>
        {/* Avatar / Icon */}
        <div className={`w-12 h-12 rounded-lg flex items-center justify-center text-lg font-bold text-white shadow-sm shrink-0 ${partner.type === 'CARRIER' ? 'bg-indigo-600' : 'bg-slate-800'}`}>
            {partner.name.substring(0, 2).toUpperCase()}
        </div>

        {/* Info */}
        <div className="flex-1 min-w-0">
            <div className="flex justify-between items-center mb-1">
                <h4 className="font-bold text-slate-900 truncate">{partner.name}</h4>
                <span 
                    className="text-[10px] px-2 py-0.5 rounded text-white font-bold"
                    style={{ backgroundColor: partner.tierColor }}
                >
                    {partner.tier.replace('Tier ', '')}
                </span>
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-500">
                <span className="bg-slate-100 px-1.5 rounded">{partner.category}</span>
                <span>•</span>
                <span>{partner.contact}</span>
            </div>
        </div>

        {/* Score & Risk */}
        <div className="text-right shrink-0">
            <div className="text-xl font-bold text-slate-700">{partner.score}</div>
            {partner.riskAlert ? (
                <div className="text-[10px] text-rose-600 font-bold animate-pulse">RISK DETECTED</div>
            ) : (
                <div className="text-[10px] text-emerald-600 font-medium">Stable</div>
            )}
        </div>
    </div>
);

const ShipmentRowItem: React.FC<{ ship: FulfillmentRow }> = ({ ship }) => (
    <div className="flex items-center justify-between p-4 bg-white border border-slate-100 rounded-lg hover:border-blue-200 transition-colors group">
        <div className="flex items-center gap-4 w-1/3">
            <div className={`w-2 h-2 rounded-full ${ship.isException ? 'bg-rose-500 animate-pulse' : 'bg-emerald-500'}`}></div>
            <div>
                <div className="font-bold text-sm text-slate-800">{ship.trackingId}</div>
                <div className="text-[10px] text-slate-400 font-mono">{ship.carrierName} • Ref: {ship.orderRef}</div>
            </div>
        </div>
        
        <div className="w-1/3 px-4">
            <div className="flex justify-between text-[10px] text-slate-500 mb-1">
                <span>{ship.origin}</span>
                <span className="font-bold text-blue-600">{ship.status}</span>
                <span>{ship.destination}</span>
            </div>
            <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                <div className="bg-blue-600 h-full transition-all duration-1000" style={{ width: `${ship.progressPct}%` }}></div>
            </div>
        </div>

        <div className="w-1/6 text-right">
            <div className="font-bold text-slate-900">{ship.cost}</div>
            <div className="text-[10px] text-slate-400">ETA: {ship.eta}</div>
        </div>
        
        <div className="w-20 text-right opacity-0 group-hover:opacity-100 transition-opacity">
            <Button variant="outline" className="text-[10px] px-2 py-1 h-7">Track</Button>
        </div>
    </div>
);

// ============================================================================
// 🚀 Main View: Connect Hub
// ============================================================================

const ConnectView: React.FC = () => {
    const [activeTab, setActiveTab] = useState<'NETWORK' | 'FULFILLMENT'>('NETWORK');
    const [data, setData] = useState<NetworkDashboardData | null>(null);
    const [loading, setLoading] = useState(true);

    const refresh = async () => {
        setLoading(true);
        try {
            const res = await connectService.getNetworkOverview();
            setData(res);
        } catch (err) {
            console.error("Connect Service Failed", err);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { refresh(); }, []);

    if (loading || !data) return <div className="p-12 text-center text-slate-400">Loading Network Graph...</div>;

    return (
        <div className="space-y-6 animate-in fade-in pb-12">
            
            {/* Header */}
            <div className="flex justify-between items-end">
                <div>
                    <h1 className="text-3xl font-bold text-slate-900">供应链网络 (Connect)</h1>
                    <p className="text-slate-500 mt-2">Partner Relationship (PRM) • Logistics Execution</p>
                </div>
                <div className="flex gap-2 bg-slate-100 p-1 rounded-lg">
                    <button 
                        onClick={() => setActiveTab('NETWORK')}
                        className={`px-4 py-2 text-sm font-bold rounded-md transition-all ${activeTab === 'NETWORK' ? 'bg-white shadow text-slate-900' : 'text-slate-500'}`}
                    >
                        🌐 合作伙伴 (Partners)
                    </button>
                    <button 
                        onClick={() => setActiveTab('FULFILLMENT')}
                        className={`px-4 py-2 text-sm font-bold rounded-md transition-all ${activeTab === 'FULFILLMENT' ? 'bg-white shadow text-slate-900' : 'text-slate-500'}`}
                    >
                        🚚 履约交付 (Fulfillment)
                    </button>
                </div>
            </div>

            {/* KPI Banner */}
            <div className="grid grid-cols-4 gap-4">
                <Card className="p-4 border-l-4 border-l-slate-800 flex justify-between items-center">
                    <div>
                        <div className="text-[10px] uppercase text-slate-400 font-bold">Total Partners</div>
                        <div className="text-2xl font-bold text-slate-900">{data.stats.totalPartners}</div>
                    </div>
                    <div className="text-2xl">🤝</div>
                </Card>
                <Card className={`p-4 border-l-4 flex justify-between items-center ${data.stats.riskCount > 0 ? 'border-l-rose-500 bg-rose-50/50' : 'border-l-emerald-500'}`}>
                    <div>
                        <div className={`text-[10px] uppercase font-bold ${data.stats.riskCount > 0 ? 'text-rose-600' : 'text-slate-400'}`}>Risk Alerts</div>
                        <div className={`text-2xl font-bold ${data.stats.riskCount > 0 ? 'text-rose-700' : 'text-slate-900'}`}>{data.stats.riskCount}</div>
                    </div>
                    <div className="text-2xl">⚠️</div>
                </Card>
                <Card className="p-4 border-l-4 border-l-blue-500 flex justify-between items-center">
                    <div>
                        <div className="text-[10px] uppercase text-slate-400 font-bold">Active Shipments</div>
                        <div className="text-2xl font-bold text-slate-900">{data.stats.activeShipments}</div>
                    </div>
                    <div className="text-2xl">📦</div>
                </Card>
                <Card className="p-4 border-l-4 border-l-indigo-500 flex justify-between items-center">
                    <div>
                        <div className="text-[10px] uppercase text-slate-400 font-bold">Freight Spend (M)</div>
                        <div className="text-xl font-bold text-slate-900">¥{(data.stats.monthlyFreightCost).toFixed(0)}</div>
                    </div>
                    <div className="text-2xl">💸</div>
                </Card>
            </div>

            {/* Main Content */}
            <div className="min-h-[500px]">
                
                {activeTab === 'NETWORK' && (
                    <div className="animate-in slide-in-from-bottom-2 space-y-4">
                        <div className="flex justify-between items-center">
                            <h3 className="font-bold text-slate-700">Unified Partner List (SRM + TMS)</h3>
                            <SearchInput placeholder="Search vendors or carriers..." />
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                            {data.partners.map(p => (
                                <PartnerCard key={p.id} partner={p} />
                            ))}
                        </div>
                    </div>
                )}

                {activeTab === 'FULFILLMENT' && (
                    <div className="animate-in slide-in-from-bottom-2 space-y-4">
                        <div className="flex justify-between items-center">
                            <h3 className="font-bold text-slate-700">Active Shipments (Global)</h3>
                            <div className="flex gap-2">
                                <Button variant="outline" className="bg-white">Export</Button>
                                <Button variant="primary" className="bg-slate-900">+ Book Freight</Button>
                            </div>
                        </div>
                        <div className="space-y-3">
                            {data.shipments.map(s => (
                                <ShipmentRowItem key={s.trackingId} ship={s} />
                            ))}
                        </div>
                    </div>
                )}

            </div>
        </div>
    );
};

export const connectPlugin: PluginDefinition = {
    id: 'connect',
    name: '供应链网络 (Connect)',
    version: '1.0.0', // Merged Supplier + Logistics
    icon: <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3.055 11H5a2 2 0 012 2v1a2 2 0 002 2 2 2 0 012 2v2.945M8 3.935V5.5A2.5 2.5 0 0010.5 8h.5a2 2 0 012 2 2 2 0 104 0 2 2 0 012-2h1.064M15 20.488V18a2 2 0 012-2h3.064M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>,
    component: ConnectView
};