// Batix — ouvre le portail client Stripe : annuler l'abonnement, changer de carte, voir ses factures d'abonnement.
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const SK = Deno.env.get("STRIPE_SECRET_KEY") || "";
const SUPA_URL = Deno.env.get("SUPABASE_URL") || "";
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const APP_URL = "https://arsen5475-alt.github.io/batix/";

function json(o: unknown, s = 200) {
  return new Response(JSON.stringify(o), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
}
async function stripe(path: string, params?: Record<string, string>, method = "POST") {
  const r = await fetch("https://api.stripe.com/v1/" + path, {
    method,
    headers: { Authorization: "Bearer " + SK, "Content-Type": "application/x-www-form-urlencoded" },
    body: params ? new URLSearchParams(params).toString() : undefined,
  });
  const d = await r.json();
  if (!r.ok) throw new Error(d?.error?.message || ("Stripe " + r.status));
  return d;
}
async function supa(pathQ: string) {
  const r = await fetch(SUPA_URL + "/rest/v1/" + pathQ, { headers: { apikey: SERVICE, Authorization: "Bearer " + SERVICE } });
  const d = await r.json().catch(() => null);
  if (!r.ok) throw new Error((d && (d.message || d.hint)) || ("DB " + r.status));
  return d;
}
// L'identité vient du jeton vérifié par la passerelle (verify_jwt) : on n'accepte aucun identifiant envoyé par le client.
function userIdFromJwt(auth: string): string | null {
  try {
    const t = auth.replace(/^Bearer /, "");
    const p = JSON.parse(atob(t.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return p.sub || null;
  } catch { return null; }
}
// Réglages du portail : créés une fois, puis réutilisés.
async function portalConfig(): Promise<string> {
  const found = await stripe("billing_portal/configurations?active=true&limit=10", undefined, "GET");
  const mine = (found.data || []).find((c: any) => c.metadata?.app === "batix");
  if (mine) return mine.id;
  const c = await stripe("billing_portal/configurations", {
    "business_profile[headline]": "Batix — gérer votre abonnement",
    "features[payment_method_update][enabled]": "true",
    "features[invoice_history][enabled]": "true",
    "features[subscription_cancel][enabled]": "true",
    "features[subscription_cancel][mode]": "at_period_end",
    "features[customer_update][enabled]": "true",
    "features[customer_update][allowed_updates][0]": "email",
    "features[customer_update][allowed_updates][1]": "address",
    "features[customer_update][allowed_updates][2]": "name",
    "metadata[app]": "batix",
  });
  return c.id;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    if (!SK) return json({ error: "Clé Stripe absente côté serveur." }, 500);
    const uid = userIdFromJwt(req.headers.get("Authorization") || "");
    if (!uid) return json({ error: "Non authentifié." }, 401);
    const profs = await supa("profiles?id=eq." + uid + "&select=company_id");
    const companyId = profs?.[0]?.company_id;
    if (!companyId) return json({ error: "Entreprise introuvable." }, 400);
    const comps = await supa("companies?id=eq." + companyId + "&select=stripe_customer_id");
    const customer = comps?.[0]?.stripe_customer_id;
    if (!customer) return json({ error: "Aucun abonnement Stripe n'est lié à cette entreprise.", code: "no_customer" }, 404);
    const session = await stripe("billing_portal/sessions", { customer, configuration: await portalConfig(), return_url: APP_URL + "?sub=portal", locale: "fr" });
    return json({ url: session.url });
  } catch (e) {
    return json({ error: String((e as Error).message || e) }, 500);
  }
});
