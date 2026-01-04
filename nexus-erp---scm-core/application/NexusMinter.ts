
import { TraceToken } from '../types';

/**
 * 🏭 Nexus Minter (唯一标识铸币厂)
 * 职责：在 4-Table 架构中生成具有“因果基因”的全局 ID。
 */
export class NexusMinter {
    /**
     * 🧬 铸造一个“需求护照”
     * 当销售单下达，或者生产计划生成时调用。
     */
    public static mintRequirementId(domain: string, contextId: string): string {
        // 格式：域缩写 - 时间戳 - 随机哈希
        // 例如：SO-2405-X92A
        return `${domain.substring(0, 3)}-${Date.now().toString().slice(-4)}-${Math.random().toString(36).substring(2, 6)}`.toUpperCase();
    }

    /**
     * ⚡ 铸造一个“实绩 TraceToken” (乘客护照)
     * 这是真正存入 Master Table 的 Global_Trace_ID。
     */
    public static createPassport(originDomain: string): TraceToken {
        return {
            globalId: `NXS-${Date.now()}-${Math.floor(Math.random()*1000)}`,
            originDomain: originDomain,
            birthDate: new Date()
        };
    }
}
