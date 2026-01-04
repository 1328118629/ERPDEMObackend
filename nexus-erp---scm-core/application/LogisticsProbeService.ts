
import { causalEngine } from '../core/CausalEngine';

/**
 * 🕵️ IP-LOG-06: 物流 SLA 探针
 */
export class LogisticsProbeService {
    
    /**
     * 扫描逻辑断层：核准超过 24h 但无发运动作的 PO
     */
    async scanGaps(): Promise<any[]> {
        const history = causalEngine.getFullHistory();
        const approvedOrders = history.filter(l => l.eventType === 'OrderApproved@v1');
        const dispatchedIds = new Set(
            history.filter(l => l.eventType === 'ShipmentDispatched@v1').map(l => l.subjectId)
        );

        const now = Date.now();
        const gaps: any[] = [];

        for (const log of approvedOrders) {
            const orderId = log.subjectId;
            const timeElapsed = now - log.occurredOn.getTime();

            // 触发 SLA 阈值 (模拟 24 小时)
            if (!dispatchedIds.has(orderId) && timeElapsed > 86400000) {
                const gapEvent = {
                    id: `GAP-LOG-${orderId}-${now}`,
                    eventType: 'LogisticsGapDetected@v1',
                    domainId: 'LOGISTICS',
                    traceToken: log.traceToken,
                    subjectId: orderId,
                    decisionOutput: {
                        reason: 'SLA_BREACH: No shipment after 24h of approval',
                        elapsedHours: Math.floor(timeElapsed / 3600000)
                    },
                    confidence: 1.0,
                    occurredOn: new Date(),
                    status: 'EXCEPTION'
                };
                
                // 发布 Anomaly 事件而不修改业务数据
                await causalEngine.publishState(gapEvent as any);
                gaps.push(gapEvent);
            }
        }

        return gaps;
    }
}

export const logisticsProbeService = new LogisticsProbeService();
