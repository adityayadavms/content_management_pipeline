// src/middleware/authenticate.ts

import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { UnauthorizedError } from "../errors";
import logger from "../logger";

// What the decoded JWT payload looks like
interface JwtPayload {
  sub: string;
  role: string;
}

export const authenticate = (
  req: Request,
  _res: Response,
  next: NextFunction
): void => {
  // 1. Grab the Authorization header
  const authHeader = req.headers.authorization;

  // 2. Check it exists and has the right format
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    throw new UnauthorizedError("Missing or malformed Authorization header");
  }

  // 3. Extract the token (everything after "Bearer ")
  const token = authHeader.split(" ")[1];

  try {
    // 4. Verify the signature + decode the payload
    const decoded = jwt.verify(
      token,
      process.env.JWT_SECRET as string
    ) as JwtPayload;

    // 5. Attach user info to the request object
    req.user = {
      sub: decoded.sub,
      role: decoded.role,
    };

    logger.debug({ userId: decoded.sub, role: decoded.role }, "Authenticated");

    // 6. Pass control to the next middleware/handler
    next();
  } catch (err) {
    // jwt.verify throws if: token expired, signature invalid, malformed
    throw new UnauthorizedError("Invalid or expired token");
  }
};