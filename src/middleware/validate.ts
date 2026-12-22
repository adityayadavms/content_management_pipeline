// src/middleware/validate.ts

import { Request, Response, NextFunction } from "express";
import { ZodSchema, ZodError, ZodIssue  } from "zod";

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