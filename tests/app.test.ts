import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import test, { after, before } from "node:test";
import app from "../src/app";

let server: http.Server;
let baseUrl: string;

before(async () => {
    await new Promise<void>((resolve) => {
        server = app.listen(0, "127.0.0.1", () => {
            const addr = server.address() as AddressInfo;
            baseUrl = `http://127.0.0.1:${addr.port}`;
            resolve();
        });
    });
});

after(async () => {
    await new Promise<void>((resolve, reject) => {
        server.closeAllConnections?.();
        server.close((err) => (err ? reject(err) : resolve()));
    });
});

test("GET /health returns 200 ok", async () => {
    const res = await fetch(`${baseUrl}/health`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as any;
    assert.equal(body.success, true);
    assert.equal(body.status, "ok");
});

test("GET /api/docs/openapi.json serves valid OpenAPI 3.0.3 spec", async () => {
    const res = await fetch(`${baseUrl}/api/docs/openapi.json`);
    assert.equal(res.status, 200);
    const spec = (await res.json()) as any;
    assert.equal(spec.openapi, "3.0.3");
    assert.ok(spec.paths["/api/v1/auth/login"]);
    assert.ok(spec.paths["/api/v1/appointments"]);
    assert.ok(spec.paths["/api/v1/diagnostics/reports/{reportId}/download"]);
    assert.ok(spec.paths["/api/v1/billing/refunds/{refundId}/review"]);
});

test("GET /api/docs serves interactive Swagger UI HTML", async () => {
    const res = await fetch(`${baseUrl}/api/docs`);
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.match(html, /swagger-ui/i);
});

test("unknown routes return 404 with errorSources", async () => {
    const res = await fetch(`${baseUrl}/api/v1/does-not-exist`);
    assert.equal(res.status, 404);
    const body = (await res.json()) as any;
    assert.equal(body.success, false);
    assert.ok(Array.isArray(body.errorSources));
});

test("private report storage path is not exposed publicly", async () => {
    const res = await fetch(`${baseUrl}/uploads/private/reports/secret.pdf`);
    assert.equal(res.status, 404);
});

test("protected endpoints reject unauthenticated requests with 401", async () => {
    const protectedPaths = [
        "/api/v1/auth/me",
        "/api/v1/audit-logs",
        "/api/v1/dashboard/overview",
        "/api/v1/billing/summary",
        "/api/v1/diagnostics/my-reports",
        "/api/v1/notifications",
        "/api/v1/queue/me",
    ];

    for (const route of protectedPaths) {
        const res = await fetch(`${baseUrl}${route}`);
        assert.equal(res.status, 401, `Expected 401 for ${route}, got ${res.status}`);
    }
});

test("POST /api/v1/auth/register rejects invalid payload with 400 and errorSources", async () => {
    const res = await fetch(`${baseUrl}/api/v1/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "A", email: "not-an-email", password: "123" }),
    });
    assert.equal(res.status, 400);
    const body = (await res.json()) as any;
    assert.equal(body.success, false);
    assert.ok(body.errorSources.length >= 1);
});

test("auth endpoints enforce rate limiting (429 after 15 attempts)", async () => {
    let lastStatus = 0;
    for (let i = 0; i < 16; i++) {
        const res = await fetch(`${baseUrl}/api/v1/auth/forgot-password`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: "bad" }),
        });
        lastStatus = res.status;
    }
    assert.equal(lastStatus, 429);
});
