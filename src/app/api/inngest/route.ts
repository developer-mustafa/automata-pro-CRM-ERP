import { serve } from "inngest/next";
import { followupNotificationScanJob, inngest } from "@/lib/inngest/client";

export const { GET, POST, PUT } = serve({
  client: inngest,
  functions: [followupNotificationScanJob],
});
