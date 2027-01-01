import { idbGet, idbPut } from '@/lib/idb';

const QURAN_HOST = 'https://api.alquran.cloud';
const AUDIO_HOST = 'https://cdn.islamic.network';
const HADITH_HOST = 'https://cdn.jsdelivr.net';
const CACHE_STORE = 'religionCache';
const EDITIONS = 'quran-uthmani,en.sahih,ur.junagarhi';

// Global ayah number lookup: surahStart[surah] + ayah - 1 (1..6236).
export const SURAH_START: number[] = [
  0, 7, 286, 200, 176, 120, 165, 206, 75, 129, 109, 123, 111, 43, 52, 99, 128,
  111, 110, 98, 135, 112, 78, 118, 64, 77, 227, 93, 88, 69, 60, 34, 30, 73, 54,
  45, 83, 182, 88, 75, 85, 54, 53, 89, 59, 37, 35, 38, 29, 18, 45, 60, 49, 62,
  55, 78, 96, 29, 22, 24, 13, 14, 11, 11, 18, 12, 12, 30, 52, 52, 44, 28, 28,
  20, 56, 40, 31, 50, 40, 46, 42, 29, 19, 36, 25, 22, 17, 19, 26, 30, 20, 15,
  21, 11, 8, 8, 19, 5, 8, 8, 11, 11, 8, 3, 9, 5, 4, 7, 3, 6, 3, 5, 4, 5, 6,
];

export function globalAyahNumber(surah: number, ayah: number): number {
  if (surah < 1 || surah > 114) throw new Error('Surah must be 1-114');
  if (ayah < 1 || ayah > 286) throw new Error('Ayah out of range');
  return SURAH_START[surah] + ayah - 1;
}

export function recitationUrl(surah: number, ayah: number): string {
  return `${AUDIO_HOST}/quran/audio/128/ar.alafasy/${globalAyahNumber(surah, ayah)}.mp3`;
}

interface AyahEdition {
  identifier: string;
  text: string;
}

interface AyahResponse {
  data: AyahEdition[];
}

export interface AyahResult {
  surah: number;
  ayah: number;
  arabic: string;
  english: string;
  urdu: string;
  audioUrl: string;
  textDiffersFromLive: boolean;
}

const ayahKey = (s: number, a: number): string => `ayah:${s}:${a}`;

export async function fetchAyah(surah: number, ayah: number): Promise<AyahResult> {
  const key = ayahKey(surah, ayah);
  let flagged = false;
  const cached = await idbGet<AyahResult>(CACHE_STORE, key);
  const url = `${QURAN_HOST}/v1/ayah/${surah}:${ayah}/editions/${EDITIONS}`;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Quran API ${res.status}`);
    const json = (await res.json()) as AyahResponse;
    const byId = new Map<string, string>();
    for (const ed of json.data) byId.set(ed.identifier, ed.text);
    const arabic = byId.get('quran-uthmani');
    const english = byId.get('en.sahih');
    const urdu = byId.get('ur.junagarhi');
    if (!arabic || !english || !urdu) throw new Error('Missing edition in response');
    const live: AyahResult = {
      surah,
      ayah,
      arabic,
      english,
      urdu,
      audioUrl: recitationUrl(surah, ayah),
      textDiffersFromLive: false,
    };
    if (cached) {
      flagged =
        cached.arabic !== arabic || cached.english !== english || cached.urdu !== urdu;
      live.textDiffersFromLive = flagged;
      if (!flagged) return live;
    }
    await idbPut(CACHE_STORE, key, live);
    return live;
  } catch {
    if (cached) return { ...cached, textDiffersFromLive: true };
    throw new Error('Quran fetch failed and no cache available (offline?)');
  }
}

export interface HadithResult {
  collection: string;
  number: number;
  arabic: string;
  english: string;
  urdu: string;
  grading: string;
}

interface HadithEditionJson {
  metadata?: { name?: string };
  hadiths?: Array<{
    hadithnumber?: number | string;
    arabicnumber?: number | string;
    text?: string;
    grades?: Array<{ name?: string; grade?: string }>;
  }>;
}

const hadithKey = (collection: string, n: number): string => `hadith:${collection}:${n}`;

export const HADITH_COLLECTIONS = ['bukhari', 'muslim', 'tirmidhi', 'abudawud', 'nasai', 'ibnmajah'] as const;

export async function fetchHadith(
  collection: string,
  n: number,
): Promise<HadithResult> {
  const key = hadithKey(collection, n);
  const cached = await idbGet<HadithResult>(CACHE_STORE, key);
  if (cached) return cached;
  const editions: Array<{ file: string; parse: (t: string) => string }> = [
    { file: `ara-${collection}`, parse: (t) => t },
    { file: `eng-${collection}`, parse: (t) => t },
    { file: `urd-${collection}`, parse: (t) => t },
  ];
  const out: Record<string, string> = {};
  let grading = '';
  for (const ed of editions) {
    const url = `${HADITH_HOST}/gh/fawazahmed0/hadith-api@1/editions/${ed.file}/${n}.min.json`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Hadith ${ed.file} ${res.status}`);
    const json = (await res.json()) as HadithEditionJson;
    const h = json.hadiths?.[0];
    if (!h?.text) continue;
    out[ed.file.slice(0, 3)] = ed.parse(h.text);
    if (!grading && h.grades?.length) {
      grading = h.grades.map((g) => `${g.grade ?? ''} (${g.name ?? ''})`.trim()).join(', ');
    }
  }
  const result: HadithResult = {
    collection,
    number: n,
    arabic: out.ara ?? '',
    english: out.eng ?? '',
    urdu: out.urd ?? '',
    grading: grading || 'grade not listed',
  };
  if (!result.english && !result.arabic) throw new Error('Hadith not found');
  await idbPut(CACHE_STORE, key, result);
  return result;
}

export function citeHadith(h: HadithResult): string {
  const grade = h.grading || 'grade not listed';
  return `Sunan ${h.collection} #${h.number} — ${grade}`;
}
