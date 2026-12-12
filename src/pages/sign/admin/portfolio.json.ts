import { getCollection } from 'astro:content';
import blurbs from '../../../data/proposal-case-studies.json';

/**
 * Case studies from the portfolio, for the proposal editor's "Add from portfolio" picker.
 * Each has a short description (src/data/proposal-case-studies.json, falling back to the
 * project's summary) and its images, cover first.
 */
const IMG = /\.(webp|png|jpe?g|gif|avif)$/i;
const sentences = (s: string, n: number) => (s.match(/[^.!?]+[.!?]+(\s|$)/g) || [s]).slice(0, n).join('').trim();

export async function GET() {
  const projects = (await getCollection('projects', (p) => !p.data.draft))
    .sort((a, b) => a.data.order - b.data.order || b.data.year - a.data.year);
  const out = projects.map((p) => {
    const d = p.data;
    const images = [...new Set([d.cover, ...d.thumbs, ...d.shots])].filter((u) => u && u.startsWith('/media/') && IMG.test(u));
    return {
      slug: p.id, title: d.title, category: d.category, years: d.years,
      description: (blurbs as Record<string, string>)[p.id] || sentences(d.summary || d.overview, 3),
      link: `/projects/${p.id}`, images,
    };
  }).filter((p) => p.images.length);
  return new Response(JSON.stringify(out), { headers: { 'Content-Type': 'application/json' } });
}
