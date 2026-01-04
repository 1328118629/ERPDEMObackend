
import { DomainCharterSchema, GovernanceAction } from '../types';

class GovernanceRegistryService {
    private charters: Map<string, DomainCharterSchema> = new Map();
    private currentGlobalVersion: string = '1.2.5';

    constructor() {
        this.initializeRegistry();
    }

    private initializeRegistry() {
        // --- 1. 制造执行域 (MOM) ---
        this.registerCharter({
            domainId: 'PRODUCTION', version: '1.2.0', lastUpdated: new Date(),
            sections: [
                { id: 'purpose', title: '领域存在目的', type: 'TEXT', content: '将交付意图转化为真实的物理动作，并输出不可篡改的产出向量。' },
                { id: 'redline', title: '因果红线', type: 'LIST', content: ['严禁无设备心跳开工', '严禁超计划报工'] },
                { id: 'failure', title: '崩塌模式', type: 'TEXT', content: '虚假报工导致财务虚增资产，OEE 数据失去管理意义。' }
            ],
            actions: [
                { id: 'FORCE_HALT', label: '紧急停产隔离', variant: 'danger', intent: 'EmergencyHaltRequested@v1', requiresConfirmation: true }
            ]
        });

        // --- 2. 设备资产域 (EAM) ---
        this.registerCharter({
            domainId: 'ASSETS', version: '1.1.0', lastUpdated: new Date(),
            sections: [
                { id: 'purpose', title: '领域存在目的', type: 'TEXT', content: '作为生产事实的“物理证人”，通过能耗与心跳校验动作真实性。' },
                { id: 'fact', title: '核心事实', type: 'KEY_VALUE', content: { 'Evidence': 'Energy Signature', 'Target': 'OEE Real-time' } }
            ],
            actions: [
                { id: 'CALIBRATE', label: '触发设备指纹校准', variant: 'ghost', intent: 'AssetCalibrationTriggered@v1' }
            ]
        });

        // --- 3. 人力与激励域 (IAM) ---
        this.registerCharter({
            domainId: 'IAM', version: '1.1.0', lastUpdated: new Date(),
            sections: [
                { id: 'purpose', title: '领域存在目的', type: 'TEXT', content: '建立技艺等级与分配公平的因果映射。' },
                { id: 'failure', title: '崩塌模式', type: 'TEXT', content: '分配不公导致技艺流失，系统退化为低效的计件机器。' }
            ],
            actions: [
                { id: 'RECALC_PIECE', label: '重算本月计件权重', variant: 'primary', intent: 'IncentivePolicyUpdated@v1' }
            ]
        });
    }

    public registerCharter(schema: DomainCharterSchema) { this.charters.set(schema.domainId, schema); }
    public getCharter(domainId: string): DomainCharterSchema | undefined { return this.charters.get(domainId); }
    public getLatestVersion(): string { return this.currentGlobalVersion; }
    public getAllDomainIds(): string[] { return Array.from(this.charters.keys()); }
}

export const governanceRegistry = new GovernanceRegistryService();
