import { ErrorRequestHandler } from "express";
import { AppError } from "../errors";
import { ValidationError } from "./validate";
import { ImageValidationError } from "../services/image.service";
import { DocumentValidationError } from "./document-validator";
export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  // If it's one of our known errors, use its status code
  if (err instanceof ValidationError) {
    res.status(400).json({
      error: err.message,
      details: err.details,
    });
    return;
  }
  
  if (err instanceof ImageValidationError) {
    res.status(400).json({ error: err.message });
    return;
  }

  if (err instanceof DocumentValidationError) {   // NEW
      res.status(400).json({error : err.message});  
      return;                               
  }
  
  if (err instanceof AppError) {
    req.log.warn({ err }, err.message);
    res.status(err.statusCode).json({
      error: err.message,
    });
    return;
  }

  // Unexpected error — log the full stack, return generic 500
  req.log.error({ err }, "Unhandled error");
  res.status(500).json({
    error:
      process.env.NODE_ENV === "production"
        ? "Internal server error"
        : err.message,
  });
};