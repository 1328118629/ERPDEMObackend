
import React from 'react';

/** 🌳 DDD Base: Aggregate Root etc. */
export interface Entity<T> { equals(other: T): boolean; }
export interface DomainEvent { eventName: string; occurredOn: Date; aggregateId: string; payload: any; }
export abstract class AggregateRoot<T> implements Entity<T> {
    private _domainEvents: DomainEvent[] = [];
    get domainEvents(): DomainEvent[] { return this._domainEvents; }
    public addDomainEvent(event: DomainEvent): void { this._domainEvents.push(event); }
    public clearDomainEvents(): void { this._domainEvents = []; }
    abstract equals(other: T): boolean;
}

/** ⏱️ State Log (The Source of Truth) */
export interface StateLog {
    id: string;
    eventType: string;
    domainId: string; 
    traceToken: string; 
    subjectId: string;
    causalParent?: string;
    // Added for cross-domain causal auditing and logic gating
    triggerEventId?: string; 
    gateTraceId?: string;    
    /**
     * Optional idempotency key for write-side safety (prevents event duplication loops).
     * Recommended format: <domain>:<entity>:<action>:<stableKey>
     */
    idempotencyKey?: string;
    decisionOutput: any;
    confidence: number;
    occurredOn: Date;
    status: 'SUGGESTED' | 'PENDING' | 'COMMITTED' | 'REJECTED' | 'EXCEPTION';
    policyVersion?: string; 
}

/** 🧩 Kernel / UI Interfaces */
export interface PluginDefinition { 
    id: string; 
    name: string; 
    version: string; 
    icon: React.ReactNode; 
    component: React.ComponentType<any>; 
    init?: () => Promise<void>; 
    unload?: () => void;
}
export interface ICapability<TInput, TOutput> { readonly id: string; execute(input: TInput): Promise<TOutput>; }

// --- 🏷️ ViewSchema: 通用详情/编辑契约 ---

export interface ViewField {
    key: string;
    label: string;
    type: 'text' | 'number' | 'select' | 'textarea' | 'date' | 'currency';
    value: any;
    readOnly?: boolean;
    required?: boolean;
    helpText?: string;
    options?: { label: string; value: string; }[];
}

export interface ViewSection {
    id: string;
    title: string;
    fields: ViewField[];
}

export interface IntentDescriptor {
    type: string;
    label: string;
    variant: 'primary' | 'secondary' | 'danger';
    confirmText?: string;
}

export interface ViewSchema {
    subjectId: string;
    subjectType: string;
    title: string;
    sections: ViewSection[];
    allowedIntents: IntentDescriptor[];
}

export type UserRole = 'ADMIN' | 'MANAGER_PLANT' | 'OPERATOR' | string;
export interface PublishResult { status: 'ACCEPTED' | 'REJECTED'; reason?: string; }
export interface TraceToken { globalId: string; originDomain: string; birthDate: Date; }

// --- ⛩️ Missing Types for GCG & Strategy ---

/** 📸 Context Snapshot for logic gating */
export interface ContextSnapshot {
    id: string;
    domainId: string;
    policyVersion: string;
    surpriseBaseline: number;
    rulesSnapshot: any;
    timestamp: Date;
}

/** ⛩️ Gate Trace for logic flow auditing */
export interface GateTrace {
    id: string;
    decisionId: string;
    domainId: string;
    masterId: string;
    triggerEventId: string;
    contextSnapshotId: string;
    candidates: any[];
    gateScores: Record<string, number>;
    selectedIds: string[];
    rejectedIds: string[];
    rejectionReasons: Record<string, string>;
    occurredOn: Date;
}

/** ⚖️ Governance Actions for Evolution Blueprint */
export interface GovernanceAction {
    id: string;
    label: string;
    variant: 'primary' | 'secondary' | 'danger' | 'ghost' | 'outline';
    intent: string;
    requiresConfirmation?: boolean;
}

/** 📜 Charter Section for Domain definitions */
export interface CharterSection {
    id: string;
    title: string;
    type: 'TEXT' | 'LIST' | 'KEY_VALUE';
    content: any;
}

/** 🏛️ Domain Charter Schema */
export interface DomainCharterSchema {
    domainId: string;
    version: string;
    lastUpdated: Date;
    sections: CharterSection[];
    actions: GovernanceAction[];
}

/** 🗺️ Domain Alignment state for Evolution Blueprint */
export interface DomainAlignment {
    domainId: string;
    label: string;
    section: string;
    status: 'SYNC' | 'WIP' | 'GAP';
    healthScore: number;
    charterVersion: string;
    registryVersion: string;
    mapping: { M: string[], B: string[], S: string[], E: string[] };
    missing: { masters?: string[], signals: string[] };
}

/** 🧪 Alignment Requirements for Domain Registry */
export interface AlignmentRequirement {
    requiredMasters: string[];
    requiredBusiness: string[];
    requiredStateEvents: string[];
    requiredCapabilities: string[];
    requiredViews: string[];
}

/** 📝 Protocol Contract for Signal Auditing */
export interface ProtocolContract {
    eventType: string;
    producer: string;
    requiredConsumers: string[];
    minimalPayloadKeys: string[];
    completionPolicy: 'ALL' | 'ANY';
}

export type GapCategory = 'NONE' | 'PUBLISH_GAP' | 'TRIGGER_GAP' | 'REJECTED_GAP';

/** 🕵️ Signal Probe Result */
export interface ProbeResult {
    eventType: string;
    isMissing: boolean;
    gapCategory: GapCategory;
    rejectionReason?: string;
    lastPulse?: Date;
    livenessScore: number;
    publishAnchor: string;
}

/** ⚖️ Organizational Domain Charter */
export interface DomainCharter {
    domainId: string;
    purpose: string;
    coreFact: string;
    triggerMoment: string;
    publishedContracts: string[];
    consumedContracts: string[];
    failureMode: string;
}
