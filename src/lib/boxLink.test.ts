import { describe, expect, it } from "vitest";
import { boxTarget } from "../boxLink";

describe("boxTarget", () => {
  it("accepte une adresse locale HTTP et ajoute le port 8787", () => {
    expect(boxTarget("192.168.1.42").url).toBe("http://192.168.1.42:8787/connexion");
  });

  it("accepte une adresse Tailscale 100.64.0.0/10 en HTTP", () => {
    expect(boxTarget("100.91.145.90:8787").url).toBe("http://100.91.145.90:8787/connexion");
    expect(boxTarget("http://100.64.0.1:8787").url).toBe("http://100.64.0.1:8787/connexion");
    expect(boxTarget("100.127.255.254").url).toBe("http://100.127.255.254:8787/connexion");
  });

  it("accepte une URL HTTPS de tunnel", () => {
    expect(boxTarget("https://exemple.ngrok-free.dev").url).toBe(
      "https://exemple.ngrok-free.dev/connexion",
    );
  });

  it("refuse une adresse HTTP publique", () => {
    expect(() => boxTarget("http://8.8.8.8:8787")).toThrow();
    expect(() => boxTarget("http://100.128.0.1:8787")).toThrow();
  });

  it("conserve le lien d'appairage", () => {
    const target = boxTarget("http://192.168.1.42:8787/appairer#t=abc");
    expect(target.kind).toBe("pair");
    expect(target.url).toContain("/appairer#t=abc");
  });
});
