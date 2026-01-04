import React, { useEffect, useMemo, useState } from 'react';
import { PluginDefinition } from '../../types';
import { Button, Card, UniversalFormModal } from '../../ui/components/SharedUI';
import { mdmService } from '../../application/MdmService';
import { ChartOfAccount, TaxCode, UnitOfMeasure } from '../../domains/mdm/domain';

const UI_TEXT = {
  TITLE: 'Master Data (MDM)',
  SUBTITLE: 'Govern core identifiers before expanding workflows.',
  TAB_COA: 'Chart of Accounts',
  TAB_TAX: 'Tax Codes',
  TAB_UOM: 'Units of Measure',
  CREATE: 'Create',
  EDIT: 'Edit',
  ARCHIVE: 'Archive',
  CLOSE: 'Close',
} as const;

type TabId = 'COA' | 'TAX' | 'UOM';

/**
 * Master data center.
 * Why: A stable MDM layer reduces hardcoding and makes backend migration straightforward.
 */
const MasterDataView: React.FC = () => {
  const [tab, setTab] = useState<TabId>('COA');
  const [accounts, setAccounts] = useState<ChartOfAccount[]>([]);
  const [taxCodes, setTaxCodes] = useState<TaxCode[]>([]);
  const [uoms, setUoms] = useState<UnitOfMeasure[]>([]);
  const [busy, setBusy] = useState(false);

  const [editingAccount, setEditingAccount] = useState<ChartOfAccount | null>(null);
  const [editingTax, setEditingTax] = useState<TaxCode | null>(null);
  const [editingUom, setEditingUom] = useState<UnitOfMeasure | null>(null);

  const refresh = async () => {
    setBusy(true);
    try {
      const [a, t, u] = await Promise.all([
        mdmService.listAccounts(),
        mdmService.listTaxCodes(),
        mdmService.listUoms(),
      ]);
      setAccounts(a);
      setTaxCodes(t);
      setUoms(u);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    refresh();
  }, []);

  const tabs = useMemo(
    () => [
      { id: 'COA' as const, label: UI_TEXT.TAB_COA },
      { id: 'TAX' as const, label: UI_TEXT.TAB_TAX },
      { id: 'UOM' as const, label: UI_TEXT.TAB_UOM },
    ],
    [],
  );

  return (
    <div className="p-8 space-y-8">
      <header className="flex items-end justify-between gap-6">
        <div>
          <div className="text-[10px] font-black text-slate-400 uppercase tracking-[0.35em]">{UI_TEXT.TITLE}</div>
          <div className="mt-2 text-3xl font-black text-slate-900 tracking-tighter">{UI_TEXT.SUBTITLE}</div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" className="h-10 px-4 rounded-xl text-[10px] font-black uppercase bg-white" onClick={refresh}>
            Refresh
          </Button>
          <Button
            className="h-10 px-4 rounded-xl text-[10px] font-black uppercase"
            onClick={() => {
              if (tab === 'COA')
                setEditingAccount(new ChartOfAccount(`COA-${Date.now()}`, '', '', 'ASSET', 'DEBIT', true, new Date()));
              if (tab === 'TAX') setEditingTax(new TaxCode(`TAX-${Date.now()}`, '', '', 0, true, new Date()));
              if (tab === 'UOM') setEditingUom(new UnitOfMeasure(`UOM-${Date.now()}`, '', '', true, new Date()));
            }}
          >
            {UI_TEXT.CREATE}
          </Button>
        </div>
      </header>

      <div className="flex gap-2 bg-slate-100 p-1 rounded-2xl w-fit">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest ${
              tab === t.id ? 'bg-white text-slate-900 shadow' : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'COA' && (
        <Card className="p-0 overflow-hidden border-none shadow-3xl rounded-[3rem] bg-white">
          <div className="grid grid-cols-12 bg-slate-950 text-white/50 px-10 py-6 text-[9px] font-black uppercase tracking-widest italic">
            <div className="col-span-2">Code</div>
            <div className="col-span-4">Name</div>
            <div className="col-span-2">Type</div>
            <div className="col-span-2">Normal</div>
            <div className="col-span-2 text-right">Actions</div>
          </div>
          <div className="divide-y divide-slate-100">
            {accounts.map((a) => (
              <div key={a.id} className="grid grid-cols-12 px-10 py-5 items-center hover:bg-slate-50 transition-all">
                <div className="col-span-2 text-[11px] font-black text-slate-900">{a.code}</div>
                <div className="col-span-4 text-[11px] font-bold text-slate-700">{a.name}</div>
                <div className="col-span-2 text-[10px] font-mono text-slate-500">{a.type}</div>
                <div className="col-span-2 text-[10px] font-mono text-slate-500">{a.normalBalance}</div>
                <div className="col-span-2 flex justify-end gap-2">
                  <Button
                    variant="outline"
                    className="h-8 px-3 rounded-xl text-[9px] font-black uppercase bg-white"
                    onClick={() => setEditingAccount(a)}
                  >
                    {UI_TEXT.EDIT}
                  </Button>
                  <Button
                    variant="outline"
                    className="h-8 px-3 rounded-xl text-[9px] font-black uppercase bg-white"
                    onClick={async () => {
                      await mdmService.archiveAccount(a.id);
                      await refresh();
                    }}
                  >
                    {UI_TEXT.ARCHIVE}
                  </Button>
                </div>
              </div>
            ))}
            {!busy && accounts.length === 0 && <div className="px-10 py-10 text-sm font-bold text-slate-400">No accounts.</div>}
          </div>
        </Card>
      )}

      {tab === 'TAX' && (
        <Card className="p-0 overflow-hidden border-none shadow-3xl rounded-[3rem] bg-white">
          <div className="grid grid-cols-12 bg-slate-950 text-white/50 px-10 py-6 text-[9px] font-black uppercase tracking-widest italic">
            <div className="col-span-3">Code</div>
            <div className="col-span-5">Name</div>
            <div className="col-span-2">Rate</div>
            <div className="col-span-2 text-right">Actions</div>
          </div>
          <div className="divide-y divide-slate-100">
            {taxCodes.map((t) => (
              <div key={t.id} className="grid grid-cols-12 px-10 py-5 items-center hover:bg-slate-50 transition-all">
                <div className="col-span-3 text-[11px] font-black text-slate-900">{t.code}</div>
                <div className="col-span-5 text-[11px] font-bold text-slate-700">{t.name}</div>
                <div className="col-span-2 text-[10px] font-mono text-slate-500">{Math.round(t.rate * 10000) / 100}%</div>
                <div className="col-span-2 flex justify-end gap-2">
                  <Button variant="outline" className="h-8 px-3 rounded-xl text-[9px] font-black uppercase bg-white" onClick={() => setEditingTax(t)}>
                    {UI_TEXT.EDIT}
                  </Button>
                  <Button
                    variant="outline"
                    className="h-8 px-3 rounded-xl text-[9px] font-black uppercase bg-white"
                    onClick={async () => {
                      await mdmService.archiveTaxCode(t.id);
                      await refresh();
                    }}
                  >
                    {UI_TEXT.ARCHIVE}
                  </Button>
                </div>
              </div>
            ))}
            {!busy && taxCodes.length === 0 && <div className="px-10 py-10 text-sm font-bold text-slate-400">No tax codes.</div>}
          </div>
        </Card>
      )}

      {tab === 'UOM' && (
        <Card className="p-0 overflow-hidden border-none shadow-3xl rounded-[3rem] bg-white">
          <div className="grid grid-cols-12 bg-slate-950 text-white/50 px-10 py-6 text-[9px] font-black uppercase tracking-widest italic">
            <div className="col-span-4">Code</div>
            <div className="col-span-6">Name</div>
            <div className="col-span-2 text-right">Actions</div>
          </div>
          <div className="divide-y divide-slate-100">
            {uoms.map((u) => (
              <div key={u.id} className="grid grid-cols-12 px-10 py-5 items-center hover:bg-slate-50 transition-all">
                <div className="col-span-4 text-[11px] font-black text-slate-900">{u.code}</div>
                <div className="col-span-6 text-[11px] font-bold text-slate-700">{u.name}</div>
                <div className="col-span-2 flex justify-end gap-2">
                  <Button variant="outline" className="h-8 px-3 rounded-xl text-[9px] font-black uppercase bg-white" onClick={() => setEditingUom(u)}>
                    {UI_TEXT.EDIT}
                  </Button>
                  <Button
                    variant="outline"
                    className="h-8 px-3 rounded-xl text-[9px] font-black uppercase bg-white"
                    onClick={async () => {
                      await mdmService.archiveUom(u.id);
                      await refresh();
                    }}
                  >
                    {UI_TEXT.ARCHIVE}
                  </Button>
                </div>
              </div>
            ))}
            {!busy && uoms.length === 0 && <div className="px-10 py-10 text-sm font-bold text-slate-400">No UoMs.</div>}
          </div>
        </Card>
      )}

      {editingAccount && (
        <UniversalFormModal
          title="Edit COA"
          subtitle={`id=${editingAccount.id}`}
          fields={[
            { name: 'id', label: 'ID', type: 'text', required: true, defaultValue: editingAccount.id },
            { name: 'code', label: 'Code', type: 'text', required: true, defaultValue: editingAccount.code },
            { name: 'name', label: 'Name', type: 'text', required: true, defaultValue: editingAccount.name },
            {
              name: 'type',
              label: 'Type',
              type: 'select',
              required: true,
              defaultValue: editingAccount.type,
              options: ['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE', 'COST'].map((x) => ({ label: x, value: x })),
            },
            {
              name: 'normalBalance',
              label: 'Normal balance',
              type: 'select',
              required: true,
              defaultValue: editingAccount.normalBalance,
              options: ['DEBIT', 'CREDIT'].map((x) => ({ label: x, value: x })),
            },
            { name: 'isActive', label: 'Active', type: 'select', required: true, defaultValue: String(editingAccount.isActive), options: [{ label: 'true', value: 'true' }, { label: 'false', value: 'false' }] },
          ]}
          onClose={() => setEditingAccount(null)}
          onSubmit={async (val) => {
            await mdmService.upsertAccount({
              id: String(val.id),
              code: String(val.code),
              name: String(val.name),
              type: val.type,
              normalBalance: val.normalBalance,
              isActive: String(val.isActive) === 'true',
            });
            setEditingAccount(null);
            await refresh();
          }}
          submitLabel="Save"
        />
      )}

      {editingTax && (
        <UniversalFormModal
          title="Edit Tax Code"
          subtitle={`id=${editingTax.id}`}
          fields={[
            { name: 'id', label: 'ID', type: 'text', required: true, defaultValue: editingTax.id },
            { name: 'code', label: 'Code', type: 'text', required: true, defaultValue: editingTax.code },
            { name: 'name', label: 'Name', type: 'text', required: true, defaultValue: editingTax.name },
            { name: 'rate', label: 'Rate (0..1)', type: 'number', required: true, defaultValue: editingTax.rate },
            { name: 'isActive', label: 'Active', type: 'select', required: true, defaultValue: String(editingTax.isActive), options: [{ label: 'true', value: 'true' }, { label: 'false', value: 'false' }] },
          ]}
          onClose={() => setEditingTax(null)}
          onSubmit={async (val) => {
            await mdmService.upsertTaxCode({
              id: String(val.id),
              code: String(val.code),
              name: String(val.name),
              rate: Number(val.rate),
              isActive: String(val.isActive) === 'true',
            });
            setEditingTax(null);
            await refresh();
          }}
          submitLabel="Save"
        />
      )}

      {editingUom && (
        <UniversalFormModal
          title="Edit UoM"
          subtitle={`id=${editingUom.id}`}
          fields={[
            { name: 'id', label: 'ID', type: 'text', required: true, defaultValue: editingUom.id },
            { name: 'code', label: 'Code', type: 'text', required: true, defaultValue: editingUom.code },
            { name: 'name', label: 'Name', type: 'text', required: true, defaultValue: editingUom.name },
            { name: 'isActive', label: 'Active', type: 'select', required: true, defaultValue: String(editingUom.isActive), options: [{ label: 'true', value: 'true' }, { label: 'false', value: 'false' }] },
          ]}
          onClose={() => setEditingUom(null)}
          onSubmit={async (val) => {
            await mdmService.upsertUom({
              id: String(val.id),
              code: String(val.code),
              name: String(val.name),
              isActive: String(val.isActive) === 'true',
            });
            setEditingUom(null);
            await refresh();
          }}
          submitLabel="Save"
        />
      )}
    </div>
  );
};

export const masterDataPlugin: PluginDefinition = {
  id: 'mdm',
  name: 'Master Data (MDM)',
  version: '1.0.0',
  icon: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M4 6h16M4 12h16M4 18h16"
      />
    </svg>
  ),
  component: MasterDataView,
};


























