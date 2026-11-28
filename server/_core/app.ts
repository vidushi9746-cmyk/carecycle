import express from "express";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { appRouter } from "../routers.js";
import { registerCronRoutes } from "../alerts.js";
import { registerPushRoutes } from "../push.js";
import { registerFileRoutes } from "../storage.js";
import { createContext } from "./context.js";
import { ENV } from "./env.js";

/** Builds the API app (shared by the local server and the Vercel function). */
export function createApiApp() {
  const app = express();
  app.set("trust proxy", true);
  app.use(express.json({ limit: "5mb" }));
  app.use(express.urlencoded({ limit: "5mb", extended: true }));
  app.get("/api/health", (_req, res) => {
    const missing = [
      !ENV.databaseUrl && "DATABASE_URL (connect Neon under Vercel Storage)",
      !ENV.cookieSecret && "JWT_SECRET",
      !ENV.aiApiKey && "AI_API_KEY",
      !ENV.cronSecret && "CRON_SECRET",
    ].filter(Boolean);
    res.json({ status: missing.length ? "needs-setup" : "ok", provider: ENV.aiProvider, missing });
  });
  registerFileRoutes(app);
  registerCronRoutes(app);
  registerPushRoutes(app);
  app.use("/api/trpc", createExpressMiddleware({ router: appRouter, createContext }));
  return app;
}
