// Batix — Assistant devis IA v2 : le modèle extrait, le serveur vérifie, décide la source du prix et calcule.
import { buildDraft, toLegacy, SYSTEM_PROMPT } from "./rules.js";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const MODEL = "claude-sonnet-5-5";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const { description, bibliotheque, images, tva, revision, channel, mat } = await req.json();
    const key = Deno.env.get("ANTHROPIC_API_KEY");
    if (!key) return json({ error: "Clé API manquante côté serveur." }, 500);
    const desc = String(description || "").slice(0, 4000);
    const imgs = (Array.isArray(images) ? images : [])
      .filter((u: unknown) => typeof u === "string" && u.startsWith("data:image/"))
      .slice(0, 3)
      .map((u: string) => {
        const m = u.match(/^data:(image\/(?:jpeg|png|webp|gif));base64,(.+)$/);
        return m ? { type: "image", source: { type: "base64", media_type: m[1], data: m[2] } } : null;
      })
      .filter(Boolean);
    if (!desc.trim() && !imgs.length) return json({ error: "Décris les travaux ou ajoute une photo." }, 400);

    // ---- Quota IA de l'entreprise (identique à la v1 : l'entreprise vient de la session) ----
    const SB = Deno.env.get("SUPABASE_URL")!, ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
    const authH = req.headers.get("Authorization") || "";
    const rpc = (fn: string, body: unknown) => fetch(`${SB}/rest/v1/rpc/${fn}`, {
      method: "POST",
      headers: { apikey: ANON, Authorization: authH, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const qr = await rpc("ai_take_credit", { p_kind: imgs.length ? "photo" : "devis" });
    const quota = await qr.json().catch(() => null);
    if (!qr.ok || !quota) return json({ error: "Vérification du quota IA impossible." }, 500);
    if (!quota.ok) return json({ error: `Limite IA atteinte ce mois-ci (${quota.used}/${quota.limit}). Elle se renouvelle le 1er du mois.`, quota }, 429);
    const refund = () => rpc("ai_refund_credit", { p_id: quota.id }).catch(() => {});

    const lib = (Array.isArray(bibliotheque) ? bibliotheque : []).slice(0, 300)
      .map((b: any) => ({ designation: String(b.designation || ""), unite: String(b.unite || ""), prix_unitaire: Number(b.prix_unitaire) || 0 }));
    // Historique de l'entreprise : lu avec la session de l'utilisateur, donc filtré par la base (RLS) à SA société.
    // Seuls désignation, unité, prix et date sont lus ; rien de l'historique n'est envoyé au modèle.
    let history: unknown[] = [];
    try {
      const hr = await fetch(`${SB}/rest/v1/devis?select=date_devis,materiel_fourni_par,devis_lignes(categorie,unite,prix_unitaire,montant)&statut=eq.accepte&order=date_devis.desc&limit=150`,
        { headers: { apikey: ANON, Authorization: authH } });
      if (hr.ok) history = ((await hr.json()) as any[]).flatMap((d) => (d.devis_lignes || []).map((x: any) => ({
        designation: x.categorie, unite: x.unite || "forfait", prix: (x.unite && x.unite !== "forfait") ? x.prix_unitaire : x.montant, date: d.date_devis, mat: d.materiel_fourni_par })));
    } catch (_) { history = []; }
    const catalogue = lib.map((b) => `- ${b.designation} | ${b.unite} | ${b.prix_unitaire}€`).join("\n");
    const userText = `<demande>\n${desc || "(aucun texte — photos uniquement)"}\n</demande>`;

    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model: MODEL, max_tokens: 4000,
        system: `${SYSTEM_PROMPT}\n\nCATALOGUE DE PRIX DE L'ENTREPRISE :\n${catalogue || "(vide)"}`,
        messages: [{ role: "user", content: imgs.length ? [...imgs, { type: "text", text: userText }] : userText }],
      }),
    });
    const data = await r.json();
    if (!r.ok) { await refund(); return json({ error: "IA indisponible : " + (data?.error?.message || `Erreur API (${r.status})`) }, 502); }

    let text = (data?.content?.find((c: any) => c.type === "text")?.text || "").replace(/```json|```/g, "").trim();
    const i = text.indexOf("{"), j = text.lastIndexOf("}");
    let draft;
    try {
      draft = buildDraft(JSON.parse(i >= 0 && j > i ? text.slice(i, j + 1) : text), { description: desc, bibliotheque: lib, tvaRate: Number(tva) || 0, revision: Number(revision) || 1,
        hasImages: imgs.length > 0, photos: imgs.length, history, mat, channel: imgs.length && !desc.trim() ? "photo" : channel });
    } catch (_) {
      await refund();
      const tooLong = data?.stop_reason === "max_tokens";
      return json({ error: tooLong ? "Devis trop long pour une seule génération — découpe la description en plusieurs parties." : "Réponse de l'IA illisible — réessaie ou saisis le devis à la main." }, 422);
    }
    if (!draft.lines.length && !draft.questions.length) await refund();
    const used = draft.lines.length || draft.questions.length ? quota.used : quota.used - 1;
    return json({ draft, lignes: toLegacy(draft), quota: { used, limit: quota.limit } });
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});

function json(obj: unknown, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { ...cors, "Content-Type": "application/json" } });
}
