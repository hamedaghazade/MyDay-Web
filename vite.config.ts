import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // GitHub Pages serves this project from /MyDay-Web/, not the domain root.
  base: "/MyDay-Web/",
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("/node_modules/")) return;
          if (id.includes("/node_modules/@firebase/firestore") || id.includes("/node_modules/firebase/firestore")) return "firebase-firestore";
          if (id.includes("/node_modules/@firebase/auth") || id.includes("/node_modules/firebase/auth")) return "firebase-auth";
          if (id.includes("/node_modules/@firebase/")) return "firebase-core";
          if (id.includes("/node_modules/react/") || id.includes("/node_modules/react-dom/") || id.includes("/node_modules/scheduler/")) return "react-vendor";
          if (id.includes("/node_modules/lucide-react/")) return "icon-vendor";
        },
      },
    },
  },
});
