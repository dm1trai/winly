import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  publicDir: path.resolve(__dirname, "../../assets/public"),
  base: "./",
  build: {
    outDir: "dist",
    emptyOutDir: true,
    target: "chrome140",
  },
  server: { port: 5174, strictPort: true },
});
