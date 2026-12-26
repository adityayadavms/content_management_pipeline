// src/middleware/validate.ts

import { Request, Response, NextFunction } from "express";
import { ZodSchema, ZodError, ZodIssue } from "zod";

// ─── validateBody ─────────────────────────────────────────────────
// Factory function: takes a Zod schema, returns middleware
// Works for ANY schema, not just image uploads

export const validateBody = (schema: ZodSchema) => {
  return (req: Request, _res: Response, next: NextFunction): void => {
    try {
      // parse() does two things:
      // 1. Validates the data matches the schema
      // 2. Returns the PARSED data (stripped of extra fields)
      const parsed = schema.parse(req.body);

      // Replace req.body with the parsed (clean) data
      // This strips any extra fields the client sneaked in
      req.body = parsed;

      next();
    } catch (err) {
      if (err instanceof ZodError) {
        // Zod gives us detailed error info — format it nicely
        const details = err.issues.map((e: ZodIssue) => ({
          field: e.path.join("."),
          message: e.message,
        }));

        // We throw our own error so it goes through our error handler
        const validationError = new ValidationError(details);
        next(validationError);
        return;
      }
      next(err);
    }
  };
};

// ─── validateParams ───────────────────────────────────────────────
// Same pattern as validateBody, but validates req.params (route params)
// Used for GET /images/:id — ensures :id is a valid UUID before
// it ever reaches the service layer

export const validateParams = (schema: ZodSchema) => {
  return (req: Request, _res: Response, next: NextFunction): void => {
    try {
      const parsed = schema.parse(req.params);

      // Merge parsed values back into req.params
      // (Express keeps req.params as a plain object, so Object.assign works)
      Object.assign(req.params, parsed);

      next();
    } catch (err) {
      if (err instanceof ZodError) {
        const details = err.issues.map((e: ZodIssue) => ({
          field: e.path.join("."),
          message: e.message,
        }));
        next(new ValidationError(details));
        return;
      }
      next(err);
    }
  };
};

// ─── validateQuery ────────────────────────────────────────────────
// Same pattern, but validates req.query (query string parameters)
// Used for ?w=320 — ensures only valid variant widths get through
// Unlike params, query values are optional, so the schema uses .optional()

// ─── validateQuery ────────────────────────────────────────────────
// Same pattern, but validates req.query (query string parameters)
// Used for ?w=320 — ensures only valid variant widths get through
// Unlike params, query values are optional, so the schema uses .optional()

export const validateQuery = (schema: ZodSchema) => {
  return (req: Request, _res: Response, next: NextFunction): void => {
    try {
      const parsed = schema.parse(req.query);

      Object.assign(req.query, parsed);

      next();
    } catch (err) {
      if (err instanceof ZodError) {
        const details = err.issues.map((e: ZodIssue) => ({
          field: e.path.join("."),
          message: e.message,
        }));
        next(new ValidationError(details));
        return;
      }
      next(err);
    }
  };
};

// ─── ValidationError ──────────────────────────────────────────────
// A custom error class for validation failures
export class ValidationError extends Error {
  public statusCode = 400;
  public details: { field: string; message: string }[];

  constructor(details: { field: string; message: string }[]) {
    super("Validation failed");
    this.name = "ValidationError";
    this.details = details;
  }
}