import "server-only";
import { appendFileSync, existsSync, readFileSync } from "node:fs";

/**
 * The mock providers' shared file (INTEGRATIONS_MOCK_FILE), JSON lines: test
 * input such as {"type":"busy",…} and everything the mocks create or delete.
 */
export function mockLines(): Record<string, string>[] {
  const file = process.env.INTEGRATIONS_MOCK_FILE;
  if (!file || !existsSync(file)) return [];
  return readFileSync(file, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l));
}

export function mockLog(entry: Record<string, unknown>) {
  const file = process.env.INTEGRATIONS_MOCK_FILE;
  if (file) appendFileSync(file, JSON.stringify({ at: new Date().toISOString(), ...entry }) + "\n");
}
