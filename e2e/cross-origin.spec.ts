import { expect, test } from "@playwright/test";
import { ADMIN_PASSWORD, ADMIN_USER, GATE_CODE } from "./helpers";

test("site statique (5174) → API Companion (8787) en cross-origin", async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on("console", (message) => {
    const text = message.text();
    if (message.type() !== "error") return;
    if (text.includes("401") || text.includes("503")) return;
    errors.push(text);
  });

  await page.addInitScript(() => {
    try {
      sessionStorage.setItem("miles.companion.boot", "1");
    } catch {
      /* stockage refusé */
    }
  });

  await page.goto("/");
  const gate = page.getByRole("heading", { name: "Code de la box" });
  await gate.waitFor({ state: "visible", timeout: 30_000 });
  await page.getByLabel("Code").fill(GATE_CODE);
  await page.getByRole("button", { name: "Entrer" }).click();
  await expect(gate).toBeHidden({ timeout: 20_000 });

  await page.goto("/connexion");
  await page.getByLabel("Identifiant").fill(ADMIN_USER);
  await page.getByLabel("Mot de passe").fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.getByRole("heading", { name: /Bonjour/ })).toBeVisible();

  expect(errors, `erreurs console : ${errors.join(" | ")}`).toEqual([]);
});
