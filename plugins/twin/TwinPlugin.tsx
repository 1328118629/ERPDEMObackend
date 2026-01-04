import React, { useEffect, useState } from 'react';
import { PluginDefinition } from '../../types';
import { Card, Badge, Button } from '../../ui/components/SharedUI';
import { twinService, InboundTask } from '../../application/TwinService';
import { TwinAggregate } from '../../domains/twin/domain';

// --- Isometric Components ---

const IsometricBox: React.FC<{ color: string; zIndex: number; label: string }> = ({ color, zIndex, label }) => {
    // Tailwind doesn't have built-in isometric transforms, using arbitrary styles for the 3D cube look
    return (
        <div 
            className="absolute w-12 h-12 transition-transform duration-500 hover:-translate-y-4 group cursor-pointer"
            style={{ 
                transform: `translateZ(${zIndex * 14}px)`,
                zIndex: zIndex 
            }}
        >
            {/* Top Face */}
            <div className="absolute inset-0 bg-white opacity-90" style={{ backgroundColor: color }}></div>
            {/* Right Face (Darker) */}
            <div 
                className="absolute inset-0 h-full w-full origin-right" 
                style={{ 
                    backgroundColor: color, 
                    filter: 'brightness(0.7)',
                    transform: 'rotateY(90deg) skewY(-10deg)', // Pseudo-3D approximation for CSS
                    width: '10px',
                    right: '-10px'
                }}
            ></div>
             {/* Front Face (Normal) */}
             <div 
                className="absolute inset-0 h-3 w-full origin-bottom" 
                style={{ 
                    backgroundColor: color, 
                    filter: 'brightness(0.85)',
                    transform: 'translateY(100%) skewX(-45deg)', // Pseudo-3D approximation
                    height: '10px',
                    bottom: '-10px'
                }}
            ></div>

            {/* Tooltip on Hover */}
            <div className="absolute -top-10 left-1/2 -translate-x-1/2 bg-slate-900 text-white text-[10px] px-2 py-1 rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap z-50 pointer-events-none">
                {label}
            </div>
        </div>
    );
};

const WarehouseFloor: React.FC<{ items: TwinAggregate[] }> = ({ items }) => {
    return (
        <div className="w-full h-[500px] bg-slate-100 rounded-xl overflow-hidden relative flex items-center justify-center border border-slate-200">
             {/* 3D Plane Container */}
             <div 
                className="relative w-[400px] h-[400px]"
                style={{ 
                    transform: 'rotateX(60deg) rotateZ(45deg)', 
                    transformStyle: 'preserve-3d' 
                }}
             >
                {/* Grid Floor */}
                <div className="absolute inset-0 grid grid-cols-6 grid-rows-6 gap-4">
                    {items.map((spot) => (
                        <div 
                            key={spot.bin.id} 
                            className="relative w-full h-full bg-white/40 border border-slate-300/50 rounded-sm shadow-sm transition-colors hover:bg-indigo-50/50"
                            style={{ 
                                gridColumn: spot.bin.position.x + 1,
                                gridRow: spot.bin.position.y + 1
                            }}
                        >
                            {/* Bin Label on floor */}
                            <div className="absolute top-1 left-1 text-[8px] text-slate-400 font-mono transform -rotate-45">{spot.bin.id.split('-')[1]}</div>
                            
                            {/* Render Stacked Items */}
                            <div className="relative w-full h-full flex items-center justify-center" style={{ transformStyle: 'preserve-3d' }}>
                                {spot.items.map((item, idx) => (
                                    <div 
                                        key={idx}
                                        className="absolute w-8 h-8 shadow-lg rounded-sm transition-transform duration-300"
                                        style={{ 
                                            backgroundColor: item.color,
                                            transform: `translateZ(${idx * 16}px)`,
                                            border: '1px solid rgba(255,255,255,0.2)'
                                        }}
                                        title={item.name}
                                    >
                                        <div className="w-full h-full opacity-0 hover:opacity-100 bg-black/20 absolute inset-0 flex items-center justify-center text-[8px] text-white font-bold cursor-pointer">
                                            {item.name.substring(0,3)}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    ))}
                    
                    {/* AGV Character Mockup */}
                    <div 
                        className="absolute w-8 h-8 bg-slate-800 rounded flex items-center justify-center shadow-xl animate-pulse"
                        style={{ 
                            gridColumn: 3, gridRow: 1,
                            transform: 'translateZ(2px)'
                        }}
                    >
                        <span className="text-[6px] text-white font-bold">AGV-1</span>
                    </div>
                </div>
             </div>

             {/* HUD Overlay */}
             <div className="absolute top-4 left-4 flex gap-2">
                 <div className="bg-white/90 backdrop-blur px-3 py-1.5 rounded-lg shadow-sm border border-slate-100 text-xs">
                    <span className="w-2 h-2 rounded-full bg-blue-500 inline-block mr-2"></span>
                    原材料 (Mat)
                 </div>
                 <div className="bg-white/90 backdrop-blur px-3 py-1.5 rounded-lg shadow-sm border border-slate-100 text-xs">
                    <span className="w-2 h-2 rounded-full bg-amber-500 inline-block mr-2"></span>
                    辅料 (Acc)
                 </div>
             </div>
             
             <div className="absolute bottom-4 right-4 text-xs text-slate-400 font-mono">
                 Live Feed • 24ms Latency
             </div>
        </div>
    );
};

const LogisticsPanel: React.FC<{ tasks: InboundTask[] }> = ({ tasks }) => (
    <div className="h-full bg-white rounded-xl border border-slate-200 flex flex-col">
        <div className="p-4 border-b border-slate-100 bg-slate-50/50">
            <h3 className="font-bold text-slate-900 flex items-center gap-2">
                <svg className="w-4 h-4 text-indigo-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                任务预期 & 物流
            </h3>
            <p className="text-xs text-slate-500 mt-1">关联采购 (Procurement Link)</p>
        </div>
        
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {tasks.map(task => (
                <div key={task.poId} className="relative pl-4 border-l-2 border-slate-100 hover:border-indigo-400 transition-colors group">
                    <div className="absolute -left-[5px] top-0 w-2 h-2 rounded-full bg-slate-300 group-hover:bg-indigo-500 transition-colors ring-2 ring-white"></div>
                    
                    <div className="flex justify-between items-start mb-1">
                        <span className="text-xs font-bold text-slate-800">{task.poId}</span>
                        <Badge status={task.status} />
                    </div>
                    
                    <div className="text-sm font-medium text-slate-700 mb-1">{task.supplier}</div>
                    <div className="text-xs text-slate-500 line-clamp-1 mb-2">{task.itemsSummary}</div>
                    
                    <div className="flex items-center gap-2 text-xs text-slate-400 mb-2">
                        <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                        ETA: <span className="text-indigo-600 font-bold">{task.eta}</span>
                    </div>

                    {/* Progress Bar */}
                    <div className="w-full bg-slate-100 rounded-full h-1.5">
                        <div 
                            className="bg-indigo-500 h-1.5 rounded-full transition-all duration-1000" 
                            style={{ width: `${task.progress}%` }}
                        ></div>
                    </div>
                </div>
            ))}

            {tasks.length === 0 && (
                <div className="text-center py-10 text-slate-400 text-xs">
                    暂无在途物资
                </div>
            )}
        </div>
        
        <div className="p-4 border-t border-slate-100">
             <Button variant="outline" className="w-full text-xs">View Logistics Map</Button>
        </div>
    </div>
);

// --- Main View ---

const TwinView: React.FC = () => {
    const [mapData, setMapData] = useState<TwinAggregate[]>([]);
    const [tasks, setTasks] = useState<InboundTask[]>([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const load = async () => {
            setLoading(true);
            const [map, inbound] = await Promise.all([
                twinService.getRealtimeMap(),
                twinService.getInboundLogistics()
            ]);
            setMapData(map);
            setTasks(inbound);
            setLoading(false);
        };
        load();
    }, []);

    if (loading) return <div className="p-12 text-center text-slate-400">Loading Digital Twin...</div>;

    return (
        <div className="h-[calc(100vh-140px)] animate-in fade-in duration-500">
            <header className="mb-4 flex justify-between items-center">
                <div>
                    <h1 className="text-2xl font-bold text-slate-900">实时数字孪生 (Digital Twin)</h1>
                    <p className="text-sm text-slate-500">物理世界的实时数字化映射 & 3D 库位热力图</p>
                </div>
                <div className="flex gap-2">
                     <span className="px-3 py-1 bg-white border border-slate-200 rounded-lg text-xs font-mono text-slate-600 shadow-sm flex items-center gap-2">
                        <span className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse"></span>
                        AGV: 1 Active
                     </span>
                     <span className="px-3 py-1 bg-white border border-slate-200 rounded-lg text-xs font-mono text-slate-600 shadow-sm">
                        🌡️ 24°C / 💧 45%
                     </span>
                </div>
            </header>

            <div className="grid grid-cols-12 gap-6 h-full">
                {/* Main 3D View (75% width roughly) */}
                <div className="col-span-12 lg:col-span-9 h-full">
                    <WarehouseFloor items={mapData} />
                    
                    {/* Bottom Stats Row */}
                    <div className="grid grid-cols-3 gap-4 mt-6">
                        <Card className="p-4 flex items-center gap-4">
                            <div className="p-3 bg-indigo-50 text-indigo-600 rounded-lg">
                                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" /></svg>
                            </div>
                            <div>
                                <div className="text-2xl font-bold text-slate-900">85%</div>
                                <div className="text-xs text-slate-500">库容利用率</div>
                            </div>
                        </Card>
                        <Card className="p-4 flex items-center gap-4">
                            <div className="p-3 bg-emerald-50 text-emerald-600 rounded-lg">
                                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                            </div>
                            <div>
                                <div className="text-2xl font-bold text-slate-900">100%</div>
                                <div className="text-xs text-slate-500">库存准确率</div>
                            </div>
                        </Card>
                        <Card className="p-4 flex items-center gap-4">
                            <div className="p-3 bg-amber-50 text-amber-600 rounded-lg">
                                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
                            </div>
                            <div>
                                <div className="text-2xl font-bold text-slate-900">12ms</div>
                                <div className="text-xs text-slate-500">数据同步延迟</div>
                            </div>
                        </Card>
                    </div>
                </div>

                {/* Right Sidebar: Inbound Tasks (25% width roughly) */}
                <div className="col-span-12 lg:col-span-3 h-full">
                    <LogisticsPanel tasks={tasks} />
                </div>
            </div>
        </div>
    );
};

export const twinPlugin: PluginDefinition = {
    id: 'twin',
    name: '数字孪生 (Twin)',
    version: '1.0.0',
    icon: <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" /></svg>,
    component: TwinView
};