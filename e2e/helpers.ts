import { createHash } from "node:crypto";
import { expect, type Page } from "@playwright/test";

/** Identité de test de la sandbox (jamais l'identité de la vraie box). */
export const SANDBOX_TOKEN = process.env.MILES_TEST_TOKEN || "sandbox-pairing-token-2026";
export const GATE_CODE =
  process.env.MILES_TEST_GATE ||
  createHash("sha256").update(SANDBOX_TOKEN).digest("hex").slice(0, 8).toUpperCase();
export const ADMIN_USER = process.env.MILES_TEST_USER || "admin";
export const ADMIN_PASSWORD = process.env.MILES_TEST_PASSWORD || "SandboxMiles!2026";

/** Pose le cookie de porte via l'API (idempotent), sans dépendre du rendu. */
export async function passGate(page: Page): Promise<void> {
  const response = await page.request.post("/api/companion/gate", {
    data: { code: GATE_CODE },
  });
  expect(response.status(), "code de porte accepté").toBe(200);
}

/** Franchit la porte puis se connecte ; attend le tableau de bord. */
export async function login(page: Page): Promise<void> {
  // Le film de démarrage est testé à part : on le neutralise pour les parcours.
  await page.addInitScript(() => {
    try {
      sessionStorage.setItem("miles.companion.boot", "1");
    } catch {
      /* stockage refusé */
    }
  });
  await page.goto("/");
  await passGate(page);

  // La racine est la page publique ; la connexion vit sur /connexion.
  await page.goto("/connexion");
  await page.getByLabel("Identifiant").fill(ADMIN_USER);
  await page.getByLabel("Mot de passe").fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.getByRole("heading", { name: /Bonjour/ })).toBeVisible();
}

export async function expectNoOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow, "débordement horizontal mobile").toBeLessThanOrEqual(1);
}
