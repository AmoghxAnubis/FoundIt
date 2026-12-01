import { defineConfig } from "vite";

export default defineConfig({
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    proxy: { "/match": "http://127.0.0.1:8080", "/desk": "http://127.0.0.1:8080" }
  }
});
