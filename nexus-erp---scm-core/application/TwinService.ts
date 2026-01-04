
import { twinRepo } from '../infrastructure/TwinRepo';
import { procurementService } from './ProcurementService';

export interface InboundTask {
    poId: string;
    supplier: string;
    itemsSummary: string;
    eta: string; // "2 days"
    status: 'DISPATCHED' | 'CUSTOMS' | 'LAST_MILE';
    progress: number; // 0-100
}

export class TwinService {
    
    async getRealtimeMap() {
        return await twinRepo.getWarehouseMap();
    }

    /**
     * 🔗 Link to Procurement:
     * Get Orders that are Approved/Paid but not Completed (i.e., In Transit)
     */
    async getInboundLogistics(): Promise<InboundTask[]> {
        const allOrders = await procurementService.getAllOrders();
        
        // Filter for "In Transit" orders
        const inTransit = allOrders.filter(o => 
            (o.status === 'APPROVED' || o.status === 'COMPLETED') && 
            o.master.paymentStatus !== 'UNPAID' && // Fix: Access paymentStatus via master
            o.id !== 'PO-FAB-001' // Exclude the completed one in seed data for demo variety
        );

        // Transform into Logistics Tasks
        // If no real data matches, we mock one for the visual demo
        if (inTransit.length === 0) {
            return [
                {
                    poId: 'PO-LOG-009',
                    supplier: 'YKK Japan',
                    itemsSummary: 'Metal Zippers (High Precision)',
                    eta: '4 Hours',
                    status: 'LAST_MILE',
                    progress: 85
                },
                {
                    poId: 'PO-FAB-012',
                    supplier: 'Luthai Textile',
                    itemsSummary: 'Organic Cotton Batch #44',
                    eta: '3 Days',
                    status: 'DISPATCHED',
                    progress: 30
                }
            ];
        }

        return inTransit.map(o => ({
            poId: o.id,
            supplier: o.master.supplierName, // Fix: Access supplierName via master
            itemsSummary: `Procurement Order items`,
            eta: `${o.leadTimeDays} Days`,
            status: 'DISPATCHED',
            progress: 45
        }));
    }
}

export const twinService = new TwinService();
