// src/middleware/authorize.ts

import { Request, Response, NextFunction } from "express";
import { ForbiddenError } from "../errors";

// authorize('admin') → returns middleware that only allows admins
// authorize('user', 'admin') → returns middleware that allows both

export const authorize = (...allowedRoles: string[]) => {
  return (req: Request, _res: Response, next: NextFunction): void => {
    // req.user was set by authenticate middleware (which runs BEFORE this)
    const userRole = req.user?.role;

    if (!userRole || !allowedRoles.includes(userRole)) {
      throw new ForbiddenError(
        "You do not have permission to perform this action"
      );
    }

    next();
  };
};