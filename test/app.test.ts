import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import request from "supertest";
import { createApp } from "../src/app.js";
import type { ParticipationSubmission, ParticipationWorkflow, SubmissionContext } from "../src/domain.js";

class FakeWorkflow implements ParticipationWorkflow {
  calls: Array<{ input: ParticipationSubmission; context: SubmissionContext }> = [];
  async submit(input: ParticipationSubmission, context: SubmissionContext) { this.calls.push({ input, context }); return { submissionId: "submission-1", status: "accepted" as const }; }
  async readiness() { return { ready: true }; }
}

const anonymous: express.RequestHandler = (req, _res, next) => { req.identity = null; next(); };

test("accepts a validated channel-scoped anonymous waitlist request", async () => {
  const workflow = new FakeWorkflow();
  const app = createApp({ workflow, authenticate: anonymous, openApiSpec: {} });
  const response = await request(app).post("/v1/submissions").set("Idempotency-Key", "waitlist-123").set("X-Suncoast-Release-Channel", "preview").send({ kind: "waitlist", email: "person@example.com" });
  assert.equal(response.status, 202);
  assert.equal(response.body.status, "accepted");
  assert.equal(workflow.calls[0]?.context.identity, null);
  assert.equal(workflow.calls[0]?.context.scope, "preview");
});

test("requires a valid idempotency key", async () => {
  const app = createApp({ workflow: new FakeWorkflow(), authenticate: anonymous, openApiSpec: {} });
  const response = await request(app).post("/v1/submissions").send({ kind: "waitlist", email: "person@example.com" });
  assert.equal(response.status, 400);
  assert.equal(response.body.error, "valid_idempotency_key_required");
});

test("rejects an invalid workflow body before an adapter is called", async () => {
  const workflow = new FakeWorkflow();
  const app = createApp({ workflow, authenticate: anonymous, openApiSpec: {} });
  const response = await request(app).post("/v1/submissions").set("Idempotency-Key", "feedback-123").set("X-Suncoast-Release-Channel", "preview").send({ kind: "feedback", email: "bad", message: "short" });
  assert.equal(response.status, 400);
  assert.equal(workflow.calls.length, 0);
});

test("requires a valid shell release channel", async () => {
  const workflow = new FakeWorkflow();
  const app = createApp({ workflow, authenticate: anonymous, openApiSpec: {} });
  const response = await request(app).post("/v1/submissions").set("Idempotency-Key", "waitlist-123").send({ kind: "waitlist", email: "person@example.com" });
  assert.equal(response.status, 400);
  assert.equal(response.body.error, "valid_release_channel_required");
  assert.equal(workflow.calls.length, 0);
});
