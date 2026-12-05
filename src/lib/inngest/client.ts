import { Inngest } from "inngest";
import { scanAndEmitFollowupNotifications } from "@/modules/notifications/notification-service";

export const inngest = new Inngest({ id: "automata-pro-crm" });

export const followupNotificationScanJob = inngest.createFunction(
  {
    id: "followup-due-and-overdue-scan",
    triggers: [{ cron: "TZ=Asia/Dhaka 0 */2 * * *" }],
  },
  async () => {
    const summary = await scanAndEmitFollowupNotifications(new Date());
    return summary;
  }
);
