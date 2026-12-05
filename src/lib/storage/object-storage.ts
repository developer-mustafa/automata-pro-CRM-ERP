import { Files, type Body, type FileInfo, type ListResult, type StoredFile, type UploadOptions, type UploadResult } from "files-sdk";
import { neon, type NeonAdapter } from "files-sdk/neon";

const globalForStorage = globalThis as unknown as {
  __neonFiles?: Files<NeonAdapter>;
  __neonFilesBucket?: string;
};

export function getStorageBucketName(): string {
  const bucket = process.env.S3_BUCKET?.trim();
  if (!bucket) {
    throw new Error("S3_BUCKET is not configured in .env.");
  }
  return bucket;
}

export function isObjectStorageConfigured(): boolean {
  return Boolean(
    process.env.S3_BUCKET?.trim() &&
      process.env.AWS_ENDPOINT_URL_S3?.trim() &&
      process.env.AWS_ACCESS_KEY_ID?.trim() &&
      process.env.AWS_SECRET_ACCESS_KEY?.trim()
  );
}

function sanitizeStorageKey(key: string): string {
  const normalized = key.trim().replace(/^\/+/, "");
  if (!normalized || normalized.includes("..")) {
    throw new Error(`Invalid object storage key: ${JSON.stringify(key)}`);
  }
  return normalized;
}

export function getObjectStorage(bucketOverride?: string): Files<NeonAdapter> {
  const bucket = bucketOverride?.trim() || getStorageBucketName();

  if (!bucketOverride && globalForStorage.__neonFiles && globalForStorage.__neonFilesBucket === bucket) {
    return globalForStorage.__neonFiles;
  }

  const client = new Files({
    adapter: neon({
      bucket,
      endpoint: process.env.AWS_ENDPOINT_URL_S3,
      region: process.env.AWS_REGION,
      accessKeyId: process.env.AWS_ACCESS_KEY_ID,
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    }),
  });

  if (!bucketOverride) {
    globalForStorage.__neonFiles = client;
    globalForStorage.__neonFilesBucket = bucket;
  }

  return client;
}

export async function uploadObject(
  key: string,
  body: Body,
  options?: UploadOptions
): Promise<UploadResult> {
  return getObjectStorage().upload(sanitizeStorageKey(key), body, options);
}

export async function downloadObject(key: string): Promise<StoredFile> {
  return getObjectStorage().download(sanitizeStorageKey(key));
}

export async function objectExists(key: string): Promise<boolean> {
  return getObjectStorage().exists(sanitizeStorageKey(key));
}

export async function getPresignedObjectUrl(
  key: string,
  expiresIn = 3600
): Promise<string> {
  return getObjectStorage().url(sanitizeStorageKey(key), { expiresIn });
}

export async function listObjects(
  prefix?: string,
  limit = 100
): Promise<ListResult> {
  return getObjectStorage().list({
    prefix: prefix ? sanitizeStorageKey(prefix) : undefined,
    limit,
  });
}

export async function deleteObject(key: string): Promise<void> {
  await getObjectStorage().delete(sanitizeStorageKey(key));
}

export type { FileInfo, StoredFile, UploadResult };
