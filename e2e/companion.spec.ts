import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { expectNoOverflow, GATE_CODE, login } from "./helpers";

test.describe("Companion sandbox", () => {
  test("porte : code invalide puis code valide", async ({ page }) => {
    test.setTimeout(120_000);
    await page.addInitScript(() => {
      try {
        sessionStorage.setItem("miles.companion.boot", "1");
      } catch {
        /* stockage refusé */
      }
    });
    await page.goto("/");
    const heading = page.getByRole("heading", { name: "Code de la box" });
    await heading.waitFor({ state: "visible", timeout: 30_000 });

    await page.getByLabel("Code").fill("00000000");
    await page.getByRole("button", { name: "Entrer" }).click();
    await expect(page.getByText(/invalide|incorrect|refus/i)).toBeVisible();

    await page.getByLabel("Code").fill(GATE_CODE);
    await page.getByRole("button", { name: "Entrer" }).click();
    await expect(heading).toBeHidden({ timeout: 20_000 });

    await page.goto("/connexion");
    await expect(page.getByRole("heading", { name: "Ouvrir la session" })).toBeVisible();
  });

  test("connexion et parcours des pages", async ({ page }, testInfo) => {
    const errors: string[] = [];
    page.on("console", (message) => {
      const text = message.text();
      if (message.type() !== "error") return;
      // 401 avant connexion et 503 des routes MILES absentes : attendus.
      if (
        text.includes("Failed to load resource") &&
        (text.includes("401") || text.includes("503"))
      ) {
        return;
      }
      errors.push(text);
    });
    page.on("pageerror", (error) => errors.push(error.message));

    await login(page);
    await expect(page.getByText("Box introuvable")).toHaveCount(0);
    await expectNoOverflow(page);
    await page.screenshot({ path: testInfo.outputPath("accueil.png"), fullPage: true });

    const pages: Array<[string, string]> = [
      ["/missions", "Missions et routines"],
      ["/memoire", "Souvenirs explicites"],
      ["/routines", "Actions récurrentes"],
      ["/boitier", "Capteurs du poste"],
      ["/ia", "Accès aux fournisseurs"],
      ["/reseau", "Connexion de la box"],
      ["/reglages", "Compte et sécurité"],
    ];

    for (const [path, expected] of pages) {
      await page.goto(path);
      const heading = page.locator("h1").first();
      await expect(heading).toBeVisible();
      await expect(heading).toContainText(expected);
      await expectNoOverflow(page);
      await page.screenshot({
        path: testInfo.outputPath(`${path.replace(/\W+/g, "_")}.png`),
        fullPage: true,
      });
    }

    expect(errors, `erreurs console : ${errors.join(" | ")}`).toEqual([]);
  });

  test("carte Tunnel visible en admin", async ({ page }) => {
    await login(page);
    await page.goto("/reseau");
    await expect(page.getByRole("heading", { name: "Connexion de la box" })).toBeVisible();
    await expect(page.getByText("Tunnel public (ngrok)")).toBeVisible();
    await expect(page.getByText("Domaine réservé chez ngrok")).toBeVisible();
    await expectNoOverflow(page);
  });

  test("accessibilité : aucune violation critique", async ({ page }) => {
    await login(page);
    const results = await new AxeBuilder({ page }).analyze();
    const critical = results.violations.filter((item) => item.impact === "critical");
    expect(
      critical,
      `violations critiques : ${critical.map((item) => item.id).join(", ")}`,
    ).toEqual([]);
  });

  test("mises à jour : vérification depuis les réglages", async ({ page }) => {
    await login(page);
    await page.goto("/reglages");
    await expect(page.getByRole("heading", { name: "Mises à jour de la box" })).toBeVisible();
    await page.getByRole("button", { name: "Vérifier", exact: true }).click();
    await expect(
      page.getByText(/Version \d+\.\d+\.\d+ disponible|Aucune mise à jour disponible/),
    ).toBeVisible({ timeout: 30_000 });
  });
});
