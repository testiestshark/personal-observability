import { describe, expect, it } from "vitest";

import { gitGpgPath, replaceBackupKeySql } from "./backup-key";

describe("replaceBackupKeySql", () => {
  // The first byte says what the packet is.
  const publicKey = Uint8Array.from([0x99, 0x01, 0x8d, 0x04]);

  it("carries the public key", () => {
    expect(replaceBackupKeySql(publicKey)).toContain("decode('mQGNBA==', 'base64')");
  });

  it("refuses a private key, and anything else", () => {
    for (const bytes of [[0x95, 0x05], [0xc5, 0x05], [0x2d, 0x2d], []]) {
      expect(() => replaceBackupKeySql(Uint8Array.from(bytes))).toThrow();
    }
  });
});

describe("gitGpgPath", () => {
  it("finds the gpg that comes with Git for Windows", () => {
    for (const folder of ["mingw64", "ucrt64"]) {
      expect(gitGpgPath(`C:/Program Files/Git/${folder}/libexec/git-core\n`)).toBe(
        "C:/Program Files/Git/usr/bin/gpg.exe",
      );
    }
  });

  it("gives nothing for a layout it does not know", () => {
    expect(gitGpgPath("")).toBeNull();
    expect(gitGpgPath("/usr/lib/git-core")).toBeNull();
  });
});
