
import { PluginDefinition } from '../types';
import { causalEngine } from './CausalEngine';
import { apAccrualCap, revenueAccrualCap, budgetControlCap, ledgerAutoPostCap } from '../application/capabilities/FinanceIntegratedCapabilities';
import { wageDerivationCap, assetInterlockCap } from '../application/capabilities/ResourceInterlockCapabilities';
import { logisticsTemporalSyncCap } from '../application/capabilities/LogisticsCapabilities';
import { stockValuationCap } from '../application/capabilities/StockValuationCapability';
import { prodDemandCap } from '../application/capabilities/ProductionCapabilities';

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
          'ShipmentDelivered@v1', 
          'OrderPaymentReceived@v1'
      ]);

      // 2. 其它领域协同
      causalEngine.registerCapability(budgetControlCap, ['PurchaseRequestSubmitted@v1']);
      causalEngine.registerCapability(prodDemandCap, ['OrderSubmitted']); 
      causalEngine.registerCapability(assetInterlockCap, ['ProcessCompleted@v1']); 
      causalEngine.registerCapability(wageDerivationCap, ['AssetValidationConfirmed@v1']); 
      causalEngine.registerCapability(logisticsTemporalSyncCap, ['SupplierCommitmentUpdated@v1']);
      causalEngine.registerCapability(stockValuationCap, ['PhysicalStockAdjusted@v1']);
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
