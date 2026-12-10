import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
// allowedHosts: true lets the app be opened through a forwarded port or tunnel (any host name). Nothing is sent anywhere by the app itself.
export default defineConfig({ plugins: [react()], base: "./", server: { allowedHosts: true }, preview: { allowedHosts: true }, test: { environment: "node", include: ["src/**/*.test.ts"] } });
