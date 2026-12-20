import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { apiRateLimiter } from "./middlewares/rateLimiter.middleware.js";
import { errorHandler } from "./middlewares/error.middleware.js";
import { ApiError } from "./utils/ApiError.js";
import { ApiResponse } from "./utils/ApiResponse.js";

// Route imports
import userRouter from "./routes/user.routes.js";
import videoRouter from "./routes/video.routes.js";
import subscriptionRouter from "./routes/subscription.routes.js";
import likeRouter from "./routes/like.routes.js";
import commentRouter from "./routes/comment.routes.js";
import playlistRouter from "./routes/playlist.routes.js";
import watchHistoryRouter from "./routes/watchHistory.routes.js";
import dashboardRouter from "./routes/dashboard.routes.js";

const app = express();

app.set("trust proxy", 1);
app.use(helmet());

const allowedOrigins = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(",").map((o) => o.trim().replace(/\/$/, ""))
  : [];

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new ApiError(403, `CORS blocked for origin: ${origin}`));
    },
    credentials: true,
  })
);

app.use("/api", apiRateLimiter);
app.use(express.json({ limit: "16kb" }));
app.use(express.urlencoded({ extended: true, limit: "16kb" }));
app.use(express.static("public"));
app.use(cookieParser());

// Root & Health check (handles Render HEAD / and GET / probes)
app.get("/", (req, res) => {
  res
    .status(200)
    .json(new ApiResponse(200, { status: "ok" }, "SApp API is running"));
});

app.get("/api/v1/health", (req, res) => {
  res.status(200).json(new ApiResponse(200, { status: "ok" }, "Server is healthy"));
});

// Mount routes (keep /api/v1/user for backward compatibility alongside /api/v1/users)
app.use("/api/v1/user", userRouter);
app.use("/api/v1/users", userRouter);
app.use("/api/v1/videos", videoRouter);
app.use("/api/v1/subscriptions", subscriptionRouter);
app.use("/api/v1/likes", likeRouter);
app.use("/api/v1/comments", commentRouter);
app.use("/api/v1/playlists", playlistRouter);
app.use("/api/v1/history", watchHistoryRouter);
app.use("/api/v1/dashboard", dashboardRouter);

// 404 handler for unmatched routes
app.use((req, res, next) => {
  next(new ApiError(404, `Route not found: ${req.method} ${req.originalUrl}`));
});

// Centralized error handler
app.use(errorHandler);

export { app };
