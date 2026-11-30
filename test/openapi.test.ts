import assert from "node:assert/strict";
import test from "node:test";
import { buildOpenApiSpec } from "../src/openapi.js";

test("publishes the stable submission operation", () => {
  const spec = buildOpenApiSpec("/participation");
  assert.equal(spec.paths["/v1/submissions"].post.operationId, "submitParticipation");
  assert.equal(spec.paths["/v1/submissions"].post.parameters[0].name, "X-Suncoast-Release-Channel");
  assert.equal(spec.paths["/v1/submissions"].post.parameters[1].name, "Idempotency-Key");
});
