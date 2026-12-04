import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // Relative base so the same build works at a domain root and under /augur/.
  base: "./",
  plugins: [
    react(),
    {
      // GitHub Pages cannot set headers, so the production build carries a <meta> CSP.
      // Not applied in dev: the Vite dev server injects inline scripts.
      name: "augur-csp",
      apply: "build",
      transformIndexHtml: () => [
        {
          tag: "meta",
          injectTo: "head-prepend",
          attrs: {
            "http-equiv": "Content-Security-Policy",
            content: [
              "default-src 'none'",
              "script-src 'self'",
              "style-src 'self'",
              "img-src 'self' data:",
              // Custom OpenAI-compatible endpoints need any https host, or localhost over http.
              "connect-src https: http://localhost:* http://127.0.0.1:* http://[::1]:*",
              "base-uri 'none'",
              "form-action 'none'",
            ].join("; "),
          },
        },
      ],
    },
  ],
  test: {
    globals: true,
  },
});
