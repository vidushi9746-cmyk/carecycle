import "dotenv/config";
import { createServer } from "http";
import { startPushLoop } from "../push.js";
import { createApiApp } from "./app.js";
import { serveStatic, setupVite } from "./vite.js";
async function startServer() {
  const app = createApiApp();
  const server = createServer(app);
  if (process.env.NODE_ENV === "development") await setupVite(app, server);
  else serveStatic(app);
  const port = Number(process.env.PORT || "3000");
  server.on("error", error => { console.error("Server failed:", error.message); process.exit(1); });
  server.listen(port, "0.0.0.0", () => {
    console.log(`Server listening on port ${port}`);
    // Long-running hosts can sweep in-process; on Vercel the cron route does it.
    if (!process.env.VERCEL) startPushLoop();
  });
}
startServer().catch(error => { console.error(error); process.exit(1); });
