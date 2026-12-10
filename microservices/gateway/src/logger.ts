import { pino } from "pino";

// One JSON object per line on stdout; the cluster's log collector (Promtail) sends it to Loki, and the
// level becomes a label Grafana can filter on.
export const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  base: { service: "gateway" },
  timestamp: pino.stdTimeFunctions.isoTime,
  formatters: { level: (label) => ({ level: label }) },
});
