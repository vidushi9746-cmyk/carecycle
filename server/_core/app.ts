import express from "express";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { appRouter } from "../routers.js";
import { registerCronRoutes } from "../alerts.js";
import { registerPushRoutes } from "../push.js";
import { registerFileRoutes } from "../storage.js";
import { createContext } from "./context.js";

/** Builds the API app (shared by the local server and the Vercel function). */
export function createApiApp() {
  const app = express();
  app.set("trust proxy", true);
  app.use(express.json({ limit: "5mb" }));
  app.use(express.urlencoded({ limit: "5mb", extended: true }));
  app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
  registerFileRoutes(app);
  registerCronRoutes(app);
  registerPushRoutes(app);
  app.use("/api/trpc", createExpressMiddleware({ router: appRouter, createContext }));
  return app;
}
