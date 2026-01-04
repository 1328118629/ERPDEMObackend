
import { financeService } from './FinanceService';

export interface AssetEvent {
    id: string;
    timestamp: Date;
    type: 'HEARTBEAT' | 'MAINTENANCE' | 'ALERT';
    val: string;
    desc: string;
}

export interface AssetRow {
    id: string;
    name: string;
    model: string;
    status: 'RUNNING' | 'IDLE' | 'MAINTENANCE' | 'OFFLINE' | 'PENDING_AUDIT';
    health: number;
    nextMaint: string;
    stateHistory: AssetEvent[]; // 🔴 State 表：设备物联轨迹
}

export class AssetService {
    private assets: AssetRow[] = [
        { 
            id: 'MAC-SEW-001', name: 'JUKI 自动平缝机 #1', model: 'DDL-9000C', status: 'RUNNING', health: 92, nextMaint: '2024-06-01',
            stateHistory: [
                { id: 'E1', timestamp: new Date(Date.now() - 3600000), type: 'HEARTBEAT', val: '3500rpm', desc: '主轴转速正常' },
                { id: 'E2', timestamp: new Date(Date.now() - 86400000), type: 'MAINTENANCE', val: 'OK', desc: '例行润滑维护完成' }
            ]
        },
        { 
            id: 'MAC-SEW-002', name: 'JUKI 特种平缝机 #2', model: 'DDL-9000C', status: 'MAINTENANCE', health: 45, nextMaint: 'TODAY',
            stateHistory: [
                { id: 'E3', timestamp: new Date(), type: 'ALERT', val: 'ERR-05', desc: '伺服电机过热告警' },
                { id: 'E4', timestamp: new Date(Date.now() - 10000), type: 'MAINTENANCE', val: 'WIP', desc: '外部专家正在远程诊断' }
            ]
        },
        { 
            id: 'MAC-CUT-001', name: 'Lectra 自动裁床 X1', model: 'Vector', status: 'IDLE', health: 88, nextMaint: '2024-06-15',
            stateHistory: [{ id: 'E5', timestamp: new Date(), type: 'HEARTBEAT', val: '0', desc: '等待排产指令' }]
        },
        { 
            id: 'AGV-001', name: '海康威视 物流机器人', model: 'HikRobot', status: 'RUNNING', health: 100, nextMaint: '2024-07-01',
            stateHistory: [{ id: 'E6', timestamp: new Date(), type: 'HEARTBEAT', val: '88% Bat', desc: '执行原料搬运任务' }]
        }
    ];

    async getAssets(): Promise<AssetRow[]> {
        return [...this.assets];
    }

    async findById(id: string): Promise<AssetRow | null> {
        return this.assets.find(a => a.id === id) || null;
    }

    async registerNewAsset(formData: any): Promise<void> {
        const id = `AST-${Math.floor(Math.random()*900 + 100)}`;
        const price = parseFloat(formData.purchasePrice);
        await financeService.pushToAudit({
            sourceDomain: 'ASSETS',
            title: `设备采购申请: ${formData.name}`,
            amount: price, currency: 'CNY', initiator: 'Factory_Manager', payload: { ...formData, id }
        });
        this.assets.unshift({ id, name: formData.name, model: formData.model, status: 'PENDING_AUDIT', health: 100, nextMaint: 'N/A', stateHistory: [] });
    }
}

export const assetService = new AssetService();
