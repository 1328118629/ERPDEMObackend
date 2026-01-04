
import React, { useEffect, useMemo, useState } from 'react';
import { PluginDefinition } from '../../types';
import { UserAggregate } from '../../domains/iam/domain';
import { iamService, PendingIncentive } from '../../application/IamService';
import { Card, Badge, Button, AIInsightBadge } from '../../ui/components/SharedUI';
import { causalEngine } from '../../core/CausalEngine';

const WorkerWalletCard: React.FC<{
    user: UserAggregate;
    isPreferred: boolean;
    onSetPreferred: (workerId: string) => void;
    onGoProduction: () => void;
}> = ({ user, isPreferred, onSetPreferred, onGoProduction }) => {
    const { master, earnings } = user;
    return (
        <Card className="p-8 border-none shadow-xl rounded-[3.5rem] bg-white group hover:shadow-2xl transition-all relative overflow-hidden">
            <div className="flex justify-between items-start mb-10">
                <div className="flex gap-5">
                    <div className="w-16 h-16 rounded-3xl bg-slate-900 text-white flex items-center justify-center font-black text-3xl shadow-xl">
                        {master.fullName.charAt(0)}
                    </div>
                    <div>
                        <h3 className="text-2xl font-black text-slate-900 tracking-tighter">{master.fullName}</h3>
                        <div className="flex items-center gap-2 mt-1">
                            <span className="text-[10px] font-black text-indigo-500 uppercase tracking-widest">{master.department}</span>
                            <Badge status={master.orgLevel} size="sm" />
                        </div>
                    </div>
                </div>
                <div className="text-right">
                    <div className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">本月已确权</div>
                    <div className="text-3xl font-black text-slate-900 italic">¥{earnings.monthToDateAmount.toLocaleString()}</div>
                </div>
            </div>

            <div className="grid grid-cols-2 gap-6 mb-8">
                <div className="bg-indigo-600 p-6 rounded-[2.5rem] text-white shadow-lg shadow-indigo-200">
                    <div className="text-[9px] font-black uppercase opacity-60 mb-2">待结算劳务资产</div>
                    <div className="text-2xl font-black italic">¥{earnings.unsettledAmount.toLocaleString()}</div>
                    <div className="mt-3 w-full h-1 bg-white/20 rounded-full overflow-hidden">
                        <div className="h-full bg-white animate-pulse" style={{ width: '65%' }}></div>
                    </div>
                </div>
                <div className="bg-slate-50 p-6 rounded-[2.5rem] border border-slate-100">
                    <div className="text-[9px] font-black text-slate-400 uppercase mb-2">上月同期对比</div>
                    <div className="text-2xl font-black text-emerald-600">+12.4%</div>
                    <div className="text-[8px] font-bold text-slate-400 mt-2 uppercase">效率稳步提升</div>
                </div>
            </div>

            <div className="flex gap-3">
                <Button
                    variant="outline"
                    className={`flex-1 h-12 rounded-xl text-[9px] font-black uppercase bg-white border-slate-200 ${isPreferred ? 'ring-2 ring-indigo-200' : ''}`}
                    onClick={() => onSetPreferred(user.id)}
                >
                    {isPreferred ? '已设为排产责任人' : '设为排产责任人'}
                </Button>
                <Button
                    variant="primary"
                    className="flex-1 h-12 rounded-xl text-[9px] font-black uppercase bg-slate-900 shadow-xl"
                    onClick={onGoProduction}
                >
                    去生产中心
                </Button>
            </div>
        </Card>
    );
};

const PersonnelView: React.FC<{ onNavigate?: (moduleId: string) => void }> = ({ onNavigate }) => {
    const [users, setUsers] = useState<UserAggregate[]>([]);
    const [history, setHistory] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [preferredWorkerId, setPreferredWorkerId] = useState<string>(() => String(localStorage.getItem('nexus:preferredWorkerId') || '').trim());

    const preferredName = useMemo(() => {
        const u = users.find(x => x.id === preferredWorkerId);
        return u?.master?.fullName;
    }, [users, preferredWorkerId]);

    const refresh = async () => {
        setLoading(true);
        const [uList] = await Promise.all([iamService.getAllEmployees()]);
        setUsers(uList.filter(u => u.master.department === 'Production'));
        setHistory(causalEngine.getFullHistory().filter(l => l.domainId === 'IAM').reverse());
        setLoading(false);
    };

    useEffect(() => { refresh(); const t = setInterval(refresh, 5000); return () => clearInterval(t); }, []);

    const handleSetPreferred = async (workerId: string) => {
        const id = String(workerId || '').trim();
        if (!id) return;
        localStorage.setItem('nexus:preferredWorkerId', id);
        setPreferredWorkerId(id);

        await causalEngine.publishState({
            id: `IAM-PREF-WORKER-${Date.now()}`,
            eventType: 'PreferredWorkerSelected@v1',
            domainId: 'IAM',
            traceToken: 'TRC-IAM-PREF',
            subjectId: id,
            idempotencyKey: `iam:preferred_worker:${id}`,
            decisionOutput: { workerId: id },
            confidence: 1.0,
            occurredOn: new Date(),
            status: 'COMMITTED',
        });
    };

    return (
        <div className="space-y-12 animate-in fade-in pb-40">
            <header className="flex justify-between items-end px-4">
                <div>
                    <h1 className="text-5xl font-black text-slate-900 tracking-tighter uppercase leading-none italic underline decoration-indigo-600 decoration-8 underline-offset-[12px]">绩效资产中心</h1>
                    <p className="text-slate-400 mt-8 font-bold uppercase text-[10px] tracking-[0.4em] border-l-4 border-indigo-600 pl-6">
                        Performance-to-Asset Interlock | Realtime Earnings
                    </p>
                </div>
                <div className="flex gap-4">
                    <Card className="px-8 py-3 bg-slate-900 text-white rounded-2xl flex items-center gap-4">
                        <div className="text-right">
                            <div className="text-[8px] font-black text-slate-500 uppercase">全厂待结算池</div>
                            <div className="text-xl font-black text-indigo-400">¥245,600.00</div>
                        </div>
                        <div className="w-10 h-10 rounded-full bg-indigo-600 flex items-center justify-center text-xl">💰</div>
                    </Card>
                    {preferredWorkerId && (
                        <Card className="px-8 py-3 bg-white rounded-2xl border border-slate-100 flex items-center gap-4">
                            <div className="text-right">
                                <div className="text-[8px] font-black text-slate-400 uppercase">当前排产责任人</div>
                                <div className="text-sm font-black text-slate-900">{preferredName || preferredWorkerId}</div>
                            </div>
                            <div className="w-10 h-10 rounded-full bg-slate-900 flex items-center justify-center text-xl text-white">👤</div>
                        </Card>
                    )}
                </div>
            </header>

            <div className="grid grid-cols-12 gap-10">
                <div className="col-span-12 lg:col-span-8">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-10">
                        {users.map(u => (
                            <WorkerWalletCard
                                key={u.id}
                                user={u}
                                isPreferred={u.id === preferredWorkerId}
                                onSetPreferred={handleSetPreferred}
                                onGoProduction={() => onNavigate?.('production')}
                            />
                        ))}
                    </div>
                </div>

                <div className="col-span-12 lg:col-span-4 space-y-8">
                     <h3 className="text-xs font-black text-slate-400 uppercase tracking-[0.4em] px-6">实时收益脉冲 (Earnings Pulse)</h3>
                     <Card className="bg-slate-950 border-none p-8 rounded-[3.5rem] h-[650px] flex flex-col shadow-3xl overflow-hidden">
                        <div className="flex-1 overflow-y-auto space-y-4 pr-2 custom-scrollbar">
                            {history.length === 0 ? (
                                <div className="h-full flex items-center justify-center text-slate-800 font-black italic uppercase text-center">尚未产生劳务资产</div>
                            ) : history.map(log => (
                                <div key={log.id} className="p-5 bg-white/5 border border-white/10 rounded-2xl group transition-all hover:bg-white/10">
                                    <div className="flex justify-between items-start mb-2">
                                        <span className="text-[9px] font-black text-indigo-400 uppercase tracking-widest">{log.eventType.replace('@v1','')}</span>
                                        <span className="text-xs font-black text-white">¥{(log.decisionOutput.amount || 0).toFixed(2)}</span>
                                    </div>
                                    <div className="text-[10px] text-slate-500 font-bold">Worker: {log.subjectId}</div>
                                    <div className="mt-3 pt-3 border-t border-white/5 flex justify-between items-center">
                                        <span className="text-[8px] font-mono text-slate-600 uppercase">Token: {log.traceToken.split('-').pop()}</span>
                                        <Badge status={log.status} size="sm" />
                                    </div>
                                </div>
                            ))}
                        </div>
                     </Card>
                </div>
            </div>

            <AIInsightBadge text="绩效大脑：当前全厂报工-薪酬对齐率为 100%。每一笔‘待结算资产’都带有对应的物理设备能耗指纹（Energy Signature）存证。财务中心预计下周一执行资产清算，释放现金流至员工电子钱包。" />
        </div>
    );
};

export const personnelPlugin: PluginDefinition = {
    id: 'personnel',
    name: '组织与绩效 (HR)',
    version: '48.0.0',
    icon: <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" /></svg>,
    component: PersonnelView
};
