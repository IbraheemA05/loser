const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createPasswordResetUrl, getRuntimeConfig } = require("../auth/runtimeConfig");

test("local auth keeps the lab defaults", () => {
  assert.deepEqual(getRuntimeConfig({}), {
    jwtSecret: "super-secret-jwt-key",
    publicAppUrl: "http://localhost:8080"
  });
});

test("Vercel auth requires an explicit JWT secret and public app URL", () => {
  assert.throws(
    () => getRuntimeConfig({ REQUIRE_VERCEL_CONFIG: "true", APP_BASE_URL: "https://lab.example" }),
    /JWT_SECRET must be configured/
  );
  assert.throws(
    () => getRuntimeConfig({ REQUIRE_VERCEL_CONFIG: "true", JWT_SECRET: "configured" }),
    /APP_BASE_URL must be configured/
  );
});

test("the configured Vercel app URL must be an absolute HTTP URL", () => {
  assert.throws(
    () => getRuntimeConfig({ APP_BASE_URL: "not-a-url" }),
    /APP_BASE_URL must be a valid absolute URL/
  );
  assert.throws(
    () => getRuntimeConfig({ APP_BASE_URL: "javascript:alert(1)" }),
    /APP_BASE_URL must use HTTP or HTTPS/
  );

  assert.deepEqual(getRuntimeConfig({
    REQUIRE_VERCEL_CONFIG: "true",
    JWT_SECRET: "configured",
    APP_BASE_URL: "https://lab.example/path"
  }), {
    jwtSecret: "configured",
    publicAppUrl: "https://lab.example"
  });
});

test("password reset links use the configured public application origin", () => {
  assert.equal(
    createPasswordResetUrl("token&value", "https://lab.example"),
    "https://lab.example/reset-password.html?token=token%26value"
  );
});
