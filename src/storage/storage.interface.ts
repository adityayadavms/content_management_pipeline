export interface StorageService {
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  getReadUrl(key: string): Promise<string>;
  getDownloadUrl(key: string, filename: string): Promise<string>;
}