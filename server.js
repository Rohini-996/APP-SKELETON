import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { hostname } from "node:os";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
// 1. WHERE: Top-level imports | WHY: Load Prometheus client using ESM syntax
import client from "prom-client";

const root = fileURLToPath(new URL(".", import.meta.url));
const publicRoot = resolve(root, "public");
const port = Number.parseInt(process.env.PORT ?? "3000", 10);
const version = process.env.APP_VERSION ?? "0.1.0";

// 2. WHERE: Global scope before createServer | WHY: Create a single registry & start collecting Node CPU/RAM/event-loop metrics in the background
const register = new client.Registry();
client.collectDefaultMetrics({ register });

const config = {
  name: process.env.APP_NAME ?? "Ops Starter",
  environment: process.env.APP_ENV ?? "not-configured",
  version,
  region: process.env.APP_REGION ?? "not-configured",
  instanceId: process.env.INSTANCE_ID ?? hostname(),
  deploymentId: process.env.DEPLOYMENT_ID ?? "not-configured",
  logLevel: process.env.LOG_LEVEL ?? "info",
  port,
};

const requiredValues = ["APP_ENV", "APP_REGION", "DEPLOYMENT_ID"];
const mimeTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
};

function sendJson(response, status, body) {
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  response.end(JSON.stringify(body));
}

function logRequest(request, status, startedAt) {
  const entry = {
    timestamp: new Date().toISOString(),
    level: config.logLevel,
    message: "request completed",
    method: request.method,
    path: new URL(request.url, "http://localhost").pathname,
    status,
    durationMs: Date.now() - startedAt,
    instanceId: config.instanceId,
  };
  process.stdout.write(`${JSON.stringify(entry)}\n`);
}

async function serveStatic(pathname, response) {
  const requestedPath = pathname === "/" ? "/index.html" : decodeURIComponent(pathname);
  const filePath = resolve(publicRoot, `.${requestedPath}`);

  if (!filePath.startsWith(`${publicRoot}${sep}`)) {
    response.writeHead(403).end("Forbidden");
    return 403;
  }

  try {
    const content = await readFile(filePath);
    response.writeHead(200, {
      "content-type": mimeTypes[extname(filePath)] ?? "application/octet-stream",
      "cache-control": "no-cache",
      "x-content-type-options": "nosniff",
    });
    response.end(content);
    return 200;
  } catch {
    response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    response.end("Not found");
    return 404;
  }
}

const server = createServer(async (request, response) => {
  const startedAt = Date.now();
  const pathname = new URL(request.url, "http://localhost").pathname;
  let status = 200;

  if (request.method !== "GET" && request.method !== "HEAD") {
    status = 405;
    response.writeHead(status, { allow: "GET, HEAD" }).end();
  } else if (pathname === "/api/health") {
    sendJson(response, 200, {
      status: "ok",
      service: config.name,
      timestamp: new Date().toISOString(),
    });
  } else if (pathname === "/api/ready") {
    const missing = requiredValues.filter((key) => !process.env[key]?.trim());
    status = missing.length ? 503 : 200;
    sendJson(response, status, {
      status: missing.length ? "not-ready" : "ready",
      missing,
    });
  } else if (pathname === "/api/config") {
    sendJson(response, 200, {
      ...config,
      configured: {
        environment: config.environment !== "not-configured",
        region: config.region !== "not-configured",
        deploymentId: config.deploymentId !== "not-configured",
      },
    });
  } else if (pathname === "/metrics") {
    // 3. WHERE: Before the final `else` block | WHY: Intercept /metrics before serveStatic() looks for a public/metrics file and throws 404
    try {
      const metrics = await register.metrics();
      response.writeHead(200, {
        "content-type": register.contentType,
        "cache-control": "no-store",
      });
      response.end(metrics);
    } catch (err) {
      status = 500;
      response.writeHead(status, { "content-type": "text/plain; charset=utf-8" });
      response.end(err.message);
    }
  } else {
    status = await serveStatic(pathname, response);
  }

  logRequest(request, status, startedAt);
});

server.listen(port, "0.0.0.0", () => {
  process.stdout.write(
    `${JSON.stringify({
      timestamp: new Date().toISOString(),
      level: config.logLevel,
      message: "service started",
      service: config.name,
      port,
      environment: config.environment,
      instanceId: config.instanceId,
    })}\n`,
  );
});

function shutdown(signal) {
  process.stdout.write(`${JSON.stringify({
    timestamp: new Date().toISOString(),
    level: config.logLevel,
    message: "service shutting down",
    signal,
  })}\n`);
  server.close(() => process.exit(0));
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
