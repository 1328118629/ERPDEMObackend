export type ProjectionDocStatus = 'MISSING' | 'OPEN' | 'POSTED' | 'CLOSED';

export type ProjectionAnchorType = string;
export type ProjectionDocType = string;

export interface ProjectionAnchor<TAnchorType extends ProjectionAnchorType = ProjectionAnchorType> {
    type: TAnchorType;
    id: string;
}

export interface ProjectionDoc<
    TDocType extends ProjectionDocType = ProjectionDocType,
    TEvidence extends Record<string, unknown> = Record<string, unknown>,
> {
    docType: TDocType;
    docId: string;
    status: ProjectionDocStatus;
    amount: number;
    currency: string;
    traceToken: string;
    evidence: TEvidence;
}

export interface ProjectionResult<
    TDomainId extends string = string,
    TKeyType extends string = string,
    TDocType extends ProjectionDocType = ProjectionDocType,
    TAnchorType extends ProjectionAnchorType = ProjectionAnchorType,
    TMetrics extends Record<string, number> = Record<string, number>,
> {
    domainId: TDomainId;
    key: { type: TKeyType; id: string };
    traceToken: string;
    anchor: {
        primary: ProjectionAnchor<TAnchorType>;
        related: Record<string, string | undefined>;
    };
    docs: Array<ProjectionDoc<TDocType>>;
    metrics: TMetrics;
    issues: string[];
    isClosed: boolean;
}

























