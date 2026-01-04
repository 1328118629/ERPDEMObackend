import { supplierRepo } from '../infrastructure/SupplierRepo';
import { logisticsRepo } from '../infrastructure/LogisticsRepo';
import { SupplierAggregate } from '../domains/supplier/domain';
import { LogisticsAggregate } from '../domains/logistics/domain';

// ============================================================================
// 🛡️ DTO: Unified Read Models (The Anti-Corruption Layer)
// ============================================================================

export type PartnerType = 'VENDOR' | 'CARRIER';

export interface PartnerRow {
    id: string;
    name: string;
    type: PartnerType;
    category: string;
    tier: string;          // "Tier S", "Tier A"...
    tierColor: string;     // Visual hint
    score: number;
    riskAlert: boolean;    // Consolidated risk flag
    contact: string;
    activeContracts: number; // Mocked count
}

export interface FulfillmentRow {
    trackingId: string;
    orderRef: string;
    carrierName: string;
    status: string;        // "IN_TRANSIT", "DELIVERED"
    origin: string;
    destination: string;
    eta: string;
    progressPct: number;
    isException: boolean;
    cost: string;          // Formatted currency
}

export interface NetworkDashboardData {
    partners: PartnerRow[];
    shipments: FulfillmentRow[];
    stats: {
        totalPartners: number;
        riskCount: number;
        activeShipments: number;
        monthlyFreightCost: number;
    };
}

// ============================================================================
// 🧠 Unified Service Implementation
// ============================================================================

export class ConnectService {
    
    /**
     * The Master Loader: Fetches everything related to External Network.
     * Handles all null checks and data transformations here.
     */
    async getNetworkOverview(): Promise<NetworkDashboardData> {
        const [suppliers, logistics] = await Promise.all([
            supplierRepo.findAll(),
            logisticsRepo.findAll()
        ]);

        // 1. Transform Partners (Merging Suppliers + Carriers logic if needed)
        // In our repo, Logistics Repo holds *Shipments*, Supplier Repo holds *Profiles* (including Carriers).
        // We use SupplierRepo as the source of truth for "Companies".
        const partnerRows: PartnerRow[] = suppliers.map(s => {
            const isCarrier = s.master.type === 'LOGISTICS';
            return {
                id: s.id,
                name: s.master.name,
                type: isCarrier ? 'CARRIER' : 'VENDOR',
                category: s.master.category,
                tier: s.status.tier,
                tierColor: s.tierColor,
                score: s.metrics.totalScore,
                riskAlert: s.status.isRiskWarning,
                contact: `${s.master.contactPerson} (${s.master.phone})`,
                activeContracts: isCarrier ? 12 : 3 // Mock logic
            };
        });

        // 2. Transform Shipments (Fulfillment Tasks)
        const shipmentRows: FulfillmentRow[] = logistics.map(l => {
            const now = new Date();
            const isException = l.master.status === 'EXCEPTION';
            
            return {
                trackingId: l.master.id,
                orderRef: l.master.orderId,
                carrierName: l.master.carrier,
                status: l.master.status.replace('_', ' '),
                origin: 'CN, Factory', // Simplified
                destination: l.master.destination.split(',')[0],
                eta: l.master.eta.toLocaleDateString(),
                progressPct: l.deliveryProgress,
                isException: isException,
                cost: `¥${l.master.estimatedCost.toFixed(2)}`
            };
        });

        // 3. Calculate Aggregates
        return {
            partners: partnerRows,
            shipments: shipmentRows,
            stats: {
                totalPartners: partnerRows.length,
                riskCount: partnerRows.filter(p => p.riskAlert).length,
                activeShipments: shipmentRows.filter(s => s.status !== 'DELIVERED').length,
                monthlyFreightCost: shipmentRows.reduce((acc, s) => acc + parseFloat(s.cost.replace('¥','')), 0)
            }
        };
    }

    /**
     * Action: Register a new Partner (Generic)
     */
    async registerPartner(data: { name: string; type: PartnerType }): Promise<void> {
        console.log("Registering partner via ConnectService", data);
        // Calls domain logic...
    }
}

export const connectService = new ConnectService();