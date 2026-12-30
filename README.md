# Content Management Pipeline

A small, type-safe image ingestion service that validates uploads, removes
metadata, generates responsive WebP variants, creates a BlurHash placeholder,
deduplicates repeated files, and stores both the image assets and their metadata
in MinIO and PostgreSQL.

The service is written in Node.js with TypeScript and Express. It is intended as
the image-processing backend for a web application that already manages
authentication and ownership, rather than as a complete end-user image platform.

## Features

- JWT-based authentication and role authorization
- Multipart image uploads with a 10 MB limit
- Real file-type validation using magic bytes
- Content-addressed deduplication with SHA-256 checksums
- Responsive WebP variants at 320, 640, and 1080 pixels wide
- EXIF/GPS metadata stripping
- BlurHash placeholder generation
- S3-compatible object storage using MinIO
- PostgreSQL metadata storage through Prisma 7
- Structured Pino logs and centralized HTTP error responses
- Health and development-only test endpoints

## Tech Stack

| Area | Technology |
| --- | --- |
| Runtime | Node.js |
| Language | TypeScript 7 |
| HTTP API | Express 5 |
| Authentication | JSON Web Tokens |
| Validation | Zod |
| Image processing | Sharp |
| Placeholder | BlurHash |
| File detection | file-type |
| Database | PostgreSQL 16 |
| ORM | Prisma 7 |
| Object storage | MinIO / S3 API |
| Logging | Pino and pino-pretty |

## How It Works

An upload is processed in the following order:

1. The API authenticates the request and verifies the JWT role.
2. Multer reads a single multipart file into memory.
3. Zod validates `ownerType` and `ownerId`.
4. The service checks the file's magic bytes instead of trusting the reported
   MIME type.
5. Sharp and the original image dimensions determine the responsive variants.
6. A SHA-256 checksum is calculated. If that checksum already exists in
   PostgreSQL, the existing asset is returned with `deduplicated: true`.
7. Otherwise, WebP variants are generated and uploaded to MinIO in parallel.
8. A BlurHash is generated for the image.
9. PostgreSQL stores the asset ID, original dimensions, checksum, owner,
   BlurHash, and variant object keys.

Variants are stored under:

```text
<ownerType>/<ownerId>/<sha256-checksum>/<width>.webp
```

For example:

```text
course/0a8f3f3a-.../<checksum>/320.webp
course/0a8f3f3a-.../<checksum>/640.webp
```

The pipeline skips variants wider than the original image, so it never upscales
an image.

## Repository Structure

```text
.
├── prisma/
│   ├── migrations/
│   │   └── 20261220221231_init_image_asset/
│   │       └── migration.sql
│   └── schema.prisma          # ImageAsset model and PostgreSQL mapping
├── src/
│   ├── controllers/           # HTTP request/response handling
│   ├── lib/                   # Shared Prisma client setup
│   ├── middleware/            # Auth, authorization, validation, uploads, errors
│   ├── repositories/          # Prisma database queries
│   ├── routes/                # Express route definitions
│   ├── schemas/               # Zod request schemas
│   ├── services/              # Image validation, processing, and ingestion
│   ├── storage/               # Storage interface and MinIO implementation
│   ├── types/                 # Express type augmentation
│   ├── app.ts                 # Express middleware and route wiring
│   ├── errors.ts              # Application error classes
│   ├── logger.ts              # Shared Pino logger
│   └── server.ts             # Startup and MinIO bucket initialization
├── docker-compose-example.yml # Local PostgreSQL and MinIO services
├── prisma7.config.ts          # Prisma 7 schema and migration configuration
├── package.json               # Scripts and dependencies
└── tsconfig.json              # TypeScript compiler options
```

The `.agents`, `.claude`, and `.windsurf` directories contain editor or AI
assistant skill configuration. They are not required to run the application.

## Prerequisites

- Node.js 20 or newer
- npm 10 or newer
- Docker and Docker Compose
- A PostgreSQL database, or Docker to run the provided local database
- A MinIO instance, or Docker to run the provided local object store

Node.js 20+ is recommended for the Prisma 7 and Sharp toolchain.

## Local Setup

### 1. Clone the repository

```bash
git clone https://github.com/adityayadavms/image_management_pipeline.git
cd image_management_pipeline
```

### 2. Install dependencies

```bash
npm ci
```

### 3. Start PostgreSQL and MinIO

The repository includes a Docker Compose example that uses a custom MinIO image
and persistent Docker volumes:

```bash
cp docker-compose-example.yml docker-compose.yml
docker compose up -d
```

Replace the placeholder credentials in `docker-compose.yml` before starting the
services, especially for any non-local environment.

The default exposed services are:

- PostgreSQL: `localhost:5432`
- MinIO API: `localhost:9000`
- MinIO console: `localhost:9001`

### 4. Create the environment file

Create `.env` in the repository root:

```dotenv
NODE_ENV=development
PORT=3000
JWT_SECRET=replace-with-a-long-random-secret

DATABASE_URL=postgresql://postgres:your-db-password@localhost:5432/your-db-name

MINIO_ENDPOINT=localhost
MINIO_PORT=9000
MINIO_ACCESS_KEY=your-minio-username
MINIO_SECRET_KEY=your-minio-password
MINIO_BUCKET=images
```

Use the same PostgreSQL password and database name that you configured in
`docker-compose.yml`.

Environment variables used by the application:

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `NODE_ENV` | No | `development` | Enables development routes and logging |
| `PORT` | No | `3000` | HTTP server port |
| `JWT_SECRET` | Yes | None | Signs and verifies JWTs |
| `DATABASE_URL` | Yes | None | PostgreSQL connection string |
| `MINIO_ENDPOINT` | Yes for MinIO | None | MinIO or S3-compatible host |
| `MINIO_PORT` | Yes for MinIO | None | MinIO or S3-compatible port |
| `MINIO_ACCESS_KEY` | No | `dev` | MinIO access key |
| `MINIO_SECRET_KEY` | No | `devsecret` | MinIO secret key |
| `MINIO_BUCKET` | No | `images` | Bucket used for image variants |

Do not commit `.env` or real credentials. `.env` is ignored by Git.

### 5. Apply database migrations

```bash
npx prisma generate
npx prisma migrate deploy
```

For an interactive development migration workflow, use:

```bash
npx prisma migrate dev
```

### 6. Start the API

```bash
npm run dev
```

The API listens on `http://localhost:3000` by default.

Verify it with:

```bash
curl http://localhost:3000/healthz
```

Expected response:

```json
{
  "status": "ok",
  "timestamp": "..."
}
```

## API

### Generate a Development Token

This endpoint is available only when `NODE_ENV` is not `production`.

```bash
curl -X POST http://localhost:3000/auth/test-token \
  -H "Content-Type: application/json" \
  -d '{"sub":"test-user-001","role":"user"}'
```

Valid roles are `user` and `admin`.

### Upload an Image

```bash
curl -X POST http://localhost:3000/images \
  -H "Authorization: Bearer YOUR_JWT" \
  -F "file=@./photo.jpg" \
  -F "ownerType=user" \
  -F "ownerId=00000000-0000-4000-8000-000000000001"
```

Supported `ownerType` values:

- `user`
- `course`
- `assignment`
- `platform`

`ownerId` must be a UUID. The service accepts JPEG, PNG, WebP, and GIF bytes.
GIF files are processed and converted to WebP variants; the original GIF is not
stored.

Successful response:

```json
{
  "id": "generated-image-id",
  "checksum": "sha256-checksum",
  "width": 1600,
  "height": 900,
  "blurhash": "LEHV...",
  "variants": {
    "320": "user/owner-id/checksum/320.webp",
    "640": "user/owner-id/checksum/640.webp",
    "1080": "user/owner-id/checksum/1080.webp"
  },
  "deduplicated": false
}
```

Repeated uploads of identical file bytes return HTTP 200 and
`deduplicated: true`; a new asset ingestion returns HTTP 201.

### Other Endpoints

| Method | Path | Authentication | Purpose |
| --- | --- | --- | --- |
| `GET` | `/healthz` | No | Basic liveness response |
| `POST` | `/auth/test-token` | No, development only | Create a short-lived test JWT |
| `POST` | `/images` | Bearer JWT, `user` or `admin` | Upload and ingest an image |
| `GET` | `/test-error` | No | Development error-handler probe |

Unknown routes return a JSON 404 response.

## Error Responses

Most application errors use an `error` field:

```json
{
  "error": "Invalid or expired token"
}
```

Zod validation errors include field-level details:

```json
{
  "error": "Validation failed",
  "details": [
    {
      "field": "ownerId",
      "message": "ownerId must be a valid UUID"
    }
  ]
}
```

## Build and Production Run

Compile the TypeScript application:

```bash
npm run build
```

Run the compiled server:

```bash
npm start
```

Set `NODE_ENV=production`, configure real PostgreSQL and S3-compatible storage,
and provide a strong `JWT_SECRET`. The development test-token route is disabled
in production.

## Development Notes

- Upload files are kept in memory, so request size and concurrent traffic directly
  affect API memory usage.
- Sharp regenerates variants only for variants that do not exceed the original
  width.
- Generated variants are converted to WebP and use quality 80.
- Image metadata is stripped with Sharp's `withMetadata({})`.
- Deduplication is based on checksum and is global to the asset table.
- The service creates the configured MinIO bucket on startup if it does not
  exist.
- CORS currently allows `http://localhost:3000` and
  `http://localhost:5173`.
- The project does not currently expose an endpoint for listing or retrieving
  metadata; `getReadUrl` exists in the storage implementation but is not wired
  into a route.

## Testing

No automated test suite or test runner is currently configured in
`package.json`. At minimum, contributors should run a build and exercise:

```bash
npm run build
curl http://localhost:3000/healthz
```

Then verify valid uploads, invalid MIME types, missing JWTs, invalid UUID
fields, duplicate uploads, and unknown routes.

## Troubleshooting

**Prisma says `DATABASE_URL` is missing**

Create `.env` before running Prisma commands, or export the variable in the
current shell:

```bash
export DATABASE_URL='postgresql://postgres:password@localhost:5432/database'
npx prisma generate
```

**The server cannot connect to MinIO**

Check that `MINIO_ENDPOINT`, `MINIO_PORT`, access credentials, and
`MINIO_BUCKET` match the running container. `localhost` works when the API runs
on the host and MinIO runs in Docker.

**Docker Compose reports a port conflict**

Stop the process using ports 5432, 9000, or 9001, or change the host-side ports
in `docker-compose.yml`.

**The JWT is rejected**

Make sure `JWT_SECRET` is identical to the secret used to sign the token and that
the request sends `Authorization: Bearer <token>`.

## Security

- Use HTTPS and a secret-backed JWT issuer in deployed environments.
- Replace all placeholder database and MinIO credentials.
- Keep JWT secrets outside source control.
- The development test-token endpoint is disabled in production.
- The API applies Helmet security headers and IP-based rate limiting.
- Object keys are derived from validated owner fields and SHA-256 checksums.


The `package.json` declares the ISC license. A separate `LICENSE` file is not
currently included in the repository.
