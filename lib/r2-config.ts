type Environment = Readonly<Record<string, string | undefined>>;

export function requireStorageSetting(env: Environment, name: string) {
  const value = env[name]?.trim();
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

export function getLocalS3Profile(env: Environment = process.env) {
  const endpointValue = env.R2_LOCAL_ENDPOINT?.trim();
  if (!endpointValue) return null;

  if (env.VERCEL || env.VERCEL_ENV || env.VERCEL_TARGET_ENV) {
    throw new Error("The local S3 profile is unavailable in Vercel environments.");
  }

  const port = Number(/^http:\/\/127\.0\.0\.1:([1-9][0-9]{0,4})\/?$/.exec(endpointValue)?.[1]);
  if (!port || port === 80 || port > 65535) {
    throw new Error("R2_LOCAL_ENDPOINT must be HTTP on 127.0.0.1 with an explicit non-default port.");
  }
  const endpoint = new URL(endpointValue);

  const bucketName = requireStorageSetting(env, "R2_LOCAL_BUCKET_NAME");
  if (!/^helios-local-[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?$/.test(bucketName)) {
    throw new Error("R2_LOCAL_BUCKET_NAME must be a fixture bucket prefixed with helios-local-.");
  }

  const publicUrl = `${endpoint.origin}/${bucketName}`;
  if (env.R2_PUBLIC_URL && env.R2_PUBLIC_URL.replace(/\/+$/, "") !== publicUrl) {
    throw new Error("R2_PUBLIC_URL must point to the local fixture bucket in the local S3 profile.");
  }

  return { endpoint, bucketName, publicUrl };
}
