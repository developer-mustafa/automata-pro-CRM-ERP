import { inngest } from "./client";
import { scanAndEmitFollowupNotifications } from "@/modules/notifications/notification-service";

export const checkDueFollowupsJob = inngest.createFunction(
  {
    id: "check-due-and-overdue-followups",
    triggers: [{ cron: "0 * * * *" }, { event: "crm/followup.check-due" }],
  },
  async ({ step }) => {
    const result = await step.run("scan-due-followups", async () =>
      scanAndEmitFollowupNotifications(new Date())
    );
    return result;
  }
);

export const inngestFunctions = [checkDueFollowupsJob];
