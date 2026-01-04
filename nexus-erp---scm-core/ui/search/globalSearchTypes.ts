import { FocusContext } from '../interaction/FocusContext';

export type GlobalSearchScopeId = 'sales' | 'production' | 'procurement' | 'inventory' | 'supplier' | 'design' | 'customer' | 'logistics' | 'planning' | 'finance' | 'quality';

export type GlobalSearchDocKind =
    | 'order'
    | 'mo'
    | 'po'
    | 'sku'
    | 'supplier'
    | 'design_style'
    | 'customer'
    | 'shipment'
    | 'plan'
    | 'ledger_entry'
    | 'governance_ticket'
    | 'quality_inspection';

export type GlobalSearchDoc = {
    scopeId: GlobalSearchScopeId;
    kind: GlobalSearchDocKind;
    id: string;
    title: string;
    subtitle: string;
    /** A flattened, searchable string. */
    searchText: string;
    action: {
        moduleId: string;
        focus: FocusContext;
    };
};

export type GlobalSearchLoadResult = {
    scopeId: GlobalSearchScopeId;
    docs: GlobalSearchDoc[];
    loadedAtIso: string;
};


