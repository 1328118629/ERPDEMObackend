export type FocusContext = {
  focusOrderId?: string;
  focusTraceToken?: string;
  focusPoId?: string;
  focusSkuId?: string;
  focusSupplierId?: string;
  focusMoId?: string;
  focusDesignId?: string;
  focusCustomerId?: string;
};

const STORAGE_KEYS = {
  orderId: 'nexus:focusOrderId',
  traceToken: 'nexus:focusTraceToken',
  poId: 'nexus:focusPoId',
  skuId: 'nexus:focusSkuId',
  supplierId: 'nexus:focusSupplierId',
  moId: 'nexus:focusMoId',
  designId: 'nexus:focusDesignId',
  customerId: 'nexus:focusCustomerId',
} as const;

function canUseStorage(): boolean {
  try {
    return typeof window !== 'undefined' && Boolean(window.localStorage);
  } catch {
    return false;
  }
}

function safeGet(key: string): string {
  if (!canUseStorage()) return '';
  try {
    return String(window.localStorage.getItem(key) || '').trim();
  } catch {
    return '';
  }
}

function safeSet(key: string, value: string): void {
  if (!canUseStorage()) return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // ignore
  }
}

function safeRemove(key: string): void {
  if (!canUseStorage()) return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

export function getFocusContext(): FocusContext {
  return {
    focusOrderId: safeGet(STORAGE_KEYS.orderId),
    focusTraceToken: safeGet(STORAGE_KEYS.traceToken),
    focusPoId: safeGet(STORAGE_KEYS.poId),
    focusSkuId: safeGet(STORAGE_KEYS.skuId),
    focusSupplierId: safeGet(STORAGE_KEYS.supplierId),
    focusMoId: safeGet(STORAGE_KEYS.moId),
    focusDesignId: safeGet(STORAGE_KEYS.designId),
    focusCustomerId: safeGet(STORAGE_KEYS.customerId),
  };
}

export function setFocusContext(ctx: FocusContext): void {
  const orderId = String(ctx.focusOrderId || '').trim();
  const traceToken = String(ctx.focusTraceToken || '').trim();
  const poId = String(ctx.focusPoId || '').trim();
  const skuId = String(ctx.focusSkuId || '').trim();
  const supplierId = String(ctx.focusSupplierId || '').trim();
  const moId = String(ctx.focusMoId || '').trim();
  const designId = String(ctx.focusDesignId || '').trim();
  const customerId = String(ctx.focusCustomerId || '').trim();

  if (orderId) safeSet(STORAGE_KEYS.orderId, orderId);
  if (traceToken) safeSet(STORAGE_KEYS.traceToken, traceToken);
  if (poId) safeSet(STORAGE_KEYS.poId, poId);
  if (skuId) safeSet(STORAGE_KEYS.skuId, skuId);
  if (supplierId) safeSet(STORAGE_KEYS.supplierId, supplierId);
  if (moId) safeSet(STORAGE_KEYS.moId, moId);
  if (designId) safeSet(STORAGE_KEYS.designId, designId);
  if (customerId) safeSet(STORAGE_KEYS.customerId, customerId);
}

export function clearFocusContext(keys?: Array<keyof FocusContext>): void {
  const wanted = keys && keys.length > 0 ? keys : ['focusOrderId', 'focusTraceToken', 'focusPoId', 'focusSkuId', 'focusSupplierId', 'focusMoId', 'focusDesignId', 'focusCustomerId'];
  if (wanted.includes('focusOrderId')) safeRemove(STORAGE_KEYS.orderId);
  if (wanted.includes('focusTraceToken')) safeRemove(STORAGE_KEYS.traceToken);
  if (wanted.includes('focusPoId')) safeRemove(STORAGE_KEYS.poId);
  if (wanted.includes('focusSkuId')) safeRemove(STORAGE_KEYS.skuId);
  if (wanted.includes('focusSupplierId')) safeRemove(STORAGE_KEYS.supplierId);
  if (wanted.includes('focusMoId')) safeRemove(STORAGE_KEYS.moId);
  if (wanted.includes('focusDesignId')) safeRemove(STORAGE_KEYS.designId);
  if (wanted.includes('focusCustomerId')) safeRemove(STORAGE_KEYS.customerId);
}




