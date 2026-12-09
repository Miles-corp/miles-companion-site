/**
 * Copie publique de Miles Companion : aucune Miles Box n'est reliée.
 *
 * Cette fonction possède /api/* (Netlify Functions 2.0) et répond un 404 JSON
 * explicite pour toutes les méthodes ; les appels directs reçoivent ce
 * message. Le secours statique api-404.json ne couvre que GET/HEAD.
 */
const MESSAGE =
  "Cette copie publique n'est reliée à aucune Miles Box. Le cockpit s'ouvre sur votre box, sur le réseau local.";

export default async () =>
  new Response(JSON.stringify({ error: MESSAGE }), {
    status: 404,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });

export const config = { path: "/api/*" };