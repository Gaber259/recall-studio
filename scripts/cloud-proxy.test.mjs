import assert from "node:assert/strict";
import http from "node:http";
import { once } from "node:events";
import { test } from "node:test";
import { createServer } from "vite";
import { createCloudProxy } from "../dev/cloudProxy.mjs";

test("cloud targets require a plain HTTPS origin, except local test servers", () => {
  for (const url of ["http://example.test", "https://user:password@example.test", "https://example.test/path", "https://example.test/?token=secret", "https://example.test/#token"]) {
    assert.throws(() => createCloudProxy(url));
  }
  assert(createCloudProxy("https://gorgeous-gumption-60de86.netlify.app"));
});

test("connected local requests share the remote API without weakening origin checks", async () => {
  const requests = [];
  const upstream = http.createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    requests.push({ path: request.url, headers: request.headers, body: Buffer.concat(chunks).toString() });
    response.writeHead(200, {
      "Content-Type": "application/json",
      "Set-Cookie": "nf_jwt=local-test-token; Domain=remote.example.test; Path=/; Secure; HttpOnly; SameSite=Lax",
      "Cache-Control": "no-store",
    });
    response.end(JSON.stringify({ user: { id: "test-account", email: "test@example.test" } }));
  });
  upstream.listen(0, "127.0.0.1");
  await once(upstream, "listening");
  const remote = "http://127.0.0.1:" + upstream.address().port;
  const cloud = createCloudProxy(remote);
  const server = await createServer({
    configFile: false,
    plugins: [cloud.plugin],
    server: { host: "127.0.0.1", port: 0, proxy: cloud.proxy },
  });
  try {
    await server.listen();
    const local = "http://127.0.0.1:" + server.httpServer.address().port;
    const path = "/.netlify/functions/auth-login";
    const response = await fetch(local + path, {
      method: "POST",
      headers: { Origin: local, "Content-Type": "application/json", Cookie: "nf_refresh=local-test-refresh" },
      body: JSON.stringify({ email: "test@example.test", password: "not-a-real-password" }),
    });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).user.id, "test-account");
    assert.equal(requests[0].headers.origin, remote);
    assert.equal(requests[0].headers.host, new URL(remote).host);
    assert.equal(requests[0].headers.cookie, "nf_refresh=local-test-refresh");
    assert.equal(JSON.parse(requests[0].body).email, "test@example.test");
    const cookie = response.headers.get("set-cookie");
    assert(!/domain=/i.test(cookie), "remote cookies become host-only local cookies");
    assert(/secure/i.test(cookie) && /httponly/i.test(cookie), "cookie protections are retained");
    for (const origin of [undefined, "https://attacker.example.test"]) {
      const rejected = await fetch(local + path, { method: "POST", headers: origin ? { Origin: origin } : {} });
      assert.equal(rejected.status, 403);
    }
    assert.equal(requests.length, 1, "invalid origins never reach the online API");
    assert.equal((await fetch(local + "/.netlify/identity/settings")).status, 200);
    assert.equal(requests.at(-1).path, "/.netlify/identity/settings");
  } finally {
    await server.close();
    upstream.closeAllConnections();
    await new Promise((resolve) => upstream.close(resolve));
  }
});
