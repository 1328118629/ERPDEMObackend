
import React, { useEffect, useState } from 'react';
import { PluginDefinition } from '../../types';
import { Card, Button, Badge, ReasoningBadge, AIInsightBadge, UniversalFormModal } from '../../ui/components/SharedUI';
import { salesService, OrderCockpitRow } from '../../application/SalesService';
import { causalEngine } from '../../core/CausalEngine';
import { inventoryRepo } from '../../infrastructure/InventoryRepo';

const SalesCockpitView: React.FC = () => {
    const [orders, setOrders] = useState<OrderCockpitRow[]>([]);
    const [skus, setSkus] = useState<any[]>([]);
    const [showCreate, setShowCreate] = useState(false);
    const [loading, setLoading] = useState(true);

    const refresh = async () => {
        setLoading(true);
        const [data, invItems] = await Promise.all([
            salesService.getCockpitView(),
            inventoryRepo.findAll()
        ]);
        setOrders(data);
        setSkus(invItems.map(i => ({ label: i.master.name, value: i.id })));
        setLoading(false);
    };

    useEffect(() => { refresh(); const t = setInterval(refresh, 5000); return () => clearInterval(t); }, []);

    return (
        <div className="space-y-12 animate-in fade-in pb-32">
            {showCreate && (
                <UniversalFormModal 
                    title="发起实绩销售订单"
                    subtitle="提交后将通过因果引擎触发：生产下单、物料预占及财务预提"
                    fields={[
                        { name: 'customerName', label: '客户姓名', type: 'text', required: true, placeholder: '如：Madame Zhang' },
                        { name: 'skuId', label: '订购 SKU', type: 'select', required: true, options: skus },
                        { name: 'qty', label: '订购数量', type: 'number', defaultValue: 1, required: true },
                        { name: 'amount', label: '实付总额 (¥)', type: 'number', defaultValue: 12800, required: true }
                    ]}
                    onClose={() => setShowCreate(false)}
                    onSubmit={async (val) => {
                        await salesService.submitOrder(val);
                        setShowCreate(false);
                        refresh();
                    }}
                />
            )}

            <header className="flex justify-between items-end px-4">
                <div>
                    <h1 className="text-5xl font-black text-slate-900 tracking-tighter uppercase leading-none italic underline decoration-indigo-600 decoration-8 underline-offset-[12px]">订单价值透析 (SD)</h1>
                    <p className="text-slate-400 mt-8 font-bold uppercase text-[10px] tracking-[0.4em] border-l-4 border-indigo-500 pl-6">
                        Order to Cash | Causal Linkage Active
                    </p>
                </div>
                <Button className="bg-indigo-600 text-white rounded-2xl h-16 px-10 font-black uppercase text-xs shadow-2xl hover:scale-105 transition-all" onClick={() => setShowCreate(true)}>
                    + 发起实绩订单
                </Button>
            </header>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-10">
                {orders.map(order => (
                    <Card key={order.id} className="p-8 bg-white border-2 border-slate-100 rounded-[3.5rem] shadow-xl hover:shadow-3xl hover:-translate-y-2 transition-all group overflow-hidden">
                        <div className="flex justify-between items-start mb-8">
                            <div className="w-14 h-14 bg-slate-900 rounded-2xl flex items-center justify-center text-2xl shadow-xl group-hover:rotate-6 transition-transform">🛍️</div>
                            <div className="text-right">
                                <div className="font-black text-slate-900 text-xl tracking-tighter">{order.id}</div>
                                <Badge status={order.fulfillment.status} size="sm" />
                            </div>
                        </div>

                        <div className="bg-slate-50 p-6 rounded-3xl border border-slate-100 mb-8">
                            <div className="text-[9px] font-black text-slate-400 uppercase mb-2">客户与金额</div>
                            <div className="flex justify-between items-end">
                                <span className="text-sm font-black text-slate-800">{order.customer.name}</span>
                                <span className="text-2xl font-black text-slate-900 italic">¥{order.financials.totalAmount.toLocaleString()}</span>
                            </div>
                        </div>

                        <div className="flex flex-col gap-2 mt-4">
                            {order.fulfillment.status !== 'SHIPPED' && order.fulfillment.status !== 'COMPLETED' && (
                                <Button onClick={() => salesService.fulfillOrder(order.id).then(refresh)} className="h-10 text-[9px] font-black uppercase bg-emerald-600 text-white">📦 确认发货 (结转成本)</Button>
                            )}
                            {order.fulfillment.status === 'SHIPPED' && (
                                <Button onClick={() => salesService.receiveOrderPayment(order.id, order.financials.totalAmount).then(refresh)} className="h-10 text-[9px] font-black uppercase bg-indigo-600 text-white">💰 收到货款 (核销应收)</Button>
                            )}
                        </div>

                        <div className="mt-8 pt-6 border-t border-slate-50 flex justify-between items-center">
                            <span className="text-[9px] font-black text-indigo-600 uppercase tracking-widest underline decoration-2 underline-offset-4">查看实时生产轨迹 →</span>
                            <div className="text-[8px] font-mono text-slate-400">TRC: {order.id.split('-').pop()}</div>
                        </div>
                    </Card>
                ))}
            </div>

            <AIInsightBadge text="销售大脑提示：O2C 闭环已启用。‘确认发货’将自动触发 FICO 模块的收入确权与 COGS 结转；‘确认收款’将核销应收账款。所有操作均基于 4-Table 规则快照，确保历史可追溯。" />
        </div>
    );
};

export const salesPlugin: PluginDefinition = {
    id: 'sales',
    name: '订单看板 (SD)',
    version: '25.0.0',
    icon: <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>,
    component: SalesCockpitView
};
