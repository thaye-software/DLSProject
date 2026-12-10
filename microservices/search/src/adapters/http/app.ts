import express, { type ErrorRequestHandler, type Express } from "express";
import type { SearchQuery, SearchResult } from "../../domain/listing.js";
import { sendProblem } from "./problem.js";
import { notFoundHandler, securityHeaders } from "./http-security.js";
import { executeSearchGraphql } from "./graphql.js";
import { logger, requestLogger } from "../../logger.js";

export type AppDependencies = {
  isBrokerConnected: () => boolean;
  isDatabaseReachable: () => Promise<boolean>;
  search: (query: SearchQuery) => Promise<SearchResult>;
};

export function createApp({ isBrokerConnected, isDatabaseReachable, search }: AppDependencies): Express {
  const app = express();
  app.disable("x-powered-by");
  app.use(securityHeaders);
  app.use(requestLogger);

  // Redis is not checked: without it searches still work, just uncached.
  app.get("/health", async (request, response) => {
    if (!isBrokerConnected()) {
      sendProblem(response, {
        code: "broker_unavailable",
        title: "Message broker unavailable",
        status: 503,
        detail: "The RabbitMQ channel is closed.",
        instance: request.path,
      });
      return;
    }
    if (!(await isDatabaseReachable())) {
      sendProblem(response, {
        code: "database_unavailable",
        title: "Database unavailable",
        status: 503,
        detail: "MongoDB did not answer.",
        instance: request.path,
      });
      return;
    }
    response.json({ status: "ok" });
  });

  // Only application/json bodies are parsed, so a plain HTML form cannot post here.
  app.post("/v1/search/graphql", express.json({ limit: "16kb" }), async (request, response) => {
    const body: unknown = request.body;
    const { query, variables, operationName } = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
    const isObject = (value: unknown) => typeof value === "object" && value !== null && !Array.isArray(value);
    if (
      typeof query !== "string" ||
      (variables != null && !isObject(variables)) ||
      (operationName != null && typeof operationName !== "string")
    ) {
      sendProblem(response, {
        code: "bad_request",
        title: "Invalid request",
        status: 400,
        detail: "Send a JSON body with a query string, and optional variables object and operationName string.",
        instance: request.path,
      });
      return;
    }
    const result = await executeSearchGraphql(
      { query, variables: (variables ?? undefined) as Record<string, unknown> | undefined, operationName: (operationName ?? undefined) },
      { search },
    );
    // No data: the document never ran (syntax, unknown field, wrong argument type). A failure of ours stays a 500 so
    // monitoring and the load test count it.
    const failed = result.errors?.some((error) => error.extensions.code === "internal_error");
    response.status(result.data === undefined ? 400 : failed ? 500 : 200).json(result);
  });

  app.use(notFoundHandler);
  app.use(unexpectedErrorHandler);

  return app;
}

// Express 5 forwards rejected route promises here, e.g. when MongoDB is down.
const unexpectedErrorHandler: ErrorRequestHandler = (error, request, response, _next) => {
  // express.json() errors (malformed JSON, body too large) are the client's.
  if (isClientHttpError(error)) {
    sendProblem(response, { code: "bad_request", title: "Invalid request", status: error.status, detail: error.message, instance: request.path });
    return;
  }
  logger.error({ err: error, method: request.method, path: request.path }, "Request failed");
  sendProblem(response, {
    code: "internal_error",
    title: "Internal error",
    status: 500,
    detail: "The request could not be completed.",
    instance: request.path,
  });
};

// The body parsers throw http-errors, which set expose on 4xx errors.
function isClientHttpError(error: unknown): error is Error & { status: number } {
  return (
    error instanceof Error &&
    "expose" in error &&
    Boolean(error.expose) &&
    "status" in error &&
    typeof error.status === "number" &&
    error.status < 500
  );
}
