/**
 * UI Interaction Contract v1
 *
 * Goals:
 * - Make module interactions predictable: no hidden navigation, no implicit tab switches after actions.
 * - Make debugging fast: every action emits a causal pulse with traceToken + subjectId.
 * - Reduce duplicated try/catch and inconsistent error handling across plugins.
 *
 * Rules:
 * - All user-triggered mutations must run through `useUiActionRunner().run(...)`.
 * - Navigation must be explicit (user clicks "Go to module"), never in onSuccess side-effects.
 * - Cross-module focus must use `setFocusContext(...)` (localStorage contract), not ad-hoc keys.
 *
 * Current adopters:
 * - Sales order drawer (finance posting + navigation handoff) - incremental migration.
 */
export {};


























