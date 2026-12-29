import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  Check,
  EyeOff,
  Loader2,
  LogOut,
  Pencil,
  RefreshCw,
  Save,
  Send,
  Trash2,
  X,
} from "lucide-react";
import {
  adminIdeaAction,
  errorMessage,
  fetchAdminIdeas,
  isPublicApiError,
} from "../lib/publicApi";
import type {
  AdminIdea,
  AdminIdeaAction,
  AdminIdeasFilter,
  IdeaStatus,
} from "../lib/publicApi";
import {
  IDEA_STATUSES,
  ideaStatusClass,
  ideaStatusLabel,
  validateIdeaDraft,
} from "../lib/ideas";
import { formatFrenchDate } from "../lib/supporterCard";
import "./presentation.css";
import "./cinematic.css";

const TOKEN_KEY = "miles.admin.token.v1";

const TABS: { value: AdminIdeasFilter; label: string }[] = [
  { value: "en_attente", label: "En attente" },
  { value: "publiees", label: "Publiées" },
  { value: "toutes", label: "Toutes" },
];

function readStoredToken(): string {
  try {
    return window.sessionStorage.getItem(TOKEN_KEY) || "";
  } catch {
    return "";
  }
}

function storeToken(token: string): void {
  try {
    if (token) window.sessionStorage.setItem(TOKEN_KEY, token);
    else window.sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    /* sessionStorage indisponible : le jeton reste en mémoire pour l'onglet */
  }
}

function dateOrDash(value: number | null | undefined): string {
  const label = formatFrenchDate(value ?? null);
  return label || "—";
}

function moderationLabel(idea: AdminIdea): string {
  if (idea.published) return "Publiée";
  if (idea.moderation === "refused") return "Refusée";
  if (idea.moderation === "published") return "Dépubliée";
  return "En attente";
}

function moderationTone(idea: AdminIdea): string {
  if (idea.published) return "ok";
  if (idea.moderation === "refused") return "refused";
  return "pending";
}

/**
 * Page /admin (hors navigation publique, noindex) : modération des idées.
 * Le jeton d'administration est saisi manuellement, conservé uniquement en
 * sessionStorage et envoyé en Authorization: Bearer. Il n'est jamais inclus
 * dans le bundle du site.
 */
export function AdminIdeasPage() {
  const [token, setToken] = useState<string>("");
  const [tokenInput, setTokenInput] = useState("");
  const [validatedToken, setValidatedToken] = useState<string | null>(null);
  const [tab, setTab] = useState<AdminIdeasFilter>("en_attente");
  const [ideas, setIdeas] = useState<AdminIdea[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [loginError, setLoginError] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editBody, setEditBody] = useState("");
  const [editPseudo, setEditPseudo] = useState("");
  const [editError, setEditError] = useState("");
  const [statusDrafts, setStatusDrafts] = useState<Record<string, IdeaStatus>>({});
  const [responseDrafts, setResponseDrafts] = useState<Record<string, string>>({});
  const bootRef = useRef(false);

  // noindex + titre de la page admin (restaurés à la sortie).
  useEffect(() => {
    const meta = document.head.querySelector<HTMLMetaElement>('meta[name="robots"]');
    const previousRobots = meta?.getAttribute("content") ?? null;
    let created: HTMLMetaElement | null = null;
    if (meta) {
      meta.setAttribute("content", "noindex, nofollow");
    } else {
      created = document.createElement("meta");
      created.setAttribute("name", "robots");
      created.setAttribute("content", "noindex, nofollow");
      document.head.appendChild(created);
    }
    const previousTitle = document.title;
    document.title = "Administration des idées — MILES";
    return () => {
      if (meta && previousRobots !== null) meta.setAttribute("content", previousRobots);
      if (created) created.remove();
      document.title = previousTitle;
    };
  }, []);

  // Reprise du jeton éventuellement présent dans l'onglet (sessionStorage).
  useEffect(() => {
    if (bootRef.current) return;
    bootRef.current = true;
    const stored = readStoredToken();
    if (stored) setToken(stored);
  }, []);

  useEffect(() => {
    if (!token) return undefined;
    let stopped = false;
    setLoading(true);
    setLoadError("");
    fetchAdminIdeas(token, tab)
      .then((list) => {
        if (stopped) return;
        setIdeas(list);
        setStatusDrafts(
          Object.fromEntries(list.map((idea) => [idea.id, idea.status])) as Record<
            string,
            IdeaStatus
          >,
        );
        setResponseDrafts(
          Object.fromEntries(list.map((idea) => [idea.id, idea.officialResponse?.text ?? ""])),
        );
        setValidatedToken(token);
        storeToken(token);
        setLoginError("");
        setLoading(false);
      })
      .catch((err) => {
        if (stopped) return;
        setLoading(false);
        if (isPublicApiError(err) && (err.status === 401 || err.status === 403)) {
          storeToken("");
          setToken("");
          setValidatedToken(null);
          setIdeas([]);
          setLoginError(
            token === readStoredToken()
              ? "Jeton refusé ou expiré. Saisissez à nouveau le jeton d'administration."
              : "Jeton refusé. Vérifiez le jeton d'administration.",
          );
        } else {
          setLoadError(errorMessage(err, "Impossible de charger les idées pour le moment."));
        }
      });
    return () => {
      stopped = true;
    };
  }, [token, tab]);

  async function reload() {
    if (!token) return;
    setLoading(true);
    setLoadError("");
    try {
      const list = await fetchAdminIdeas(token, tab);
      setIdeas(list);
      setStatusDrafts(
        Object.fromEntries(list.map((idea) => [idea.id, idea.status])) as Record<
          string,
          IdeaStatus
        >,
      );
      setResponseDrafts(
        Object.fromEntries(list.map((idea) => [idea.id, idea.officialResponse?.text ?? ""])),
      );
    } catch (err) {
      if (isPublicApiError(err) && (err.status === 401 || err.status === 403)) {
        logout("Jeton refusé ou expiré. Saisissez à nouveau le jeton d'administration.");
      } else {
        setLoadError(errorMessage(err, "Impossible de charger les idées pour le moment."));
      }
    } finally {
      setLoading(false);
    }
  }

  function logout(message = "") {
    storeToken("");
    setToken("");
    setValidatedToken(null);
    setIdeas([]);
    setTab("en_attente");
    setNotice("");
    setError("");
    setEditingId(null);
    setLoginError(message);
  }

  function handleLogin(event: FormEvent) {
    event.preventDefault();
    const clean = tokenInput.trim();
    if (!clean) {
      setLoginError("Saisissez le jeton d'administration.");
      return;
    }
    setLoginError("");
    setNotice("");
    setError("");
    setValidatedToken(null);
    setToken(clean);
    setTokenInput("");
  }

  async function runAction(idea: AdminIdea, action: AdminIdeaAction, message: string) {
    if (!token || actionBusy) return;
    setActionBusy(idea.id);
    setError("");
    setNotice("");
    setEditError("");
    try {
      const result = await adminIdeaAction(token, idea.id, action);
      const updated = result.idea;
      if (updated) {
        setIdeas((previous) => {
          const next = previous.map((item) => (item.id === updated.id ? updated : item));
          if (
            tab === "en_attente" &&
            (updated.published === true || updated.moderation === "refused")
          ) {
            return next.filter((item) => item.id !== updated.id);
          }
          if (tab === "publiees" && updated.published !== true) {
            return next.filter((item) => item.id !== updated.id);
          }
          return next;
        });
        setStatusDrafts((previous) => ({ ...previous, [updated.id]: updated.status }));
        setResponseDrafts((previous) => ({
          ...previous,
          [updated.id]: updated.officialResponse?.text ?? "",
        }));
      }
      setEditingId(null);
      setNotice(message);
      await reload();
    } catch (err) {
      if (isPublicApiError(err) && (err.status === 401 || err.status === 403)) {
        logout("Jeton refusé ou expiré. Saisissez à nouveau le jeton d'administration.");
      } else {
        setError(errorMessage(err, "L'action n'a pas abouti. Réessayez dans un instant."));
      }
    } finally {
      setActionBusy(null);
    }
  }

  function startEdit(idea: AdminIdea) {
    setEditingId(idea.id);
    setEditTitle(idea.title);
    setEditBody(idea.body);
    setEditPseudo(idea.pseudo ?? "");
    setEditError("");
  }

  function submitEdit(event: FormEvent, idea: AdminIdea) {
    event.preventDefault();
    const validation = validateIdeaDraft({
      title: editTitle,
      body: editBody,
      pseudo: editPseudo,
    });
    if (!validation.ok) {
      setEditError(
        validation.errors.title ||
          validation.errors.body ||
          validation.errors.pseudo ||
          "Vérifiez les champs de l'idée.",
      );
      return;
    }
    void runAction(
      idea,
      {
        action: "modifier",
        title: validation.value.title,
        body: validation.value.body,
        pseudo: validation.value.pseudo ?? "",
      },
      "Proposition modifiée.",
    );
  }

  function submitResponse(event: FormEvent, idea: AdminIdea) {
    event.preventDefault();
    const text = (responseDrafts[idea.id] ?? "").trim();
    if (!text && !idea.officialResponse) return;
    if (
      !text &&
      idea.officialResponse &&
      !window.confirm("Retirer la réponse officielle de cette idée ?")
    ) {
      return;
    }
    void runAction(idea, { action: "reponse", text }, "Réponse officielle enregistrée.");
  }

  /* ---------- Écran de connexion par jeton ---------- */

  if (!token) {
    return (
      <main className="mp mp--support mp-film mp-admin">
        <div className="mp-wrap mp-admin-shell">
          <header className="mp-admin-bar">
            <Link className="mp-brand" to="/" aria-label="MILES, accueil">
              <img src="/assets/miles-logo.png" alt="" width={36} height={36} />
              <span>MILES</span>
            </Link>
            <Link className="mp-link mp-admin-back" to="/">
              <ArrowLeft size={14} aria-hidden="true" />
              Retour au site
            </Link>
          </header>
          <section className="mp-admin-login" aria-labelledby="admin-login-title">
            <p className="mp-eyebrow">Administration · hors navigation publique</p>
            <h1 id="admin-login-title">Modération des idées</h1>
            <p className="mp-admin-lead">
              Espace réservé à la modération des propositions. Saisissez le jeton
              d'administration : il est conservé uniquement dans cet onglet (sessionStorage) et
              envoyé en en-tête Authorization. Aucun jeton n'est inclus dans le code du site.
            </p>
            <form className="mp-form-stack" onSubmit={handleLogin} noValidate>
              <label className="mp-field" htmlFor="admin-token">
                <span>Jeton d'administration</span>
                <input
                  id="admin-token"
                  type="password"
                  value={tokenInput}
                  onChange={(event) => setTokenInput(event.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                  disabled={loading}
                  data-autofocus
                />
              </label>
              {loginError ? (
                <p className="mp-form-error" role="alert">
                  {loginError}
                </p>
              ) : null}
              <button type="submit" className="mp-btn mp-btn--primary" disabled={loading}>
                {loading ? (
                  <Loader2 size={15} className="mp-spin" aria-hidden="true" />
                ) : (
                  <Check size={15} aria-hidden="true" />
                )}
                {loading ? "Vérification du jeton…" : "Accéder à la modération"}
              </button>
            </form>
            <p className="mp-form-fine">
              Page non indexée (noindex, nofollow). Les idées refusées ou non publiées ne sont
              jamais visibles publiquement.
            </p>
          </section>
        </div>
      </main>
    );
  }

  return (
    <main className="mp mp--support mp-film mp-admin">
      <div className="mp-wrap mp-admin-shell">
        <header className="mp-admin-bar">
          <Link className="mp-brand" to="/" aria-label="MILES, accueil">
            <img src="/assets/miles-logo.png" alt="" width={36} height={36} />
            <span>MILES</span>
          </Link>
          <div className="mp-admin-bar-actions">
            <Link className="mp-link mp-admin-back" to="/">
              <ArrowLeft size={14} aria-hidden="true" />
              Retour au site
            </Link>
            <button type="button" className="mp-btn mp-btn--ghost" onClick={() => logout()}>
              <LogOut size={14} aria-hidden="true" />
              Se déconnecter
            </button>
          </div>
        </header>

        <section className="mp-admin-head" aria-labelledby="admin-title">
          <p className="mp-eyebrow">Administration · modération</p>
          <h1 id="admin-title">Idées proposées</h1>
          <p className="mp-admin-lead">
            Publier une proposition (statut initial «&nbsp;À l'étude&nbsp;»), la refuser, la
            modifier, changer son statut parmi les cinq valeurs, publier ou mettre à jour une
            réponse officielle, ou la dépublier. Aucune donnée personnelle autre que le pseudo
            n'est affichée.
          </p>
        </section>

        <div className="mp-admin-tabs" role="tablist" aria-label="Filtrer les idées">
          {TABS.map((item) => (
            <button
              key={item.value}
              type="button"
              role="tab"
              aria-selected={tab === item.value}
              className={`mp-chip${tab === item.value ? " is-active" : ""}`}
              onClick={() => {
                setTab(item.value);
                setEditingId(null);
                setNotice("");
                setError("");
              }}
            >
              {item.label}
            </button>
          ))}
          <button
            type="button"
            className="mp-link-btn mp-admin-refresh"
            onClick={() => void reload()}
            disabled={loading}
          >
            {loading ? (
              <Loader2 size={13} className="mp-spin" aria-hidden="true" />
            ) : (
              <RefreshCw size={13} aria-hidden="true" />
            )}
            Actualiser
          </button>
        </div>

        {validatedToken === null && loading ? (
          <p className="mp-idea-loading" role="status">
            <Loader2 size={15} className="mp-spin" aria-hidden="true" />
            Chargement de la file de modération…
          </p>
        ) : null}

        <div aria-live="polite" className="mp-admin-feedback">
          {notice ? (
            <p className="mp-like-notice" role="status">
              {notice}
            </p>
          ) : null}
          {error ? (
            <p className="mp-like-error" role="alert">
              {error}
            </p>
          ) : null}
          {loadError ? (
            <div className="mp-idea-empty mp-idea-empty--error" role="alert">
              <p>{loadError}</p>
              <button type="button" className="mp-link-btn" onClick={() => void reload()}>
                <RefreshCw size={13} aria-hidden="true" />
                Réessayer
              </button>
            </div>
          ) : null}
        </div>

        {validatedToken !== null && !loading && !loadError && ideas.length === 0 ? (
          <p className="mp-idea-empty">
            {tab === "en_attente"
              ? "Aucune proposition en attente de modération."
              : tab === "publiees"
                ? "Aucune idée publiée pour l'instant."
                : "Aucune proposition pour l'instant."}
          </p>
        ) : null}

        <div className="mp-admin-list" aria-busy={loading}>
          {ideas.map((idea) => {
            const busy = actionBusy === idea.id;
            const editing = editingId === idea.id;
            const statusDraft = statusDrafts[idea.id] ?? idea.status;
            const responseDraft = responseDrafts[idea.id] ?? "";
            const responseChanged = responseDraft.trim() !== (idea.officialResponse?.text ?? "");
            const isPublished = idea.published === true;
            const isRefused = idea.moderation === "refused";
            return (
              <article key={idea.id} className="mp-admin-card" aria-label={`Idée : ${idea.title}`}>
                <div className="mp-admin-card-head">
                  <div className="mp-admin-card-titles">
                    <h2>{idea.title}</h2>
                    <p className="mp-admin-meta">
                      <span className={`mp-idea-status ${ideaStatusClass(idea.status)}`}>
                        {ideaStatusLabel(idea.status)}
                      </span>
                      <span className={`mp-admin-badge mp-admin-badge--${moderationTone(idea)}`}>
                        {moderationLabel(idea)}
                      </span>
                      <span>Créée le {dateOrDash(idea.createdAt)}</span>
                      {idea.publishedAt ? <span>Publiée le {dateOrDash(idea.publishedAt)}</span> : null}
                      <span>{idea.supportCount ?? 0} soutien{(idea.supportCount ?? 0) < 2 ? "" : "s"}</span>
                      <span className="mp-admin-id">#{idea.id}</span>
                    </p>
                  </div>
                  {busy ? (
                    <Loader2 size={18} className="mp-spin mp-admin-busy" aria-label="Action en cours" />
                  ) : null}
                </div>

                {editing ? (
                  <form className="mp-form-stack mp-admin-edit" onSubmit={(event) => submitEdit(event, idea)}>
                    <label className="mp-field" htmlFor={`admin-edit-title-${idea.id}`}>
                      <span>Titre</span>
                      <input
                        id={`admin-edit-title-${idea.id}`}
                        type="text"
                        value={editTitle}
                        onChange={(event) => setEditTitle(event.target.value)}
                        maxLength={120}
                        disabled={busy}
                        data-autofocus
                      />
                    </label>
                    <label className="mp-field" htmlFor={`admin-edit-body-${idea.id}`}>
                      <span>Texte</span>
                      <textarea
                        id={`admin-edit-body-${idea.id}`}
                        rows={5}
                        value={editBody}
                        onChange={(event) => setEditBody(event.target.value)}
                        maxLength={2000}
                        disabled={busy}
                      />
                    </label>
                    <label className="mp-field" htmlFor={`admin-edit-pseudo-${idea.id}`}>
                      <span>Pseudo (facultatif, vide = sans pseudo)</span>
                      <input
                        id={`admin-edit-pseudo-${idea.id}`}
                        type="text"
                        value={editPseudo}
                        onChange={(event) => setEditPseudo(event.target.value)}
                        maxLength={24}
                        disabled={busy}
                      />
                    </label>
                    {editError ? (
                      <p className="mp-form-error" role="alert">
                        {editError}
                      </p>
                    ) : null}
                    <div className="mp-admin-actions">
                      <button type="submit" className="mp-btn mp-btn--primary" disabled={busy}>
                        {busy ? (
                          <Loader2 size={14} className="mp-spin" aria-hidden="true" />
                        ) : (
                          <Save size={14} aria-hidden="true" />
                        )}
                        Enregistrer les modifications
                      </button>
                      <button
                        type="button"
                        className="mp-btn mp-btn--ghost"
                        onClick={() => {
                          setEditingId(null);
                          setEditError("");
                        }}
                        disabled={busy}
                      >
                        <X size={14} aria-hidden="true" />
                        Annuler
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    <p className="mp-admin-body">{idea.body}</p>
                    <p className="mp-admin-pseudo">
                      Pseudo affiché : <strong>{idea.pseudo || "Sans pseudo (aucun nom affiché)"}</strong>
                    </p>
                  </>
                )}

                {idea.officialResponse ? (
                  <div className="mp-idea-response mp-admin-response-preview">
                    <strong>
                      Réponse officielle publiée
                      {idea.officialResponse.at
                        ? ` · ${formatFrenchDate(idea.officialResponse.at)}`
                        : ""}
                    </strong>
                    <p>{idea.officialResponse.text}</p>
                  </div>
                ) : null}

                <div className="mp-admin-actions">
                  {!isPublished && !isRefused ? (
                    <button
                      type="button"
                      className="mp-btn mp-btn--primary"
                      onClick={() =>
                        void runAction(
                          idea,
                          { action: "publier", status: "a_letude" },
                          "Proposition publiée au statut « À l'étude ».",
                        )
                      }
                      disabled={busy}
                    >
                      <Send size={14} aria-hidden="true" />
                      Publier (statut À l'étude)
                    </button>
                  ) : null}
                  {!editing ? (
                    <button
                      type="button"
                      className="mp-btn mp-btn--ghost"
                      onClick={() => startEdit(idea)}
                      disabled={busy}
                    >
                      <Pencil size={14} aria-hidden="true" />
                      Modifier
                    </button>
                  ) : null}
                  {isPublished ? (
                    <button
                      type="button"
                      className="mp-btn mp-btn--ghost"
                      onClick={() => {
                        if (window.confirm("Dépublier cette idée ? Elle ne sera plus visible publiquement.")) {
                          void runAction(idea, { action: "depublier" }, "Idée dépubliée.");
                        }
                      }}
                      disabled={busy}
                    >
                      <EyeOff size={14} aria-hidden="true" />
                      Dépublier
                    </button>
                  ) : null}
                  {!isRefused ? (
                    <button
                      type="button"
                      className="mp-btn mp-btn--danger"
                      onClick={() => {
                        if (window.confirm("Refuser cette proposition ? Elle ne sera jamais publiée.")) {
                          void runAction(idea, { action: "refuser" }, "Proposition refusée.");
                        }
                      }}
                      disabled={busy}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                      Refuser
                    </button>
                  ) : null}
                </div>

                {isPublished ? (
                  <div className="mp-admin-tools">
                    <div className="mp-admin-tool">
                      <label htmlFor={`admin-status-${idea.id}`}>Statut affiché</label>
                      <div className="mp-admin-inline">
                        <select
                          id={`admin-status-${idea.id}`}
                          value={statusDraft}
                          onChange={(event) =>
                            setStatusDrafts((previous) => ({
                              ...previous,
                              [idea.id]: event.target.value as IdeaStatus,
                            }))
                          }
                          disabled={busy}
                        >
                          {IDEA_STATUSES.map((status) => (
                            <option key={status.value} value={status.value}>
                              {status.label}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          className="mp-btn mp-btn--ghost"
                          onClick={() =>
                            void runAction(
                              idea,
                              { action: "statut", status: statusDraft },
                              `Statut mis à jour : ${ideaStatusLabel(statusDraft)}.`,
                            )
                          }
                          disabled={busy || statusDraft === idea.status}
                        >
                          Appliquer le statut
                        </button>
                      </div>
                    </div>

                    <form className="mp-admin-tool" onSubmit={(event) => submitResponse(event, idea)}>
                      <label htmlFor={`admin-response-${idea.id}`}>Réponse officielle (Milescorp)</label>
                      <textarea
                        id={`admin-response-${idea.id}`}
                        rows={3}
                        value={responseDraft}
                        onChange={(event) =>
                          setResponseDrafts((previous) => ({
                            ...previous,
                            [idea.id]: event.target.value,
                          }))
                        }
                        placeholder="Réponse publiée sous l'idée…"
                        maxLength={1200}
                        disabled={busy}
                      />
                      <button
                        type="submit"
                        className="mp-btn mp-btn--primary"
                        disabled={busy || (!responseDraft.trim() && !idea.officialResponse) || (!responseChanged && Boolean(idea.officialResponse))}
                      >
                        <Send size={14} aria-hidden="true" />
                        {!responseDraft.trim() && idea.officialResponse
                          ? "Retirer la réponse officielle"
                          : idea.officialResponse
                            ? "Mettre à jour la réponse officielle"
                            : "Publier la réponse officielle"}
                      </button>
                    </form>
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      </div>
    </main>
  );
}

export default AdminIdeasPage;
