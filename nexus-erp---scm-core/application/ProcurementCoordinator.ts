
/**
 * 🛑 DEPRECATED / 已废弃
 * 
 * 在 State-Centric 架构下，协调器模式被 Capability 插件取代。
 * 跨域协作通过 CausalEngine 的状态流自动完成。
 */
export class ProcurementCoordinator {
    public async approveAndProcessOrder(orderId: string): Promise<any> {
        console.warn("[Legacy] 调用了已废弃的协调器。请改为直接调用 procurementService.approveOrder");
        // 临时桥接，确保 UI 不崩溃
        const { procurementService } = await import('./ProcurementService');
        await procurementService.approveOrder(orderId);
        return { status: 'DELEGATED_TO_CAPABILITIES' };
    }
}
export const procurementCoordinator = new ProcurementCoordinator();
