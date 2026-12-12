const { execSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const placeholder =
  "postgresql://placeholder:placeholder@db.invalid:5432/faisal_ops?schema=public";
const envPath = path.join(process.cwd(), ".env");

if (!fs.existsSync(envPath) && !process.env.DATABASE_URL) {
  fs.writeFileSync(
    envPath,
    [
      "# Created automatically so Prisma Client can generate before real secrets exist.",
      "# db.invalid is not a database. Replace DATABASE_URL when you connect Supabase or Neon.",
      `DATABASE_URL="${placeholder}"`,
      'DEMO_MODE="true"',
      "",
    ].join("\n"),
  );
}

if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL = placeholder;
}

const bin = path.join(process.cwd(), "node_modules", ".bin", "prisma");
execSync(`"${bin}" generate`, {
  stdio: "inherit",
  env: process.env,
  shell: true,
});
