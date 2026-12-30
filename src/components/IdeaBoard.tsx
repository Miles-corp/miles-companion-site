import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { FormEvent } from "react";
import { ArrowLeft, Loader2, Mail, RefreshCw } from "lucide-react";
import { GoogleAuthLink } from "./GoogleAuthLink";
import { IdeaCard } from "./IdeaCard";
import { IdeaForm } from "./IdeaForm";
import { PublicModal } from "./PublicModal";
import {
  errorMessage,
  fetchIdeas,
  fetchVotes,
  isPublicApiError,
  requestIdentityVerification,
  supportIdea,
} from "../lib/publicApi";
import type { Idea, IdeaStatus, IdeasSort, VoteCounts } from "../lib/publicApi";
import { IDEA_STATUSES } from "../lib/ideas";
import { isValidEmail } from "../lib/mailbox";
import {
  clearPendingIdeaSupport,
  emitIdentity,
  onIdentity,
  onVotes,
  readPendingIdeaSupport,
  savePendingIdeaSupport,
} from "../lib/publicEvents";

const RESEND_DELAY_SECONDS = 30;

/* ---------- Popup de vérification e-mail avant de soutenir une idée ---------- */

function SupportVerifyModal({
  idea,
  onClose,
  onVerified,
  googleAuth,
}: {
  idea: Idea;
  onClose: () => void;
  onVerified: (counts: VoteCounts) => void;
  googleAuth: boolean;
}) {
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState<"request" | "resend" | null>(null);
  const [error, setError] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const [awaiting, setAwaiting] = useState<{
    email: string;
    message: string;
    localVerifyUrl?: string;
  } | null>(null);
  const emailId = useId();
  const onVerifiedRef = useRef(onVerified);
  onVerifiedRef.current = onVerified;

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = window.setTimeout(() => setCooldown((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  useEffect(() => {
    if (!awaiting) return undefined;
    let stopped = false;
    const check = async () => {
      try {
        const next = await fetchVotes();
        if (stopped) return;
        if (next.verified) onVerifiedRef.current(next);
      } catch {
        /* prochain tick */
      }
    };
    const timer = window.setInterval(() => void check(), 2500);
    const onFocus = () => void check();
    window.addEventListener("focus", onFocus);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [awaiting]);

  async function send(mode: "request" | "resend") {
    if (pending) return;
    const cleanEmail = email.trim();
    if (!isValidEmail(cleanEmail)) {
      setError("Entrez une adresse e-mail valide (par exemple vous@exemple.fr).");
      return;
    }
    setPending(mode);
    setError("");
    try {
      const result = await requestIdentityVerification(cleanEmail);
      savePendingIdeaSupport(idea.id, !idea.supportedByMe);
      setAwaiting({
        email: result.email || cleanEmail,
        message:
          result.message ||
          "Si l'adresse est valide, un lien de vérification vient d'être envoyé.",
        localVerifyUrl: result.localVerifyUrl,
      });
      setCooldown(RESEND_DELAY_SECONDS);
    } catch (err) {
      if (isPublicApiError(err) && err.retryAfter) setCooldown(err.retryAfter);
      setError(
        errorMessage(
          err,
          "La demande de vérification n'a pas pu aboutir. Réessayez dans un instant.",
        ),
      );
    } finally {
      setPending(null);
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    void send("request");
  }

  return (
    <PublicModal
      eyebrow="Vérification e-mail · sans compte"
      title="Confirmez votre adresse e-mail"
      onClose={onClose}
      closeDisabled={pending !== null}
      size="md"
    >
      {awaiting ? (
        <div className="mp-awaiting">
          <p className="mp-awaiting-title">Dernière étape : cliquez sur le lien reçu par e-mail</p>
          <p className="mp-modal-lead">
            Un clic suffit : votre adresse est vérifiée et votre soutien à l'idée «&nbsp;
            {idea.title}&nbsp;» est enregistré automatiquement.
          </p>
          <ol className="mp-like-steps">
            <li>
              <span aria-hidden="true">1</span>
              <span>
                Ouvrez votre boîte mail <strong>{awaiting.email}</strong>.
              </span>
            </li>
            <li>
              <span aria-hidden="true">2</span>
              <span>Cliquez sur le lien de vérification contenu dans le message.</span>
            </li>
            <li>
              <span aria-hidden="true">3</span>
              <span>
                Revenez ici : votre soutien est enregistré et cette fenêtre se met à jour
                automatiquement.
              </span>
            </li>
          </ol>
          {awaiting.localVerifyUrl ? (
            <a className="mp-btn mp-btn--primary mp-awaiting-link" href={awaiting.localVerifyUrl}>
              <Mail size={15} aria-hidden="true" />
              Ouvrir le lien de vérification (aperçu local)
            </a>
          ) : null}
          <p className="mp-awaiting-note">
            Lien valable 30 minutes, à usage unique. Pensez à vérifier les spams. Aucun compte ni
            mot de passe n'est nécessaire.
          </p>
          {awaiting.message ? (
            <p className="mp-form-note" role="status" aria-live="polite">
              {awaiting.message}
            </p>
          ) : null}
          {error ? (
            <p className="mp-form-error" role="alert">
              {error}
            </p>
          ) : null}
          <div className="mp-awaiting-actions">
            <button
              type="button"
              className="mp-link-btn"
              onClick={() => void send("resend")}
              disabled={pending !== null || cooldown > 0}
            >
              {pending === "resend" ? (
                <Loader2 size={13} className="mp-spin" aria-hidden="true" />
              ) : (
                <RefreshCw size={13} aria-hidden="true" />
              )}
              {cooldown > 0 ? `Renvoyer l'e-mail (${cooldown} s)` : "Renvoyer l'e-mail"}
            </button>
            <button
              type="button"
              className="mp-link-btn"
              onClick={() => {
                setAwaiting(null);
                setError("");
              }}
              disabled={pending !== null}
            >
              <ArrowLeft size={13} aria-hidden="true" />
              Modifier l'adresse
            </button>
          </div>
        </div>
      ) : (
        <form className="mp-form-stack" onSubmit={handleSubmit} noValidate>
          <p className="mp-modal-lead">
            Pour soutenir une idée, confirmez simplement votre adresse e-mail. Un lien à usage
            unique valable 30 minutes vous est envoyé ; aucun compte, aucun mot de passe à créer.
          </p>
          <label className="mp-field" htmlFor={emailId}>
            <span>Adresse e-mail</span>
            <input
              id={emailId}
              type="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="vous@exemple.fr"
              autoComplete="email"
              disabled={pending !== null}
              data-autofocus
            />
          </label>
          {error ? (
            <p className="mp-form-error" role="alert">
              {error}
            </p>
          ) : null}
          <button type="submit" className="mp-btn mp-btn--primary" disabled={pending !== null}>
            {pending === "request" ? (
              <Loader2 size={15} className="mp-spin" aria-hidden="true" />
            ) : (
              <Mail size={15} aria-hidden="true" />
            )}
            Recevoir le lien de vérification
          </button>
          {googleAuth ? (
            <>
              <div className="mp-auth-sep" role="separator" aria-label="ou">
                <span>ou</span>
              </div>
              <GoogleAuthLink
                next="idea"
                onClick={() => savePendingIdeaSupport(idea.id, !idea.supportedByMe)}
              />
              <p className="mp-form-fine">
                Vérification immédiate avec votre compte Google : votre soutien à cette idée sera
                enregistré à votre retour.
              </p>
            </>
          ) : null}
          <p className="mp-form-fine">
            Votre adresse n'est jamais affichée publiquement. Elle sert uniquement à vérifier les
            idées et les soutiens. Envoi du lien via Brevo.
          </p>
          <div className="mp-modal-actions">
            <button
              type="button"
              className="mp-btn mp-btn--ghost"
              onClick={onClose}
              disabled={pending !== null}
            >
              Annuler
            </button>
          </div>
        </form>
      )}
    </PublicModal>
  );
}

/* ---------- Section idées (proposer + liste publiée) ---------- */

/**
 * Section « Proposer une idée » et liste publique des idées publiées.
 * Chargement paresseux à l'approche de la section, aucune donnée fictive.
 */
export function IdeaBoard({ className = "" }: { className?: string }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(false);
  const [verified, setVerified] = useState(false);
  const [googleAuth, setGoogleAuth] = useState(false);
  const [statusFilter, setStatusFilter] = useState<IdeaStatus | "">("");
  const [sort, setSort] = useState<IdeasSort>("recent");
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  const [ideas, setIdeas] = useState<Idea[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [listState, setListState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [listError, setListError] = useState("");
  const [supportBusy, setSupportBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [verifyIdea, setVerifyIdea] = useState<Idea | null>(null);

  // Chargement paresseux : la liste et l'état de vérification ne sont chargés
  // que lorsque la section approche du viewport.
  useEffect(() => {
    const node = rootRef.current;
    if (!node) return undefined;
    if (typeof IntersectionObserver === "undefined") {
      setActive(true);
      return undefined;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setActive(true);
          observer.disconnect();
        }
      },
      { rootMargin: "420px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const refreshVotes = useCallback(async () => {
    try {
      const next = await fetchVotes();
      setVerified(Boolean(next.verified));
      setGoogleAuth(Boolean(next.googleAuth));
    } catch {
      /* état de vérification conservé */
    }
  }, []);

  useEffect(() => {
    if (!active) return undefined;
    void refreshVotes();
    const offIdentity = onIdentity(() => {
      void refreshVotes();
      setReloadKey((key) => key + 1);
    });
    const offVotes = onVotes((next) => {
      if (next && typeof next.verified === "boolean") {
        setVerified(next.verified);
        setGoogleAuth(Boolean(next.googleAuth));
      }
    });
    const onFocus = () => {
      void refreshVotes();
    };
    window.addEventListener("focus", onFocus);
    return () => {
      offIdentity();
      offVotes();
      window.removeEventListener("focus", onFocus);
    };
  }, [active, refreshVotes]);

  useEffect(() => {
    if (!active) return undefined;
    let stopped = false;
    setListState("loading");
    setListError("");
    fetchIdeas({ statut: statusFilter, tri: sort, page })
      .then((result) => {
        if (stopped) return;
        setIdeas(result.ideas);
        setTotal(result.total);
        setHasMore(result.hasMore);
        setListState("ready");
      })
      .catch((err) => {
        if (stopped) return;
        setListState("error");
        setListError(
          errorMessage(err, "Les propositions publiées ne sont pas joignables pour le moment."),
        );
      });
    return () => {
      stopped = true;
    };
  }, [active, statusFilter, sort, page, reloadKey]);

  const handleIdentityVerified = useCallback(
    async (_counts: VoteCounts) => {
      setVerifyIdea(null);
      setError("");
      emitIdentity({ focus: "ideas" });
      const pending = readPendingIdeaSupport();
      if (pending) {
        try {
          const result = await supportIdea(pending.ideaId, pending.support);
          setIdeas((previous) =>
            previous.map((item) =>
              item.id === pending.ideaId
                ? {
                    ...item,
                    supportedByMe: result.supported,
                    supportCount: result.supportCount,
                  }
                : item,
            ),
          );
          setNotice(
            result.supported
              ? "Votre adresse est vérifiée et votre soutien à l'idée est enregistré."
              : "Votre adresse est vérifiée et votre soutien à l'idée a été retiré.",
          );
        } catch {
          setNotice(
            "Votre adresse e-mail est vérifiée. Vous pouvez soutenir à nouveau l'idée.",
          );
        }
        clearPendingIdeaSupport();
      } else {
        setNotice(
          "Votre adresse e-mail est vérifiée. Vous pouvez soutenir les idées et en proposer.",
        );
      }
      setVerified(true);
      setReloadKey((key) => key + 1);
    },
    [],
  );

  async function handleSupport(idea: Idea) {
    if (supportBusy) return;
    const wantSupport = !idea.supportedByMe;
    setSupportBusy(idea.id);
    setNotice("");
    setError("");
    try {
      const result = await supportIdea(idea.id, wantSupport);
      setIdeas((previous) =>
        previous.map((item) =>
          item.id === idea.id
            ? { ...item, supportedByMe: result.supported, supportCount: result.supportCount }
            : item,
        ),
      );
      setNotice(
        result.supported
          ? "Votre soutien à l'idée est enregistré."
          : "Votre soutien à l'idée a été retiré.",
      );
    } catch (err) {
      const needsVerification =
        isPublicApiError(err) &&
        (err.status === 401 ||
          err.status === 403 ||
          err.code === "unverified" ||
          err.code === "verification_required");
      if (needsVerification) {
        setVerifyIdea(idea);
      } else {
        setError(
          errorMessage(err, "Le soutien n'a pas pu être enregistré. Réessayez dans un instant."),
        );
      }
    } finally {
      setSupportBusy(null);
    }
  }

  function changeFilter(next: IdeaStatus | "") {
    setStatusFilter(next);
    setPage(1);
    setIdeas([]);
    setNotice("");
    setError("");
  }

  function changeSort(next: IdeasSort) {
    setSort(next);
    setPage(1);
    setIdeas([]);
  }

  function changePage(next: number) {
    if (next < 1) return;
    setPage(next);
    setIdeas([]);
  }

  const loading = listState === "loading";

  return (
    <div ref={rootRef} className={`mp-idea-board${className ? ` ${className}` : ""}`}>
      <div className="mp-idea-layout">
        <div className="mp-idea-form-col" id="proposer-une-idee">
          <p className="mp-eyebrow">Proposer une idée</p>
          <h3 className="mp-idea-heading">Une idée pour MILES ?</h3>
          <p className="mp-idea-lead">
            Nous lisons tout, nous publions ce qui est utile, et nous vous disons où ça en est.
            Chaque proposition est relue avant publication : elle n'apparaît jamais
            automatiquement.
          </p>
          <IdeaForm
            verified={verified}
            googleAuth={googleAuth}
            onSubmitted={() => setReloadKey((key) => key + 1)}
          />
        </div>

        <div className="mp-idea-list-col" id="idees-publiees">
          <p className="mp-eyebrow">Idées publiées</p>
          <h3 className="mp-idea-heading">Ce qui est proposé, et où ça en est.</h3>

          <div className="mp-idea-toolbar">
            <div className="mp-idea-filters" role="group" aria-label="Filtrer par statut">
              <button
                type="button"
                className={`mp-chip${statusFilter === "" ? " is-active" : ""}`}
                aria-pressed={statusFilter === ""}
                onClick={() => changeFilter("")}
              >
                Toutes
              </button>
              {IDEA_STATUSES.map((status) => (
                <button
                  key={status.value}
                  type="button"
                  className={`mp-chip${statusFilter === status.value ? " is-active" : ""}`}
                  aria-pressed={statusFilter === status.value}
                  onClick={() => changeFilter(status.value)}
                >
                  {status.label}
                </button>
              ))}
            </div>
            <div className="mp-idea-sort" role="group" aria-label="Trier les idées">
              <button
                type="button"
                className={`mp-chip${sort === "recent" ? " is-active" : ""}`}
                aria-pressed={sort === "recent"}
                onClick={() => changeSort("recent")}
              >
                Récentes
              </button>
              <button
                type="button"
                className={`mp-chip${sort === "soutenues" ? " is-active" : ""}`}
                aria-pressed={sort === "soutenues"}
                onClick={() => changeSort("soutenues")}
              >
                Plus soutenues
              </button>
            </div>
          </div>

          <p className="mp-idea-note">
            Chaque proposition est relue avant publication. Les soutiens d'idées sont indépendants
            du soutien général à MILES.
          </p>

          <div aria-live="polite" className="mp-idea-feedback">
            {notice ? <p className="mp-like-notice">{notice}</p> : null}
            {error ? (
              <p className="mp-like-error" role="alert">
                {error}
              </p>
            ) : null}
          </div>

          {!active || (loading && ideas.length === 0) ? (
            <p className="mp-idea-loading" role="status">
              <Loader2 size={15} className="mp-spin" aria-hidden="true" />
              Chargement des idées publiées…
            </p>
          ) : null}

          {listState === "error" ? (
            <div className="mp-idea-empty mp-idea-empty--error" role="alert">
              <p>{listError}</p>
              <button
                type="button"
                className="mp-link-btn"
                onClick={() => setReloadKey((key) => key + 1)}
              >
                <RefreshCw size={13} aria-hidden="true" />
                Réessayer
              </button>
            </div>
          ) : null}

          {active && listState === "ready" && ideas.length === 0 ? (
            <p className="mp-idea-empty">
              Aucune proposition publiée pour l'instant. La première peut venir de vous.
            </p>
          ) : null}

          {ideas.length > 0 ? (
            <div className="mp-idea-list" aria-busy={loading}>
              {ideas.map((idea) => (
                <IdeaCard
                  key={idea.id}
                  idea={idea}
                  onSupport={(item) => void handleSupport(item)}
                  busy={supportBusy === idea.id}
                />
              ))}
            </div>
          ) : null}

          {ideas.length > 0 && (page > 1 || hasMore) ? (
            <nav className="mp-idea-pagination" aria-label="Pagination des idées">
              <button
                type="button"
                className="mp-btn mp-btn--ghost"
                onClick={() => changePage(page - 1)}
                disabled={page <= 1 || loading}
              >
                Précédent
              </button>
              <span className="mp-idea-page">
                Page {page}
                {total > 0
                  ? ` · ${total} proposition${total < 2 ? "" : "s"}`
                  : ""}
              </span>
              <button
                type="button"
                className="mp-btn mp-btn--ghost"
                onClick={() => changePage(page + 1)}
                disabled={!hasMore || loading}
              >
                Suivant
              </button>
            </nav>
          ) : null}
        </div>
      </div>

      {verifyIdea ? (
        <SupportVerifyModal
          idea={verifyIdea}
          googleAuth={googleAuth}
          onClose={() => setVerifyIdea(null)}
          onVerified={(next) => void handleIdentityVerified(next)}
        />
      ) : null}
    </div>
  );
}
