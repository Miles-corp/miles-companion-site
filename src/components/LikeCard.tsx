import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  Loader2,
  LogIn,
  LogOut,
  Mail,
  RefreshCw,
  ShieldCheck,
  ThumbsDown,
  ThumbsUp,
  UserPlus,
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
  const [awaiting, setAwaiting] = useState<{ email: string; localConfirmUrl?: string } | null>(null);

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
  // si le vote officiel est validé (le lien de confirmation peut être ouvert
  // dans un autre onglet ou depuis un autre appareil).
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
    setPending("request");
    setError("");
    setNotice("");
    try {
      const result = await requestVoteConfirmation(email.trim(), chosenVote);
      setAwaiting({ email: result.email || email.trim(), localConfirmUrl: result.localConfirmUrl });
      setNotice(result.message);
    } catch (err) {
      setError(errorText(err, "La demande de confirmation n'a pas pu aboutir. Réessayez."));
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

  function cancelVerify() {
    if (pending) return;
    setVerifyOpen(false);
    setAwaiting(null);
    setError("");
    setNotice("");
  }

  const ready = state === "ready" && counts !== null;
  const up = counts?.up ?? 0;
  const down = counts?.down ?? 0;
  const total = counts?.total ?? up + down;
  const myVote = counts?.myVote ?? null;
  const upBusy =
    pending === "up" || (pending === "none" && myVote === "up") || pending === "request";
  const downBusy =
    pending === "down" || (pending === "none" && myVote === "down") || pending === "request";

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
              <Loader2 size={20} className="mp-spin" aria-hidden="true" />
            ) : (
              <ThumbsUp size={20} aria-hidden="true" />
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
              <Loader2 size={20} className="mp-spin" aria-hidden="true" />
            ) : (
              <ThumbsDown size={20} aria-hidden="true" />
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
          <ShieldCheck size={14} aria-hidden="true" />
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
          Vote officiel : confirmez votre vote par e-mail ou avec un compte du site pour qu'il
          soit comptabilisé.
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

      {verifyOpen && ready && !counts?.verified ? (
        <div className="mp-like-verify" role="group" aria-label="Confirmer votre vote officiel">
          <p className="mp-like-verify-title">
            Vote officiel — confirmez votre choix « {chosenVote === "up" ? "J'aime" : "J'aime pas"} »
          </p>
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
              Par e-mail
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
              Mon compte
            </button>
          </div>

          {method === "email" ? (
            awaiting ? (
              <div className="mp-like-awaiting">
                <p>
                  <strong>Un e-mail de confirmation a été envoyé à {awaiting.email}.</strong>
                </p>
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
                <p className="mp-like-awaiting-note">
                  Ouvrez le message reçu et cliquez sur le bouton « Confirmer mon vote ». Cette page
                  se met à jour automatiquement dès que le vote est validé.
                </p>
                <button type="button" className="mp-like-cancel" onClick={cancelVerify}>
                  Annuler
                </button>
              </div>
            ) : (
              <form className="mp-like-form" onSubmit={handleEmailRequest}>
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
                  Recevoir le bouton de confirmation
                </button>
                <p className="mp-like-form-note">
                  Un lien à usage unique et valable 30 minutes vous sera envoyé. Aucune autre
                  donnée n'est demandée.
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
      ) : null}

      {counts?.myVote && !verifyOpen ? (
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
    </div>
  );
}
