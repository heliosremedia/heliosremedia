import { S3Client } from "@aws-sdk/client-s3";
import { getLocalS3Profile, requireStorageSetting } from "./r2-config.ts";

const localProfile = getLocalS3Profile();

export const r2Config = {
  get bucketName() {
    return localProfile?.bucketName ?? requireStorageSetting(process.env, "R2_BUCKET_NAME");
  },
  get publicUrl() {
    return localProfile?.publicUrl
      ?? requireStorageSetting(process.env, "R2_PUBLIC_URL").replace(/\/+$/, "");
  },
};

export const r2Client = new S3Client({
  region: localProfile ? "us-east-1" : "auto",
  forcePathStyle: Boolean(localProfile),
  endpoint: async () => {
    const url = localProfile?.endpoint ?? new URL(
      `https://${requireStorageSetting(process.env, "R2_ACCOUNT_ID")}.r2.cloudflarestorage.com`,
    );
    return {
      protocol: url.protocol,
      hostname: url.hostname,
      port: url.port ? Number(url.port) : undefined,
      path: url.pathname,
    };
  },
  credentials: async () => ({
    accessKeyId: requireStorageSetting(process.env, localProfile ? "R2_LOCAL_ACCESS_KEY_ID" : "R2_ACCESS_KEY_ID"),
    secretAccessKey: requireStorageSetting(process.env, localProfile ? "R2_LOCAL_SECRET_ACCESS_KEY" : "R2_SECRET_ACCESS_KEY"),
  }),
});
