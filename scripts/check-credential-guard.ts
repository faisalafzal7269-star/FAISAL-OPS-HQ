import { blockCredentialTables } from "../src/lib/credential-guard";

const fake = {
  connection: { deleteMany() { throw new Error("connection delete ran"); } },
  sharedSecret: { deleteMany() { throw new Error("shared secret delete ran"); } },
  ticket: { deleteMany() { return { count: 0 }; } },
};

const guarded = blockCredentialTables(fake as never);

for (const model of ["connection", "sharedSecret"] as const) {
  try {
    guarded[model].deleteMany();
    console.error(`guard let ${model} through`);
    process.exit(1);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (!message.includes("Cleanup refused")) {
      console.error(message);
      process.exit(1);
    }
  }
}

if (guarded.ticket.deleteMany().count !== 0) {
  console.error("ticket cleanup was blocked");
  process.exit(1);
}

console.log("credential guard ok");
