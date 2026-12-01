const express = require("express");
const http = require("node:http");
const https = require("node:https");
const path = require("node:path");
const helmet = require("helmet");

const SERVICE_ROUTES = [
  { prefix: "/auth", binding: "AUTH_SERVICE_URL" },
  { prefix: "/api/settings", binding: "SETTINGS_SERVICE_URL" },
  { prefix: "/api/notifications", binding: "NOTIFICATION_SERVICE_URL" },
  { prefix: "/api/uploads", binding: "UPLOAD_SERVICE_URL" }
];

const HOP_BY_HOP_HEADERS = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade"
]);

function sendJson(response, statusCode, message) {
  response.writeHead(statusCode, { "content-type": "application/json; charset=utf-8" });
  response.end(JSON.stringify({ message }));
}

function getServiceRoute(pathname) {
  return SERVICE_ROUTES.find(({ prefix }) =>
    pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

function proxyRequest(request, response, route, env) {
  const bindingUrl = env[route.binding];
  if (!bindingUrl) {
    console.error(`Missing service binding ${route.binding}`);
    sendJson(response, 503, "Upstream service is not configured");
    return;
  }

  let target;
  try {
    const base = new URL(bindingUrl);
    if (base.protocol !== "http:" && base.protocol !== "https:") {
      throw new Error("Service binding must use HTTP or HTTPS");
    }
    const incoming = new URL(request.url, "http://localhost");
    const relativePath = incoming.pathname
      .slice(route.prefix.length)
      .replace(/^\/+/, "");
    const baseUrl = base.href.endsWith("/") ? base.href : `${base.href}/`;
    target = new URL(`${relativePath}${incoming.search}`, baseUrl);
  } catch (error) {
    console.error(`Invalid service binding ${route.binding}:`, error.message);
    sendJson(response, 503, "Upstream service is not configured correctly");
    return;
  }

  const transport = target.protocol === "https:" ? https : http;
  const headers = {};
  for (const [name, value] of Object.entries(request.headers)) {
    if (!HOP_BY_HOP_HEADERS.has(name.toLowerCase()) && name.toLowerCase() !== "host") {
      headers[name] = value;
    }
  }
  headers.host = target.host;

  const upstream = transport.request(target, {
    method: request.method,
    headers
  }, (upstreamResponse) => {
    const responseHeaders = {};
    for (const [name, value] of Object.entries(upstreamResponse.headers)) {
      if (!HOP_BY_HOP_HEADERS.has(name.toLowerCase())) {
        responseHeaders[name] = value;
      }
    }
    response.writeHead(upstreamResponse.statusCode || 502, responseHeaders);
    upstreamResponse.pipe(response);
  });

  upstream.setTimeout(30000, () => {
    upstream.destroy(new Error("Upstream request timed out"));
  });
  upstream.on("error", (error) => {
    console.error("Service proxy request failed:", error.message);
    if (!response.headersSent) {
      sendJson(response, 502, "Upstream service request failed");
    } else {
      response.destroy(error);
    }
  });
  request.on("aborted", () => upstream.destroy());
  request.pipe(upstream);
}

function createProxyServer({ assetRoot = path.join(__dirname, "public"), env = process.env } = {}) {
  const app = express();
  const resolvedAssetRoot = path.resolve(assetRoot);

  app.use(helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
    crossOriginOpenerPolicy: false,
    crossOriginResourcePolicy: false
  }));
  app.get("/health", (request, response) => response.status(200).type("text").send("OK"));
  app.use((request, response, next) => {
    const pathname = new URL(request.url, "http://localhost").pathname;
    const route = getServiceRoute(pathname);
    if (route) {
      proxyRequest(request, response, route, env);
      return;
    }
    return next();
  });
  app.use(express.static(resolvedAssetRoot));
  app.use((request, response, next) => {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return response.status(405).set("allow", "GET, HEAD").end();
    }

    return response.sendFile("index.html", { root: resolvedAssetRoot }, (error) => {
      if (error) {
        return next(error);
      }
    });
  });
  app.use((error, request, response, next) => {
    console.error("Frontend request failed:", error.message);
    if (response.headersSent) {
      return next(error);
    }
    return response.status(500).json({ message: "Unable to serve the requested page" });
  });

  return http.createServer(app);
}

if (require.main === module) {
  const port = Number(process.env.PORT || 8080);
  createProxyServer().listen(port, "0.0.0.0", () => {
    console.log(`Frontend service listening on port ${port}`);
  });
}

module.exports = { createProxyServer };
