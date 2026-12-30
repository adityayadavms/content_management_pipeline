import express from "express";
import helmet from "helmet";
import cors from "cors";
import { rateLimit } from "express-rate-limit";
import pinoHttp from "pino-http";
import logger from "./logger";
import { errorHandler } from "./middleware/error-handler";
import { BadRequestError, NotFoundError } from "./errors";
import authRoutes from "./routes/auth.routes";
import { upload } from "./middleware/upload";
import { validateBody } from "./middleware/validate";
import { uploadImageSchema } from "./schemas/image.schema";
import imageRoutes from "./routes/image.routes";
import documentRoutes from "./routes/document.routes";
// Temporary test route — remove after testing

const app = express();

// 1. Security headers
app.use(helmet());

// 2. CORS — allow your three clients
app.use(
  cors({
    origin: [
      "http://localhost:3000",  // React dev server
      "http://localhost:5173",  // Vite dev server
    ],
    methods: ["GET", "POST", "PUT", "DELETE"],
  })
);

// 3. Rate limiting — 100 requests per 15 minutes per IP
app.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 100,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Too many requests, please try again later" },
  })
);

// 4. JSON body parser with size cap (2MB default, upload endpoint will override)
app.use(express.json({ limit: "2mb" }));

// 5. Structured request logging
app.use(
  pinoHttp({
    logger,
    genReqId: (req) =>
      req.headers["x-request-id"]?.toString() ?? crypto.randomUUID(),
  })
);

// --- Routes ---

app.get("/healthz", (_req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

app.use(authRoutes);
app.use(imageRoutes);
app.use(documentRoutes);

// --- Test route (remove later) ---
app.get("/test-error", () => {
  throw new BadRequestError("This is a test error");
});

// --- Catch-all 404 for unknown routes ---
app.use((_req, _res, next) => {
  next(new NotFoundError("Route not found"));
});

// --- Error handler (MUST be last) ---
app.use(errorHandler);

export default app;