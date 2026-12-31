import {
  S3Client,
  PutObjectCommand,
  CreateBucketCommand,
  HeadBucketCommand,
  GetObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import logger from "../logger";
import { StorageService } from "./storage.interface";
import { config } from "../config/env";

export class MinioStorage implements StorageService {
  private client: S3Client;
  private bucket: string;

  constructor() {
    this.bucket = config.storage.bucket;

    this.client = new S3Client({
      endpoint: config.storage.endpoint,
      region: config.storage.region,
      credentials: {
        accessKeyId: config.storage.accessKey,
        secretAccessKey: config.storage.secretKey,
      },
      forcePathStyle: config.storage.forcePathStyle,
    });

    logger.info(
      {
        endpoint: config.storage.endpoint,
        bucket: this.bucket,
        forcePathStyle: config.storage.forcePathStyle,
      },
      "S3 client initialized"
    );
  }

  async ensureBucket(): Promise<void> {
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
      logger.debug({ bucket: this.bucket }, "Bucket exists");
    } catch {
      // On Supabase, buckets are created via dashboard — not via S3 API.
      // This will work for MinIO locally but may fail on Supabase.
      // That's fine — the bucket already exists in Supabase (you created it in Step 2).
      try {
        logger.info({ bucket: this.bucket }, "Creating bucket");
        await this.client.send(
          new CreateBucketCommand({ Bucket: this.bucket })
        );
      } catch (createErr) {
        logger.warn(
          { bucket: this.bucket, error: createErr },
          "Could not create bucket — it may already exist in cloud storage"
        );
      }
    }
  }

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
      })
    );
    logger.debug({ key, contentType, size: body.length }, "Object stored");
  }

  async getReadUrl(key: string): Promise<string> {
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: key,
    });
    return getSignedUrl(this.client, command, { expiresIn: 3600 });
  }

  async getDownloadUrl(key: string, filename: string): Promise<string> {
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ResponseContentDisposition: `attachment; filename="${filename}"`,
    });
    return getSignedUrl(this.client, command, { expiresIn: 3600 });
  }
}