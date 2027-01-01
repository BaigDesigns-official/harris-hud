export interface OverpassPoi {
  id: string;
  name: string;
  category: string;
  lat: number;
  lon: number;
  phone?: string;
  website?: string;
  openingHours?: string;
}

export const ISLAMABAD_CENTER = { lat: 33.6844, lon: 73.0479 };

const MIRRORS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

export const RECON_CATEGORIES: Record<string, string> = {
  shop: 'nwr[shop]',
  restaurant: 'nwr[amenity=restaurant]',
  cafe: 'nwr[amenity=cafe]',
  clinic: 'nwr[amenity=clinic]',
  pharmacy: 'nwr[amenity=pharmacy]',
  gym: 'nwr[leisure=fitness_centre]',
  salon: 'nwr[shop=hairdresser]',
  school: 'nwr[amenity=school]',
  office: 'nwr[office]',
};

/** Runs an Overpass QL query across the 3 sequential mirrors. */
export async function overpassQuery(ql: string): Promise<OverpassPoi[]> {
  let lastErr: unknown = null;
  for (const mirror of MIRRORS) {
    try {
      const res = await fetch(mirror, { method: 'POST', body: `data=${encodeURIComponent(ql)}` });
      if (!res.ok) throw new Error(`Overpass ${res.status}`);
      const json = (await res.json()) as { elements?: OverpassElement[] };
      return parseElements(json.elements ?? []);
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('All Overpass mirrors failed');
}

interface OverpassElement {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

function parseElements(els: OverpassElement[]): OverpassPoi[] {
  const out: OverpassPoi[] = [];
  for (const el of els) {
    const tags = el.tags ?? {};
    const lat = el.lat ?? el.center?.lat;
    const lon = el.lon ?? el.center?.lon;
    if (lat === undefined || lon === undefined || !tags.name) continue;
    out.push({
      id: `${el.type}/${el.id}`,
      name: tags.name,
      category: tags.shop ?? tags.amenity ?? tags.leisure ?? tags.office ?? 'poi',
      lat,
      lon,
      phone: tags.phone ?? tags['contact:phone'],
      website: tags.website ?? tags['contact:instagram'],
      openingHours: tags.opening_hours,
    });
  }
  return out;
}

export function buildAreaQuery(
  category: string,
  center: { lat: number; lon: number } = ISLAMABAD_CENTER,
  radiusM = 3000,
): string {
  const sel = RECON_CATEGORIES[category] ?? RECON_CATEGORIES.shop;
  return `[out:json][timeout:25];(${sel}(around:${radiusM},${center.lat},${center.lon}););out center tags 60;`;
}

let lastNominatim = 0;

/** Nominatim is hard-throttled to 1 request per second. */
export async function nominatimSearch(query: string): Promise<Array<{ display_name: string; lat: string; lon: string }>> {
  const wait = 1000 - (Date.now() - lastNominatim);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastNominatim = Date.now();
  const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=5`;
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`Nominatim ${res.status}`);
  return res.json() as Promise<Array<{ display_name: string; lat: string; lon: string }>>;
}

export function mapsLink(name: string, lat: number, lon: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(name)}&center=${lat},${lon}`;
}

export function instagramCompose(username: string, text: string): string {
  return `https://ig.me/m/${encodeURIComponent(username.replace(/^@/, ''))}`;
}

export function gmailCompose(subject: string, body: string): string {
  return `https://mail.google.com/mail/?view=cm&fs=1&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function pitchFor(poi: OverpassPoi, business: string): string {
  return [
    `Assalam-o-alaikum! I'm reaching out from ${business}.`,
    `I noticed ${poi.name} (${poi.category}) in the neighborhood — we help local shops like yours get discovered by nearby customers.`,
    `A quick 10-minute chat this week could show you exactly how. Would Wed or Thu work?`,
    `Location ref: ${mapsLink(poi.name, poi.lat, poi.lon)}`,
  ].join(' ');
}
