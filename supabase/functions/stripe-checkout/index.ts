// Crée une session Stripe Checkout pour l'abonnement FIXAR Devis (29,90 € HT/mois + TVA 20 %, essai 30 j)
// VERSION 4 — PRÉPARÉE POUR LE PASSAGE EN PRODUCTION, PAS ENCORE DÉPLOYÉE (la version en ligne est index.deployed-v3.ts).
// Nouveautés : prix hors taxes + TVA 20 % ajoutée, adresse de facturation et n° de TVA du client demandés (factures conformes),
// et client Stripe recréé tout seul s'il vient de l'autre mode (test -> réel).
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const SK = Deno.env.get('STRIPE_SECRET_KEY') || '';
const SUPA_URL = Deno.env.get('SUPABASE_URL') || '';
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const APP_URL = 'https://arsen5475-alt.github.io/batix/';

function json(o: unknown, s = 200) {
  return new Response(JSON.stringify(o), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } });
}
async function stripe(path: string, params?: Record<string, string>, method = 'POST') {
  const r = await fetch('https://api.stripe.com/v1/' + path, {
    method,
    headers: { 'Authorization': 'Bearer ' + SK, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params ? new URLSearchParams(params).toString() : undefined,
  });
  const d = await r.json();
  if (!r.ok) throw new Error(d?.error?.message || ('Stripe ' + r.status));
  return d;
}
async function supa(pathQ: string, method = 'GET', body?: unknown) {
  const r = await fetch(SUPA_URL + '/rest/v1/' + pathQ, {
    method,
    headers: { apikey: SERVICE, Authorization: 'Bearer ' + SERVICE, 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const d = await r.json().catch(() => null);
  if (!r.ok) throw new Error((d && (d.message || d.hint)) || ('DB ' + r.status));
  return d;
}
function userIdFromJwt(auth: string): string | null {
  try {
    const t = auth.replace(/^Bearer /, '');
    const p = JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return p.sub || null;
  } catch { return null; }
}
// Prix hors taxes. Nouvelle clé de recherche : l'ancien prix « batix_monthly » (sans régime de taxe) n'est plus utilisé.
async function priceId(): Promise<string> {
  const found = await stripe('prices?lookup_keys[]=batix_monthly_ht&limit=1', undefined, 'GET');
  if (found.data && found.data.length) return found.data[0].id;
  const prods = await stripe('products?limit=100&active=true', undefined, 'GET');
  const prod = (prods.data || []).find((p: { name: string }) => p.name === 'FIXAR Devis')
    || await stripe('products', { name: 'FIXAR Devis', description: 'Abonnement FIXAR Devis — devis, factures, chantiers' });
  const price = await stripe('prices', {
    unit_amount: '2990', currency: 'eur', tax_behavior: 'exclusive', 'recurring[interval]': 'month', product: prod.id, lookup_key: 'batix_monthly_ht',
  });
  return price.id;
}
// TVA française 20 %, ajoutée au prix hors taxes (créée une seule fois, retrouvée ensuite par sa métadonnée)
async function taxRateId(): Promise<string> {
  const list = await stripe('tax_rates?active=true&limit=100', undefined, 'GET');
  const hit = (list.data || []).find((t: { metadata?: Record<string, string>; inclusive: boolean; percentage: number }) => t.metadata?.app === 'batix' && !t.inclusive && t.percentage === 20);
  if (hit) return hit.id;
  const t = await stripe('tax_rates', { display_name: 'TVA', description: 'TVA France 20 %', percentage: '20', inclusive: 'false', country: 'FR', jurisdiction: 'FR', 'metadata[app]': 'batix' });
  return t.id;
}
// Le client Stripe enregistré existe-t-il dans le mode courant (test ou réel) ?
async function customerOk(id: string): Promise<boolean> {
  try { const c = await stripe('customers/' + id, undefined, 'GET'); return !c.deleted; } catch { return false; }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    if (!SK) return json({ error: 'Clé Stripe absente côté serveur.' }, 500);
    const uid = userIdFromJwt(req.headers.get('Authorization') || '');
    if (!uid) return json({ error: 'Non authentifié.' }, 401);
    const profs = await supa('profiles?id=eq.' + uid + '&select=company_id');
    const companyId = profs?.[0]?.company_id;
    if (!companyId) return json({ error: 'Entreprise introuvable.' }, 400);
    const comps = await supa('companies?id=eq.' + companyId + '&select=id,nom,email,stripe_customer_id');
    const comp = comps?.[0];
    if (!comp) return json({ error: 'Entreprise introuvable.' }, 400);

    let customer = comp.stripe_customer_id;
    if (customer && !(await customerOk(customer))) customer = null;   // identifiant du mode test resté en base après le passage en réel
    if (!customer) {
      const c = await stripe('customers', { name: comp.nom || 'FIXAR Devis', ...(comp.email ? { email: comp.email } : {}), 'metadata[company_id]': comp.id });
      customer = c.id;
      await supa('companies?id=eq.' + comp.id, 'PATCH', { stripe_customer_id: customer });
    }
    const [price, tax] = [await priceId(), await taxRateId()];
    const session = await stripe('checkout/sessions', {
      mode: 'subscription',
      customer,
      'line_items[0][price]': price,
      'line_items[0][quantity]': '1',
      'subscription_data[trial_period_days]': '30',
      'subscription_data[default_tax_rates][0]': tax,
      billing_address_collection: 'required',
      'tax_id_collection[enabled]': 'true',
      'customer_update[name]': 'auto',
      'customer_update[address]': 'auto',
      'subscription_data[metadata][company_id]': comp.id,
      'metadata[company_id]': comp.id,
      allow_promotion_codes: 'true',
      locale: 'fr',
      success_url: APP_URL + '?sub=success',
      cancel_url: APP_URL + '?sub=cancel',
    });
    return json({ url: session.url });
  } catch (e) {
    return json({ error: String((e as Error).message || e) }, 500);
  }
});

