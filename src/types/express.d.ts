// src/types/express.d.ts

// This is a "declaration merge" — we're telling TypeScript:
// "Hey, Express's Request object also has these extra properties"

declare namespace Express {
  interface Request {
    user?: {
      sub: string;    // user ID (from JWT "subject" claim)
      role: string;   // "user" or "admin"
    };
  }
}