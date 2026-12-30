# Content Management Pipeline

A small, type-safe image and document ingestion service. It validates and
deduplicates image and document uploads, processes image assets into responsive
WebP variants, extracts document metadata, enforces format-specific content
limits, and stores assets and metadata in MinIO and PostgreSQL.

The service is written in Node.js with TypeScript and Express. It is intended as
the image-processing backend for a web application that already manages
authentication and ownership, rather than as a complete end-user image platform.

## Features

- JWT-based authentication and role authorization
- Multipart image uploads with a 10 MB limit
- Multipart document uploads with a 20 MB limit
- Real file-type validation using magic bytes
- Content-addressed deduplication with SHA-256 checksums
- Responsive WebP variants at 320, 640, and 1080 pixels wide
- EXIF/GPS metadata stripping
- BlurHash placeholder generation
- PDF, DOC, DOCX, PPTX, CSV, and TXT document support
- Format-specific metadata extraction and content-limit enforcement
- Presigned document download URLs with attachment filenames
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
| Document parsing | pdf-parse, officeparser |
| Office archive parsing | JSZip |
| Database | PostgreSQL 16 |
| ORM | Prisma 7 |
| Object storage | MinIO / S3 API |
| Logging | Pino and pino-pretty |

## How It Works

### Image Upload Pipeline

An image upload is processed in the following order:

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

### Document Upload Pipeline

A document upload is processed in the following order:

1. The API authenticates the request and verifies the JWT role.
2. Multer reads a single multipart file into memory with a 20 MB limit.
3. Zod validates `ownerType` and `ownerId`.
4. The document validator identifies the actual format using PDF/DOC magic
   bytes, ZIP internals for DOCX/PPTX, or UTF-8 and filename heuristics for
   CSV/TXT.
5. A SHA-256 checksum is calculated. If the checksum already belongs to the
   same owner, the existing document is returned with `deduplicated: true`.
6. Otherwise, format-specific metadata is extracted.
7. The extracted metadata is checked against the configured content limits.
8. The original document bytes are uploaded to MinIO only after all checks pass.
9. PostgreSQL stores the document ID, original name, MIME type, extension, size,
   owner, storage key, and extracted metadata.

Document files are stored as:

```text
<ownerType>/<ownerId>/<sha256-checksum>/original.<extension>
```

For example:

```text
course/0a8f3f3a-.../<checksum>/original.pdf
```

## Repository Structure

```text
.
├── prisma/
│   ├── migrations/
│   │   ├── 20261220221231_init_image_asset/
│   │   │   └── migration.sql
│   │   └── 20261228194218_add_document_assets/
│   │       └── migration.sql
│   └── schema.prisma          # ImageAsset and DocumentAsset models
├── src/
│   ├── controllers/           # HTTP request/response handling
│   ├── lib/                   # Shared Prisma client setup
│   ├── middleware/            # Auth, authorization, validation, uploads, errors
│   ├── repositories/          # Prisma database queries
│   ├── routes/                # Express route definitions
│   ├── schemas/               # Zod request schemas
│   ├── document/              # Metadata extraction and content limits
│   ├── services/              # Image/document validation, processing, and ingestion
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
git clone https://github.com/adityayadavms/content_management_pipeline.git
cd content_management_pipeline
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
| `MINIO_BUCKET` | No | `images` | Bucket used for image variants and documents |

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

### Upload a Document

```bash
curl -X POST http://localhost:3000/documents \
  -H "Authorization: Bearer YOUR_JWT" \
  -F "document=@./report.pdf" \
  -F "ownerType=course" \
  -F "ownerId=00000000-0000-4000-8000-000000000001"
```

The multipart file field is named `document`. `ownerType` and `ownerId` use the
same ownership values as image uploads: `user`, `course`, `assignment`, or
`platform`, with `ownerId` as a UUID.

Supported document formats:

- PDF (`.pdf`)
- Legacy Word (`.doc`)
- Word Open XML (`.docx`)
- PowerPoint Open XML (`.pptx`)
- CSV (`.csv`)
- Plain text (`.txt`)

Password-protected PDF, DOC, DOCX, and PPTX files are rejected. Corrupt OOXML
ZIP archives are also rejected. The upload limit is 20 MB.

Successful response:

```json
{
  "id": "generated-document-id",
  "checksum": "sha256-checksum",
  "mimeType": "application/pdf",
  "originalName": "report.pdf",
  "extension": "pdf",
  "size": 1048576,
  "ownerType": "course",
  "ownerId": "00000000-0000-4000-8000-000000000001",
  "metadata": {
    "pages": 12,
    "author": null,
    "title": "Quarterly Report",
    "creator": "Example PDF Writer",
    "textLength": 18420
  },
  "deduplicated": false,
  "createdAt": "2026-12-28T19:42:18.000Z"
}
```

Repeated uploads of identical file bytes for the same owner return HTTP 200 and
`deduplicated: true`; a new document ingestion returns HTTP 201.

Metadata is format-dependent:

| MIME type | Extracted metadata |
| --- | --- |
| PDF | `pages`, `author`, `title`, `creator`, `textLength` |
| DOC/DOCX | `wordCount`, `textLength`, `paragraphCount` |
| PPTX | `slideCount`, `textLength`, `wordCount` |
| CSV | `rowCount`, `columnCount`, `columns` |
| TXT | `lineCount`, `wordCount`, `charCount`, `encoding` |

Documents are checked before upload against these default content limits:

| Format | Limit |
| --- | --- |
| PDF | 50 pages |
| DOC/DOCX | 25,000 words |
| PPTX | 50 slides |
| CSV | 50,000 rows |
| TXT | 25,000 words and 500,000 characters |

If metadata extraction fails, the upload is allowed but the metadata field may
be `null`; content-limit checks are skipped for that upload.

### Retrieve a Document

```bash
curl http://localhost:3000/documents/00000000-0000-4000-8000-000000000002 \
  -H "Authorization: Bearer YOUR_JWT"
```

The `:id` path parameter must be a document UUID. The response contains the
stored metadata and a presigned download URL valid for one hour:

```json
{
  "id": "00000000-0000-4000-8000-000000000002",
  "checksum": "sha256-checksum",
  "mimeType": "application/pdf",
  "originalName": "report.pdf",
  "extension": "pdf",
  "size": 1048576,
  "ownerType": "course",
  "ownerId": "00000000-0000-4000-8000-000000000001",
  "metadata": {
    "pages": 12,
    "author": null,
    "title": "Quarterly Report",
    "creator": "Example PDF Writer",
    "textLength": 18420
  },
  "downloadUrl": "http://localhost:9000/images/<presigned-object-url>",
  "createdAt": "2026-12-28T19:42:18.000Z"
}
```

The download response asks the browser to save the file using the sanitized
original filename. Unknown document IDs return HTTP 404.

### Other Endpoints

| Method | Path | Authentication | Purpose |
| --- | --- | --- | --- |
| `GET` | `/healthz` | No | Basic liveness response |
| `POST` | `/auth/test-token` | No, development only | Create a short-lived test JWT |
| `POST` | `/images` | Bearer JWT, `user` or `admin` | Upload and ingest an image |
| `POST` | `/documents` | Bearer JWT, `user` or `admin` | Upload and ingest a document |
| `GET` | `/documents/:id` | Bearer JWT, `user` or `admin` | Get metadata and a presigned download URL |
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
- Image deduplication is global to the image asset table.
- Document deduplication is scoped to the checksum, `ownerType`, and `ownerId`.
- Document type detection uses file contents rather than the client-reported MIME
  type.
- Document metadata is extracted before storage upload, and rejected content
  never reaches MinIO.
- Presigned document download URLs expire after one hour.
- The service creates the configured MinIO bucket on startup if it does not
  exist.
- CORS currently allows `http://localhost:3000` and
  `http://localhost:5173`.

## Testing

No automated test suite or test runner is currently configured in
`package.json`. At minimum, contributors should run a build and exercise:

```bash
npm run build
curl http://localhost:3000/healthz
```

Then verify valid uploads, invalid MIME types, missing JWTs, invalid UUID
fields, duplicate uploads, document metadata extraction, content-limit
rejections, document retrieval, and unknown routes.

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
