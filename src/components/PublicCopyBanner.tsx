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
    document.body.style.paddingBottom = "76px";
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
        gap: 9,
        alignItems: "center",
        justifyContent: "center",
        padding: "10px 16px calc(10px + env(safe-area-inset-bottom))",
        background: "rgba(8, 10, 16, 0.94)",
        color: "#b9bece",
        borderTop: "1px solid rgba(244, 240, 231, 0.14)",
        backdropFilter: "blur(14px)",
        WebkitBackdropFilter: "blur(14px)",
        font: '500 12px/1.45 system-ui, -apple-system, "Segoe UI", sans-serif',
        textAlign: "center",
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: 7,
          height: 7,
          borderRadius: "50%",
          background: "#d8ff57",
          boxShadow: "0 0 10px rgba(216, 255, 87, 0.6)",
          flex: "none",
        }}
      />
      <span>
        <strong style={{ color: "#d8ff57", fontWeight: 700 }}>Copie publique</strong> · Aucune box
        n'est reliée ici : le cockpit s'ouvre sur votre box.{" "}
        <strong style={{ color: "#d8ff57", fontWeight: 700 }}>
          N'entrez aucun mot de passe ici.
        </strong>
      </span>
    </aside>
  );
}
