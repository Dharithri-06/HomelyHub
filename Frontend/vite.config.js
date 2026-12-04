import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

// The dev server proxies /api to the backend so the browser only
// ever talks to one origin. That keeps the httpOnly auth cookie
// on a same-origin request during development.
export default defineConfig(({ mode }) => {
  // process.cwd() is available here because this file runs in Node
  // eslint-disable-next-line no-undef
  const env = loadEnv(mode, process.cwd(), "");
  const target = env.VITE_DEV_API_TARGET || "http://localhost:8080";

  // The browser makes a SAME-ORIGIN request to this dev server, so the
  // browser has already enforced origin rules before the proxy runs.
  // Forwarding the browser's Origin header onward made the API's CORS
  // allowlist reject the platform preview host on every call. The proxy
  // is a trusted hop, so it drops the header instead of relaying a
  // foreign origin to a service that was never asked by the browser.
  const sameOriginHop = (proxy) => {
    proxy.on("proxyReq", (proxyReq) => {
      proxyReq.removeHeader("origin");
    });
  };

  return {
    plugins: [react()],
    server: {
      host: "0.0.0.0",
      port: 5173,
      strictPort: false,
      // the preview host is proxied by the platform
      allowedHosts: true,
      proxy: {
        "/api": {
          target,
          changeOrigin: true,
          secure: false,
          configure: sameOriginHop,
        },
        "/uploads": {
          target,
          changeOrigin: true,
          secure: false,
          configure: sameOriginHop,
        },
      },
    },
    preview: {
      host: "0.0.0.0",
      allowedHosts: true,
    },
    build: {
      outDir: "dist",
      sourcemap: false,
      chunkSizeWarningLimit: 1200,
    },
  };
});
