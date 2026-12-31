// Central environment configuration
// Reads from process.env, falls back to local dev defaults
//
// WHY THIS FILE EXISTS:
// In development, you use MinIO (Docker Compose) for object storage.
// In production (Render), you use Supabase Storage (S3-compatible).
// Both speak the S3 protocol — this config lets the same code work
// with either one, controlled entirely by environment variables.
//
// HOW IT WORKS:
// - S3_ENDPOINT is checked first (cloud/production style)
// - If not set, falls back to building endpoint from MINIO_ENDPOINT + MINIO_PORT (local dev style)
// - forcePathStyle: MinIO needs true, Supabase needs false

export const config = {
  // Database
  databaseUrl:
    process.env.DATABASE_URL ||
    "postgresql://postgres:postgres@localhost:5432/image_pipeline_db",

  // S3-compatible storage (MinIO locally, Supabase Storage in cloud)
  storage: {
    // Cloud: set S3_ENDPOINT directly (e.g. https://ref.supabase.co/storage/v1/s3)
    // Local: falls back to building from MINIO_ENDPOINT + MINIO_PORT
    endpoint:
      process.env.S3_ENDPOINT ||
      `http://${process.env.MINIO_ENDPOINT || "localhost"}:${process.env.MINIO_PORT || "9000"}`,

    region: process.env.S3_REGION || "us-east-1",

    bucket:
      process.env.S3_BUCKET ||
      process.env.MINIO_BUCKET ||
      "images",

    accessKey:
      process.env.S3_ACCESS_KEY ||
      process.env.MINIO_ACCESS_KEY ||
      "dev",

    secretKey:
      process.env.S3_SECRET_KEY ||
      process.env.MINIO_SECRET_KEY ||
      "devsecret",

    // MinIO needs path-style URLs: http://localhost:9000/bucket/key
    // Supabase needs virtual-hosted style: https://bucket.endpoint/key
    // Default is true (local dev). Set S3_FORCE_PATH_STYLE=false for Supabase.
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== "false",
  },

  // Server
  port: parseInt(process.env.PORT || "3000", 10),

  // JWT
  jwtSecret:
    process.env.JWT_SECRET || "dev-secret-change-in-prod",
};