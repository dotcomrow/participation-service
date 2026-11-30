import { createApp } from "./app.js";
import { createOptionalAuthenticate } from "./auth.js";
import { loadConfig } from "./config.js";
import { CrmParticipationWorkflow } from "./crm.js";
import { DisabledParticipationWorkflow } from "./domain.js";
import { buildOpenApiSpec } from "./openapi.js";

const config = loadConfig();
const workflow = config.integrationsEnabled
  ? new CrmParticipationWorkflow({ baseUrl: config.crmApiUrl, timeoutMs: config.crmRequestTimeoutMs })
  : new DisabledParticipationWorkflow();
const app = createApp({ workflow, authenticate: createOptionalAuthenticate({ issuers: config.oidcIssuers, audiences: config.oidcAudiences }), openApiSpec: buildOpenApiSpec(config.openApiServerUrl) });
const server = app.listen(config.port, () => console.info(`[participation-service] listening on ${config.port}; CRM integration ${config.integrationsEnabled ? "enabled" : "disabled"}`));
function shutdown(signal: string) { console.info(`[participation-service] received ${signal}`); server.close(() => process.exit(0)); }
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
