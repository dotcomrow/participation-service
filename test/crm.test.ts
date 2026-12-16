import assert from "node:assert/strict";
import test from "node:test";
import { CrmParticipationWorkflow } from "../src/crm.js";

type CapturedRequest = { path: string; method: string; headers: Headers; body?: Record<string, unknown> };

function workflow() {
  const requests: CapturedRequest[] = [];
  const instance = new CrmParticipationWorkflow({
    baseUrl: "http://crm.test",
    timeoutMs: 1000,
    fetchImpl: async (input, init) => {
      const path = String(input).replace("http://crm.test", "");
      requests.push({ path, method: init?.method ?? "GET", headers: new Headers(init?.headers), body: init?.body ? JSON.parse(String(init.body)) : undefined });
      const payload = path === "/readyz" ? { ok: true }
        : path.startsWith("/v1/email-verifications/") ? { entity_id: "contact-1", email: "person@example.com", status: "pending" }
        : path === "/v1/external-signups/contacts" ? { operation_id: "contact-op", entity_id: "contact-1", status: "queued" }
        : path === "/v1/contact-communications/preference" ? { ok: true, affected_contacts: 1 }
        : { operation_id: "activity-op", entity_id: "activity-1", status: "queued" };
      return new Response(JSON.stringify(payload), { status: path === "/readyz" ? 200 : 202 });
    },
  });
  return { instance, requests };
}

const context = { idempotencyKey: "preview-test-123", requestId: "request-1", identity: { userId: "google:123", subject: "subject-1", issuer: "issuer" }, scope: "preview" as const };

test("records a preview feedback submission against the stable CRM identity", async () => {
  const { instance, requests } = workflow();
  const result = await instance.submit({ kind: "feedback", email: "person@example.com", firstName: "Preview", lastName: "Tester", category: "Suggestion", message: "This is a labeled preview feedback test." }, context);
  assert.deepEqual(result, { submissionId: "activity-1", status: "accepted" });
  assert.equal(requests.length, 2);
  assert.deepEqual(requests[0]?.body, {
    purpose: "participation-preview-feedback",
    release_channel: "preview",
    subject_id: "google:123",
    primary_email: false,
    properties: { email: "person@example.com", firstname: "Preview", lastname: "Tester" },
    associations: {},
  });
  const activity = requests[1]?.body as { properties?: { subject?: string; hs_note_body?: string } };
  assert.equal(requests[1]?.body?.release_channel, "preview");
  assert.equal(activity.properties?.subject, "[Preview] Feedback: Suggestion");
  assert.match(activity.properties?.hs_note_body ?? "", /release_channel: preview/);
  assert.match(activity.properties?.hs_note_body ?? "", /This is a labeled preview feedback test\./);
});

test("records a production submission with a production origin", async () => {
  const { instance, requests } = workflow();
  await instance.submit({ kind: "subscribe", email: "person@example.com", topics: ["product"], consent: true },
    { ...context, scope: "production" });
  assert.equal(requests[0]?.body?.release_channel, "production");
  assert.equal(requests[1]?.body?.release_channel, "production");
});

test("records an updates request without opting in before email validation", async () => {
  const { instance, requests } = workflow();
  await instance.submit({ kind: "subscribe", email: "person@example.com", topics: ["product", "community"], consent: true }, context);
  assert.equal(requests.length, 2);
  assert.equal((requests[1]?.body as { properties?: { subject?: string } }).properties?.subject, "[Preview] Updates subscription");
});

test("reuses the notification enrollment verification for a waitlist request", async () => {
  const { instance, requests } = workflow();
  await instance.submit({
    kind: "waitlist",
    email: "person@example.com",
    emailVerificationId: "11111111-1111-4111-8111-111111111111",
  }, context);
  assert.equal(requests.length, 2);
  assert.equal(requests[0]?.path, "/v1/email-verifications/11111111-1111-4111-8111-111111111111");
  assert.equal(requests[1]?.path, "/v1/activities");
});

test("readiness follows the CRM dependency", async () => {
  const { instance } = workflow();
  assert.deepEqual(await instance.readiness(), { ready: true });
});
