import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

/** A short fingerprint of every model and texture, so that browsers can keep them until they change. */
const folder = new URL("./public/assets/", import.meta.url);
const versions = Object.fromEntries(readdirSync(folder).map((n) => [n, createHash("sha256").update(readFileSync(new URL(n, folder))).digest("hex").slice(0, 8)]));

export default defineConfig({ define: { __ASSETS__: JSON.stringify(versions) }, plugins: [react()], server: { port: 5173, host: true }, build: { chunkSizeWarningLimit: 1500 } });
