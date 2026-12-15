/**
 * Private object storage for résumés (ADR 0015). The S3 implementation works with RustFS locally
 * and Cloudflare R2 in production; tests use the in-memory one.
 */
import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

export interface StoredObject {
  readonly bytes: Uint8Array;
  readonly contentType: string;
}

export interface ObjectStorage {
  put(key: string, bytes: Uint8Array, contentType: string): Promise<void>;
  /** The object, or undefined if it doesn't exist. */
  get(key: string): Promise<StoredObject | undefined>;
  /** Deleting a missing object is not an error. */
  delete(key: string): Promise<void>;
  /** A GET link that works without credentials until it expires. */
  signedUrl(key: string, options: { expiresInSeconds: number; fileName: string }): Promise<string>;
}

export interface S3Settings {
  readonly endpoint?: string | undefined;
  readonly region: string;
  readonly bucket: string;
  readonly accessKeyId: string;
  readonly secretAccessKey: string;
}

/** `attachment; filename="…"` with a safe ASCII fallback and the UTF-8 name (RFC 6266). */
export function attachmentHeader(fileName: string): string {
  const ascii = fileName.replace(/[^\x20-\x7e]|["\\]/gu, '_');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

export function createS3Storage(settings: S3Settings): ObjectStorage & {
  ensureBucket(): Promise<void>;
} {
  const client = new S3Client({
    region: settings.region,
    ...(settings.endpoint === undefined ? {} : { endpoint: settings.endpoint }),
    // RustFS and most S3-compatible stores address buckets by path, not subdomain.
    forcePathStyle: settings.endpoint !== undefined,
    credentials: { accessKeyId: settings.accessKeyId, secretAccessKey: settings.secretAccessKey },
  });
  const Bucket = settings.bucket;
  return {
    async put(key, bytes, contentType) {
      await client.send(
        new PutObjectCommand({ Bucket, Key: key, Body: bytes, ContentType: contentType }),
      );
    },
    async get(key) {
      try {
        const object = await client.send(new GetObjectCommand({ Bucket, Key: key }));
        if (object.Body === undefined) return undefined;
        return {
          bytes: await object.Body.transformToByteArray(),
          contentType: object.ContentType ?? 'application/octet-stream',
        };
      } catch (error) {
        if ((error as { name?: string }).name === 'NoSuchKey') return undefined;
        throw error;
      }
    },
    async delete(key) {
      await client.send(new DeleteObjectCommand({ Bucket, Key: key }));
    },
    signedUrl(key, options) {
      return getSignedUrl(
        client,
        new GetObjectCommand({
          Bucket,
          Key: key,
          ResponseContentDisposition: attachmentHeader(options.fileName),
        }),
        { expiresIn: options.expiresInSeconds },
      );
    },
    /** Creates the bucket if it's missing; for local development only. */
    async ensureBucket() {
      try {
        await client.send(new HeadBucketCommand({ Bucket }));
      } catch {
        await client.send(new CreateBucketCommand({ Bucket }));
      }
    },
  };
}

/** In-memory storage for tests; signed URLs point at a fake host. */
export function createMemoryStorage(): ObjectStorage & {
  readonly objects: Map<string, StoredObject>;
} {
  const objects = new Map<string, StoredObject>();
  return {
    objects,
    put(key, bytes, contentType) {
      objects.set(key, { bytes: Uint8Array.from(bytes), contentType });
      return Promise.resolve();
    },
    get(key) {
      return Promise.resolve(objects.get(key));
    },
    delete(key) {
      objects.delete(key);
      return Promise.resolve();
    },
    signedUrl(key, options) {
      const url = new URL(`https://storage.test/${key}`);
      url.searchParams.set('expires', options.expiresInSeconds.toString());
      return Promise.resolve(url.href);
    },
  };
}
