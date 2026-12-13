import { useEffect } from "react";

/**
 * Encart de la copie publique, rendu seulement quand VITE_PUBLIC_COPY=1.
 * La box garde son interface normale : le drapeau est posé par Netlify.
 *
 * `aside` est un repère complémentaire : il donne un landmark aux lecteurs
 * d'écran, ce qui évite le faux positif axe « region » sur le bandeau fixe.
 */
export function PublicCopyBanner() {
  useEffect(() => {
    const previous = document.body.style.paddingBottom;
    document.body.style.paddingBottom = "84px";
    return () => {
      document.body.style.paddingBottom = previous;
    };
  }, []);

  return (
    <aside
      aria-label="Copie publique"
      style={{
        position: "fixed",
        inset: "auto 0 0 0",
        zIndex: 1000,
        display: "flex",
        gap: 10,
        alignItems: "center",
        justifyContent: "center",
        padding: "10px 16px calc(10px + env(safe-area-inset-bottom))",
        background: "#0d1119",
        color: "#d7deea",
        borderTop: "1px solid #2b3240",
        font: '500 12.5px/1.45 system-ui, -apple-system, "Segoe UI", sans-serif',
        textAlign: "center",
      }}
    >
      <span
        aria-hidden="true"
        style={{ width: 7, height: 7, borderRadius: "50%", background: "#e6a15a", flex: "none" }}
      />
      <span>
        <strong style={{ color: "#f0b37e", fontWeight: 700 }}>Copie publique</strong>{" "}
        - aucune box n'est reliée ici. Connectez votre box pour ouvrir le cockpit ; le compte est
        créé et vérifié sur la box.{" "}
        <strong style={{ color: "#f0b37e", fontWeight: 700 }}>N'entrez aucun mot de passe ici.</strong>
      </span>
    </aside>
  );
}
