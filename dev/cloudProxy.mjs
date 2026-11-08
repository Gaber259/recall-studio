const apiPath = /^\/\.netlify\/(functions|identity)(\/|$)/;

export function createCloudProxy(address) {
  const target = new URL(address);
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(target.hostname);
  if ((target.protocol !== "https:" && !(target.protocol === "http:" && loopback))
    || target.username || target.password || target.pathname !== "/" || target.search || target.hash) {
    throw new Error("FLASHCARD_CLOUD_URL must be an HTTPS site origin (HTTP is allowed only for localhost tests).");
  }

  return {
    plugin: {
      name: "flashcard-cloud-origin-check",
      configureServer(server) {
        server.middlewares.use((request, response, next) => {
          if (!apiPath.test(request.url || "")) return next();
          const origin = request.headers.origin;
          const localOrigin = (request.socket.encrypted ? "https://" : "http://") + request.headers.host;
          const readOnly = ["GET", "HEAD", "OPTIONS"].includes(request.method);
          // Validate the browser's origin before translating it for the remote API.
          if ((origin && origin !== localOrigin) || (!origin && !readOnly)) {
            response.writeHead(403, { "Content-Type": "application/json", "Cache-Control": "no-store" });
            response.end(JSON.stringify({ error: "Cross-origin cloud requests are not allowed." }));
            return;
          }
          next();
        });
      },
    },
    proxy: {
      "^/\\.netlify/(functions|identity)(/|$)": {
        target: target.origin,
        changeOrigin: true,
        cookieDomainRewrite: "",
        configure(proxy) {
          proxy.on("proxyReq", (outgoing, incoming) => {
            if (incoming.headers.origin) outgoing.setHeader("Origin", target.origin);
          });
        },
      },
    },
  };
}
