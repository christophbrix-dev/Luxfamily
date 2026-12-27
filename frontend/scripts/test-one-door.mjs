// Every call to the backend goes through one door.
//
// Five screens wrote out `${process.env.EXPO_PUBLIC_BACKEND_URL}` and their
// own idea of what a failure looks like. Four of them got it roughly right.
// The fifth did this:
//
//     fetch(`.../api/events/${event_id}`)
//       .then((r) => r.json())
//       .then(setEvent)
//       .catch(() => setErr(t("eventNotFound", lang)));
//
// It never asked whether the request had succeeded. FastAPI answers a 404
// with a JSON body, so the parse worked, `{detail: "Event not found"}` was
// set as the event, and the sponsor page rendered an offer for a thing that
// does not exist with every field undefined. The catch was there; nothing
// ever reached it.
//
// apiFetch raises an ApiError on a non-2xx with a human-readable message, and
// it is the only place that knows how an error body is shaped. A second
// screen reading `d.detail` by hand is a second answer to that question.
//
//   node --experimental-strip-types scripts/test-one-door.mjs

import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";

/**
 * The file with its comments taken out.
 *
 * Every check below asks what the code does, and the prose beside it quotes
 * the old code on purpose — the explanation of a fix names the thing it
 * fixed. Matching on the raw text makes that explanation a failure, which
 * teaches the next person to delete the explanation.
 */
function code(path) {
  return readFileSync(path, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((line) => !/^\s*(\/\/|\*)/.test(line))
    .join("\n");
}

let failures = 0;
function check(name, actual, expected) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures += 1;
    console.log(`  FAIL  ${name}\n        expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

// --- nobody addresses the backend themselves --------------------------------
const screens = execSync('find app -name "*.tsx"', { encoding: "utf8" })
  .split("\n").filter(Boolean);
for (const file of screens) {
  check(`${file} does not build a backend URL itself`,
    /EXPO_PUBLIC_BACKEND_URL/.test(code(file)), false);
}

// The helper and the auth module are where the address belongs.
const api = readFileSync("src/utils/api.ts", "utf8");
check("the helper knows the address", /EXPO_PUBLIC_BACKEND_URL/.test(api), true);

// --- the call that was reading an error as data -----------------------------
const sponsor = readFileSync("app/sponsor/[event_id].tsx", "utf8");
check("the sponsor page loads its event through the helper",
  /api\.event\(event_id\)/.test(sponsor), true);
check("and no longer parses the reply without asking whether it succeeded",
  /\.then\(\(r\) => r\.json\(\)\)/.test(code("app/sponsor/[event_id].tsx")), false);

// --- and nobody re-implements the error shape -------------------------------
for (const file of screens) {
  check(`${file} does not read a FastAPI error body by hand`,
    /\bd\.detail \?/.test(code(file)), false);
}

// --- the helpers the screens were replacing by hand -------------------------
for (const method of ["sponsorCheckout", "sponsorSession", "submitPartner",
                      "event:", "pingView"]) {
  check(`api offers ${method.replace(":", "")}`, api.includes(method), true);
}

// --- a name that says what it does ------------------------------------------
// DELETE /api/auth/me deletes the account. The first draft called this
// signOutServerSide, which is what the surrounding code looks like it does
// until you notice the function it sits in is `deleteAccount`.
check("account deletion is named for what it deletes",
  /export (?:async )?function deleteAccountOnServer\(/.test(api), true);
check("and not for what it resembles", /signOutServerSide/.test(code("src/utils/api.ts")), false);

console.log(failures === 0
  ? "  test-one-door: all checks passed"
  : `  test-one-door: ${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);
