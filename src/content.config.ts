import { defineCollection } from 'astro:content';
import { z } from 'astro/zod';
import { glob } from 'astro/loaders';

/**
 * CONTENT LIVES IN MARKDOWN.
 *   src/content/projects/*.md  → case studies (/projects/<file-name>)
 *   src/content/posts/*.md     → blog posts   (/blog/<file-name>)
 *   src/content/shots/*.md     → short work updates that appear in the feed
 * Set `draft: true` to hide anything without deleting it.
 */

const projects = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/projects' }),
  schema: z.object({
    title: z.string(),
    client: z.string().default(''),
    years: z.string().default(''),
    year: z.number(),
    category: z.string().default(''),
    summary: z.string().default(''),
    overview: z.string().default(''),
    outcome: z.string().default(''),
    cover: z.string().default(''),
    thumbs: z.array(z.string()).default([]),
    shots: z.array(z.string()).default([]),
    order: z.number().default(99),
    featured: z.boolean().default(false),
    /** "now" = something Andrew is building today */
    status: z.enum(['now', 'past']).default('past'),
    tagline: z.string().default(''),
    link: z.string().default(''),
    /** TrustMRR startup page; shows a "Verified revenue" button on the case study */
    trustmrr: z.string().default(''),
    /** store links for shipped mobile apps; each shows a download button on the case study */
    appStore: z.string().default(''),
    googlePlay: z.string().default(''),
    mockup: z.enum(['iso', 'uncomn', 'knowhim']).default('iso'),
    gallery: z.enum(['mixed', 'phones', 'squares', 'mockups']).default('mixed'),
    widgets: z.array(z.string()).default([]),
    video: z.string().default(''),
    videoPoster: z.string().default(''),
    /** a live, animated slice of the product's own site shown in the case study (see src/ports) */
    port: z.enum(['', 'ywambase', 'churchcalls', 'coffeenotes']).default(''),
    /** numbers that count up under the hero, e.g. { value: 13, label: "modules" } */
    stats: z.array(z.object({ value: z.number(), label: z.string(), prefix: z.string().default(''), suffix: z.string().default('') })).default([]),
    draft: z.boolean().default(false),
  }),
});

const posts = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/posts' }),
  schema: z.object({
    title: z.string(),
    date: z.coerce.date(),
    excerpt: z.string().default(''),
    cover: z.string().default(''),
    tags: z.array(z.string()).default([]),
    draft: z.boolean().default(false),
  }),
});

const shots = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/shots' }),
  schema: z.object({
    title: z.string(),
    date: z.coerce.date(),
    images: z.array(z.string()).default([]),
    /** optional looping video shown above the images, with a still to show while it loads */
    video: z.string().default(''),
    videoPoster: z.string().default(''),
    /** crop shape for the image grid, e.g. "4 / 3" for device mockups */
    aspect: z.string().default('16 / 10'),
    project: z.string().default(''),
    draft: z.boolean().default(false),
  }),
});

export const collections = { projects, posts, shots };
