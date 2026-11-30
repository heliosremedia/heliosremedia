import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  CreateBucketCommand,
  DeleteObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
} from "@aws-sdk/client-s3";
import { getLocalS3Profile } from "../lib/r2-config.ts";
import { r2Client } from "../lib/r2.ts";
import { createPresignedDownloadUrl, createPresignedUploadUrl } from "../lib/r2-upload.ts";

const profile = getLocalS3Profile();
assert.ok(profile, "Set R2_LOCAL_ENDPOINT and the other local S3 fixture settings first.");

const Bucket = profile.bucketName;
const Key = `phase2-smoke/${randomUUID()}.txt`;
const ContentType = "text/plain";
const body = Buffer.from("Helios disposable storage fixture");

try {
  await r2Client.send(new HeadBucketCommand({ Bucket }));
} catch (error) {
  if (error.$metadata?.httpStatusCode !== 404) throw error;
  await r2Client.send(new CreateBucketCommand({ Bucket }));
}

try {
  const uploadUrl = await createPresignedUploadUrl(Key, ContentType);
  assert.equal(new URL(uploadUrl).origin, profile.endpoint.origin);
  const upload = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "content-type": ContentType },
    body,
    redirect: "error",
  });
  assert.ok(upload.ok, `Presigned PUT returned HTTP ${upload.status}`);

  const metadata = await r2Client.send(new HeadObjectCommand({ Bucket, Key }));
  assert.equal(metadata.ContentLength, body.length);
  assert.equal(metadata.ContentType, ContentType);

  const downloadUrl = await createPresignedDownloadUrl(Key);
  assert.equal(new URL(downloadUrl).origin, profile.endpoint.origin);
  const download = await fetch(downloadUrl, { redirect: "error" });
  assert.ok(download.ok, `Presigned GET returned HTTP ${download.status}`);
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), body);
} finally {
  await r2Client.send(new DeleteObjectCommand({ Bucket, Key }));
}

await assert.rejects(
  r2Client.send(new HeadObjectCommand({ Bucket, Key })),
  (error) => error.$metadata?.httpStatusCode === 404,
);
console.log("Local S3 presigned PUT, HEAD, presigned GET, and DELETE passed.");
