import { z } from "zod";

const email = z.string().trim().email().max(254);
const optionalName = z.string().trim().min(1).max(80).optional();
const identityFields = { email, firstName: optionalName, lastName: optionalName };

export const submissionSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("waitlist"),
    ...identityFields,
    emailVerificationId: z.string().uuid().optional(),
    organization: z.string().trim().min(1).max(120).optional(),
    interest: z.enum(["platform", "services", "partnership", "other"]).optional(),
  }).strict(),
  z.object({
    kind: z.literal("subscribe"),
    ...identityFields,
    emailVerificationId: z.string().uuid().optional(),
    topics: z.array(z.enum(["product", "community", "company"])).min(1).max(3),
    consent: z.literal(true),
  }).strict(),
  z.object({
    kind: z.literal("feedback"),
    ...identityFields,
    category: z.string().trim().min(1).max(60),
    message: z.string().trim().min(10).max(5000),
  }).strict(),
  z.object({
    kind: z.literal("contact"),
    ...identityFields,
    subject: z.string().trim().min(1).max(160),
    message: z.string().trim().min(10).max(5000),
  }).strict(),
]);

export type ParticipationSubmission = z.infer<typeof submissionSchema>;
export type RequestIdentity = { userId: string; subject: string; issuer: string };
export type ParticipationScope = "preview" | "production";
export type SubmissionContext = { idempotencyKey: string; requestId: string; identity: RequestIdentity | null; scope: ParticipationScope };
export type SubmissionReceipt = { submissionId: string; status: "accepted" };

export interface ParticipationWorkflow {
  submit(input: ParticipationSubmission, context: SubmissionContext): Promise<SubmissionReceipt>;
  readiness(): Promise<{ ready: boolean; reason?: string }>;
}

export class IntegrationUnavailableError extends Error {
  readonly statusCode = 503;
  constructor(message = "participation_integrations_not_configured") { super(message); }
}

export class DisabledParticipationWorkflow implements ParticipationWorkflow {
  async submit(): Promise<SubmissionReceipt> { throw new IntegrationUnavailableError(); }
  async readiness() { return { ready: true, reason: "integrations_disabled_for_review" }; }
}
