import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

function readRepoFile(relativePath: string): string {
  return readFileSync(new URL(`../../${relativePath}`, import.meta.url), "utf8");
}

const netlify = readRepoFile("netlify.toml");
const indexHtml = readRepoFile("index.html");

function headerValue(name: string): string {
  const match = netlify.match(new RegExp(`^\\s*${name}\\s*=\\s*"(.+)"$`, "m"));
  return match?.[1] ?? "";
}

function directive(policy: string, name: string): string {
  return (
    policy
      .split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${name} `) || part === name) ?? ""
  );
}

describe("cabeceras de seguridad de Netlify", () => {
  it("declara las cabeceras globales mínimas", () => {
    expect(headerValue("X-Content-Type-Options")).toBe("nosniff");
    expect(headerValue("X-Frame-Options")).toBe("DENY");
    expect(headerValue("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(headerValue("Strict-Transport-Security")).toContain("max-age=");
    expect(headerValue("Permissions-Policy")).toContain("camera=()");
    expect(headerValue("Content-Security-Policy")).not.toBe("");
  });

  it("aplica una CSP estricta compatible con Supabase, Maps y fuentes", () => {
    const policy = headerValue("Content-Security-Policy");
    expect(policy).toContain("default-src 'self'");
    expect(directive(policy, "script-src")).not.toContain("'unsafe-inline'");
    expect(directive(policy, "object-src")).toBe("object-src 'none'");
    expect(directive(policy, "frame-ancestors")).toBe("frame-ancestors 'none'");
    expect(directive(policy, "base-uri")).toBe("base-uri 'self'");
    expect(directive(policy, "connect-src")).toContain("wss://*.supabase.co");
    expect(directive(policy, "style-src")).toContain(
      "https://fonts.googleapis.com",
    );
    expect(directive(policy, "font-src")).toContain("https://fonts.gstatic.com");
  });

  it("no deja scripts inline en index.html", () => {
    expect(indexHtml).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/i);
    expect(indexHtml).toContain('<script src="theme-init.js"></script>');
  });
});
