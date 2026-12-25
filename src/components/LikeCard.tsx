import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { createPortal } from "react-dom";
import { motion, useReducedMotion } from "framer-motion";
import {
  ExternalLink,
  Loader2,
  LogIn,
  LogOut,
  Mail,
  RefreshCw,
  ShieldCheck,
  ThumbsDown,
  ThumbsUp,
  UserPlus,
  X,
} from "lucide-react";
import {
  accountLogin,
  accountLogout,
  accountRegister,
  fetchVotes,
  requestVoteConfirmation,
  sendVote,
} from "../lib/publicApi";
import type { VoteChoice, VoteCounts } from "../lib/publicApi";

type LoadState = "loading" | "ready" | "error";

function plural(count: number, singular: string, pluralForm: string): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

function errorText(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

/** Devine le webmail le plus courant à partir du domaine de l'adresse. */
function mailboxFor(email: string): { label: string; url: string } | null {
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
  if (domain === "yahoo.com" || domain === "yahoo.fr" || domain.endsWith(".yahoo.com") || domain.endsWith(".yahoo.fr")) {
    return { label: "Ouvrir Yahoo Mail", url: "https://mail.yahoo.com/" };
  }
  if (domain === "icloud.com" || domain === "me.com" || domain === "mac.com") {
    return { label: "Ouvrir iCloud Mail", url: "https://www.icloud.com/mail/" };
  }
  if (domain === "orange.fr" || domain === "wanadoo.fr" || domain.endsWith(".orange.fr") || domain.endsWith(".wanadoo.fr")) {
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

/**
 * Vote officiel du site MILES : un vote n'est compté que si l'identité est
 * vérifiée, soit par un bouton de confirmation reçu par e-mail, soit via un
 * compte du site. Un seul vote officiel par adresse e-mail / compte, modifiable
 * ou retirable à tout moment.
 */
export function LikeCard() {
  const reduceMotion = useReducedMotion();
  const [counts, setCounts] = useState<VoteCounts | null>(null);
  const [state, setState] = useState<LoadState>("loading");
  const [pending, setPending] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [chosenVote, setChosenVote] = useState<VoteChoice>("up");
  const [method, setMethod] = useState<"email" | "account">("email");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [accountMode, setAccountMode] = useState<"register" | "login">("register");
  const [awaiting, setAwaiting] = useState<{
    email: string;
    localConfirmUrl?: string;
    mailboxLabel?: string;
    mailboxUrl?: string;
  } | null>(null);

  const load = useCallback(async () => {
    setState("loading");
    setError("");
    try {
      setCounts(await fetchVotes());
      setState("ready");
    } catch {
      setState("error");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Pendant l'attente de la confirmation par e-mail : vérifie régulièrement
  // si le vote officiel est validé (le lien peut être ouvert dans un autre
  // onglet ou depuis un autre appareil).
  useEffect(() => {
    if (!awaiting) return undefined;
    let cancelled = false;
    const check = async () => {
      try {
        const next = await fetchVotes();
        if (cancelled) return;
        setCounts(next);
        if (next.verified && next.myVote) {
          setAwaiting(null);
          setVerifyOpen(false);
          setNotice("Votre vote officiel est confirmé. Merci !");
        }
      } catch {
        /* nouvel essai au prochain tick */
      }
    };
    const timer = window.setInterval(() => void check(), 2500);
    const onFocus = () => void check();
    window.addEventListener("focus", onFocus);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [awaiting]);

  const cancelVerify = useCallback(() => {
    if (pending) return;
    setVerifyOpen(false);
    setAwaiting(null);
    setError("");
    setNotice("");
  }, [pending]);

  useEffect(() => {
    if (!verifyOpen) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") cancelVerify();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [verifyOpen, cancelVerify]);

  async function submitVote(choice: VoteChoice | "none") {
    if (pending) return;
    setPending(choice);
    setNotice("");
    setError("");
    try {
      const next = await sendVote(choice);
      setCounts(next);
      setNotice(
        choice === "none"
          ? "Votre vote officiel a été retiré."
          : choice === "up"
            ? "Merci, votre vote officiel « J'aime » est enregistré."
            : "Merci, votre vote officiel « J'aime pas » est enregistré.",
      );
    } catch (err) {
      setError(
        errorText(
          err,
          "Votre vote officiel n'a pas pu être enregistré. Réessayez dans un instant.",
        ),
      );
      try {
        setCounts(await fetchVotes());
      } catch {
        /* état conservé */
      }
    } finally {
      setPending(null);
    }
  }

  function onVoteClick(choice: VoteChoice) {
    if (!counts || pending) return;
    if (!counts.verified) {
      setChosenVote(choice);
      setVerifyOpen(true);
      setAwaiting(null);
      setError("");
      setNotice("");
      return;
    }
    void submitVote(counts.myVote === choice ? "none" : choice);
  }

  async function handleEmailRequest(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    const trimmed = email.trim();
    const provider = mailboxFor(trimmed);
    // Ouvre l'onglet de la boîte mail tout de suite (autorisé par le clic),
    // puis le redirige dès que l'e-mail est parti.
    let mailWindow: Window | null = null;
    if (provider && typeof window !== "undefined") {
      try {
        mailWindow = window.open("about:blank", "_blank");
      } catch {
        mailWindow = null;
      }
    }
    setPending("request");
    setError("");
    setNotice("");
    try {
      const result = await requestVoteConfirmation(trimmed, chosenVote);
      const local = Boolean(result.localConfirmUrl);
      if (mailWindow && mailWindow !== window) {
        try {
          if (result.sent && !local && provider) {
            mailWindow.opener = null;
            mailWindow.location.href = provider.url;
          } else {
            mailWindow.close();
          }
        } catch {
          /* onglet déjà fermé */
        }
      }
      setAwaiting({
        email: result.email || trimmed,
        localConfirmUrl: result.localConfirmUrl,
        mailboxLabel: provider?.label,
        mailboxUrl: provider?.url,
      });
      setNotice(result.message);
    } catch (err) {
      if (mailWindow && mailWindow !== window) {
        try {
          mailWindow.close();
        } catch {
          /* déjà fermé */
        }
      }
      setError(errorText(err, "La demande de confirmation n'a pas pu aboutir. Réessayez."));
    } finally {
      setPending(null);
    }
  }

  async function resendEmail() {
    if (!awaiting || pending) return;
    setPending("resend");
    setError("");
    setNotice("");
    try {
      const result = await requestVoteConfirmation(awaiting.email, chosenVote);
      setAwaiting({
        email: result.email || awaiting.email,
        localConfirmUrl: result.localConfirmUrl,
        mailboxLabel: awaiting.mailboxLabel,
        mailboxUrl: awaiting.mailboxUrl,
      });
      setNotice(result.message);
    } catch (err) {
      setError(errorText(err, "L'e-mail n'a pas pu être renvoyé. Réessayez dans un instant."));
    } finally {
      setPending(null);
    }
  }

  async function handleAccountSubmit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setPending("account");
    setError("");
    setNotice("");
    try {
      if (accountMode === "register") {
        await accountRegister(email.trim(), password);
      } else {
        await accountLogin(email.trim(), password);
      }
      const next = await sendVote(chosenVote);
      setCounts(next);
      setVerifyOpen(false);
      setAwaiting(null);
      setPassword("");
      setNotice(
        accountMode === "register"
          ? "Compte créé et vote officiel enregistré. Merci !"
          : "Connexion réussie et vote officiel enregistré. Merci !",
      );
    } catch (err) {
      setError(errorText(err, "La connexion au compte n'a pas pu aboutir. Réessayez."));
    } finally {
      setPending(null);
    }
  }

  async function handleLogout() {
    if (pending) return;
    setPending("logout");
    setError("");
    setNotice("");
    try {
      await accountLogout();
      setCounts(await fetchVotes());
      setNotice("Vous êtes déconnecté. Votre vote officiel reste comptabilisé.");
    } catch (err) {
      setError(errorText(err, "La déconnexion n'a pas abouti."));
    } finally {
      setPending(null);
    }
  }

  const ready = state === "ready" && counts !== null;
  const up = counts?.up ?? 0;
  const down = counts?.down ?? 0;
  const total = counts?.total ?? up + down;
  const myVote = counts?.myVote ?? null;
  const upBusy =
    pending === "up" ||
    (pending === "none" && myVote === "up") ||
    pending === "request" ||
    pending === "resend";
  const downBusy =
    pending === "down" ||
    (pending === "none" && myVote === "down") ||
    pending === "request" ||
    pending === "resend";

  let summary = "Chargement des votes officiels.";
  if (state === "error") summary = "Les votes officiels ne sont pas joignables pour le moment.";
  if (ready && total === 0) {
    summary = "Aucun vote officiel pour l'instant. Soyez la première personne à voter.";
  }
  if (ready && total > 0) {
    summary = `${plural(up, "personne aime", "personnes aiment")} · ${plural(
      down,
      "personne n'aime pas",
      "personnes n'aiment pas",
    )} — votes officiels vérifiés`;
  }

  const modal =
    verifyOpen && ready && !counts?.verified && typeof document !== "undefined"
      ? createPortal(
          <div
            className="mp-like-modal-backdrop"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) cancelVerify();
            }}
          >
            <div
              className="mp-like-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="mp-like-modal-title"
            >
              <div className="mp-like-modal-head">
                <div>
                  <p className="mp-eyebrow">Vote officiel</p>
                  <h2 id="mp-like-modal-title">
                    Confirmez votre vote{" "}
                    <span className="mp-like-modal-choice">
                      «&nbsp;{chosenVote === "up" ? "J'aime" : "J'aime pas"}&nbsp;»
                    </span>
                  </h2>
                </div>
                <button
                  type="button"
                  className="mp-like-modal-close"
                  onClick={cancelVerify}
                  aria-label="Fermer la fenêtre de vote"
                  disabled={pending !== null}
                >
                  <X size={18} aria-hidden="true" />
                </button>
              </div>
              <p className="mp-like-modal-lead">
                Un vote officiel est vérifié pour éviter les faux votes et les spams. Deux
                solutions au choix, très rapides.
              </p>

              <div className="mp-like-verify" role="group" aria-label="Confirmer votre vote officiel">
                <div className="mp-like-tabs" role="tablist" aria-label="Moyen de vérification">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={method === "email"}
                    className={`mp-like-tab${method === "email" ? " is-active" : ""}`}
                    onClick={() => {
                      setMethod("email");
                      setAwaiting(null);
                      setError("");
                      setNotice("");
                    }}
                  >
                    <Mail size={14} aria-hidden="true" />
                    Par e-mail
                    <span className="mp-like-tab-tag">Le plus simple</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={method === "account"}
                    className={`mp-like-tab${method === "account" ? " is-active" : ""}`}
                    onClick={() => {
                      setMethod("account");
                      setAwaiting(null);
                      setError("");
                      setNotice("");
                    }}
                  >
                    <UserPlus size={14} aria-hidden="true" />
                    Mon compte
                  </button>
                </div>

                {method === "email" ? (
                  awaiting ? (
                    <div className="mp-like-awaiting">
                      <p className="mp-like-awaiting-title">
                        Dernière étape : cliquez sur le bouton dans l'e-mail reçu
                      </p>
                      <ol className="mp-like-steps">
                        <li>
                          <span>1</span>
                          <span>
                            Ouvrez votre boîte mail <strong>{awaiting.email}</strong>.
                          </span>
                        </li>
                        <li>
                          <span>2</span>
                          <span>
                            Cliquez sur le bouton <strong className="mp-like-nowrap">«&nbsp;Confirmer mon vote&nbsp;»</strong> dans le
                            message reçu.
                          </span>
                        </li>
                        <li>
                          <span>3</span>
                          <span>
                            Revenez sur cette page : votre vote est validé automatiquement.
                          </span>
                        </li>
                      </ol>
                      {awaiting.localConfirmUrl ? (
                        <a
                          className="mp-like-confirm-btn"
                          href={awaiting.localConfirmUrl}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <Mail size={15} aria-hidden="true" />
                          Confirmer mon vote (aperçu local)
                        </a>
                      ) : null}
                      {awaiting.mailboxUrl && !awaiting.localConfirmUrl ? (
                        <a
                          className="mp-like-mailbox-btn"
                          href={awaiting.mailboxUrl}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <Mail size={16} aria-hidden="true" />
                          {awaiting.mailboxLabel || "Ouvrir ma boîte mail"}
                          <ExternalLink size={14} aria-hidden="true" />
                        </a>
                      ) : null}
                      <p className="mp-like-awaiting-note">
                        Le lien est valable 30 minutes et ne fonctionne qu'une seule fois. Pensez à
                        vérifier les spams si vous ne voyez pas le message.
                      </p>
                      <div className="mp-like-awaiting-actions">
                        <button
                          type="button"
                          className="mp-like-linkbtn"
                          onClick={() => void resendEmail()}
                          disabled={pending !== null}
                        >
                          {pending === "resend" ? (
                            <Loader2 size={13} className="mp-spin" aria-hidden="true" />
                          ) : (
                            <RefreshCw size={13} aria-hidden="true" />
                          )}
                          Renvoyer l'e-mail
                        </button>
                        <button
                          type="button"
                          className="mp-like-linkbtn"
                          onClick={() => {
                            setAwaiting(null);
                            setNotice("");
                            setError("");
                          }}
                          disabled={pending !== null}
                        >
                          Modifier l'adresse
                        </button>
                      </div>
                    </div>
                  ) : (
                    <form className="mp-like-form" onSubmit={handleEmailRequest}>
                      <ol className="mp-like-steps mp-like-steps--compact">
                        <li>
                          <span>1</span>
                          <span>Entrez votre adresse e-mail ci-dessous.</span>
                        </li>
                        <li>
                          <span>2</span>
                          <span>Ouvrez votre boîte mail (elle s'ouvre automatiquement).</span>
                        </li>
                        <li>
                          <span>3</span>
                          <span>
                            Cliquez sur le bouton <strong className="mp-like-nowrap">«&nbsp;Confirmer mon vote&nbsp;»</strong>.
                          </span>
                        </li>
                      </ol>
                      <label htmlFor="mp-like-email">Adresse e-mail</label>
                      <input
                        id="mp-like-email"
                        type="email"
                        required
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                        placeholder="vous@exemple.fr"
                        autoComplete="email"
                        disabled={pending !== null}
                      />
                      <button type="submit" className="mp-like-submit" disabled={pending !== null}>
                        {pending === "request" ? (
                          <Loader2 size={15} className="mp-spin" aria-hidden="true" />
                        ) : (
                          <Mail size={15} aria-hidden="true" />
                        )}
                        Envoyer l'e-mail de confirmation
                      </button>
                      <p className="mp-like-form-note">
                        Un seul clic sur le bouton du message suffit à valider votre vote officiel.
                        Une seule demande par minute et par adresse.
                      </p>
                      <button type="button" className="mp-like-cancel" onClick={cancelVerify}>
                        Annuler
                      </button>
                    </form>
                  )
                ) : (
                  <div className="mp-like-account">
                    <div className="mp-like-tabs mp-like-tabs--sub">
                      <button
                        type="button"
                        aria-pressed={accountMode === "register"}
                        className={`mp-like-tab${accountMode === "register" ? " is-active" : ""}`}
                        onClick={() => {
                          setAccountMode("register");
                          setError("");
                        }}
                      >
                        Créer un compte
                      </button>
                      <button
                        type="button"
                        aria-pressed={accountMode === "login"}
                        className={`mp-like-tab${accountMode === "login" ? " is-active" : ""}`}
                        onClick={() => {
                          setAccountMode("login");
                          setError("");
                        }}
                      >
                        J'ai déjà un compte
                      </button>
                    </div>
                    <form className="mp-like-form" onSubmit={handleAccountSubmit}>
                      <label htmlFor="mp-like-account-email">Adresse e-mail</label>
                      <input
                        id="mp-like-account-email"
                        type="email"
                        required
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                        placeholder="vous@exemple.fr"
                        autoComplete="email"
                        disabled={pending !== null}
                      />
                      <label htmlFor="mp-like-account-password">Mot de passe</label>
                      <input
                        id="mp-like-account-password"
                        type="password"
                        required
                        minLength={8}
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        placeholder="8 caractères minimum"
                        autoComplete={accountMode === "register" ? "new-password" : "current-password"}
                        disabled={pending !== null}
                      />
                      <button type="submit" className="mp-like-submit" disabled={pending !== null}>
                        {pending === "account" ? (
                          <Loader2 size={15} className="mp-spin" aria-hidden="true" />
                        ) : accountMode === "register" ? (
                          <UserPlus size={15} aria-hidden="true" />
                        ) : (
                          <LogIn size={15} aria-hidden="true" />
                        )}
                        {accountMode === "register"
                          ? "Créer mon compte et voter"
                          : "Me connecter et voter"}
                      </button>
                      <p className="mp-like-form-note">
                        Le vote est rattaché à votre compte : un seul vote officiel par compte,
                        modifiable ou retirable à tout moment.
                      </p>
                      <button type="button" className="mp-like-cancel" onClick={cancelVerify}>
                        Annuler
                      </button>
                    </form>
                  </div>
                )}
              </div>
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <div className="mp-like">
      <div className="mp-like-actions">
        <motion.button
          type="button"
          id="mp-vote-up"
          className={`mp-like-btn mp-like-btn--up${myVote === "up" ? " is-picked" : ""}`}
          onClick={() => onVoteClick("up")}
          disabled={!ready || pending !== null}
          aria-pressed={myVote === "up"}
          title={myVote === "up" ? "Retirer mon vote officiel" : "Voter J'aime (vote officiel)"}
          whileTap={reduceMotion ? undefined : { scale: 0.97 }}
        >
          <span className="mp-like-icon">
            {upBusy ? (
              <Loader2 size={22} className="mp-spin" aria-hidden="true" />
            ) : (
              <ThumbsUp size={22} aria-hidden="true" />
            )}
          </span>
          <span className="mp-like-label">J'aime</span>
          <strong className="mp-like-count" id="mp-vote-up-count">
            {ready ? up : "-"}
          </strong>
        </motion.button>

        <motion.button
          type="button"
          id="mp-vote-down"
          className={`mp-like-btn mp-like-btn--down${myVote === "down" ? " is-picked" : ""}`}
          onClick={() => onVoteClick("down")}
          disabled={!ready || pending !== null}
          aria-pressed={myVote === "down"}
          title={myVote === "down" ? "Retirer mon vote officiel" : "Voter J'aime pas (vote officiel)"}
          whileTap={reduceMotion ? undefined : { scale: 0.97 }}
        >
          <span className="mp-like-icon">
            {downBusy ? (
              <Loader2 size={22} className="mp-spin" aria-hidden="true" />
            ) : (
              <ThumbsDown size={22} aria-hidden="true" />
            )}
          </span>
          <span className="mp-like-label">J'aime pas</span>
          <strong className="mp-like-count" id="mp-vote-down-count">
            {ready ? down : "-"}
          </strong>
        </motion.button>
      </div>

      <p className="mp-like-status" role="status" aria-live="polite">
        {summary}
      </p>

      {ready && counts?.verified ? (
        <div className="mp-like-verified">
          <ShieldCheck size={15} aria-hidden="true" />
          <span>
            Vote officiel vérifié · {counts.email}
            {counts.method === "account" ? " (compte)" : " (e-mail)"}
          </span>
          {counts.method === "account" ? (
            <button
              type="button"
              className="mp-link-btn"
              onClick={() => void handleLogout()}
              disabled={pending !== null}
            >
              <LogOut size={12} aria-hidden="true" />
              Se déconnecter
            </button>
          ) : null}
        </div>
      ) : ready ? (
        <p className="mp-like-help">
          Vote officiel : confirmez votre vote par e-mail (un clic sur le bouton reçu) ou avec un
          compte du site pour qu'il soit comptabilisé.
        </p>
      ) : null}

      {notice ? (
        <p className="mp-like-notice" role="status" aria-live="polite">
          {notice}
        </p>
      ) : null}
      {error ? (
        <p className="mp-like-error" role="alert">
          {error}
        </p>
      ) : null}

      {counts?.myVote ? (
        <p className="mp-like-foot">
          Votre vote officiel est enregistré. Cliquez à nouveau sur le même pouce pour le retirer,
          ou sur l'autre pour changer d'avis.
        </p>
      ) : null}

      {state === "error" ? (
        <button type="button" className="mp-link-btn" onClick={() => void load()}>
          <RefreshCw size={13} aria-hidden="true" />
          Réessayer
        </button>
      ) : null}

      {modal}
    </div>
  );
}
