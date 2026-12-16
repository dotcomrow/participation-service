import { createHash } from "node:crypto";
import {
  IntegrationUnavailableError,
  type ParticipationSubmission,
  type ParticipationWorkflow,
  type SubmissionContext,
  type SubmissionReceipt,
} from "./domain.js";

type JsonRecord = Record<string, unknown>;

function record(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : {};
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function crmIdempotencyKey(context: SubmissionContext, stage: string): string {
  const digest = createHash("sha256").update(`${context.idempotencyKey}:${stage}`).digest("hex");
  return `participation:${digest}`;
}

function submissionLabel(input: ParticipationSubmission): string {
  if (input.kind === "feedback") return `Feedback: ${input.category}`;
  if (input.kind === "contact") return `Contact: ${input.subject}`;
  if (input.kind === "subscribe") return "Updates subscription";
  return "Waitlist request";
}

function submissionDescription(input: ParticipationSubmission, context: SubmissionContext, contactId: string): string {
  const lines = [
    `release_channel: ${context.scope}`,
    `submission_kind: ${input.kind}`,
    `submission_id: ${context.requestId}`,
    `suncoast_contact_id: ${contactId}`,
    `email: ${input.email.toLowerCase()}`,
  ];
  if (input.firstName) lines.push(`first_name: ${input.firstName}`);
  if (input.lastName) lines.push(`last_name: ${input.lastName}`);
  if (input.kind === "waitlist") {
    if (input.organization) lines.push(`organization: ${input.organization}`);
    if (input.interest) lines.push(`interest: ${input.interest}`);
  } else if (input.kind === "subscribe") {
    lines.push(`topics: ${input.topics.join(", ")}`);
    lines.push("consent: true");
  } else if (input.kind === "feedback") {
    lines.push(`category: ${input.category}`);
    lines.push("", input.message);
  } else {
    lines.push(`subject: ${input.subject}`);
    lines.push("", input.message);
  }
  return lines.join("\n");
}

export class CrmParticipationWorkflow implements ParticipationWorkflow {
  constructor(private readonly options: { baseUrl: string; timeoutMs: number; fetchImpl?: typeof fetch }) {}

  private async request(path: string, options: { method?: "GET" | "POST" | "PUT"; idempotencyKey?: string; body?: JsonRecord } = {}): Promise<JsonRecord> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.options.timeoutMs);
    try {
      const response = await (this.options.fetchImpl ?? fetch)(`${this.options.baseUrl}${path}`, {
        method: options.method ?? "GET",
        headers: {
          Accept: "application/json",
          ...(options.body ? { "Content-Type": "application/json" } : {}),
          ...(options.idempotencyKey ? { "Idempotency-Key": options.idempotencyKey } : {}),
        },
        body: options.body ? JSON.stringify(options.body) : undefined,
        signal: controller.signal,
      });
      const body = await response.text();
      let payload: unknown = {};
      try { payload = body ? JSON.parse(body) : {}; } catch { payload = {}; }
      if (!response.ok) throw new IntegrationUnavailableError(`crm_http_${response.status}`);
      return record(payload);
    } catch (error) {
      if (error instanceof IntegrationUnavailableError) throw error;
      throw new IntegrationUnavailableError(error instanceof Error && error.name === "AbortError" ? "crm_timeout" : "crm_unavailable");
    } finally {
      clearTimeout(timeout);
    }
  }

  async readiness() {
    try {
      await this.request("/readyz");
      return { ready: true };
    } catch (error) {
      return { ready: false, reason: error instanceof Error ? error.message : "crm_unavailable" };
    }
  }

  async submit(input: ParticipationSubmission, context: SubmissionContext): Promise<SubmissionReceipt> {
    let contactId = "";
    const verificationId = input.kind === "waitlist" || input.kind === "subscribe"
      ? input.emailVerificationId
      : undefined;
    if (verificationId) {
      const verification = await this.request(`/v1/email-verifications/${encodeURIComponent(verificationId)}`);
      const verificationEmail = text(verification.email).toLowerCase();
      const verificationStatus = text(verification.status).toLowerCase();
      contactId = text(verification.entity_id);
      if (
        verificationEmail !== input.email.toLowerCase()
        || !contactId
        || !["pending", "verified"].includes(verificationStatus)
      ) {
        throw new IntegrationUnavailableError("crm_email_verification_mismatch");
      }
    } else {
      const contact = await this.request("/v1/external-signups/contacts", {
        method: "POST",
        idempotencyKey: crmIdempotencyKey(context, "contact"),
        body: {
          purpose: `participation-${context.scope}-${input.kind}`,
          release_channel: context.scope,
          subject_id: context.identity?.userId ?? `email:${input.email.toLowerCase()}`,
          primary_email: false,
          properties: {
            email: input.email.toLowerCase(),
            ...(input.firstName ? { firstname: input.firstName } : {}),
            ...(input.lastName ? { lastname: input.lastName } : {}),
          },
          associations: {},
        },
      });
      contactId = text(contact.entity_id);
      if (!contactId) throw new IntegrationUnavailableError("crm_contact_response_invalid");
    }

    const scopeLabel = context.scope === "preview" ? "[Preview]" : "[Production]";
    const activity = await this.request("/v1/activities", {
      method: "POST",
      idempotencyKey: crmIdempotencyKey(context, "activity"),
      body: {
        release_channel: context.scope,
        properties: {
          subject: `${scopeLabel} ${submissionLabel(input)}`,
          hs_note_body: submissionDescription(input, context, contactId),
        },
        associations: {},
      },
    });
    const submissionId = text(activity.entity_id);
    if (!submissionId) throw new IntegrationUnavailableError("crm_activity_response_invalid");
    return { submissionId, status: "accepted" };
  }
}
