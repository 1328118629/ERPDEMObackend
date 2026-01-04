
import { PluginDefinition } from '../types';
import { causalEngine } from './CausalEngine';
import { apAccrualCap, revenueAccrualCap, budgetControlCap, ledgerAutoPostCap } from '../application/capabilities/FinanceIntegratedCapabilities';
import { wageDerivationCap, assetInterlockCap } from '../application/capabilities/ResourceInterlockCapabilities';
import { logisticsTemporalSyncCap } from '../application/capabilities/LogisticsCapabilities';
import { stockValuationCap } from '../application/capabilities/StockValuationCapability';
import { prodDemandCap } from '../application/capabilities/ProductionCapabilities';
import { skuSnapshotCap } from '../application/capabilities/SkuSnapshotCapability';
import { qualityAutoLotCap } from '../application/capabilities/QualityAutoInspectionCapability';
import { orderAutoBootstrapCap } from '../application/capabilities/OrderAutoBootstrapCapability';
import { orderProcurementStatusCap } from '../application/capabilities/OrderProcurementStatusCapability';
import { intentDispatchCap } from '../application/capabilities/IntentDispatchCapability';

class PluginRegistry {
  private static instance: PluginRegistry;
  private plugins: Map<string, PluginDefinition> = new Map();

  private constructor() {
      // 🚀 激活业财协同网络 (V21.5)
      
      // 1. 记账引擎 (Phase 0)
      // 👈 增量重构：确保记账引擎关注销售端的两个核心脉冲
      causalEngine.registerCapability(ledgerAutoPostCap, [
          'OrderApproved@v1', 
          'PhysicalStockAdjusted@v1', 
          'InvoiceReceived@v1',
          'ProcurementPaymentReleased@v1',
          'MaterialsIssuedToMo@v1',
          'ProcessCompleted@v1',
          'ShipmentDelivered@v1', 
          'OrderPaymentReceived@v1',
          'FinanceExtensionNoteAdded@v1',
          'RollbackApplied@v1'
      ]);

      // 1.5 SKU "photo" timeline for training & causal replay (cross-domain, non-invasive).
      causalEngine.registerCapability(skuSnapshotCap, [
          'OrderSubmitted',
          'OrderApproved@v1',
          'PhysicalStockAdjusted@v1',
          'InvoiceReceived@v1',
          'MaterialsIssuedToMo@v1',
          'ProcessCompleted@v1',
          'ShipmentDelivered@v1',
          'OrderPaymentReceived@v1',
      ]);

      // 2. 其它领域协同
      // Generic UI intents -> domain state updates
      causalEngine.registerCapability(intentDispatchCap, ['InventoryBasicsUpdated']);
      causalEngine.registerCapability(budgetControlCap, ['PurchaseRequestSubmitted@v1']);
      causalEngine.registerCapability(orderProcurementStatusCap, [
          'PurchaseRequestSubmitted@v1',
          'PurchaseRequestUpdated@v1',
          'PurchaseRequestLinkedToPo@v1',
      ]);
      // Order auto bootstrap orchestrates Production+Procurement plan and Finance plan from a new order.
      // We keep prodDemandCap disabled to avoid double-creating MOs (auto bootstrap covers it).
      causalEngine.registerCapability(orderAutoBootstrapCap, ['OrderSubmitted']);
      causalEngine.registerCapability(assetInterlockCap, ['ProcessCompleted@v1']); 
      causalEngine.registerCapability(wageDerivationCap, ['AssetValidationConfirmed@v1']); 
      causalEngine.registerCapability(logisticsTemporalSyncCap, ['SupplierCommitmentUpdated@v1']);
      causalEngine.registerCapability(stockValuationCap, ['PhysicalStockAdjusted@v1']);
      causalEngine.registerCapability(qualityAutoLotCap, ['PhysicalStockAdjusted@v1', 'ShipmentDelivered@v1']);
      causalEngine.registerCapability(revenueAccrualCap, ['ShipmentDelivered@v1']); 
      causalEngine.registerCapability(apAccrualCap, ['OrderApproved@v1']);
  }

  public static getInstance(): PluginRegistry {
    if (!PluginRegistry.instance) PluginRegistry.instance = new PluginRegistry();
    return PluginRegistry.instance;
  }

  public register(plugin: PluginDefinition): void {
    this.plugins.set(plugin.id, plugin);
    if (plugin.init) plugin.init().catch(err => console.error(`Failed to init plugin ${plugin.id}`, err));
  }

  public getAll(): PluginDefinition[] { return Array.from(this.plugins.values()); }
  public get(id: string): PluginDefinition | undefined { return this.plugins.get(id); }
}

export const registry = PluginRegistry.getInstance();
