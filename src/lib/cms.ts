// Contenido administrado desde CXRLOSMP CMS.
// Se lee UNA vez al compilar: la landing sigue siendo estática y los visitantes nunca tocan la API.
// Fuente: la instantánea pública que publica el pipeline del CMS (solo contenido ya publicado).
// Si el CMS no responde, se usa la última copia guardada en src/content/cms-snapshot.json.
import fallback from '../content/cms-snapshot.json';

const DEFAULT_URL = 'https://cxrlosmpserver.tail499242.ts.net:10000/cms/content/snapshot.json';
export const BLOG_URL = 'https://cxrlosmpserver.tail499242.ts.net:10000/cms/blog/';

interface Block {
  block_type: string;
  order_index: number;
  content_payload: Record<string, any>;
}
interface SnapshotDoc {
  title: string;
  slug: string;
  content_type: string;
  metadata_values: Record<string, any>;
  canvas_blocks: Block[];
  published_at: string | null;
}
interface SnapshotProject {
  name: string;
  slug: string;
  kind: string;
  status: string;
  summary: string;
  url: string | null;
  repo_url: string | null;
  stack: string[];
  sort_order: number;
  updated_at: string;
}
interface Snapshot {
  generated_at: string;
  documents: SnapshotDoc[];
  projects: SnapshotProject[];
}

export interface CmsSection { title: string; body: string; ctaLabel?: string; ctaUrl?: string }
export interface CmsList { title: string; items: string[] }
export interface CmsProject {
  title: string;
  slug: string;
  kind: 'Negocio' | 'Proyecto';
  status: string;
  statusKey: string;
  description: string;
  tech: string[];
  demo?: string;
  repo?: string;
  year: string;
  pattern: 'circuit' | 'vinyl' | 'data' | 'neon';
  primaryHue: number;
  secondaryHue: number;
  featured: boolean;
}
export interface CmsPost { title: string; slug: string; excerpt: string; tag: string; minutes: number; publishedAt: string; url: string }
export interface Cms {
  source: 'en vivo' | 'copia guardada';
  generatedAt: string;
  hero: { kicker: string; title: string; titleLead: string; titleAccent: string; subtitle: string; ctaUrl: string };
  seoDescription: string;
  sections: CmsSection[];
  lists: CmsList[];
  projects: CmsProject[];
  posts: CmsPost[];
}

const STATUS: Record<string, string> = {
  DESPLEGADO: 'En línea',
  EN_DESARROLLO: 'En desarrollo',
  PAUSADO: 'En pausa',
  ARCHIVADO: 'Archivado',
};
const PATTERNS = ['circuit', 'vinyl', 'data', 'neon'] as const;
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

async function fetchSnapshot(): Promise<{ data: Snapshot; live: boolean }> {
  const url = process.env.CMS_SNAPSHOT_URL || DEFAULT_URL;
  if (process.env.CMS_OFFLINE === '1') return { data: fallback as Snapshot, live: false };
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    const res = await fetch(url, { signal: ctrl.signal, headers: { accept: 'application/json' } });
    clearTimeout(timer);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as Snapshot;
    if (!Array.isArray(data?.documents) || !Array.isArray(data?.projects)) throw new Error('forma inesperada');
    return { data, live: true };
  } catch (err) {
    console.warn(`[cms] sin conexión con el CMS (${(err as Error).message}); uso la copia guardada.`);
    return { data: fallback as Snapshot, live: false };
  }
}

function splitTitle(title: string): [string, string] {
  // "Construyo webs rápidas | que convierten" marca a mano la parte resaltada; si no, se resaltan las 2 últimas palabras.
  if (title.includes('|')) {
    const [a, b] = title.split('|');
    return [a.trim(), b.trim()];
  }
  const words = title.trim().split(/\s+/);
  if (words.length < 4) return [title, ''];
  return [words.slice(0, -2).join(' '), words.slice(-2).join(' ')];
}

function toProject(p: SnapshotProject): CmsProject {
  const h = hash(p.slug);
  const primaryHue = [354, 48, 200, 330, 160][h % 5];
  return {
    title: p.name,
    slug: p.slug,
    kind: p.kind === 'NEGOCIO' ? 'Negocio' : 'Proyecto',
    status: STATUS[p.status] ?? p.status,
    statusKey: p.status,
    description: p.summary,
    tech: p.stack ?? [],
    demo: p.url ?? undefined,
    repo: p.repo_url ?? undefined,
    year: (p.updated_at ?? '').slice(0, 4) || String(new Date().getFullYear()),
    pattern: PATTERNS[h % PATTERNS.length],
    primaryHue,
    secondaryHue: (primaryHue + 150) % 360,
    featured: true,
  };
}

let cached: Promise<Cms> | null = null;

export function getCms(): Promise<Cms> {
  cached ??= (async () => {
    const { data, live } = await fetchSnapshot();
    const landing = data.documents.find((d) => d.content_type === 'LANDING_PAGE');
    const meta = landing?.metadata_values ?? {};
    const blocks = [...(landing?.canvas_blocks ?? [])].sort((a, b) => a.order_index - b.order_index);
    const title = String(meta.hero_title ?? 'Construyo webs rápidas que convierten');
    const [titleLead, titleAccent] = splitTitle(title);
    const posts = data.documents
      .filter((d) => d.content_type === 'DEV_BLOG' || d.content_type === 'BLOG_POST')
      .sort((a, b) => (b.published_at ?? '').localeCompare(a.published_at ?? ''))
      .map((d) => ({
        title: d.title,
        slug: d.slug,
        excerpt: String(d.metadata_values?.excerpt ?? ''),
        tag: String(d.metadata_values?.canonical_tag ?? 'blog'),
        minutes: Number(d.metadata_values?.reading_time ?? 1),
        publishedAt: d.published_at ?? '',
        url: `${BLOG_URL}?entrada=${encodeURIComponent(d.slug)}`,
      }));
    console.log(`[cms] contenido ${live ? 'en vivo' : 'de la copia guardada'}: landing ${landing ? 'sí' : 'no'}, ${data.projects.length} proyectos, ${posts.length} entradas.`);
    return {
      source: live ? 'en vivo' : 'copia guardada',
      generatedAt: data.generated_at,
      hero: {
        kicker: String(meta.hero_kicker ?? 'Hola, soy Carlos'),
        title: title.replace('|', ' ').replace(/\s+/g, ' '),
        titleLead,
        titleAccent,
        subtitle: String(meta.hero_subtitle ?? ''),
        ctaUrl: String(meta.cta_url ?? '#contact'),
      },
      seoDescription: String(meta.seo_description ?? ''),
      sections: blocks
        .filter((b) => b.block_type === 'SECTION')
        .map((b) => ({ title: b.content_payload.title, body: b.content_payload.body, ctaLabel: b.content_payload.cta_label, ctaUrl: b.content_payload.cta_url })),
      lists: blocks
        .filter((b) => b.block_type === 'LIST')
        .map((b) => ({ title: b.content_payload.title ?? '', items: b.content_payload.items ?? [] })),
      projects: [...data.projects].sort((a, b) => a.sort_order - b.sort_order).map(toProject),
      posts,
    };
  })();
  return cached;
}

/** "4 dic 2026" en español, sin depender de la zona del servidor de compilación. */
export function fmtDate(iso: string): string {
  if (!iso) return '';
  return new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'America/Mexico_City' }).format(new Date(iso));
}
