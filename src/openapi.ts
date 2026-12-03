export function buildOpenApiSpec(serverUrl: string) {
  const string = (maxLength: number) => ({ type: "string", maxLength });
  const identity = {
    email: { type: "string", format: "email", maxLength: 254 },
    firstName: string(80),
    lastName: string(80),
  } as const;
  const releaseChannel = { name: "X-Suncoast-Release-Channel", in: "header", required: true, description: "Shell-owned release channel used to label preview and production participation records.", schema: { type: "string", enum: ["development", "preview", "production"] } } as const;
  return {
    openapi: "3.1.0",
    info: {
      title: "Suncoast Participation API",
      version: "0.1.0",
      description: "Validated waitlist, subscription, feedback, and contact workflow boundary. Anonymous or authenticated requests are accepted; credentials are never supplied in the request body.",
    },
    servers: [{ url: serverUrl }],
    components: {
      securitySchemes: { bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" } },
      schemas: {
        Submission: {
          oneOf: [
            { type: "object", additionalProperties: false, required: ["kind", "email"], properties: { kind: { const: "waitlist" }, ...identity, emailVerificationId: { type: "string", format: "uuid" }, organization: string(120), interest: { type: "string", enum: ["platform", "services", "partnership", "other"] } } },
            { type: "object", additionalProperties: false, required: ["kind", "email", "topics", "consent"], properties: { kind: { const: "subscribe" }, ...identity, emailVerificationId: { type: "string", format: "uuid" }, topics: { type: "array", minItems: 1, maxItems: 3, uniqueItems: true, items: { type: "string", enum: ["product", "community", "company"] } }, consent: { const: true } } },
            { type: "object", additionalProperties: false, required: ["kind", "email", "category", "message"], properties: { kind: { const: "feedback" }, ...identity, category: string(60), message: { type: "string", minLength: 10, maxLength: 5000 } } },
            { type: "object", additionalProperties: false, required: ["kind", "email", "subject", "message"], properties: { kind: { const: "contact" }, ...identity, subject: string(160), message: { type: "string", minLength: 10, maxLength: 5000 } } },
          ],
          discriminator: { propertyName: "kind" },
        },
        Receipt: { type: "object", additionalProperties: false, required: ["submissionId", "status"], properties: { submissionId: { type: "string" }, status: { const: "accepted" } } },
        Error: { type: "object", required: ["error"], properties: { error: { type: "string" } } },
      },
    },
    paths: {
      "/healthz": { get: { operationId: "participationHealthCheck", security: [], responses: { "200": { description: "Process is alive" } } } },
      "/readyz": { get: { operationId: "participationReadinessCheck", security: [], responses: { "200": { description: "Process is ready; integration state is included" }, "503": { description: "A required dependency is unavailable" } } } },
      "/v1/submissions": {
        post: {
          operationId: "submitParticipation",
          summary: "Submit one waitlist, subscription, feedback, or contact request",
          security: [{}, { bearerAuth: [] }],
          parameters: [releaseChannel, { name: "Idempotency-Key", in: "header", required: true, schema: { type: "string", minLength: 8, maxLength: 128 } }],
          requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/Submission" } } } },
          responses: {
            "202": { description: "Accepted for durable processing", content: { "application/json": { schema: { $ref: "#/components/schemas/Receipt" } } } },
            "400": { description: "Invalid request or idempotency key", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
            "401": { description: "A supplied identity token is invalid" },
            "503": { description: "The integration is not enabled" },
          },
        },
      },
    },
  } as const;
}
