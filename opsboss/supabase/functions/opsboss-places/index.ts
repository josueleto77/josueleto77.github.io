// Tasquill — autocompletado de direcciones con Google Places (API "Places (New)").
// La llave nunca llega al navegador: vive en Supabase → Edge Functions → Secrets como GOOGLE_MAPS_KEY
// (una llave de servidor con solo "Places API (New)" habilitada).
// Acciones: status (¿está configurado?) · autocomplete { input, session } · details { placeId, session }.
// Autenticación: la sesión del usuario de Tasquill. Sesgo a Massachusetts / Nueva Inglaterra, solo EE. UU.

const SB_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SB_ANON = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const KEY = Deno.env.get('GOOGLE_MAPS_KEY') ?? '';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const SESSION = /^[A-Za-z0-9_-]{8,64}$/;
const PLACE = /^[A-Za-z0-9_-]{10,300}$/;

async function caller(auth: string) {
  const r = await fetch(`${SB_URL}/auth/v1/user`, { headers: { apikey: SB_ANON, Authorization: auth } });
  return r.ok ? await r.json() : null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  try {
    const auth = req.headers.get('Authorization') || '';
    if (!auth.startsWith('Bearer ') || !(await caller(auth))) return json({ error: 'unauthorized' }, 401);
    const p = await req.json().catch(() => ({}));
    if (p.action === 'status') return json({ configured: !!KEY });
    if (!KEY) return json({ error: 'not_configured' }, 200);
    const session = SESSION.test(String(p.session || '')) ? String(p.session) : undefined;

    if (p.action === 'autocomplete') {
      const input = String(p.input || '').slice(0, 200).trim();
      if (input.length < 3) return json({ suggestions: [] });
      const r = await fetch('https://places.googleapis.com/v1/places:autocomplete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': KEY, 'X-Goog-FieldMask': 'suggestions.placePrediction.placeId,suggestions.placePrediction.text,suggestions.placePrediction.structuredFormat' },
        body: JSON.stringify({ input, sessionToken: session, includedRegionCodes: ['us'], includedPrimaryTypes: ['street_address', 'premise', 'subpremise', 'route'],
          locationBias: { rectangle: { low: { latitude: 40.9, longitude: -73.8 }, high: { latitude: 45.1, longitude: -69.8 } } } }),
      });
      const out = await r.json().catch(() => ({}));
      if (!r.ok) return json({ error: 'google', status: r.status, message: out?.error?.message || '' }, 200);
      const suggestions = (out.suggestions || []).map((s: any) => s.placePrediction).filter(Boolean).slice(0, 6).map((x: any) => ({
        placeId: x.placeId, text: x.text?.text || '', main: x.structuredFormat?.mainText?.text || '', secondary: x.structuredFormat?.secondaryText?.text || '' }));
      return json({ suggestions });
    }

    if (p.action === 'details') {
      const id = String(p.placeId || '');
      if (!PLACE.test(id)) return json({ error: 'bad_place' }, 400);
      const r = await fetch(`https://places.googleapis.com/v1/places/${id}${session ? `?sessionToken=${session}` : ''}`, {
        headers: { 'X-Goog-Api-Key': KEY, 'X-Goog-FieldMask': 'formattedAddress,addressComponents,location' },
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) return json({ error: 'google', status: r.status, message: d?.error?.message || '' }, 200);
      const c = (t: string, short = false) => { const x = (d.addressComponents || []).find((a: any) => (a.types || []).includes(t)); return x ? (short ? x.shortText : x.longText) || '' : ''; };
      const street = [c('street_number'), c('route', true)].filter(Boolean).join(' ');
      return json({ place: {
        street: street + (c('subpremise') ? ' #' + c('subpremise') : ''),
        city: c('locality') || c('postal_town') || c('sublocality') || c('administrative_area_level_3'),
        state: c('administrative_area_level_1', true), zip: c('postal_code'), county: c('administrative_area_level_2'),
        formatted: d.formattedAddress || '', lat: d.location?.latitude ?? null, lng: d.location?.longitude ?? null } });
    }
    return json({ error: 'bad_action' }, 400);
  } catch (e) {
    return json({ error: 'server', message: String((e as Error)?.message || e) }, 500);
  }
});
