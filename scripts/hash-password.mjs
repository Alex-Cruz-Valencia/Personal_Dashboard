#!/usr/bin/env node
// Prints a DASHBOARD_PASSWORD_HASH for the built-in login. Reads the password from stdin, so it
// never lands in your shell history:  npm run -s login:hash   (type it, then Enter)
// Mirrors hashPassword() in src/lib/login.ts.
import { randomBytes, scrypt } from "node:crypto";
import { createInterface } from "node:readline";

const rl = createInterface({ input: process.stdin, output: process.stderr, terminal: process.stdin.isTTY });
if (process.stdin.isTTY) {
  process.stderr.write("Password (not shown): ");
  rl._writeToOutput = () => {};
}
rl.once("line", (pw) => {
  rl.close();
  if (process.stdin.isTTY) process.stderr.write("\n");
  if (pw.length < 10) {
    process.stderr.write("Use at least 10 characters.\n");
    process.exit(1);
  }
  const salt = randomBytes(16);
  const [n, r, p] = [16384, 8, 1];
  scrypt(pw, salt, 32, { N: n, r, p }, (err, key) => {
    if (err) throw err;
    process.stdout.write(`scrypt:${n}:${r}:${p}:${salt.toString("base64url")}:${key.toString("base64url")}\n`);
  });
});
