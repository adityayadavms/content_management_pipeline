import "dotenv/config";
import app from "./app";
import logger from "./logger";
import { MinioStorage } from "./storage/minio.storage";

const PORT = parseInt(process.env.PORT || "3000", 10);

const storage = new MinioStorage();

storage.ensureBucket().then(() => {
  app.listen(PORT, () => {
    logger.info({ port: PORT, env: process.env.NODE_ENV }, "Server started");
  });
}).catch((err) => {
  logger.fatal(err, "Failed to initialize storage");
  process.exit(1);
});