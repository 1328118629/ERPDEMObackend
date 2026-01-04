
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { registry } from './core/Registry';

function renderFatalError(err: unknown) {
  const rootElement = document.getElementById('root');
  if (!rootElement) return;
  const message =
    err instanceof Error ? `${err.name}: ${err.message}\n${err.stack || ''}` : String(err);

  rootElement.innerHTML = `
    <div style="min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f1f5f9;padding:24px;">
      <div style="max-width:900px;width:100%;background:white;border:1px solid #fee2e2;border-left:6px solid #ef4444;border-radius:24px;box-shadow:0 10px 30px rgba(0,0,0,.08);padding:24px;">
        <div style="font-weight:900;font-size:18px;color:#0f172a;">前端运行时崩溃（不是编译错误）</div>
        <div style="margin-top:8px;color:#475569;font-size:12px;font-weight:700;">请把下面的错误堆栈发我，我会继续修。</div>
        <pre style="margin-top:16px;background:#0b1220;color:#e2e8f0;padding:16px;border-radius:16px;overflow:auto;font-size:12px;line-height:1.4;">${message
          .replaceAll('&', '&amp;')
          .replaceAll('<', '&lt;')
          .replaceAll('>', '&gt;')}</pre>
      </div>
    </div>
  `;
}

// If something crashes before React can render, show a fatal overlay instead of a blank page.
window.addEventListener('error', (e) => {
  renderFatalError((e as any).error || (e as any).message || e);
});
window.addEventListener('unhandledrejection', (e) => {
  const reason = (e as any).reason || e;
  const msg = reason instanceof Error ? `${reason.name}: ${reason.message}` : String(reason);
  // If backend is offline (common in frontend-only mode), do not hard-crash the UI.
  // These should be handled as best-effort warnings.
  if (
    msg.includes('StateLog GET failed') ||
    msg.includes('StateLog POST failed') ||
    msg.includes('/api/state-logs') ||
    msg.includes('Failed to fetch')
  ) {
    // eslint-disable-next-line no-console
    console.warn('[runtime] unhandledrejection ignored (backend offline?):', reason);
    return;
  }
  renderFatalError(reason);
});

// --- Plugin Registration (Standard Business Modules) ---
import { dashboardPlugin } from './plugins/dashboard/DashboardPlugin';
import { planningPlugin } from './plugins/planning/PlanningPlugin';
import { designPlugin } from './plugins/design/DesignPlugin';
import { salesPlugin } from './plugins/sales/SalesPlugin';
import { customerPlugin } from './plugins/customer/CustomerPlugin';
import { supplyChainPlugin } from './plugins/scm/SupplyChainPlugin';
import { inventoryPlugin } from './plugins/inventory/InventoryPlugin';
import { supplierPlugin } from './plugins/supplier/SupplierPlugin';
import { productionPlugin } from './plugins/production/ProductionPlugin';
import { procurementPlugin } from './plugins/procurement/ProcurementPlugin';
import { logisticsPlugin } from './plugins/logistics/LogisticsPlugin';
import { qualityPlugin } from './plugins/quality/QualityPlugin';
import { financePlugin } from './plugins/finance/FinancePlugin';
import { profitCenterPlugin } from './plugins/profit/ProfitCenterPlugin';
import { personnelPlugin } from './plugins/personnel/PersonnelPlugin';
import { assetPlugin } from './plugins/asset/AssetPlugin';
import { twinPlugin } from './plugins/twin/TwinPlugin';
import { inboundAiPlugin } from './plugins/inbound/InboundAiPlugin';
import { gatingLabPlugin } from './plugins/gating/GatingLabPlugin';
import { flowRunnerPlugin } from './plugins/flow/FlowRunnerPlugin';
import { integrationHubPlugin } from './plugins/integration/IntegrationHubPlugin';
import { skuidTraceExplorerPlugin } from './plugins/explorer/SkuidTraceExplorerPlugin';
import { traceCenterPlugin } from './plugins/explorer/TraceCenterPlugin';
import { masterDataPlugin } from './plugins/mdm/MasterDataPlugin';
import { closureMapPlugin } from './plugins/closure/ClosureMapPlugin';
import { constitutionPlugin } from './plugins/constitution/ConstitutionPlugin';
import { engineeringMapPlugin } from './plugins/engineering/EngineeringMapPlugin';
import { erpAuditPlugin } from './plugins/audit/ErpAuditPlugin';

// --- 注销废弃模块，保留核心执行与资产治理 ---
registry.register(dashboardPlugin);
registry.register(planningPlugin);
registry.register(designPlugin);
registry.register(salesPlugin);
registry.register(customerPlugin);
registry.register(supplyChainPlugin);
registry.register(inventoryPlugin);
registry.register(supplierPlugin);
registry.register(productionPlugin);
registry.register(procurementPlugin);
registry.register(logisticsPlugin);
registry.register(qualityPlugin);
registry.register(inboundAiPlugin);
registry.register(financePlugin);
registry.register(profitCenterPlugin);
registry.register(personnelPlugin);
registry.register(assetPlugin);
registry.register(twinPlugin);
registry.register(gatingLabPlugin);
registry.register(flowRunnerPlugin);
registry.register(integrationHubPlugin);
registry.register(traceCenterPlugin);
registry.register(skuidTraceExplorerPlugin);
registry.register(masterDataPlugin);
registry.register(closureMapPlugin);
registry.register(constitutionPlugin);
registry.register(engineeringMapPlugin);
registry.register(erpAuditPlugin);

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error("Could not find root element to mount to");
const root = ReactDOM.createRoot(rootElement);
try {
  root.render(<React.StrictMode><App /></React.StrictMode>);
} catch (err) {
  renderFatalError(err);
}
