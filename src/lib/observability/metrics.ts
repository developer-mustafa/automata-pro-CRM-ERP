import { metric } from "@vercel/functions";

/**
 * Emits a bounded outcome counter and duration sample for a Vercel Function route handler.
 * Safe no-op in local development where the Vercel Custom Metrics sink is inactive.
 */
export async function withRouteMetrics<T>(
  metricName: string,
  fn: () => Promise<T>,
  tags?: Record<string, string>
): Promise<T> {
  const startedAt = performance.now();
  let outcome: "success" | "error" = "success";

  try {
    return await fn();
  } catch (error) {
    outcome = "error";
    throw error;
  } finally {
    const durationMs = Math.round(performance.now() - startedAt);
    const mergedTags = tags ? { ...tags, outcome } : { outcome };
    try {
      metric(metricName, 1, mergedTags);
      metric(`${metricName}.duration_ms`, durationMs, mergedTags);
    } catch {
      // Never let telemetry failures impact API request handling
    }
  }
}
