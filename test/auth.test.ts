import assert from "node:assert/strict";
import test from "node:test";
import { extractBearer, stableIdentityId } from "../src/auth.js";

test("extracts only a bearer token", () => {
  assert.equal(extractBearer("Bearer abc.def"), "abc.def");
  assert.equal(extractBearer("Basic abc"), null);
});

test("requires the stable global identity claim", () => {
  assert.equal(stableIdentityId({ suncoast_identity_id: "google:123" }), "google:123");
  assert.equal(stableIdentityId({ sub: "keycloak-only" }), null);
});
