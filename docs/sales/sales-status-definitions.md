# Automata Pro CRM — Independent Status & Priority Definitions

To prevent ambiguity and data corruption, **Institution Priority**, **Pipeline Stage**, **Sales Status**, and **Follow-up Task Status** are stored and managed as strictly independent dimensions.

---

## 1. Institution Priority (`institutions.priority` — 3 Levels + Unset)

| Code | Hex Color | Display (EN / BN) | Meaning |
| :--- | :--- | :--- | :--- |
| `VERY_IMPORTANT` | `#800020` | Very Important (Maroon) / অত্যন্ত গুরুত্বপূর্ণ | Highest outreach focus |
| `MEDIUM` | `#F28C28` | Medium (Orange) / মাঝারি | Standard active priority |
| `LOW` | `#FACC15` | Low (Yellow) / সাধারণ | Lower priority / long-term |
| `NULL` | — | Unset / নির্ধারিত নয় | Untriaged directory record |

---

## 2. Sales Status (`sales_records.sale_status` — 10 Deal States)

| Code | Display (EN / BN) | Rules & Transitions |
| :--- | :--- | :--- |
| `NEW_LEAD` | New Lead / নতুন লিড | Initial deal created on an institution |
| `IN_PROGRESS` | In Progress / চলমান | Active outreach or visit underway |
| `AWAITING_DECISION` | Awaiting Decision / সিদ্ধান্তের অপেক্ষায় | Proposal delivered; waiting on committee/principal |
| `INTERESTED` | Interested / আগ্রহী | Positive buying signal recorded |
| `NEGOTIATION` | Negotiation / আলোচনাধীন | Pricing, package, or commercial terms under review |
| `VOUCHER_SUBMITTED` | Voucher Submitted / ভাউচার জমা হয়েছে | Billing voucher submitted/approved for Stage 4 |
| `PARTIALLY_PAID` | Partially Paid / আংশিক পরিশোধিত | Verified partial payment recorded (`0 < paid < net`); **never** marked Won automatically under full-pay policy |
| `WON` | Won / বিক্রয় সম্পন্ন | Set only via `AUTO` (`sale_completion_rules` satisfied) or `MANUAL` (`sales.complete_manual` + audit reason) |
| `LOST` | Lost / সুযোগ হারানো | Requires mandatory `lost_reason`; cancels open `PENDING` follow-ups; reopenable only by Manager/Admin/Super Admin |
| `ON_HOLD` | On Hold / স্থগিত | Temporarily paused (`previous_sale_status` + `hold_reason` saved for resume) |

---

## 3. Follow-up Task Status (`action_plans.task_status` + Derived `OVERDUE`)

| State | Source | Hex Color | Meaning |
| :--- | :--- | :--- | :--- |
| `PENDING` | Stored column | `#D1D5DB` | Scheduled follow-up due today or upcoming (`due_date >= Dhaka today 00:00`) |
| `OVERDUE` | Derived in query (`PENDING` & `due_date < Dhaka today 00:00`) | `#DC2626` | Missed follow-up schedule; surfaces in overdue queues & notifications |
| `COMPLETED` | Stored column (`completed_at IS NOT NULL`) | `#16A34A` | Set only when a **successful** contact attempt (`is_contact_completed = true`) closes the task |
| `CANCELLED` | Stored column (`cancelled_at IS NOT NULL`) | `#6B7280` | Closed without completion, preserving mandatory `cancel_reason` |
