import { defineConfig, type Plugin, type ResolvedConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

/**
 * Après le build, la page publique n'a besoin que de deux petites feuilles
 * (splash + @font-face) : on les inline, puis on précharge le chunk de la
 * route Presentation et sa feuille pour éviter un aller-retour après le
 * bundle d'entrée. Les icônes Lucide, nombreuses et minuscules, ne sont pas
 * préchargées : le faire retardait le bundle principal.
 */
function publicPageHtml(): Plugin {
  let outDir = "dist";
  return {
    name: "public-page-html",
    apply: "build",
    configResolved(config: ResolvedConfig) {
      outDir = config.build.outDir;
    },
    closeBundle() {
      const htmlPath = join(outDir, "index.html");
      let html = readFileSync(htmlPath, "utf8");
      const splash = readFileSync(join(outDir, "assets/splash.css"), "utf8");
      const fonts = readFileSync(join(outDir, "assets/fonts.css"), "utf8").replace(
        /url\(fonts\//g,
        "url(/assets/fonts/",
      );
      html = html
        .replace(/[ \t]*<link rel="stylesheet" href="\/assets\/splash\.css" \/>\r?\n/, "")
        .replace(/[ \t]*<link rel="stylesheet" href="\/assets\/fonts\.css" \/>\r?\n/, "");

      const appDir = join(outDir, "app");
      const routeJs = readdirSync(appDir).find((name) => /^Presentation-.*\.js$/.test(name));
      const routeCss = readdirSync(appDir).find((name) => /^Presentation-.*\.css$/.test(name));
      const head = [`    <style>\n${splash}\n${fonts}\n    </style>`];
      if (routeJs && routeCss) {
        head.push(
          `    <link rel="modulepreload" crossorigin href="/app/${routeJs}">`,
          `    <link rel="preload" as="style" href="/app/${routeCss}">`,
        );
      }
      html = html.replace(/(\s*<script type="module")/, `\n${head.join("\n")}$1`);
      writeFileSync(htmlPath, html);
    },
  };
}

// Le site est servi par le serveur Python du Companion, à la racine (`/`).
// Les ressources partagées (polices, icônes, images, vidéo) restent dans
// `app/interface/companion/assets/` ; `public/` ne porte que les fichiers
// propres au site : manifeste, service worker et icônes d'application.
export default defineConfig({
  base: "/",
  publicDir: "public",
  plugins: [react(), tailwindcss(), publicPageHtml()],
  build: {
    outDir: "dist",
    emptyOutDir: true,
    assetsDir: "app",
    sourcemap: false,
    target: "es2020",
    reportCompressedSize: true,
    rollupOptions: {
      output: {
        // Regroupe les petits modules (icônes Lucide, helpers) dans leur
        // chunk appelant : la page publique évite une quinzaine d'allers-
        // retours de 0,5 Ko qui s'ajoutent au chemin critique.
        experimentalMinChunkSize: 20000,
      },
    },
  },
  server: {
    host: "127.0.0.1",
    port: 5173,
    proxy: {
      "/api": "http://127.0.0.1:8787",
      "/assets": "http://127.0.0.1:8787",
    },
  },
});
