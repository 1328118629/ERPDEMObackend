# Nexus ERP Architecture Manifesto (v4.0)

> **Core Philosophy**: Strategy First, Finance Integrated.
> **Version**: 4.0.0 (Enterprise Grade)

## 1. The "Quad-Model" (4-Table Structure)

In Nexus ERP v4.0, every Domain Aggregate **MUST** be composed of exactly four distinct entities. This separates concern between Identity, Logic, History, and Configuration.

### 🟢 1. Master Table (The Identity)
*   **Role**: Aggregate Root Identity & Lifecycle.
*   **Responsibility**:
    *   Holds the global ID (e.g., `PO-2024-001`).
    *   Maintains the "Material Ledger" (e.g., Weighted Average Cost, Total Value).
    *   Stores the current, mutable status (e.g., `PENDING`, `APPROVED`).
*   **v4.0 Upgrade**: Must support **Version Control** and **Financial Totals**.
*   **Anti-Pattern**: Do not store detailed logs or complex rules here.

### 🔵 2. Business Table (The Brain)
*   **Role**: Strategy Engine & Composition.
*   **Responsibility**:
    *   Stores the *Logic* of the transaction, not just the items.
    *   Examples: `RoutingVer` (Topology), `StockLocks` (Layering), `OrderStrategy` (Split Rules).
    *   If it implies a mathematical calculation or a business rule, it goes here.
*   **v4.0 Upgrade**: Moving from simple "Line Items" to "Strategy Carriers".

### 🔴 3. State Table (The Journal)
*   **Role**: Event Sourcing & Audit Trail.
*   **Responsibility**:
    *   **Immutable**. Once written, never changed.
    *   Records the *Delta* (Change) and the *Context* (Who, When, Why).
    *   **Finance Integration**: Must capture the *Financial Snapshot* at the moment of the event (e.g., Cost at time of issue).
*   **v4.0 Upgrade**: Must answer "What was the cost of this item when we shipped it 3 months ago?"

### 🟡 4. Extension Table (The Context)
*   **Role**: Configuration & Policy Snapshots.
*   **Responsibility**:
    *   Stores JSON blobs, AI Parameters, and Policy configs.
    *   Captures the "Rules of Engagement" active at the time of creation.
    *   Examples: `AIConfig` (Speed vs Quality), `TaxConfig` (VAT Rates).
*   **v4.0 Upgrade**: Used for "Strategy Snapshots" to ensure historical reproducibility.

---

## 2. Service Layer Pattern

### Domain Services (`application/services/*.ts`)
*   **Scope**: Pure computation within a single domain.
*   **Role**: The "Math" implementation.
*   **Example**: `LogisticsService` calculates shipping weight; `FinanceService` calculates tax.
*   **Constraint**: Cannot call other Domain Services directly (avoids circular dependency).

### Application Coordinators (`application/*Coordinator.ts`)
*   **Scope**: Cross-domain orchestration.
*   **Role**: The "Conductor".
*   **Example**: `ProcurementCoordinator` calls `ProcurementService` -> `LogisticsService` -> `FinanceService`.
*   **Constraint**: Does not contain business logic, only flow control.

---

## 3. Finance Integration (The "Shadow" Ledger)

*   **Principle**: "Every operational action has a financial reaction."
*   **Mechanism**:
    *   Operations (Inventory, Sales) emit `DomainEvents`.
    *   Finance Module listens to events via `EventBus`.
    *   Finance Module generates `LedgerEntry` (Double-Entry Bookkeeping) automatically.
*   **Rule**: Operations never write to Finance tables directly.

---

## 4. Development Checklist for New Modules

1.  [ ] Define the **Master** (Who am I?)
2.  [ ] Define the **Business** (How do I behave/calculate?)
3.  [ ] Define the **State** (What is my history/audit?)
4.  [ ] Define the **Extension** (What is my config/strategy?)
5.  [ ] Implement `AggregateRoot` wrapping these four.
6.  [ ] Register in `Registry.ts`.
