const assert = require("node:assert/strict");
const http = require("node:http");
const path = require("node:path");
const { after, test } = require("node:test");
const { createProxyServer } = require("../frontend/vercel-server");

const servers = [];

async function listen(server) {
  servers.push(server);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return server.address().port;
}

after(async () => {
  await Promise.all(servers.map((server) => new Promise((resolve) => {
    server.close(resolve);
    server.closeAllConnections();
  })));
});

test("the frontend proxies API paths through runtime service bindings", async () => {
  const upstream = http.createServer((request, response) => {
    const chunks = [];
    request.on("data", (chunk) => chunks.push(chunk));
    request.on("end", () => {
      response.writeHead(201, {
        "content-type": "application/json",
        "set-cookie": "session=test; Path=/"
      });
      response.end(JSON.stringify({
        method: request.method,
        path: request.url,
        cookie: request.headers.cookie,
        body: Buffer.concat(chunks).toString("utf8")
      }));
    });
  });
  const upstreamPort = await listen(upstream);
  const proxy = createProxyServer({
    assetRoot: path.join(__dirname, "../frontend"),
    env: { AUTH_SERVICE_URL: `http://127.0.0.1:${upstreamPort}` }
  });
  const proxyPort = await listen(proxy);

  const response = await fetch(`http://127.0.0.1:${proxyPort}/auth/signup?source=vercel`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      cookie: "token=test-cookie"
    },
    body: JSON.stringify({ username: "test-user" })
  });
  const result = await response.json();

  assert.equal(response.status, 201);
  assert.equal(result.method, "POST");
  assert.equal(result.path, "/signup?source=vercel");
  assert.equal(result.cookie, "token=test-cookie");
  assert.deepEqual(JSON.parse(result.body), { username: "test-user" });
  assert.match(response.headers.get("set-cookie"), /session=test/);
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
});

test("API routes fail explicitly when the binding is unavailable", async () => {
  const proxy = createProxyServer({
    assetRoot: path.join(__dirname, "../frontend"),
    env: {}
  });
  const proxyPort = await listen(proxy);

  const response = await fetch(`http://127.0.0.1:${proxyPort}/api/settings/me`);

  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {
    message: "Upstream service is not configured"
  });
});
