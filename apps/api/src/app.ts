import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { config } from "./config.js";
import { errorHandler } from "./middleware/error.js";
import attachmentsRouter from "./routes/attachments.js";
import authRouter from "./routes/auth.js";
import chatRouter from "./routes/chat.js";
import conversationsRouter from "./routes/conversations.js";
import modelsRouter from "./routes/models.js";
import providersRouter from "./routes/providers.js";
import settingsRouter from "./routes/settings.js";
import shareRouter from "./routes/share.js";
import usageRouter from "./routes/usage.js";

export function createApp() {
  const app = express();

  app.set("trust proxy", 1);
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: "same-site" },
    })
  );

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (config.corsOrigins.includes(origin)) return callback(null, true);
        return callback(new Error("CORS origin disallowed"));
      },
      credentials: true,
    })
  );

  app.use(cookieParser());
  app.use(express.json({ limit: "2mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({
      status: "ok",
      service: "omnichat-api",
      timestamp: new Date().toISOString(),
    });
  });

  app.use("/api/auth", authRouter);
  app.use("/api/conversations", conversationsRouter);
  app.use("/api/chat", chatRouter);
  app.use("/api/providers", providersRouter);
  app.use("/api/models", modelsRouter);
  app.use("/api/usage", usageRouter);
  app.use("/api/settings", settingsRouter);
  app.use("/api/attachments", attachmentsRouter);
  app.use("/api/share", shareRouter);

  app.use("/api/{*splat}", (_req, res) => {
    res.status(404).json({ error: { code: "NOT_FOUND", message: "API endpoint not found." } });
  });

  app.use(errorHandler);
  return app;
}
