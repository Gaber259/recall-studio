import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { createCloudProxy } from "./dev/cloudProxy.mjs";

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const cloud = command === "serve" && mode === "cloud"
    ? createCloudProxy(env.FLASHCARD_CLOUD_URL || "https://gorgeous-gumption-60de86.netlify.app")
    : null;
  return {
    plugins: [react(), ...(cloud ? [cloud.plugin] : [])],
    server: cloud ? { proxy: cloud.proxy } : {},
  };
});
