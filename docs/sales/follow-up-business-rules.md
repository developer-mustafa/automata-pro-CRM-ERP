# Automata Pro CRM — Follow-up & Scheduling Business Rules

## 1. Activity Tracking & Contact Attempt Guardrail (`src/modules/followups/followup-service.ts`)

Every outreach logged via `logFollowupActivity` creates an **immutable** `followup_activities` record capturing:
- Institution, sales record, pipeline stage, actor (`performed_by_user_id`), creator (`created_by_user_id`), contact method, outcome, contact person (`contact_id` and/or `contact_person_name`), structured `stage_details`, `notes`, `discussion_result`, `activity_at`, and `next_follow_up_at`.

### Contact Methods (`contact_method`)
1. `IN_PERSON_VISIT` (Physical Visit)
2. `PHONE` (Phone Call)
3. `WHATSAPP` (WhatsApp)
4. `SMS` (SMS)
5. `EMAIL` (Email)
6. `ONLINE_MEETING` (Online Meeting)
7. `OTHER` (Other)

### Failed vs Successful Contact Rule
- Failed outcomes (`NO_ANSWER`, `PHONE_OFF`, `WRONG_NUMBER`, `EMAIL_BOUNCED`, `MEETING_CANCELLED`) force `is_contact_completed = false`.
- Both Zod service validation and PostgreSQL check constraint `followup_failed_contact_guardrail_chk` enforce `NOT (stage_completed = true AND is_contact_completed = false)`:
  - A failed contact attempt stays permanently visible in activity history.
  - A failed attempt **never** transitions the stage forward or marks a `PENDING` `action_plans` task `COMPLETED`.
  - If a retry `next_follow_up_at` is provided on a failed attempt, the active task remains `PENDING` and reschedules while preserving the original due date in `action_plan_reschedules`.

---

## 2. Follow-up Scheduling, Uniqueness & Rescheduling (`action_plans`, `action_plan_reschedules`)

- **Active Follow-up Uniqueness**: Partial unique index `action_plans_one_active_per_deal_uidx` guarantees at most **one** active `PENDING` follow-up task per `sales_record_id` at a time. Callers must Reschedule, Complete, or Cancel an existing `PENDING` task rather than creating duplicates.
- **Preserved Reschedule History**: Calling `rescheduleActionPlan()` inserts a row into `action_plan_reschedules` (`previous_due_date`, `new_due_date`, `reason`, `rescheduled_by_user_id`) before updating `action_plans.due_date` and clearing notification dedupe timestamps (`due_today_notified_at`, `overdue_notified_at`, `upcoming_notified_at`).
- **Cancellation with Reason**: `cancelActionPlan()` sets `task_status = 'CANCELLED'`, `cancelled_at`, and mandatory `cancel_reason` (`>= 5` chars) while preserving audit history.
- **Timezone (`Asia/Dhaka` / UTC+06:00)**: All Today (`todayStart <= dueDate < todayEnd`), Overdue (`dueDate < todayStart`), and Upcoming (`dueDate >= todayEnd`) calculations use `getDhakaTodayStart()` and `getDhakaTodayEnd()`.

---

## 3. Notifications (`src/modules/notifications/notification-service.ts`, Inngest)

Deduplicated bilingual (`title_en`/`title_bn`, `body_en`/`body_bn`) in-app alerts are emitted for:
- `FOLLOWUP_DUE_TODAY`, `OVERDUE_FOLLOWUP`, `UPCOMING_VISIT` (via scheduled Inngest cron `followup-due-and-overdue-scan` or manual scan `POST /api/notifications`)
- `INSTITUTION_REASSIGNED`, `STAGE_ADVANCED`, `VOUCHER_SUBMITTED`, `VOUCHER_APPROVAL`, `PAYMENT_RECORDED`, `SALE_WON`, `SALE_LOST`.
