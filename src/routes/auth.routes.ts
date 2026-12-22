// src/routes/auth.routes.ts

import { Router, Request, Response } from "express";
import jwt from "jsonwebtoken";
import logger from "../logger";

const router = Router();

// DEV ONLY — Generate test JWTs for development
// This route will NOT exist in production
if (process.env.NODE_ENV !== "production") {
  router.post("/auth/test-token", (req: Request, res: Response) => {
    const { sub, role } = req.body;

    // Default to a test user if no body provided
    const userId = sub || "test-user-001";
    const userRole = role || "user";

    // Only allow our two valid roles
    const validRoles = ["user", "admin"];
    if (!validRoles.includes(userRole)) {
      res.status(400).json({
        error: `Invalid role. Must be one of: ${validRoles.join(", ")}`,
      });
      return;
    }

    const token = jwt.sign(
      { sub: userId, role: userRole },
      process.env.JWT_SECRET as string,
      { expiresIn: "24h" }
    );

    logger.info({ userId, role: userRole }, "Test token generated");

    res.json({
      token,
      note: " DEV ONLY — this endpoint does not exist in production",
      payload: { sub: userId, role: userRole },
    });
  });
}

export default router;