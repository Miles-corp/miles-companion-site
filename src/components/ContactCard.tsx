import { useState } from "react";
import type { FormEvent } from "react";
import { CheckCircle2, HeartHandshake, Loader2, Send } from "lucide-react";
import { submitNetlifyForm } from "../lib/publicApi";

const SUBJECTS = [
  "Poser une question",
  "Proposer notre aide",
  "Donner un avis sur le prototype",
  "Autre",
];

// Mêmes bornes que le Worker (freebuff/worker.mjs) et Netlify Forms.
const MIN_MESSAGE = 10;
const MAX_MESSAGE = 2500;

export function ContactCard() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [subject, setSubject] = useState(SUBJECTS[0]);
  const [message, setMessage] = useState("");
  const [consent, setConsent] = useState(false);
  const [honeypot, setHoneypot] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const messageLength = message.trim().length;
  const messageTooLong = messageLength > MAX_MESSAGE;

  function fail(text: string, fieldId: string) {
    setError(text);
    document.getElementById(fieldId)?.focus();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError("");
    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanMessage = message.trim();
    if (!cleanName) {
      fail("Indiquez votre nom ou pseudo.", "mp-contact-name");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      fail("Indiquez une adresse e-mail valide (exemple : nom@domaine.fr).", "mp-contact-email");
      return;
    }
    if (cleanMessage.length < MIN_MESSAGE) {
      fail("Votre message est un peu court : écrivez au moins une phrase.", "mp-contact-message");
      return;
    }
    if (cleanMessage.length > MAX_MESSAGE) {
      fail("Votre message dépasse 2 500 caractères : raccourcissez-le.", "mp-contact-message");
      return;
    }
    if (!consent) {
      fail("Cochez la case pour accepter d'être recontacté·e.", "mp-contact-consent");
      return;
    }
    setBusy(true);
    try {
      await submitNetlifyForm("contact", {
        name: cleanName,
        email: cleanEmail,
        subject,
        message: cleanMessage,
        consent: consent ? "oui" : "non",
        "bot-field": honeypot,
      });
      setSent(true);
      setName("");
      setEmail("");
      setSubject(SUBJECTS[0]);
      setMessage("");
      setConsent(false);
      setHoneypot("");
    } catch (exc) {
      setError(
        exc instanceof Error
          ? exc.message
          : "Le message n'a pas pu être envoyé. Réessayez dans un instant.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section id="contact" className="mp-contact" aria-labelledby="mp-contact-title">
      <div className="mp-contact-head">
        <p className="mp-eyebrow">
          <HeartHandshake size={14} aria-hidden="true" />
          Restons en contact
        </p>
        <h3 id="mp-contact-title">
          Une question, une idée ?
          <br />
          Écrivez-nous.
        </h3>
        <p>
          Un retour sur le prototype, une idée, envie de donner un coup de main ? Laissez votre
          nom et votre e-mail : votre message est enregistré et lu par les deux développeurs.
          Nous vous répondons par e-mail dès que possible.
        </p>
      </div>

      {sent ? (
        <div className="mp-contact-ok" role="status" aria-live="polite">
          <CheckCircle2 size={22} aria-hidden="true" />
          <div>
            <h4>Message enregistré. Merci.</h4>
            <p>Nous vous répondons par e-mail dès que possible.</p>
            <button type="button" className="mp-link-btn" onClick={() => setSent(false)}>
              Envoyer un autre message
            </button>
          </div>
        </div>
      ) : (
        <form className="mp-form" onSubmit={(event) => void submit(event)} noValidate>
          <div className="mp-form-row">
            <div className="mp-field">
              <label className="mp-field-label" htmlFor="mp-contact-name">
                Nom ou pseudo
              </label>
              <input
                id="mp-contact-name"
                name="name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                autoComplete="name"
                maxLength={80}
                required
                placeholder="Camille Martin"
              />
            </div>
            <div className="mp-field">
              <label className="mp-field-label" htmlFor="mp-contact-email">
                E-mail
              </label>
              <input
                id="mp-contact-email"
                name="email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="email"
                maxLength={160}
                required
                placeholder="camille@exemple.fr"
              />
            </div>
          </div>

          <div className="mp-field">
            <label className="mp-field-label" htmlFor="mp-contact-subject">
              Votre message concerne
            </label>
            <select
              id="mp-contact-subject"
              name="subject"
              value={subject}
              onChange={(event) => setSubject(event.target.value)}
            >
              {SUBJECTS.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>

          <div className="mp-field">
            <label className="mp-field-label" htmlFor="mp-contact-message">
              Message
            </label>
            <textarea
              id="mp-contact-message"
              name="message"
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              rows={5}
              required
              placeholder="Racontez-nous ce que vous pensez du prototype, ou comment vous aimeriez nous aider…"
            />
            <p className={`mp-char-count${messageTooLong ? " mp-char-count--over" : ""}`}>
              {messageTooLong
                ? `${messageLength} caractères (2 500 maximum)`
                : `${messageLength} / 2 500 caractères`}
            </p>
          </div>

          <input
            className="mp-hp"
            type="text"
            name="bot-field"
            value={honeypot}
            onChange={(event) => setHoneypot(event.target.value)}
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
          />

          <label className="mp-check">
            <input
              id="mp-contact-consent"
              type="checkbox"
              name="consent"
              checked={consent}
              onChange={(event) => setConsent(event.target.checked)}
              required
            />
            <span>J'accepte d'être recontacté·e au sujet de ce message.</span>
          </label>

          {error ? (
            <p className="mp-form-error" role="alert">
              {error}
            </p>
          ) : null}

          <button type="submit" className="mp-button mp-button--primary mp-submit" disabled={busy}>
            {busy ? (
              <Loader2 size={16} className="mp-spin" aria-hidden="true" />
            ) : (
              <Send size={16} aria-hidden="true" />
            )}
            {busy ? "Envoi…" : "Envoyer le message"}
          </button>
          <p className="mp-form-hint">
            Vos coordonnées servent uniquement à vous répondre. Pas de newsletter, pas de
            revente.
          </p>
        </form>
      )}
    </section>
  );
}
