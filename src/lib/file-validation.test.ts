import { describe, expect, it } from "vitest";
import { checkIfcFile, formatBytes, MAX_FILE_BYTES } from "./file-validation";

const GOOD_HEADER = "ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('ViewDefinition [CoordinationView]'),'2;1');";

describe("checkIfcFile", () => {
  it("accepts a normal .ifc file", () => {
    expect(checkIfcFile({ name: "house.ifc", size: 1024 }, GOOD_HEADER)).toEqual({ ok: true });
  });

  it("accepts an upper-case extension, a BOM and leading whitespace", () => {
    expect(checkIfcFile({ name: "HOUSE.IFC", size: 10 }, "﻿ \n" + GOOD_HEADER).ok).toBe(true);
  });

  it("rejects the wrong extension", () => {
    const result = checkIfcFile({ name: "plan.pdf", size: 10 }, GOOD_HEADER);
    expect(result.ok).toBe(false);
  });

  it("explains unsupported IFC variants", () => {
    const result = checkIfcFile({ name: "house.ifcZIP", size: 10 }, "PK");
    expect(result).toMatchObject({ ok: false });
    expect(!result.ok && result.error).toMatch(/unzip|plain/i);
  });

  it("rejects an empty file", () => {
    expect(checkIfcFile({ name: "a.ifc", size: 0 }, "")).toEqual({ ok: false, error: "The file is empty." });
  });

  it("rejects a file over the size limit", () => {
    const result = checkIfcFile({ name: "big.ifc", size: MAX_FILE_BYTES + 1 }, GOOD_HEADER);
    expect(result.ok).toBe(false);
  });

  it("rejects a file that is named .ifc but is not STEP text", () => {
    const result = checkIfcFile({ name: "fake.ifc", size: 10 }, "<html>hello</html>");
    expect(result).toMatchObject({ ok: false });
  });
});

describe("formatBytes", () => {
  it("formats bytes, KB and MB", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2.0 KB");
    expect(formatBytes(5 * 1024 * 1024)).toBe("5.0 MB");
  });
});
