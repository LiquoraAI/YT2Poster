import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  base: "/yt/",
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/yt/api": {
        target: "http://127.0.0.1:8765",
        rewrite: (path) => path.replace(/^\/yt/, ""),
      },
    },
  },
});
