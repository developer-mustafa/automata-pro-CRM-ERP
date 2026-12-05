# Automata Pro CRM — Sales Pipeline Architecture & Stage Transitions

## 1. Four Ordered Primary Stages (`sales_stage`)

Every active institution opportunity progresses sequentially through four ordered pipeline stages managed in `src/modules/sales/`:

1. **`PROPOSAL_VISIT` (Stage 1: Proposal Visit)**
   - Initial outreach/visit, product demonstration, institution requirements (`stageDetails.institutionRequirements`), visit result (`stageDetails.visitResult`), contact person, discussion summary, and next follow-up schedule.
2. **`FIRST_FOLLOW_UP` (Stage 2: First Follow-up — Decision)**
   - Decision progress check (`stageDetails.decisionProgress`), objections (`stageDetails.objections`), questions or concerns (`stageDetails.questionsOrConcerns`), and follow-up schedule.
3. **`SECOND_FOLLOW_UP` (Stage 3: Second Follow-up — Finalization)**
   - Final discussion, package confirmation (`stageDetails.packageName`), commercial term negotiation (`stageDetails.negotiatedTerms`, `stageDetails.agreedAmountBdt` gated by `sales.negotiate_terms`), and purchase intention confirmation.
4. **`THIRD_FOLLOW_UP` (Stage 4: Third Follow-up — Voucher Submission & Sale)**
   - Billing voucher creation and approval, transactional partial/full payments ledger, automatic or authorized manual sale completion (`WON`), and final outcome recording.

---

## 2. Stage Transition & Concurrency Rules (`src/modules/sales/schemas.ts`, `sales-service.ts`)

- **No Silent Stage Skipping**: `validateStageTransitionRule()` permits only single-step forward moves (`1 -> 2`, `2 -> 3`, `3 -> 4`) or single-step backward moves (`2 -> 1`, `3 -> 2`, `4 -> 3`).
- **Completed Contact Gate**: Forward transitions require at least **one** immutable `followup_activities` record in the current stage with `is_contact_completed = true`.
- **Backward Rollback Safeguards**: Moving back requires a non-empty audit reason (`>= 5` chars). Deals at Stage 4 cannot move backward once a voucher has `approval_status = 'APPROVED'`.
- **Concurrency Safety**: `sales_records.version` is verified inside a PostgreSQL transaction using `SELECT ... FOR UPDATE` plus optimistic version matching (`WHERE id = $1 AND version = $expectedVersion`). Stale Kanban drag or form updates return HTTP `409 Conflict`.
- **Stage History**: Every creation, stage transition, status change, and sale completion appends an immutable row to `sales_stage_history` and `audit_logs`.

---

## 3. Role-Based Visibility & Permissions

- `sales_executive`: restricted by `buildSalesScopeFilter()` to deals assigned directly to them or belonging to their assigned team (`teams`/`team_members`), and cannot negotiate terms unless granted `sales.negotiate_terms` or finalize deals manually (`sales.complete_manual`).
- `sales_manager`, `admin`, `super_admin`: global visibility across teams, authorized to reassign deals (`institutions.assign`), reopen `LOST` deals with reason, negotiate terms, and perform audited manual sale completion (`sales.complete_manual`).
- `finance` & `viewer`: global read visibility into pipeline status while voucher approval/payment permissions (`payments.approve`, `payments.record`) enforce separation of duties.
