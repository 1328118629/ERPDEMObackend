/**
 * Agentic Kernel (Facts → Disturbance → Decision → Gate → Patch → Execute → Log)
 *
 * Why this exists:
 * - Prevent destructive cross-module mutations: modules must not "reach into" other domain repos and mutate state implicitly.
 * - Provide a stable training-data contract: do NOT train on full causal DAGs; train on bounded (Disturbance + Snapshot + Gate) → (Patch + Outcome).
 * - Provide human-grade explainability: GateOutput + Governance notes + StateLog pulses form an auditable chain.
 *
 * Hard boundaries:
 * - Facts: append-only pulses/entries (existing: CausalEngine.publishState, LedgerEntry posting, inventory receipts, etc.)
 * - Disturbance: normalized, bounded signals (this folder). Downstream automation consumes DisturbanceEvents only.
 * - Decision: algorithm freedom zone. Produces ReplanDecisionRaw; MUST NOT write repos.
 * - Gate: stability + governance boundary. Outputs GateOutput; MUST NOT write repos.
 * - Patch: diff generator. Produces SchedulePatch with atomic actions + preconditions + compensation.
 * - Execute: applies patch or opens arbitration path (uses GovernanceNoteService + causal pulses).
 * - Learning log: writes bounded records into localStorage (front-end safe, capped).
 *
 * Current slice implemented:
 * - Production scheduling (APS) in `application/ApsService.ts`
 *   - Normalizer: `production/ProductionDisturbanceNormalizer.ts`
 *   - Decision: `production/ApsCandidateDecisionFactory.ts`
 *   - Gate: `production/ProductionScheduleGatingEngine.ts`
 *   - Patch: `production/SchedulePatchGenerator.ts`
 *   - Execute: `production/ProductionScheduleExecutor.ts`
 *   - Learning: `learning/OutcomeLearningLog.ts`
 *
 * Next migrations (recommended):
 * - Procurement ETA/GR/Quality holds → DisturbanceEvents → Replan decisions (PO expediting, line holds)
 * - Finance posting intents → Gate → Patch (journal entries) → Execute (ledger append-only)
 */
export {};


























