
import { productionRepo } from '../../infrastructure/ProductionRepo';
import { ProductionAggregate, WorkStationMachine, ProductionLine, StandardOperation, ConstraintViolation } from '../../domains/production/domain';
import { inventoryService } from '../InventoryService'; 
import { procurementService } from '../ProcurementService'; 
import { iamService } from '../IamService'; 

// ============================================================================
// 📄 Read Models (DTOs) for UI
// ============================================================================

export interface ProductionGanttRow {
    // Identity
    orderId: string;
    productName: string;
    priority: 'NORMAL' | 'URGENT';
    
    // Scheduling (Pre-calculated dates and positions)
    machineId: string;
    lineId: string;
    startDate: Date;
    endDate: Date;
    durationDays: number; // For width calculation

    // Visual Status
    status: string; 
    style: {
        borderColor: string;
        bgColor: string;
        opacity: number;
    };
    
    // Resources & Conflicts (Flattened)
    workerInfo: {
        initials: string;
        hasIssue: boolean;
        issueText?: string;
    };
    materialInfo: {
        status: 'OK' | 'WARNING' | 'BLOCKER';
        coveragePct: number;
        label: string; // e.g. "ETA: 2d" or "Ready"
    };
    
    // Alerts
    violation?: {
        message: string;
        type: string;
    };
}

export interface MachineStatusRow {
    id: string;
    name: string;
    lineId: string;
    state: string; // 'RUNNING', 'IDLE', 'MAINTENANCE'
    stateColor: string; // Tailwind class
    dailyCapacity: number;
    maintenance?: {
        start: Date;
        end: Date;
        active: boolean;
    };
    // What is it doing now?
    currentJob?: {
        orderId: string;
        product: string;
        progress: number;
    };
}

// ============================================================================
// 🏭 Production Application Service
// ============================================================================

export class ProductionService {
    private repo = productionRepo;

    // --- 🧠 APS Engine: 4M Constraints Checker ---
    private async checkConstraints(order: ProductionAggregate, startDate: Date, endDate: Date, machine: WorkStationMachine): Promise<ConstraintViolation | null> {
        
        // 1. Machine Interlock
        if (machine.maintenanceSchedule) {
            const maintStart = machine.maintenanceSchedule.start;
            const maintEnd = machine.maintenanceSchedule.end;
            if (startDate < maintEnd && endDate > maintStart) {
                return { 
                    type: 'MACHINE_DOWN', 
                    message: `Machine ${machine.name} under maintenance until ${maintEnd.toLocaleDateString()}`,
                    blockingDate: maintEnd
                };
            }
        }

        // 2. Material Interlock
        const activePOs = await procurementService.getAllOrders();
        // Fixed: Correctly access bom property added to ProductionAggregate
        for (const bom of order.bom) {
            if (!bom.isReady) {
                const po = activePOs.find(p => p.lines.some(l => l.skuId === bom.skuId));
                if (po && po.master.expectedDeliveryDate > startDate) {
                    return {
                        type: 'MATERIAL_SHORTAGE',
                        message: `Material ${bom.materialName} arrives on ${po.master.expectedDeliveryDate.toLocaleDateString()}`,
                        blockingDate: po.master.expectedDeliveryDate
                    };
                }
            }
        }

        // 3. Worker Interlock
        if (order.assignedWorkerId && order.assignedWorkerId === 'EMP-102') {
             const leaveEnd = new Date();
             leaveEnd.setDate(leaveEnd.getDate() + 3);
             if (startDate < leaveEnd) {
                 return {
                     type: 'WORKER_LEAVE',
                     message: `Worker EMP-102 on sick leave until ${leaveEnd.toLocaleDateString()}`,
                     blockingDate: leaveEnd
                 };
             }
        }

        return null; 
    }

    // --- 🚀 Read Model: Gantt View ---
    public async getGanttBoard(): Promise<ProductionGanttRow[]> {
        const orders = await this.repo.findAll();
        const machines = await this.repo.findMachines();
        
        // Parallel Data Fetching for Context
        const [inventoryItems, activePOs, employees] = await Promise.all([
            inventoryService.getAllItems(), // We still use domain objects internally, that's fine
            procurementService.getAllOrders(),
            iamService.getAllEmployees()
        ]);

        // Transform Domain -> DTO
        const rows: ProductionGanttRow[] = [];

        for (const order of orders) {
            // Only scheduled items appear on Gantt
            // Fixed: Access scheduleStart/scheduleEnd through master property
            if (!order.master.scheduleStart || !order.master.scheduleEnd || !order.assignedMachineId) continue;
            
            const machine = machines.find(m => m.id === order.assignedMachineId);
            const startDate = order.master.scheduleStart;
            const endDate = order.master.scheduleEnd;
            
            // 1. Calc Violation
            let violation: ConstraintViolation | null = null;
            if (machine) {
                violation = await this.checkConstraints(order, startDate, endDate, machine);
            }

            // 2. Calc Material Status
            let matStatus: 'OK' | 'WARNING' | 'BLOCKER' = 'OK';
            let matLabel = 'Ready';
            let lowestCoverage = 100;
            
            // Fixed: Access bom property on aggregate
            for (const bomItem of order.bom) {
                const invItem = inventoryItems.find(i => i.id === bomItem.skuId);
                const onHand = invItem ? invItem.totalAvailable : 0;
                const coverage = Math.min(100, (onHand / bomItem.requiredQty) * 100);
                if (coverage < lowestCoverage) lowestCoverage = coverage;
            }
            
            if (lowestCoverage < 100) {
                // Check PO logic simplified
                matStatus = violation?.type === 'MATERIAL_SHORTAGE' ? 'BLOCKER' : 'WARNING';
                matLabel = `${lowestCoverage.toFixed(0)}%`;
            }

            // 3. Style Logic
            let style = { borderColor: 'border-l-blue-500', bgColor: 'bg-white', opacity: 1 };
            if (violation) {
                style = { borderColor: 'border-l-rose-500', bgColor: 'bg-rose-50/50', opacity: 1 };
            } else if (order.master.priority === 'URGENT') {
                style = { borderColor: 'border-l-purple-500', bgColor: 'bg-purple-50/50', opacity: 1 };
            }

            rows.push({
                orderId: order.id,
                productName: order.master.productName,
                priority: order.master.priority,
                machineId: order.assignedMachineId,
                // Fixed: Access assignedLineId on aggregate
                lineId: order.assignedLineId || '',
                startDate: startDate,
                endDate: endDate,
                durationDays: Math.ceil((endDate.getTime() - startDate.getTime()) / (1000*3600*24)),
                status: order.master.status,
                style,
                workerInfo: {
                    initials: order.assignedWorkerId ? order.assignedWorkerId.split('-')[1] : '?',
                    hasIssue: violation?.type === 'WORKER_LEAVE',
                    issueText: violation?.type === 'WORKER_LEAVE' ? violation.message : undefined
                },
                materialInfo: {
                    status: matStatus,
                    coveragePct: lowestCoverage,
                    label: matLabel
                },
                violation: violation ? { message: violation.message, type: violation.type } : undefined
            });
        }

        return rows;
    }

    // --- 🚀 Read Model: Machine List ---
    public async getMachineDashboard(): Promise<MachineStatusRow[]> {
        const machines = await this.repo.findMachines();
        
        return machines.map(m => {
            let stateColor = 'bg-slate-100 text-slate-500 border-slate-200';
            if (m.state === 'RUNNING') stateColor = 'bg-emerald-50 text-emerald-600 border-emerald-200';
            if (m.state === 'MAINTENANCE') stateColor = 'bg-amber-50 text-amber-600 border-amber-200';

            return {
                id: m.id,
                name: m.name,
                lineId: m.lineId,
                state: m.state,
                stateColor,
                dailyCapacity: m.dailyCapacity,
                maintenance: m.maintenanceSchedule ? {
                    start: m.maintenanceSchedule.start,
                    end: m.maintenanceSchedule.end,
                    active: m.state === 'MAINTENANCE'
                } : undefined
            };
        });
    }

    // --- Standard Methods ---
    
    public async getAllLines(): Promise<ProductionLine[]> {
        return await this.repo.findLines();
    }

    public async getSMVLibrary(): Promise<StandardOperation[]> {
        return await this.repo.findSMVLibrary();
    }
    
    // --- Actions ---

    public async scheduleRushOrder(orderId: string, targetDate: Date): Promise<{ success: boolean; message: string; impactedOrders: number }> {
        const order = await this.repo.findById(orderId);
        if (!order) return { success: false, message: 'Order not found', impactedOrders: 0 };

        const machines = await this.repo.findMachines();
        const machine = machines.find(m => m.state !== 'OFFLINE');
        if (!machine) return { success: false, message: 'No machine available', impactedOrders: 0 };

        const durationDays = Math.ceil(order.master.plannedQty / machine.dailyCapacity);
        const newEnd = new Date(targetDate);
        newEnd.setDate(newEnd.getDate() + durationDays);

        const violation = await this.checkConstraints(order, targetDate, newEnd, machine);
        if (violation) {
            return { success: false, message: `Cannot schedule: ${violation.message}`, impactedOrders: 0 };
        }

        // Shift Right Algo
        const allOrders = await this.repo.findAll();
        const overlappingOrders = allOrders.filter(o => 
            o.assignedMachineId === machine.id &&
            o.master.status !== 'COMPLETED' &&
            o.id !== orderId &&
            // Fixed: Access scheduleStart/scheduleEnd via master
            o.master.scheduleStart && 
            o.master.scheduleStart < newEnd && 
            (o.master.scheduleEnd || new Date()) > targetDate
        );

        for (const existing of overlappingOrders) {
            // Fixed: Access scheduleStart/scheduleEnd via master
            if (existing.master.scheduleStart && existing.master.scheduleEnd) {
                const shiftDays = durationDays; 
                const s = new Date(existing.master.scheduleStart);
                const e = new Date(existing.master.scheduleEnd);
                s.setDate(s.getDate() + shiftDays);
                e.setDate(e.getDate() + shiftDays);
                existing.master.scheduleStart = s;
                existing.master.scheduleEnd = e;
                await this.repo.save(existing);
            }
        }

        order.assignedMachineId = machine.id;
        // Fixed: Use assignedLineId on aggregate and schedule properties on master
        order.assignedLineId = machine.lineId;
        order.master.scheduleStart = targetDate;
        order.master.scheduleEnd = newEnd;
        order.master.priority = 'URGENT';
        order.master.status = 'SCHEDULED';
        await this.repo.save(order);

        return { 
            success: true, 
            message: `Rush order scheduled on ${machine.name}. Rescheduled ${overlappingOrders.length} orders.`,
            impactedOrders: overlappingOrders.length
        };
    }

    public async getAllOrdersRaw(): Promise<ProductionAggregate[]> {
        return this.repo.findAll();
    }
    
    // Stubs for other methods to keep compilation happy if used elsewhere
    public async getWorkerPerformance(period: string) { return []; }
}

export const productionService = new ProductionService();
