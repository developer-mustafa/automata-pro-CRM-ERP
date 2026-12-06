import { SpanStatusCode, trace } from "@opentelemetry/api";
import { metric } from "@vercel/functions";

const tracer = trace.getTracer("automata-pro-crm");

/**
 * Emits a bounded outcome counter, duration sample, and OpenTelemetry span
 * for a Vercel Function route handler. Safe no-op in local development where
 * the Vercel Custom Metrics / OTEL collectors are inactive.
 */
export async function withRouteMetrics<T>(
  metricName: string,
  fn: () => Promise<T>,
  tags?: Record<string, string>
): Promise<T> {
  const startedAt = performance.now();
  let outcome: "success" | "error" = "success";

  return tracer.startActiveSpan(
    metricName,
    { attributes: tags },
    async (span) => {
      try {
        const result = await fn();
        span.setAttribute("crm.outcome", "success");
        return result;
      } catch (error) {
        outcome = "error";
        span.setAttribute("crm.outcome", "error");
        if (error instanceof Error) {
          span.recordException(error);
        }
        span.setStatus({
          code: SpanStatusCode.ERROR,
          message: error instanceof Error ? error.message : String(error),
        });
        throw error;
      } finally {
        const durationMs = Math.round(performance.now() - startedAt);
        span.setAttribute("crm.duration_ms", durationMs);
        span.end();

        const mergedTags = tags ? { ...tags, outcome } : { outcome };
        try {
          metric(metricName, 1, mergedTags);
          metric(`${metricName}.duration_ms`, durationMs, mergedTags);
        } catch {
          // Never let telemetry failures impact API request handling
        }
      }
    }
  );
}
