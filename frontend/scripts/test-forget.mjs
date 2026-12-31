// "Delete all data" deletes all of it, and nobody is asked for a password that
// nothing checks.
//
// The button used to clear the name and the onboarding answers. Favourites and
// bookings stayed for whoever picked up the phone next. A key added later would
// be forgotten the same way, so this reads them out of the code.
//
//   node --experimental-strip-types scripts/test-forget.mjs

import { readdirSync, readFileSync } from "node:fs";

let failures = 0;
function check(name, ok, detail = "") {
  if (!ok) {
    failures += 1;
    console.log(`  FAIL  ${name}${detail ? `\n        ${detail}` : ""}`);
  }
}

const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const files = ["app", "src"].flatMap((dir) =>
  readdirSync(new URL(dir, root), { recursive: true })
    .filter((f) => /\.tsx?$/.test(f)).map((f) => `${dir}/${f}`));

// Stays or goes another way, and why.
const EXCUSED = {
  "lux.lang": "the next screen should be readable",
  "lux.langPicked": "belongs to the language",
  "lux.admin.token": "the editors' sign-in, not the reader's",
  "lux.session.token": "cleared by googleLogout",
  "lux.login.key": "lives for the minute at Google, in that tab",
};

const context = read("src/contexts/AppContext.tsx");
const list = /const PERSONAL_KEYS = \[([\s\S]*?)\];/.exec(context)?.[1] ?? "";
const constants = Object.fromEntries(
  [...context.matchAll(/const (\w+) = "(lux\.[\w.]+)"/g)].map((m) => [m[1], m[2]]));
const forgotten = new Set([
  ...[...list.matchAll(/"(lux\.[\w.]+)"/g)].map((m) => m[1]),
  ...[...list.matchAll(/\b[A-Z_]+_KEY\b/g)].map((m) => constants[m[0]]),
]);

const used = new Set(files.flatMap((f) => [...read(f).matchAll(/["'`](lux\.[\w.]+)["'`]/g)].map((m) => m[1])));
check("the keys were found at all", used.size >= 10, `${used.size}`);
for (const key of used) {
  check(`${key} is deleted or excused`, forgotten.has(key) || key in EXCUSED);
}

const forget = /const forgetEverything = [\s\S]*?\n  \}, \[\]\);/.exec(context)?.[0] ?? "";
check("the list is what gets removed", /PERSONAL_KEYS\.map\(\(key\) => storage\.removeItem\(key\)\)/.test(forget));
check("and the session goes too", /googleLogout\(\)/.test(forget));
check("the profile uses it", /await forgetEverything\(\)/.test(read("app/(tabs)/profile.tsx")));

const profile = read("app/(tabs)/profile.tsx");
check("a server that does not confirm stops before the phone is cleared",
  /if \(!done\) \{\s*setDeleteFailed\(true\);\s*return;[\s\S]*await forgetEverything\(\)/.test(profile));
check("without an account there is a way to sign in", /router\.push\("\/login"\)/.test(profile));

const login = read("app/login.tsx");
check("no password field that nothing checks", !/TextInput|secureTextEntry/.test(login));

if (failures) process.exit(1);
console.log("  test-forget: all checks passed");
