import { describe, expect, it } from "vitest";
import {
  decryptSecret,
  encryptSecret,
  hashPassword,
  maskApiKey,
  verifyPassword,
} from "../security/crypto.js";
import { redactSecrets } from "../security/redact.js";
import { isPrivateOrReservedIp, validateExternalUrl } from "../security/ssrf.js";

describe("Security: Cryptography & Secret Masking", () => {
  it("encrypts and decrypts API keys round-trip with AES-256-GCM", () => {
    const secret = "sk-proj-supersecretkey1234567890abcdef";
    const encrypted = encryptSecret(secret);
    expect(encrypted).not.toContain(secret);
    expect(encrypted.split(":")).toHaveLength(3);
    expect(decryptSecret(encrypted)).toBe(secret);
  });

  it("masks API keys without leaking the middle", () => {
    const hint = maskApiKey("sk-ant-api03-1234567890wxyz");
    expect(hint).toContain("...");
    expect(hint.endsWith("wxyz")).toBe(true);
    expect(hint).not.toContain("1234567890");
  });

  it("hashes and verifies passwords using scrypt and timing-safe comparison", () => {
    const hash = hashPassword("StrongPass!123");
    expect(hash.startsWith("scrypt:")).toBe(true);
    expect(verifyPassword("StrongPass!123", hash)).toBe(true);
    expect(verifyPassword("WrongPassword", hash)).toBe(false);
  });

  it("redacts sensitive credentials from error messages/logs", () => {
    const raw = 'Failed auth with Bearer sk-testsecret1234567890abcd and api_key="mysecret999"';
    const clean = redactSecrets(raw);
    expect(clean).not.toContain("sk-testsecret1234567890abcd");
    expect(clean).not.toContain("mysecret999");
  });
});

describe("Security: SSRF Protection", () => {
  it("blocks cloud metadata, loopback, RFC1918, and IPv6 private ranges", () => {
    expect(isPrivateOrReservedIp("169.254.169.254").blocked).toBe(true);
    expect(isPrivateOrReservedIp("127.0.0.1").blocked).toBe(true);
    expect(isPrivateOrReservedIp("10.0.0.12").blocked).toBe(true);
    expect(isPrivateOrReservedIp("172.16.5.4").blocked).toBe(true);
    expect(isPrivateOrReservedIp("192.168.1.10").blocked).toBe(true);
    expect(isPrivateOrReservedIp("::1").blocked).toBe(true);
    expect(isPrivateOrReservedIp("::ffff:169.254.169.254").blocked).toBe(true);
    expect(isPrivateOrReservedIp("fe80::1").blocked).toBe(true);
    expect(isPrivateOrReservedIp("fd00::1").blocked).toBe(true);
  });

  it("allows public IPv4 addresses", () => {
    expect(isPrivateOrReservedIp("8.8.8.8").blocked).toBe(false);
    expect(isPrivateOrReservedIp("104.18.6.192").blocked).toBe(false);
  });

  it("rejects restricted URLs, metadata hostnames, embedded creds, and non-HTTP schemes", async () => {
    await expect(validateExternalUrl("http://169.254.169.254/latest/meta-data/", { allowLocal: false })).rejects.toThrow(/blocked/i);
    await expect(validateExternalUrl("http://metadata.google.internal/computeMetadata/v1/", { allowLocal: false })).rejects.toThrow(/blocked/i);
    await expect(validateExternalUrl("http://127.0.0.1:8080/v1", { allowLocal: false })).rejects.toThrow(/blocked/i);
    await expect(validateExternalUrl("http://localhost:11434/v1", { allowLocal: false })).rejects.toThrow(/blocked/i);
    await expect(validateExternalUrl("https://user:pass@api.example.com/v1", { skipDnsLookup: true })).rejects.toThrow(/credentials/i);
    await expect(validateExternalUrl("file:///etc/passwd", { skipDnsLookup: true })).rejects.toThrow(/protocol/i);
    await expect(validateExternalUrl("http://api.example.com/v1", { allowLocal: false, skipDnsLookup: true })).rejects.toThrow(/http:\/\//i);
  });

  it("permits valid HTTPS external endpoint URLs", async () => {
    const parsed = await validateExternalUrl("https://api.openai.com/v1", { skipDnsLookup: true });
    expect(parsed.hostname).toBe("api.openai.com");
  });
});
