type ApiResult = {
  ok: boolean;
  traceToken?: string;
  invoiceNo?: string;
};

type GoodsReceiptInput = {
  poId: string;
  lineId?: string;
  qty: number;
  unitPrice?: number;
  amount?: number;
  currency?: string;
  traceToken?: string;
  receivedAtIso?: string;
};

type ApproveLineItemInput = {
  lineId?: string;
  skuId?: string;
  orderedQty: number;
  unitPrice?: number;
  amount?: number;
};

type SubmitLineItemInput = {
  lineId?: string;
  skuId?: string;
  skuName?: string;
  orderedQty: number;
  unitPrice?: number;
  amount?: number;
};

type ApproveInput = {
  poId: string;
  supplierId: string;
  amount?: number;
  currency?: string;
  traceToken?: string;
  remark?: string;
  items: ApproveLineItemInput[];
};

type SubmitInput = {
  poId: string;
  supplierId: string;
  supplierName?: string;
  amount?: number;
  currency?: string;
  traceToken?: string;
  note?: string;
  etaIso?: string;
  items: SubmitLineItemInput[];
};

type InvoiceInput = {
  poId: string;
  invoiceNo?: string;
  amount: number;
  taxAmount?: number;
  vendorId?: string;
  currency?: string;
  traceToken?: string;
  receivedAtIso?: string;
};

type PaymentInput = {
  poId: string;
  amount: number;
  method?: string;
  note?: string;
  currency?: string;
  traceToken?: string;
};

type CloseInput = {
  poId: string;
  traceToken?: string;
  note?: string;
};

type FreezeInput = {
  poId: string;
  traceToken?: string;
  scope?: string;
  actor?: string;
  note?: string;
};

type RollbackInput = {
  poId: string;
  triggerEventId: string;
  reason: string;
  actor?: string;
  qty?: number;
  amount?: number;
  traceToken?: string;
  referenceId?: string;
  originalEventType?: string;
};

type RejectInput = {
  poId: string;
  traceToken?: string;
  reason: string;
};

function getApiBaseUrl(): string {
  const raw = (import.meta as any)?.env?.VITE_BACKEND_URL;
  const base = String(raw || '').trim();
  if (base) return base.replace(/\/+$/, '');
  if (typeof window !== 'undefined') {
    const host = String(window.location.hostname || '').trim();
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1') {
      return 'http://localhost:4000';
    }
  }
  return '';
}

function buildUrl(path: string): string {
  const base = getApiBaseUrl();
  if (!path.startsWith('/')) path = `/${path}`;
  return base ? `${base}${path}` : path;
}

async function postJson(path: string, payload: unknown): Promise<ApiResult> {
  const res = await fetch(buildUrl(path), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(text || res.statusText);
  }
  return (await res.json()) as ApiResult;
}

export async function postP2PGoodsReceipt(input: GoodsReceiptInput): Promise<ApiResult> {
  return postJson('/api/p2p/gr', input);
}

export async function postP2PApprove(input: ApproveInput): Promise<ApiResult> {
  return postJson('/api/p2p/approve', input);
}

export async function postP2PSubmit(input: SubmitInput): Promise<ApiResult> {
  return postJson('/api/p2p/submit', input);
}

export async function postP2PReject(input: RejectInput): Promise<ApiResult> {
  return postJson('/api/p2p/reject', input);
}

export async function postP2PInvoice(input: InvoiceInput): Promise<ApiResult> {
  return postJson('/api/p2p/invoice', input);
}

export async function postP2PPayment(input: PaymentInput): Promise<ApiResult> {
  return postJson('/api/p2p/payment', input);
}

export async function postP2PClose(input: CloseInput): Promise<ApiResult> {
  return postJson('/api/p2p/close', input);
}

export async function postP2PFreeze(input: FreezeInput): Promise<ApiResult> {
  return postJson('/api/p2p/freeze', input);
}

export async function postP2PRollback(input: RollbackInput): Promise<ApiResult> {
  return postJson('/api/p2p/rollback', input);
}
