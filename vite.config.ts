// Config Vite pour TanStack Start sur Node (import Manus du dépôt projet-001).
// Remplace @lovable.dev/vite-tanstack-config par les mêmes plugins explicites :
// tsconfig paths, Tailwind CSS 4, TanStack Start (server entry src/server.ts),
// Nitro en preset node-server, React. Le serveur écoute sur PORT.
import { defineConfig } from "vite";
import tsconfigPaths from "vite-tsconfig-paths";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { nitro } from "nitro/vite";
import viteReact from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    port: Number(process.env.PORT) || 3000,
    host: true,
    strictPort: true,
  },
  plugins: [
    tsconfigPaths({ projects: ["./tsconfig.json"] }),
    tailwindcss(),
    tanstackStart({
      server: { entry: "server" },
    }),
    nitro({ preset: "node-server" }),
    viteReact(),
  ],
});
