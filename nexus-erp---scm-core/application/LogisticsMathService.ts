// 🚚 Logistics Domain Service (Pure Calculation)
// This handles the "Math" for shipping based on weight and distance.

export interface ShippingEstimate {
    totalWeight: number;
    baseRate: number;
    surcharge: number;
    finalCost: number;
}

export class LogisticsMathService {
    
    /**
     * 数学实现 1：计算物流成本
     * Formula: Base Fee + (Total Weight * Zone Rate)
     */
    public calculateShippingCost(items: { weight: number; qty: number }[], zone: 'DOMESTIC' | 'INTERNATIONAL' = 'DOMESTIC'): ShippingEstimate {
        const totalWeight = items.reduce((sum, item) => sum + (item.weight * item.qty), 0);
        
        // Math Logic
        const baseRate = zone === 'DOMESTIC' ? 12 : 150;
        const perKgRate = zone === 'DOMESTIC' ? 2.5 : 45;
        const surcharge = totalWeight > 100 ? 50 : 0; // Heavy lift surcharge

        const finalCost = baseRate + (totalWeight * perKgRate) + surcharge;

        console.log(`[Logistics] Calculated shipping for ${totalWeight}kg: ¥${finalCost}`);

        return {
            totalWeight,
            baseRate,
            surcharge,
            finalCost
        };
    }

    public async arrangeTransport(orderId: string, estimate: ShippingEstimate): Promise<string> {
        // In real life, calls external Logistics Provider API
        return `TRK-${orderId.split('-')[1]}-${Math.floor(Math.random() * 9999)}`;
    }
}

export const logisticsMathService = new LogisticsMathService();