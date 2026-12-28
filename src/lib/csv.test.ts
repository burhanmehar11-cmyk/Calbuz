import { describe, expect, it } from "vitest";
import { csvFile } from "./csv";

describe("csvFile", () => {
  it("quotes what needs it and keeps formulas from running", async () => {
    const file = csvFile([["Name", "Note"], ["Ann, Lee", 'says "hi"'], ["=1+1", null], ["+44 20", 5]], "calbuz-test");
    const bytes = new Uint8Array(await file.clone().arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(new TextDecoder().decode(bytes)).toBe('Name,Note\r\n"Ann, Lee","says ""hi"""\r\n\'=1+1,\r\n\'+44 20,5\r\n');
    expect(file.headers.get("Content-Disposition")).toBe('attachment; filename="calbuz-test.csv"');
  });
});
