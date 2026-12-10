import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import type { RequestHandler } from "express";
import { pino } from "pino";

type LogFields = Record<string, unknown>;

// Fields every log line inherits while a request or event is being handled (requestId, traceId, eventId, ...).
const context = new AsyncLocalStorage<LogFields>();

// One JSON object per line on stdout; the cluster's log collector (Promtail) sends it to Loki, and the
// level becomes a label Grafana can filter on.
export const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  base: { service: "catalog" },
  timestamp: pino.stdTimeFunctions.isoTime,
  formatters: { level: (label) => ({ level: label }) },
  // A copy: pino merges each line's own fields into the object it gets here.
  mixin: () => ({ ...context.getStore() }),
});

export function withLogContext<T>(fields: LogFields, run: () => T): T {
  return context.run({ ...context.getStore(), ...fields }, run);
}

// The trace id the gateway puts in the W3C traceparent header, so one request can be followed across services.
export function traceIdOf(traceparent: string | undefined): string | undefined {
  return /^00-([0-9a-f]{32})-[0-9a-f]{16}-[0-9a-f]{2}$/.exec(traceparent ?? "")?.[1];
}

// Entry point: info when a request arrives, debug with the duration when it is answered (warn/error if it failed).
export const requestLogger: RequestHandler = (request, response, next) => {
  if (request.path === "/health") {
    next();
    return;
  }
  withLogContext({ requestId: randomUUID(), traceId: traceIdOf(request.get("traceparent")) }, () => {
    const startedAt = performance.now();
    const http = { method: request.method, url: request.originalUrl, userId: request.get("x-user-id") };
    logger.info(http, "Request received");
    response.on(
      "finish",
      AsyncLocalStorage.bind(() => {
        const level = response.statusCode >= 500 ? "error" : response.statusCode >= 400 ? "warn" : "debug";
        logger[level]({ ...http, statusCode: response.statusCode, durationMs: elapsedMs(startedAt) }, "Request completed");
      }),
    );
    next();
  });
};

export function elapsedMs(startedAt: number): number {
  return Math.round(performance.now() - startedAt);
}
