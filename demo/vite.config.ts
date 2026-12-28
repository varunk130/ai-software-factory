import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// Live building needs "npm start". This development server shows only the recordings.
export default defineConfig({ base: "./", plugins: [react()], test: { include: ["tests/**/*.test.ts"] } });
