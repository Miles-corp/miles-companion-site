/**
 * Devine le webmail le plus courant à partir du domaine de l'adresse e-mail,
 * pour proposer un bouton « Ouvrir ma boîte mail » après l'envoi d'un lien.
 * Aucun envoi de données : simple correspondance locale de domaines connus.
 */
export interface MailboxProvider {
  label: string;
  url: string;
}

export function mailboxFor(email: string): MailboxProvider | null {
  const domain = email.trim().toLowerCase().split("@")[1] || "";
  if (!domain) return null;
  if (domain === "gmail.com" || domain === "googlemail.com") {
    return { label: "Ouvrir Gmail", url: "https://mail.google.com/" };
  }
  if (
    domain === "outlook.com" ||
    domain === "hotmail.com" ||
    domain === "hotmail.fr" ||
    domain === "live.com" ||
    domain === "live.fr" ||
    domain === "msn.com" ||
    domain.endsWith(".outlook.com") ||
    domain.endsWith(".outlook.fr")
  ) {
    return { label: "Ouvrir Outlook", url: "https://outlook.live.com/mail/0/inbox" };
  }
  if (
    domain === "yahoo.com" ||
    domain === "yahoo.fr" ||
    domain.endsWith(".yahoo.com") ||
    domain.endsWith(".yahoo.fr")
  ) {
    return { label: "Ouvrir Yahoo Mail", url: "https://mail.yahoo.com/" };
  }
  if (domain === "icloud.com" || domain === "me.com" || domain === "mac.com") {
    return { label: "Ouvrir iCloud Mail", url: "https://www.icloud.com/mail/" };
  }
  if (
    domain === "orange.fr" ||
    domain === "wanadoo.fr" ||
    domain.endsWith(".orange.fr") ||
    domain.endsWith(".wanadoo.fr")
  ) {
    return { label: "Ouvrir Orange Mail", url: "https://mail.orange.fr/" };
  }
  if (domain === "free.fr" || domain.endsWith(".free.fr")) {
    return { label: "Ouvrir Free Mail", url: "https://webmail.free.fr/" };
  }
  if (domain === "laposte.net") {
    return { label: "Ouvrir La Poste", url: "https://webmail.laposte.net/" };
  }
  if (domain === "proton.me" || domain === "protonmail.com" || domain === "pm.me") {
    return { label: "Ouvrir Proton Mail", url: "https://mail.proton.me/" };
  }
  return null;
}

/** Validation simple d'une adresse e-mail côté client (le serveur reste l'arbitre). */
export function isValidEmail(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed);
}
