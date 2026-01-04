import React, { useEffect, useMemo, useState } from 'react';
import { PluginDefinition, StateLog } from '../../types';
import { Badge, Button, Card } from '../../ui/components/SharedUI';
import { procurementService } from '../../application/ProcurementService';
import { inventoryService } from '../../application/InventoryService';
import { postP2PGoodsReceipt } from '../../application/services/P2PCommandApi';
import { causalEngine } from '../../core/CausalEngine';
import { useUiActionRunner } from '../../ui/interaction/useUiActionRunner';
import { UiActionBanner } from '../../ui/interaction/UiActionBanner';
import { clearFocusContext, getFocusContext } from '../../ui/interaction/FocusContext';

const UI_TEXT = {
  TITLE: 'Inbound receiving workstation',
  SUBTITLE: 'GR flow: PO line -> inventory receipt -> IQC in QMS',
  REFRESH: 'Refresh',
  CONFIRM: 'Post GR',
  PO: 'Purchase order',
  LINE: 'Line',
  QTY: 'Receive qty',
  UNIT_COST: 'Unit cost (CNY)',
  AMOUNT: 'Amount (CNY)',
  LOCATION: 'Putaway location',
  LOT_ID: 'Lot ID',
  EXPIRY: 'Expiry (optional, YYYY-MM-DD)',
  TRACE: 'Trace',
  STATUS: 'Status',
  NO_OPEN_PO: 'No open PO lines found (nothing to receive).',
  SUMMARY: 'Order summary',
  PO_TOTAL: 'PO total',
  LINE_TOTAL: 'Line total',
  RECEIVED_TOTAL: 'Received total',
  REMAINING_TOTAL: 'Remaining total',
  OVER_RECEIPT: 'Over receipt detected',
  ACTIONS: 'Actions',
  REJECT_EXCESS: 'Reject excess',
  SUPPLEMENT_PO: 'Create supplement PO',
  APPEND_PO: 'Append to PO',
  REVERSE_GR: 'Reverse last GR',
} as const;

type OpenLine = {
  poId: string;
  supplierId: string;
  supplierName: string;
  poStatus: string;
  expectedDeliveryDateIso: string;
  lineId: string;
  skuId: string;
  skuName: string;
  orderedQty: number;
  receivedQty: number;
  unitPrice: number;
  remainingQty: number;
  poTotalAmount: number;
  currency: string;
};

function toIso(d: any): string {
  try {
    return new Date(d).toISOString();
  } catch {
    return new Date().toISOString();
  }
}

function pickTraceTokenForPo(poId: string): string {
  const hit = causalEngine
    .getFullHistory()
    .filter((l) => String(l.subjectId || '').trim() === poId)
    .filter((l) => String(l.traceToken || '').trim())
    .slice(-1)[0];
  const tt = String(hit?.traceToken || '').trim();
  return tt || `TRC-PO-${poId}`;
}

function toFixedInput(value: number, precision: number): string {
  if (!Number.isFinite(value)) return '';
  const factor = Math.pow(10, precision);
  return String(Math.round(value * factor) / factor);
}

export const InboundReceivingView: React.FC = () => {
  const uiAction = useUiActionRunner();
  const [lines, setLines] = useState<OpenLine[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedKey, setSelectedKey] = useState('');
  const [qtyRaw, setQtyRaw] = useState('1');
  const [unitCostRaw, setUnitCostRaw] = useState('0');
  const [amountRaw, setAmountRaw] = useState('');
  const [amountTouched, setAmountTouched] = useState(false);
  const [locations, setLocations] = useState<Array<{ label: string; value: string; zone: string; frozen: boolean }>>([]);
  const [locationId, setLocationId] = useState('LOC-WH-MAIN-A-01');
  const [lotId, setLotId] = useState('');
  const [expiryIso, setExpiryIso] = useState('');

  const refresh = async () => {
    setLoading(true);
    try {
      const pos = await procurementService.getAllOrders();
      const open: OpenLine[] = [];
      for (const po of pos) {
        for (const l of po.lines) {
          const remainingQty = Math.max(
            0,
            Math.floor(Number(l.orderedQty || 0)) - Math.floor(Number(l.receivedQty || 0)),
          );
          if (remainingQty <= 0) continue;
          const poTotalAmount = Number(po.master.totalAmount || 0);
          const currency = String(po.master.currency || 'CNY');
          open.push({
            poId: po.id,
            supplierId: String(po.master.supplierId || ''),
            supplierName: String(po.master.supplierName || ''),
            poStatus: String(po.master.status || ''),
            expectedDeliveryDateIso: toIso(po.master.expectedDeliveryDate).slice(0, 10),
            lineId: String(l.id),
            skuId: String(l.skuId),
            skuName: String(l.productName || ''),
            orderedQty: Number(l.orderedQty || 0),
            receivedQty: Number(l.receivedQty || 0),
            unitPrice: Number(l.unitPrice || 0),
            remainingQty,
            poTotalAmount,
            currency,
          });
        }
      }
      open.sort((a, b) => a.poId.localeCompare(b.poId));
      setLines(open);
      if (!selectedKey && open.length > 0) {
        const first = open[0];
        const k = `${first.poId}::${first.lineId}`;
        setSelectedKey(k);
        const initialQty = Math.min(1, first.remainingQty);
        const initialUnitCost = Number(first.unitPrice || 0);
        setQtyRaw(String(initialQty));
        setUnitCostRaw(String(initialUnitCost));
        setAmountRaw(toFixedInput(initialQty * initialUnitCost, 2));
        setAmountTouched(false);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refresh().catch(() => {
      // Fail-soft on initial load.
    });
    inventoryService.listLocations().then((rows) => {
      const opts = rows.map((l) => ({
        value: l.id,
        label: `${l.name} | ${l.zone}${l.isFrozen ? ' | FROZEN' : ''}`,
        zone: l.zone,
        frozen: l.isFrozen,
      }));
      setLocations(opts);
      if (opts.length > 0) setLocationId((prev) => prev || opts[0].value);
    });
  }, []);

  useEffect(() => {
    const focusPoId = String(getFocusContext().focusPoId || '').trim();
    if (!focusPoId) return;
    if (lines.length === 0) return;
    const hit = lines.find((l) => l.poId === focusPoId);
    if (!hit) return;
    setSelectedKey(`${hit.poId}::${hit.lineId}`);
    const initialQty = Math.min(1, hit.remainingQty);
    const initialUnitCost = Number(hit.unitPrice || 0);
    setQtyRaw(String(initialQty));
    setUnitCostRaw(String(initialUnitCost));
    setAmountRaw(toFixedInput(initialQty * initialUnitCost, 2));
    setAmountTouched(false);
    clearFocusContext(['focusPoId']);
  }, [lines.length]);

  const selected = useMemo(() => {
    const [poId, lineId] = String(selectedKey || '').split('::');
    return lines.find((x) => x.poId === poId && x.lineId === lineId) || null;
  }, [lines, selectedKey]);

  const summary = useMemo(() => {
    if (!selected) return null;
    const qty = Math.floor(Number(qtyRaw || 0));
    const unitCost = Number(unitCostRaw || 0);
    const amountInput = Number(amountRaw || 0);
    const hasAmount = amountTouched && Number.isFinite(amountInput) && amountInput > 0;
    const effectiveUnitCost = hasAmount && qty > 0 ? amountInput / qty : unitCost;
    const orderedQty = Number(selected.orderedQty || 0);
    const receivedQty = Number(selected.receivedQty || 0);
    const remainingQty = Number(selected.remainingQty || 0);
    const lineTotal = orderedQty * Number(selected.unitPrice || 0);
    const receivedTotal = receivedQty * Number(selected.unitPrice || 0);
    const remainingTotal = Math.max(0, lineTotal - receivedTotal);
    const inputTotal = hasAmount ? amountInput : Number.isFinite(unitCost) ? qty * unitCost : 0;
    const overQty = Math.max(0, qty - remainingQty);
    const overAmount = overQty > 0 && Number.isFinite(effectiveUnitCost) ? overQty * effectiveUnitCost : 0;
    return {
      orderedQty,
      receivedQty,
      remainingQty,
      lineTotal,
      receivedTotal,
      remainingTotal,
      inputTotal,
      overQty,
      overAmount,
    };
  }, [selected, qtyRaw, unitCostRaw, amountRaw, amountTouched]);

  useEffect(() => {
    if (!selected) return;
    const initialQty = Math.min(1, selected.remainingQty);
    const fallbackUnitCost = Number(selected.unitPrice || 0);
    const currentUnitCost = Number.isFinite(Number(unitCostRaw)) ? Number(unitCostRaw) : fallbackUnitCost;
    setQtyRaw(String(initialQty));
    setUnitCostRaw(String(currentUnitCost));
    setAmountRaw(toFixedInput(initialQty * currentUnitCost, 2));
    setAmountTouched(false);
    setLotId(`LOT-${selected.skuId}-${Date.now().toString().slice(-6)}`);
  }, [selectedKey]);

  const traceToken = useMemo(() => (selected ? pickTraceTokenForPo(selected.poId) : ''), [selected?.poId]);

  const recentTraceLogs = useMemo<StateLog[]>(() => {
    if (!traceToken) return [];
    return causalEngine
      .getFullHistory()
      .filter((l) => String(l.traceToken || '').trim() === traceToken)
      .slice(-12)
      .reverse();
  }, [traceToken, lines.length]);

  const lastInboundEventId = useMemo(() => {
    if (!selected) return '';
    const hit = recentTraceLogs.find((l) => {
      if (String(l.eventType) !== 'PhysicalStockAdjusted@v1') return false;
      const ref = String(l.decisionOutput?.referenceId || '');
      const reason = String(l.decisionOutput?.reason || '');
      return ref === selected.poId && reason.includes('Inbound');
    });
    return String(hit?.id || '');
  }, [recentTraceLogs, selected]);

  const postGr = async () => {
    if (!selected) return;
    await uiAction.run({
      label: 'Post GR',
      traceToken,
      subjectId: selected.poId,
      action: async () => {
        const qty = Math.floor(Number(qtyRaw));
        const unitCostInput = Number(unitCostRaw);
        const amountInput = Number(amountRaw || 0);
        const useAmount = amountTouched && Number.isFinite(amountInput) && amountInput > 0;
        const unitCost = useAmount && qty > 0 ? amountInput / qty : unitCostInput;
        if (!Number.isFinite(qty) || qty <= 0) throw new Error('Receive qty must be a positive integer.');
        if (!Number.isFinite(unitCost) || unitCost < 0) throw new Error('Unit cost must be a non-negative number.');
        if (useAmount && !Number.isFinite(amountInput)) throw new Error('Amount must be a valid number.');
        const loc = String(locationId || '').trim();
        if (!loc) throw new Error('Putaway location is required.');
        const lot = String(lotId || '').trim();
        if (!lot) throw new Error('Lot ID is required.');
        const expiry = String(expiryIso || '').trim();
        if (expiry && !/^\\d{4}-\\d{2}-\\d{2}$/.test(expiry)) throw new Error('Expiry must be YYYY-MM-DD.');
        if (summary && summary.overQty > 0) {
          const msg = `Over receipt by qty=${summary.overQty}, amount=${summary.overAmount.toFixed(2)}. Continue posting GR?`;
          if (!window.confirm(msg)) return null as any;
        }

        await postP2PGoodsReceipt({
          poId: selected.poId,
          lineId: selected.lineId,
          qty,
          unitPrice: unitCost,
          amount: useAmount ? amountInput : qty * unitCost,
          currency: selected.currency,
          traceToken,
        });

        return await inventoryService.receiveItemWithPutaway({
          skuId: selected.skuId,
          qty,
          unitCost,
          referenceId: selected.poId,
          traceTokenOverride: traceToken,
          locationId: loc,
          lotId: lot,
          expiryIso: expiry ? `${expiry}T00:00:00.000Z` : '',
        });
      },
      successMessageFromValue: (res) =>
        `GR posted: PO ${selected.poId} | ${selected.skuId} qty=${Math.floor(Number(qtyRaw))} | lot=${res.lotId} | loc=${res.locationId}.`,
      onSuccess: async () => {
        await refresh();
      },
    });
  };

  return (
    <div className="space-y-6 animate-in fade-in pb-12">
      <header className="flex justify-between items-end bg-white p-8 rounded-[2.5rem] shadow-sm border border-slate-100">
        <div>
          <h1 className="text-3xl font-black text-slate-900 tracking-tighter uppercase">{UI_TEXT.TITLE}</h1>
          <div className="mt-2 text-[10px] text-slate-400 font-black uppercase tracking-widest">{UI_TEXT.SUBTITLE}</div>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" className="rounded-xl px-6 font-bold bg-white" onClick={refresh}>
            {UI_TEXT.REFRESH}
          </Button>
        </div>
      </header>

      <UiActionBanner status={uiAction.status} error={uiAction.error} info={uiAction.info} />

      <div className="grid grid-cols-12 gap-6">
        <div className="col-span-12 lg:col-span-6 space-y-4">
          <Card className="p-8 rounded-[3rem] bg-white border border-slate-100 shadow-sm">
            <div className="flex items-center justify-between gap-4">
              <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.PO}</div>
              <Badge status={selected?.poStatus || '-'} size="sm" />
            </div>

            {loading ? (
              <div className="mt-6 text-sm font-bold text-slate-400 animate-pulse">Loading...</div>
            ) : lines.length === 0 ? (
              <div className="mt-6 text-sm font-bold text-slate-400">{UI_TEXT.NO_OPEN_PO}</div>
            ) : (
              <>
                <div className="mt-6">
                  <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">{UI_TEXT.LINE}</label>
                  <select
                    value={selectedKey}
                    onChange={(e) => {
                      const v = e.target.value;
                      setSelectedKey(v);
                      const [poId, lineId] = String(v).split('::');
                      const next = lines.find((x) => x.poId === poId && x.lineId === lineId);
                      if (next) {
                        setQtyRaw(String(Math.min(1, next.remainingQty)));
                        setUnitCostRaw(String(next.unitPrice || 0));
                      }
                    }}
                    className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-6 py-4 text-sm font-bold outline-none focus:border-indigo-500 focus:bg-white transition-all"
                  >
                    {lines.map((l) => (
                      <option key={`${l.poId}::${l.lineId}`} value={`${l.poId}::${l.lineId}`}>
                        {l.poId} | {l.skuId} | remaining {l.remainingQty} | {l.supplierName}
                      </option>
                    ))}
                  </select>
                </div>
                {selected && summary && (
                  <div className="mt-6 rounded-2xl border border-slate-100 bg-slate-50 p-5">
                    <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.SUMMARY}</div>
                    <div className="mt-3 grid grid-cols-2 gap-3 text-[10px] font-mono text-slate-700">
                      <div className="flex items-center justify-between"><span>{UI_TEXT.PO_TOTAL}</span><span>{selected.poTotalAmount.toLocaleString()} {selected.currency}</span></div>
                      <div className="flex items-center justify-between"><span>{UI_TEXT.LINE_TOTAL}</span><span>{summary.lineTotal.toLocaleString()} {selected.currency}</span></div>
                      <div className="flex items-center justify-between"><span>{UI_TEXT.RECEIVED_TOTAL}</span><span>{summary.receivedTotal.toLocaleString()} {selected.currency}</span></div>
                      <div className="flex items-center justify-between"><span>{UI_TEXT.REMAINING_TOTAL}</span><span>{summary.remainingTotal.toLocaleString()} {selected.currency}</span></div>
                      <div className="flex items-center justify-between"><span>Ordered qty</span><span>{summary.orderedQty}</span></div>
                      <div className="flex items-center justify-between"><span>Received qty</span><span>{summary.receivedQty}</span></div>
                      <div className="flex items-center justify-between"><span>Remaining qty</span><span>{summary.remainingQty}</span></div>
                      <div className="flex items-center justify-between"><span>Input qty</span><span>{Math.floor(Number(qtyRaw || 0)) || 0}</span></div>
                      <div className="flex items-center justify-between"><span>Input amount</span><span>{summary.inputTotal.toLocaleString()} {selected.currency}</span></div>
                      <div className="flex items-center justify-between"><span>Unit cost</span><span>{Number(unitCostRaw || 0).toLocaleString()} {selected.currency}</span></div>
                    </div>
                    {summary.overQty > 0 && (
                      <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-[10px] font-bold text-rose-700">
                        {UI_TEXT.OVER_RECEIPT}: +{summary.overQty} qty / +{summary.overAmount.toLocaleString()} {selected.currency}
                      </div>
                    )}
                    <div className="mt-4 flex flex-wrap items-center gap-2">
                      <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest mr-2">{UI_TEXT.ACTIONS}</div>
                      <Button
                        variant="outline"
                        className="h-9 px-4 rounded-xl text-[9px] font-black uppercase bg-white"
                        disabled={!summary.overQty}
                        onClick={async () => {
                          if (!selected || !summary.overQty) return;
                          const reason = window.prompt('Reject reason for excess qty', 'Over receipt') || '';
                          if (!reason.trim()) return;
                          await uiAction.run({
                            label: 'Reject excess',
                            traceToken,
                            subjectId: selected.poId,
                            action: async () => {
                              await causalEngine.publishState({
                                id: `GR-REJECT-${Date.now()}`,
                                eventType: 'GoodsReceiptRejected@v1',
                                domainId: 'PROCUREMENT',
                                traceToken,
                                subjectId: selected.poId,
                                decisionOutput: {
                                  poId: selected.poId,
                                  lineId: selected.lineId,
                                  skuId: selected.skuId,
                                  rejectedQty: summary.overQty,
                                  unitCost: Number(unitCostRaw || 0),
                                  reason: reason.trim(),
                                },
                                confidence: 1.0,
                                occurredOn: new Date(),
                                status: 'COMMITTED',
                              });
                              return true;
                            },
                            successMessage: 'Excess receipt rejected.',
                          });
                        }}
                      >
                        {UI_TEXT.REJECT_EXCESS}
                      </Button>
                      <Button
                        className="h-9 px-4 rounded-xl text-[9px] font-black uppercase bg-slate-900 text-white"
                        disabled={!summary.overQty}
                        onClick={async () => {
                          if (!selected || !summary.overQty) return;
                          const eta = selected.expectedDeliveryDateIso || new Date().toISOString().slice(0, 10);
                          await uiAction.run({
                            label: 'Create supplement PO',
                            traceToken,
                            subjectId: selected.poId,
                            action: async () => {
                              await procurementService.createPO({
                                supplierId: selected.supplierId,
                                skuId: selected.skuId,
                                qty: summary.overQty,
                                unitPrice: Number(unitCostRaw || selected.unitPrice || 0),
                                amount: summary.overAmount,
                                eta,
                                traceTokenOverride: traceToken,
                                remarks: `Supplement for over receipt of ${selected.poId}`,
                              });
                              return true;
                            },
                            successMessage: 'Supplement PO created.',
                          });
                        }}
                      >
                        {UI_TEXT.SUPPLEMENT_PO}
                      </Button>
                      <Button
                        variant="outline"
                        className="h-9 px-4 rounded-xl text-[9px] font-black uppercase bg-white"
                        disabled={!summary.overQty}
                        onClick={async () => {
                          if (!selected || !summary.overQty) return;
                          const eta = selected.expectedDeliveryDateIso || new Date().toISOString().slice(0, 10);
                          await uiAction.run({
                            label: 'Append PO',
                            traceToken,
                            subjectId: selected.poId,
                            action: async () => {
                              await procurementService.createPO({
                                supplierId: selected.supplierId,
                                skuId: selected.skuId,
                                qty: summary.overQty,
                                unitPrice: Number(unitCostRaw || selected.unitPrice || 0),
                                amount: summary.overAmount,
                                eta,
                                traceTokenOverride: traceToken,
                                remarks: `Append to PO ${selected.poId} for over receipt`,
                              });
                              return true;
                            },
                            successMessage: 'Append PO created.',
                          });
                        }}
                      >
                        {UI_TEXT.APPEND_PO}
                      </Button>
                      <Button
                        variant="outline"
                        className="h-9 px-4 rounded-xl text-[9px] font-black uppercase bg-white"
                        disabled={!lastInboundEventId}
                        onClick={async () => {
                          if (!lastInboundEventId) return;
                          const reason = window.prompt('Rollback reason', 'Over receipt rollback') || '';
                          if (!reason.trim()) return;
                          await uiAction.run({
                            label: 'Reverse GR',
                            traceToken,
                            subjectId: selected?.poId || '',
                            action: async () => {
                              const mod = await import('../../application/RollbackService');
                              await mod.rollbackService.rollbackByTriggerEvent({
                                triggerEventId: lastInboundEventId,
                                reason: reason.trim(),
                                actor: 'USER',
                              });
                              return true;
                            },
                            successMessage: 'Rollback requested.',
                          });
                        }}
                      >
                        {UI_TEXT.REVERSE_GR}
                      </Button>
                    </div>
                    <div className="mt-4 grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">{UI_TEXT.LOCATION}</label>
                        <select
                          value={locationId}
                          onChange={(e) => setLocationId(e.target.value)}
                          className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-6 py-4 text-sm font-bold outline-none focus:border-indigo-500 focus:bg-white transition-all"
                        >
                          {locations.map((l) => (
                            <option key={l.value} value={l.value} disabled={l.frozen}>
                              {l.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">{UI_TEXT.LOT_ID}</label>
                        <input
                          type="text"
                          value={lotId}
                          onChange={(e) => setLotId(e.target.value)}
                          className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-6 py-4 text-sm font-bold outline-none focus:border-indigo-500 focus:bg-white transition-all"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">{UI_TEXT.EXPIRY}</label>
                        <input
                          type="text"
                          value={expiryIso}
                          onChange={(e) => setExpiryIso(e.target.value)}
                          className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-6 py-4 text-sm font-bold outline-none focus:border-indigo-500 focus:bg-white transition-all"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">{UI_TEXT.TRACE}</label>
                        <div className="mt-2 text-[10px] font-mono text-slate-700 break-all">{traceToken || '-'}</div>
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}
          </Card>

          <Card className="p-8 rounded-[3rem] bg-white border border-slate-100 shadow-sm">
            <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{UI_TEXT.CONFIRM}</div>
            <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">{UI_TEXT.QTY}</label>
                <input
                  type="number"
                  value={qtyRaw}
                  onChange={(e) => {
                    const nextQtyRaw = e.target.value;
                    setQtyRaw(nextQtyRaw);
                    const qty = Math.floor(Number(nextQtyRaw || 0));
                    if (amountTouched) {
                      const amount = Number(amountRaw || 0);
                      if (Number.isFinite(amount) && amount > 0 && qty > 0) {
                        setUnitCostRaw(toFixedInput(amount / qty, 4));
                      }
                    } else {
                      const unitCost = Number(unitCostRaw || 0);
                      if (Number.isFinite(unitCost) && unitCost >= 0 && qty > 0) {
                        setAmountRaw(toFixedInput(qty * unitCost, 2));
                      }
                    }
                  }}
                  className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-6 py-4 text-sm font-bold outline-none focus:border-indigo-500 focus:bg-white transition-all"
                />
              </div>
              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">{UI_TEXT.UNIT_COST}</label>
                <input
                  type="number"
                  value={unitCostRaw}
                  onChange={(e) => {
                    const nextUnitCostRaw = e.target.value;
                    setUnitCostRaw(nextUnitCostRaw);
                    setAmountTouched(false);
                    const qty = Math.floor(Number(qtyRaw || 0));
                    const unitCost = Number(nextUnitCostRaw || 0);
                    if (Number.isFinite(unitCost) && qty > 0) {
                      setAmountRaw(toFixedInput(qty * unitCost, 2));
                    }
                  }}
                  className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-6 py-4 text-sm font-bold outline-none focus:border-indigo-500 focus:bg-white transition-all"
                />
              </div>
              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">{UI_TEXT.AMOUNT}</label>
                <input
                  type="number"
                  value={amountRaw}
                  onChange={(e) => {
                    const nextAmountRaw = e.target.value;
                    setAmountRaw(nextAmountRaw);
                    setAmountTouched(true);
                    const qty = Math.floor(Number(qtyRaw || 0));
                    const amount = Number(nextAmountRaw || 0);
                    if (Number.isFinite(amount) && amount > 0 && qty > 0) {
                      setUnitCostRaw(toFixedInput(amount / qty, 4));
                    }
                  }}
                  className="w-full bg-slate-50 border-2 border-slate-100 rounded-2xl px-6 py-4 text-sm font-bold outline-none focus:border-indigo-500 focus:bg-white transition-all"
                />
              </div>
            </div>
            <div className="mt-6">
              <Button
                className="w-full h-14 rounded-2xl font-black uppercase text-xs tracking-[0.3em] shadow-xl"
                disabled={uiAction.status === 'RUNNING'}
                onClick={postGr}
              >
                {uiAction.status === 'RUNNING' ? 'Posting...' : UI_TEXT.CONFIRM}
              </Button>
            </div>
          </Card>
        </div>

        <div className="col-span-12 lg:col-span-6">
          <Card className="p-8 rounded-[3rem] bg-white border border-slate-100 shadow-sm">
            <div className="flex items-center justify-between gap-4">
              <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Recent trace logs</div>
              <Badge status={recentTraceLogs.length > 0 ? 'LIVE' : 'EMPTY'} size="sm" />
            </div>
            <div className="mt-4 space-y-2">
              {recentTraceLogs.length === 0 ? (
                <div className="text-sm font-bold text-slate-400">No logs yet.</div>
              ) : (
                recentTraceLogs.map((l) => (
                  <div key={String(l.id)} className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-[10px] font-black text-slate-700 uppercase truncate">{String(l.domainId)} | {String(l.eventType)}</div>
                        <div className="text-[10px] font-mono text-slate-400 break-all">{toIso(l.occurredOn).slice(0, 19)} | subject={String(l.subjectId)}</div>
                      </div>
                      <Badge status={String((l as any).status || '')} size="sm" />
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
};

export const inboundAiPlugin: PluginDefinition = {
  id: 'inbound_ai',
  name: 'Inbound (GR)',
  version: '4.0.0',
  icon: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
    </svg>
  ),
  component: InboundReceivingView,
};
