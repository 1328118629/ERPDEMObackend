export type WipComplexity = 'EASY' | 'NORMAL' | 'COMPLEX';

export type WipAllocationPolicy = {
  version: string;
  pieceRateCny: Record<WipComplexity, number>;
  overheadBaseRateOnLabor: Record<WipComplexity, number>;
  assetFactor: { CUT: number; SEW: number; OTHER: number };
  updatedAt: Date;
};

const DEFAULT_POLICY: WipAllocationPolicy = {
  version: 'WIP-POLICY-1.0.0',
  pieceRateCny: { EASY: 2.0, NORMAL: 2.45, COMPLEX: 3.2 },
  overheadBaseRateOnLabor: { EASY: 0.2, NORMAL: 0.35, COMPLEX: 0.5 },
  assetFactor: { CUT: 1.25, SEW: 1.0, OTHER: 1.1 },
  updatedAt: new Date(),
};

class WipAllocationPolicyService {
  private policy: WipAllocationPolicy = { ...DEFAULT_POLICY };

  async getPolicy(): Promise<WipAllocationPolicy> {
    return this.policy;
  }

  async updatePolicy(next: {
    pieceRateCny: Record<WipComplexity, number>;
    overheadBaseRateOnLabor: Record<WipComplexity, number>;
    assetFactor: { CUT: number; SEW: number; OTHER: number };
    versionLabel?: string;
  }): Promise<WipAllocationPolicy> {
    const updatedAt = new Date();
    const version = next.versionLabel?.trim() || `WIP-POLICY-${updatedAt.toISOString()}`;

    this.policy = {
      version,
      pieceRateCny: next.pieceRateCny,
      overheadBaseRateOnLabor: next.overheadBaseRateOnLabor,
      assetFactor: next.assetFactor,
      updatedAt,
    };
    return this.policy;
  }
}

export const wipAllocationPolicyService = new WipAllocationPolicyService();





























