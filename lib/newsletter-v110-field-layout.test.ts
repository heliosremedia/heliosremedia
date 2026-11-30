import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const editor = readFileSync(
  new URL("../app/admin/newsletter-studio/components/EditionEditor.tsx", import.meta.url),
  "utf8",
);

test("newsletter block identity fields use full-width vertical rows", () => {
  assert.match(editor, /className="space-y-5"><label className="block[^>]*>Internal label/);
  assert.match(editor, /Internal label[\s\S]*<\/label><label className="block[^>]*>Eyebrow/);
  assert.match(editor, /Eyebrow[\s\S]*<\/label><\/div><label className="block[^>]*>Heading/);
  assert.match(editor, /Heading[\s\S]*<\/label><label className="block[^>]*>Body copy/);
  assert.doesNotMatch(editor, /sm:grid-cols-2"><label[^>]*>Internal label/);
});

test("field edits retain the existing newsletter state keys", () => {
  assert.match(editor, /onPatch\(\{ label: e\.target\.value \}\)/);
  assert.match(editor, /onPatch\(\{ eyebrow: e\.target\.value \}\)/);
  assert.match(editor, /onPatch\(\{ heading: e\.target\.value \}\)/);
  assert.match(editor, /onPatch\(\{ body: e\.target\.value \}\)/);
});
