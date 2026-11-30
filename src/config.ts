import { z } from "zod";

const schema = z.object({
  PORT: z.coerce.number().int().positive().default(8080),
  OIDC_ISSUERS: z.string().min(1),
  OIDC_AUDIENCES: z.string().default(""),
  OPENAPI_SERVER_URL: z.string().default("/participation"),
  PARTICIPATION_INTEGRATIONS_ENABLED: z.string().default("false").transform((value) => value.toLowerCase() === "true"),
  CRM_API_URL: z.string().url().default("http://suncoast-crm-api.crm.svc.cluster.local:8080"),
  CRM_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(15000),
});

export function loadConfig(environment: NodeJS.ProcessEnv = process.env) {
  const parsed = schema.parse(environment);
  return {
    port: parsed.PORT,
    oidcIssuers: parsed.OIDC_ISSUERS.split(",").map((value) => value.trim().replace(/\/$/, "")).filter(Boolean),
    oidcAudiences: parsed.OIDC_AUDIENCES.split(",").map((value) => value.trim()).filter(Boolean),
    openApiServerUrl: parsed.OPENAPI_SERVER_URL,
    integrationsEnabled: parsed.PARTICIPATION_INTEGRATIONS_ENABLED,
    crmApiUrl: parsed.CRM_API_URL.replace(/\/$/, ""),
    crmRequestTimeoutMs: parsed.CRM_REQUEST_TIMEOUT_MS,
  };
}
