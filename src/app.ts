import { randomUUID } from "node:crypto";
import express, { type ErrorRequestHandler, type NextFunction, type RequestHandler } from "express";
import helmet from "helmet";
import { ZodError } from "zod";
import { submissionSchema, type ParticipationScope, type ParticipationWorkflow } from "./domain.js";

function requestLogger(req: express.Request, res: express.Response, next: NextFunction): void {
  const startedAt = Date.now();
  const requestId = req.header("x-request-id")?.trim() || randomUUID();
  res.locals.requestId = requestId;
  res.setHeader("x-request-id", requestId);
  res.on("finish", () => console.info("[participation-service] request", JSON.stringify({ request_id: requestId, method: req.method, path: req.path, status: res.statusCode, duration_ms: Date.now() - startedAt })));
  next();
}

function idempotencyKey(value: string | undefined): string {
  const key = value?.trim() ?? "";
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$/.test(key)) throw Object.assign(new Error("valid_idempotency_key_required"), { statusCode: 400 });
  return key;
}

function participationScope(value: string | undefined): ParticipationScope {
  const normalized = value?.trim().toLowerCase();
  if (normalized === "preview" || normalized === "development") return "preview";
  if (normalized === "production") return "production";
  throw Object.assign(new Error("valid_release_channel_required"), { statusCode: 400 });
}

export function createApp(options: { workflow: ParticipationWorkflow; authenticate: RequestHandler; openApiSpec: unknown }) {
  const app = express();
  app.disable("x-powered-by");
  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(express.json({ limit: "32kb", strict: true }));
  app.use(requestLogger);
  app.get("/healthz", (_req, res) => res.json({ ok: true, service: "participation-service" }));
  app.get("/readyz", async (_req, res) => {
    const readiness = await options.workflow.readiness();
    res.status(readiness.ready ? 200 : 503).json({ ok: readiness.ready, integration: readiness.reason ?? "ready" });
  });
  app.get("/openapi.json", (_req, res) => res.json(options.openApiSpec));
  app.post("/v1/submissions", options.authenticate, async (req, res) => {
    const input = submissionSchema.parse(req.body);
    const receipt = await options.workflow.submit(input, {
      idempotencyKey: idempotencyKey(req.header("idempotency-key")),
      requestId: String(res.locals.requestId),
      identity: req.identity ?? null,
      scope: participationScope(req.header("x-suncoast-release-channel")),
    });
    res.status(202).json(receipt);
  });
  const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
    if (error instanceof ZodError) { res.status(400).json({ error: "invalid_request", issues: error.issues }); return; }
    if (error instanceof SyntaxError && "body" in error) { res.status(400).json({ error: "invalid_json" }); return; }
    const statusCode = typeof error?.statusCode === "number" ? error.statusCode : 500;
    if (statusCode >= 500 && statusCode !== 503) console.error("[participation-service] request failed", error);
    res.status(statusCode).json({ error: error instanceof Error ? error.message : "internal_error" });
  };
  app.use(errorHandler);
  return app;
}
