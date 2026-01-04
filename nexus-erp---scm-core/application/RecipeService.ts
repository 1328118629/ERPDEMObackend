import { inventoryRepo } from '../infrastructure/InventoryRepo';
import { iamService } from './IamService';

const LOCAL_STORAGE_KEY = 'nexus:mdm:recipes:v1';

export interface BomComponent {
  componentSkuId: string;
  qtyPerUnit: number;
}

export interface ProductRecipe {
  id: string;
  productSkuId: string;
  versionNo: number;
  baseQty: number;
  components: BomComponent[];
  effectiveFromIso: string;
  effectiveToIso: string | null;
  isActive: boolean;
  updatedAt: string;
  updatedBy: string;
}

class RecipeRepository {
  private versionsByProductSkuId = new Map<string, ProductRecipe[]>();

  constructor() {
    this.hydrateFromLocalStorage();
  }

  private hydrateFromLocalStorage(): void {
    if (typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as any;
      if (!parsed || typeof parsed !== 'object') return;

      // Storage shape: { [productSkuId]: ProductRecipe[] }
      const next = new Map<string, ProductRecipe[]>();
      for (const [k, v] of Object.entries(parsed)) {
        const sku = String(k || '').trim();
        if (!sku) continue;
        if (!Array.isArray(v)) continue;
        const versions: ProductRecipe[] = v
          .map((r: any) => ({
            id: String(r.id || '').trim(),
            productSkuId: sku,
            versionNo: Number(r.versionNo || 0),
            baseQty: Math.max(1, Number(r.baseQty || 1)),
            components: Array.isArray(r.components)
              ? r.components
                  .map((c: any) => ({ componentSkuId: String(c.componentSkuId || '').trim(), qtyPerUnit: Number(c.qtyPerUnit || 0) }))
                  .filter((c: any) => c.componentSkuId && Number.isFinite(c.qtyPerUnit) && c.qtyPerUnit > 0)
              : [],
            effectiveFromIso: String(r.effectiveFromIso || '').trim(),
            effectiveToIso: r.effectiveToIso ? String(r.effectiveToIso).trim() : null,
            isActive: Boolean(r.isActive),
            updatedAt: String(r.updatedAt || '').trim(),
            updatedBy: String(r.updatedBy || '').trim(),
          }))
          .filter(r => r.id && r.productSkuId && Number.isFinite(r.versionNo) && r.versionNo > 0 && r.components.length > 0 && r.effectiveFromIso);
        if (versions.length > 0) next.set(sku, versions);
      }
      this.versionsByProductSkuId = next;
    } catch {
      // ignore corruption
    }
  }

  private persistToLocalStorage(): void {
    if (typeof window === 'undefined') return;
    try {
      const obj: Record<string, ProductRecipe[]> = {};
      for (const [sku, versions] of this.versionsByProductSkuId.entries()) {
        obj[sku] = versions;
      }
      window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(obj));
    } catch {
      // ignore quota
    }
  }

  listActive(): ProductRecipe[] {
    const out: ProductRecipe[] = [];
    for (const [_, versions] of this.versionsByProductSkuId.entries()) {
      const active = versions.find(v => v.isActive) || versions.slice().sort((a, b) => b.versionNo - a.versionNo)[0];
      if (active) out.push(active);
    }
    return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  listVersions(productSkuId: string): ProductRecipe[] {
    const key = String(productSkuId || '').trim();
    const versions = this.versionsByProductSkuId.get(key) || [];
    return versions.slice().sort((a, b) => b.versionNo - a.versionNo);
  }

  getActive(productSkuId: string): ProductRecipe | null {
    const versions = this.listVersions(productSkuId);
    return versions.find(v => v.isActive) || versions[0] || null;
  }

  getEffective(productSkuId: string, asOf: Date): ProductRecipe | null {
    const versions = this.listVersions(productSkuId);
    if (versions.length === 0) return null;

    const asOfMs = asOf.getTime();
    const candidates = versions.filter(v => {
      const fromMs = new Date(v.effectiveFromIso).getTime();
      const toMs = v.effectiveToIso ? new Date(v.effectiveToIso).getTime() : Number.POSITIVE_INFINITY;
      if (!Number.isFinite(fromMs)) return false;
      if (!Number.isFinite(toMs)) return false;
      return fromMs <= asOfMs && asOfMs <= toMs;
    });
    if (candidates.length === 0) return null;

    const activeCandidate = candidates.find(v => v.isActive);
    if (activeCandidate) return activeCandidate;
    return candidates.slice().sort((a, b) => b.versionNo - a.versionNo)[0] || null;
  }

  saveVersion(recipe: ProductRecipe): void {
    const key = recipe.productSkuId;
    const versions = this.listVersions(key).filter(v => v.id !== recipe.id);
    versions.push(recipe);
    this.versionsByProductSkuId.set(key, versions);
    this.persistToLocalStorage();
  }

  setActiveVersion(productSkuId: string, versionId: string, actor: string): ProductRecipe {
    const key = String(productSkuId || '').trim();
    const id = String(versionId || '').trim();
    if (!key) throw new Error('productSkuId is required.');
    if (!id) throw new Error('versionId is required.');

    const versions = this.listVersions(key);
    if (versions.length === 0) throw new Error('No recipe versions exist for this product SKU.');
    const target = versions.find(v => v.id === id);
    if (!target) throw new Error('Recipe version not found.');

    const nowIso = new Date().toISOString();
    const next = versions.map(v => {
      const isActive = v.id === id;
      return {
        ...v,
        isActive,
        updatedAt: isActive ? nowIso : v.updatedAt,
        updatedBy: isActive ? actor : v.updatedBy,
      };
    });
    this.versionsByProductSkuId.set(key, next);
    this.persistToLocalStorage();
    return next.find(v => v.id === id)!;
  }
}

const repo = new RecipeRepository();

function normalizeQtyPerUnit(v: unknown): number {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n) || n <= 0) throw new Error('qtyPerUnit must be a positive number.');
  return n;
}

function normalizeBaseQty(v: unknown): number {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n) || n <= 0) throw new Error('baseQty must be a positive number.');
  return n;
}

function datesOverlap(aFrom: Date, aTo: Date | null, bFrom: Date, bTo: Date | null): boolean {
  const aFromMs = aFrom.getTime();
  const aToMs = aTo ? aTo.getTime() : Number.POSITIVE_INFINITY;
  const bFromMs = bFrom.getTime();
  const bToMs = bTo ? bTo.getTime() : Number.POSITIVE_INFINITY;
  return aFromMs <= bToMs && bFromMs <= aToMs;
}

/**
 * RecipeService (MDM):
 * Stores explicit BOM recipes for product SKUs.
 * ProductionService consumes this to avoid heuristic BOM selection.
 */
export class RecipeService {
  async listRecipes(): Promise<ProductRecipe[]> {
    return repo.listActive();
  }

  async listRecipeVersions(productSkuId: string): Promise<ProductRecipe[]> {
    return repo.listVersions(productSkuId);
  }

  async getActiveRecipe(productSkuId: string): Promise<ProductRecipe | null> {
    return repo.getActive(productSkuId);
  }

  async getEffectiveRecipe(productSkuId: string, asOfIso: string): Promise<ProductRecipe | null> {
    const key = String(productSkuId || '').trim();
    if (!key) throw new Error('productSkuId is required.');
    const asOf = new Date(String(asOfIso || '').trim());
    if (!Number.isFinite(asOf.getTime())) throw new Error('Invalid asOfIso.');
    return repo.getEffective(key, asOf);
  }

  // Backward-compatible shortcut (defaults to "effective now").
  async getRecipe(productSkuId: string): Promise<ProductRecipe | null> {
    return repo.getEffective(String(productSkuId || '').trim(), new Date());
  }

  async upsertRecipe(params: {
    productSkuId: string;
    baseQty?: number;
    components: BomComponent[];
    actor?: string;
    effectiveFromIso?: string;
    effectiveToIso?: string | null;
    activate?: boolean;
  }): Promise<ProductRecipe> {
    const productSkuId = String(params.productSkuId || '').trim();
    if (!productSkuId) throw new Error('productSkuId is required.');

    const actor = String(params.actor || 'ADMIN');
    const baseQty = normalizeBaseQty(params.baseQty ?? 1);
    const effectiveFromIso = String(params.effectiveFromIso || new Date().toISOString().slice(0, 10)).trim();
    const effectiveToIsoRaw = params.effectiveToIso === null ? null : String(params.effectiveToIso || '').trim();
    const effectiveToIso = effectiveToIsoRaw ? effectiveToIsoRaw : null;
    const activate = params.activate !== false;

    const from = new Date(effectiveFromIso);
    if (!Number.isFinite(from.getTime())) throw new Error('effectiveFromIso is invalid.');
    if (effectiveToIso) {
      const to = new Date(effectiveToIso);
      if (!Number.isFinite(to.getTime())) throw new Error('effectiveToIso is invalid.');
      if (to.getTime() < from.getTime()) throw new Error('effectiveToIso must be >= effectiveFromIso.');
    }

    await iamService.assertPermission({
      permission: 'MDM_EDIT',
      traceToken: `TRC-MDM-${Date.now()}`,
      subjectId: productSkuId,
      decisionOutput: { actor, componentCount: params.components?.length || 0, effectiveFromIso, effectiveToIso, activate },
    });

    const components = params.components
      .map(c => ({ componentSkuId: String(c.componentSkuId || '').trim(), qtyPerUnit: normalizeQtyPerUnit(c.qtyPerUnit) }))
      .filter(c => c.componentSkuId);

    if (components.length === 0) throw new Error('At least one component is required.');

    // Validate that SKUs exist in inventory (real MDM anchor)
    const inv = await inventoryRepo.findAll();
    const invIds = new Set(inv.map(i => i.id));
    const invById = new Map(inv.map(i => [i.id, i]));
    if (!invIds.has(productSkuId)) throw new Error(`Unknown product SKU in inventory: ${productSkuId}`);

    // Standard BOM rule: header must be a PRODUCT SKU (not raw material).
    const productCategory = String(invById.get(productSkuId)?.master?.category || '').toUpperCase();
    if (productCategory !== 'PRODUCT') throw new Error('Product SKU must be category PRODUCT for BOM header.');

    for (const c of components) {
      if (!invIds.has(c.componentSkuId)) throw new Error(`Unknown component SKU in inventory: ${c.componentSkuId}`);
    }

    const existing = await this.listRecipeVersions(productSkuId);

    // Standard ERP behavior: prevent overlapping effectivity windows across versions.
    // (Active flag controls which one is "default", but effectivity overlaps cause ambiguity.)
    for (const v of existing) {
      const vFrom = new Date(v.effectiveFromIso);
      const vTo = v.effectiveToIso ? new Date(v.effectiveToIso) : null;
      if (!Number.isFinite(vFrom.getTime())) continue;
      if (vTo && !Number.isFinite(vTo.getTime())) continue;
      if (datesOverlap(vFrom, vTo, from, effectiveToIso ? new Date(effectiveToIso) : null)) {
        throw new Error(`Effective dates overlap with existing version v${v.versionNo}. Adjust dates or close the previous version.`);
      }
    }

    const nextVersionNo = (existing[0]?.versionNo || 0) + 1;
    const recipeId = `RCV-${productSkuId}-${String(nextVersionNo).padStart(3, '0')}-${Date.now().toString(36).slice(-5)}`.toUpperCase();

    const recipe: ProductRecipe = {
      id: recipeId,
      productSkuId,
      versionNo: nextVersionNo,
      baseQty,
      components,
      effectiveFromIso: new Date(effectiveFromIso).toISOString().slice(0, 10),
      effectiveToIso: effectiveToIso ? new Date(effectiveToIso).toISOString().slice(0, 10) : null,
      isActive: activate,
      updatedAt: new Date().toISOString(),
      updatedBy: actor,
    };

    // Persist new version
    repo.saveVersion(recipe);

    // Enforce single-active invariant per product
    if (activate) {
      repo.setActiveVersion(productSkuId, recipe.id, actor);
    }
    return recipe;
  }

  async activateRecipeVersion(params: { productSkuId: string; versionId: string; actor?: string }): Promise<ProductRecipe> {
    const productSkuId = String(params.productSkuId || '').trim();
    const versionId = String(params.versionId || '').trim();
    if (!productSkuId) throw new Error('productSkuId is required.');
    if (!versionId) throw new Error('versionId is required.');
    const actor = String(params.actor || 'ADMIN');
    await iamService.assertPermission({
      permission: 'MDM_EDIT',
      traceToken: `TRC-MDM-${Date.now()}`,
      subjectId: productSkuId,
      decisionOutput: { actor, versionId },
    });
    return repo.setActiveVersion(productSkuId, versionId, actor);
  }
}

export const recipeService = new RecipeService();


