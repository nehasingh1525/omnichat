import dns from "node:dns/promises";
import net from "node:net";
import { config } from "../config.js";

export class SsrfError extends Error {
  public readonly code = "SSRF_BLOCKED";
  constructor(message: string) {
    super(message);
    this.name = "SsrfError";
  }
}

const BLOCKED_HOSTNAMES = new Set([
  "metadata.google.internal",
  "metadata.goog",
  "metadata",
  "kubernetes.default.svc",
  "169.254.169.254",
  "fd00:ec2::254",
]);

function ipv4ToInt(ip: string): number {
  const parts = ip.split(".").map(Number);
  return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
}

function inCidrV4(ip: string, cidrBase: string, prefixLen: number): boolean {
  const mask = prefixLen === 0 ? 0 : (~0 << (32 - prefixLen)) >>> 0;
  return (ipv4ToInt(ip) & mask) === (ipv4ToInt(cidrBase) & mask);
}

export function isPrivateOrReservedIp(ip: string): { blocked: boolean; reason?: string; isLoopback?: boolean } {
  const normalized = ip.toLowerCase().trim();

  if (net.isIPv4(normalized)) {
    if (inCidrV4(normalized, "169.254.0.0", 16)) {
      return { blocked: true, reason: "Link-local / cloud metadata address (169.254.0.0/16) is blocked." };
    }
    if (inCidrV4(normalized, "0.0.0.0", 8)) {
      return { blocked: true, reason: "Unspecified IP range (0.0.0.0/8) is blocked." };
    }
    if (inCidrV4(normalized, "127.0.0.0", 8)) {
      return { blocked: true, isLoopback: true, reason: "Loopback address (127.0.0.0/8) is blocked." };
    }
    if (inCidrV4(normalized, "10.0.0.0", 8)) {
      return { blocked: true, reason: "Private network address (10.0.0.0/8) is blocked." };
    }
    if (inCidrV4(normalized, "172.16.0.0", 12)) {
      return { blocked: true, reason: "Private network address (172.16.0.0/12) is blocked." };
    }
    if (inCidrV4(normalized, "192.168.0.0", 16)) {
      return { blocked: true, reason: "Private network address (192.168.0.0/16) is blocked." };
    }
    if (inCidrV4(normalized, "100.64.0.0", 10)) {
      return { blocked: true, reason: "Carrier-grade NAT address (100.64.0.0/10) is blocked." };
    }
    if (inCidrV4(normalized, "224.0.0.0", 4) || inCidrV4(normalized, "240.0.0.0", 4)) {
      return { blocked: true, reason: "Multicast/reserved IP range is blocked." };
    }
    return { blocked: false };
  }

  if (net.isIPv6(normalized)) {
    // Handle IPv4-mapped IPv6 addresses like ::ffff:169.254.169.254
    const v4Mapped = normalized.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (v4Mapped) {
      return isPrivateOrReservedIp(v4Mapped[1]);
    }
    if (normalized === "::" || normalized === "0:0:0:0:0:0:0:0") {
      return { blocked: true, reason: "Unspecified IPv6 address is blocked." };
    }
    if (normalized === "::1" || normalized === "0:0:0:0:0:0:0:1") {
      return { blocked: true, isLoopback: true, reason: "IPv6 loopback address (::1) is blocked." };
    }
    if (normalized.startsWith("fe80:") || normalized.startsWith("fe9") || normalized.startsWith("fea") || normalized.startsWith("feb")) {
      return { blocked: true, reason: "IPv6 link-local address is blocked." };
    }
    if (normalized.startsWith("fc") || normalized.startsWith("fd")) {
      return { blocked: true, reason: "IPv6 unique local address (fc00::/7) is blocked." };
    }
    if (normalized.startsWith("ff")) {
      return { blocked: true, reason: "IPv6 multicast address is blocked." };
    }
    return { blocked: false };
  }

  return { blocked: true, reason: "Invalid IP address." };
}

export interface SsrfValidationOptions {
  allowLocal?: boolean;
  skipDnsLookup?: boolean;
}

export async function validateExternalUrl(
  rawUrl: string,
  options: SsrfValidationOptions = {}
): Promise<URL> {
  const allowLocal = options.allowLocal ?? config.allowLocalCustomEndpoints;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new SsrfError("Invalid URL format.");
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new SsrfError(`Disallowed URL protocol: ${parsed.protocol}. Only https:// (or http:// for permitted local dev) is allowed.`);
  }

  if (parsed.username || parsed.password) {
    throw new SsrfError("Embedded credentials in URLs are not allowed.");
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!hostname) {
    throw new SsrfError("URL must include a valid hostname.");
  }

  if (BLOCKED_HOSTNAMES.has(hostname) || hostname.endsWith(".internal") || hostname.endsWith(".local")) {
    throw new SsrfError(`Blocked restricted hostname: ${hostname}`);
  }

  const isLocalhostName = hostname === "localhost" || hostname.endsWith(".localhost");
  if (parsed.protocol === "http:" && !(allowLocal && (isLocalhostName || hostname === "127.0.0.1" || hostname === "::1"))) {
    throw new SsrfError("Insecure http:// endpoints are blocked. Use https:// for external AI APIs.");
  }

  if (isLocalhostName) {
    if (!allowLocal) {
      throw new SsrfError("Loopback hostname (localhost) is blocked by SSRF policy.");
    }
    return parsed;
  }

  if (net.isIP(hostname)) {
    const check = isPrivateOrReservedIp(hostname);
    if (check.blocked && !(allowLocal && check.isLoopback)) {
      throw new SsrfError(check.reason ?? "Restricted IP address is blocked.");
    }
    return parsed;
  }

  if (!options.skipDnsLookup) {
    let records: Array<{ address: string; family: number }>;
    try {
      records = await dns.lookup(hostname, { all: true });
    } catch {
      throw new SsrfError(`Could not resolve hostname: ${hostname}`);
    }
    if (records.length === 0) {
      throw new SsrfError(`Hostname resolved to no addresses: ${hostname}`);
    }
    for (const rec of records) {
      const check = isPrivateOrReservedIp(rec.address);
      if (check.blocked && !(allowLocal && check.isLoopback)) {
        throw new SsrfError(`Hostname ${hostname} resolves to blocked address (${rec.address}): ${check.reason}`);
      }
    }
  }

  return parsed;
}

export function joinUrlSafely(baseUrl: string, endpoint: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  if (!endpoint) return cleanBase;
  if (/^https?:\/\//i.test(endpoint)) {
    return endpoint;
  }
  const cleanEndpoint = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
  return `${cleanBase}${cleanEndpoint}`;
}
