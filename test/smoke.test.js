const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { after, test } = require("node:test");
const { MongoClient } = require("mongodb");

const baseUrl = process.env.BASE_URL || "http://127.0.0.1:8080";
const mongoUri = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/microservices";
const databaseName = process.env.MONGO_DB_NAME || "microservices";
const username = `smoke_${randomUUID().replaceAll("-", "")}`;
const email = `${username}@example.test`;
const password = `Smoke-${randomUUID()}-only`;

async function requestJson(path, options = {}) {
  const response = await fetch(new URL(path, baseUrl), options);
  const contentType = response.headers.get("content-type") || "";
  assert.match(contentType, /application\/json/i, `${path} should return JSON`);
  return { response, body: await response.json() };
}

test("the deployed service routes support auth, profile, and service health checks", async (t) => {
  let cookie;

  t.after(async () => {
    const client = new MongoClient(mongoUri, { serverSelectionTimeoutMS: 5000 });
    try {
      await client.connect();
      if (cookie) {
        const filesResponse = await fetch(new URL("/api/uploads/files", baseUrl), {
          headers: { cookie }
        });
        assert.equal(filesResponse.status, 200);
        const fileList = await filesResponse.json();
        for (const file of fileList.files) {
          const deleteResponse = await fetch(new URL(`/api/uploads/delete/${file._id}`, baseUrl), {
            method: "DELETE",
            headers: { cookie }
          });
          assert.equal(deleteResponse.status, 200);
        }
      }
      await client.db(databaseName).collection("users").deleteOne({ email });
    } finally {
      await client.close();
    }
  });

  const homepage = await fetch(new URL("/", baseUrl));
  assert.equal(homepage.status, 200, "frontend should serve the landing page");

  const healthPaths = [
    "/auth/health",
    "/api/settings/health",
    "/api/notifications/health",
    "/api/uploads/health"
  ];

  for (const path of healthPaths) {
    const response = await fetch(new URL(path, baseUrl));
    assert.equal(response.status, 200, `${path} should be healthy`);
    if (path !== "/health") {
      assert.equal((await response.json()).database, "connected", `${path} should report database readiness`);
    }
  }

  const malformedJson = await fetch(new URL("/auth/signup", baseUrl), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{\"username\":"
  });
  assert.equal(malformedJson.status, 400);
  assert.match(malformedJson.headers.get("content-type") || "", /application\/json/i);
  assert.equal((await malformedJson.json()).message, "Invalid JSON request body");

  const signup = await requestJson("/auth/signup", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username, email, password, confirmPassword: password })
  });
  assert.equal(signup.response.status, 201);

  const login = await requestJson("/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password })
  });
  assert.equal(login.response.status, 200);
  cookie = login.response.headers.get("set-cookie")?.split(";")[0];
  assert.ok(cookie, "login should set the authentication cookie");

  const profile = await requestJson("/api/settings/me", {
    headers: { cookie }
  });
  assert.equal(profile.response.status, 200);
  assert.equal(profile.body.username, username);

  const renamedUsername = `${username}_updated`;
  const changeName = await requestJson("/api/settings/user/change-name", {
    method: "PUT",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ username: renamedUsername })
  });
  assert.equal(changeName.response.status, 200);
  assert.equal(changeName.body.user.username, renamedUsername);

  const notificationProfile = await requestJson("/api/notifications/me", {
    headers: { cookie }
  });
  assert.equal(notificationProfile.response.status, 200);

  const files = await requestJson("/api/uploads/files", {
    headers: { cookie }
  });
  assert.equal(files.response.status, 200);
  assert.ok(Array.isArray(files.body.files));

  const form = new FormData();
  form.set("file", new Blob(["upload smoke test"], { type: "text/plain" }), `${username}.txt`);
  const uploadResponse = await requestJson("/api/uploads/upload", {
    method: "POST",
    headers: { cookie },
    body: form
  });
  assert.equal(uploadResponse.response.status, 201);
  assert.equal(uploadResponse.body.file.originalName, `${username}.txt`);

  const downloadResponse = await fetch(new URL(`/api/uploads/download/${username}.txt`, baseUrl), {
    headers: { cookie }
  });
  assert.equal(downloadResponse.status, 200);
  assert.equal(await downloadResponse.text(), "upload smoke test");
});
