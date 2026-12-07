import { defineConfig, Plugin } from "vite";
import react from "@vitejs/plugin-react";

function ogCrawlerMiddleware(): Plugin {
  return {
    name: "og-crawler-middleware",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const ua = req.headers["user-agent"] || "";
        const url = (req.url || "").split("?")[0];
        if (
          (url === "/" || url === "/play" || url === "/fun-friday") &&
          /(WhatsApp|facebookexternalhit|Twitterbot|Slackbot|TelegramBot|LinkedInBot)/i.test(ua)
        ) {
          try {
            const upstream = await fetch("http://127.0.0.1:8000/api/og");
            const html = await upstream.text();
            res.statusCode = 200;
            res.setHeader("Content-Type", "text/html; charset=utf-8");
            res.end(html);
            return;
          } catch {
            // fall through to SPA
          }
        }
        next();
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), ogCrawlerMiddleware()],
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8000",
        changeOrigin: true,
      },
      "/uploads": {
        target: "http://127.0.0.1:8000",
        changeOrigin: true,
      },
    },
  },
  preview: {
    host: true,
    port: 5173,
    strictPort: true,
  },
});
