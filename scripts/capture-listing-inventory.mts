import { mkdir, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { captureHdPhotoHubInventory } from "../lib/listing-reconciliation/hub-read.ts";

const directory = process.env.LISTING_RECONCILIATION_SNAPSHOT_DIR;
const token = process.env.HDPH_V3_TOKEN;
const brandId = Number(process.env.HDPH_SUMMARY_BRAND_ID);
if (!directory || !token) throw new Error("Configure the private inventory directory and HDPhotoHub token.");

const snapshot = await captureHdPhotoHubInventory(token, brandId);
await mkdir(directory, { recursive: true, mode: 0o700 });
const name = snapshot.capturedAt.replace(/:/g, "-") + "-" + randomUUID();
const temporary = join(directory, `.${name}.tmp`);
await writeFile(temporary, JSON.stringify(snapshot), { mode: 0o600, flag: "wx" });
await rename(temporary, join(directory, `${name}.json`));
console.log(`Read-only capture complete. ${snapshot.sites.length} unique Hub site IDs.`);
