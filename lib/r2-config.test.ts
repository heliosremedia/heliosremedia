import assert from "node:assert/strict";
import test from "node:test";
import { getLocalS3Profile } from "./r2-config.ts";

const fixture = {
  R2_LOCAL_ENDPOINT: "http://127.0.0.1:55441",
  R2_LOCAL_BUCKET_NAME: "helios-local-test",
};

test("uses a path-style public URL only for the explicitly enabled local fixture", () => {
  assert.equal(getLocalS3Profile({ R2_PUBLIC_URL: "https://media.example.test" }), null);
  const profile = getLocalS3Profile({
    ...fixture,
    R2_PUBLIC_URL: "http://127.0.0.1:55441/helios-local-test/",
  });
  assert.equal(profile?.endpoint.origin, fixture.R2_LOCAL_ENDPOINT);
  assert.equal(profile?.bucketName, fixture.R2_LOCAL_BUCKET_NAME);
  assert.equal(profile?.publicUrl, "http://127.0.0.1:55441/helios-local-test");
});

test("rejects the local storage profile in a hosted environment", () => {
  for (const hosted of [
    { VERCEL: "1" },
    { VERCEL_ENV: "production" },
    { VERCEL_ENV: "preview" },
    { VERCEL_TARGET_ENV: "staging" },
  ]) {
    assert.throws(() => getLocalS3Profile({ ...fixture, ...hosted }), /unavailable in Vercel/);
  }
});

test("rejects remote endpoints and ambiguous or credential-bearing URLs", () => {
  for (const endpoint of [
    "https://127.0.0.1:55441",
    "http://storage.example.test:55441",
    "http://localhost:55441",
    "http://127.0.0.1",
    "http://127.0.0.1:80",
    "http://127.0.0.1:55441/another-bucket",
    "http://secret@127.0.0.1:55441",
    "http://127.0.0.1:55441?key=fixture",
    "http://127.0.0.1:55441#fixture",
  ]) {
    assert.throws(() => getLocalS3Profile({ ...fixture, R2_LOCAL_ENDPOINT: endpoint }), /R2_LOCAL_ENDPOINT/);
  }
});

test("rejects a hosted bucket name or asset URL in the local profile", () => {
  assert.throws(
    () => getLocalS3Profile({ ...fixture, R2_LOCAL_BUCKET_NAME: "production-assets" }),
    /R2_LOCAL_BUCKET_NAME/,
  );
  assert.throws(
    () => getLocalS3Profile({ ...fixture, R2_PUBLIC_URL: "https://media.example.test" }),
    /R2_PUBLIC_URL/,
  );
});
