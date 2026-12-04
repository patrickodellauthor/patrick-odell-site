import { XMLParser } from 'fast-xml-parser';

const SUBSTACK_URL = new URL('https://patrickodellauthor.substack.com/');
const FEED_URL = new URL('feed', SUBSTACK_URL);
const MAX_POSTS = 20;

export interface SubstackPost {
  title: string;
  url: string;
  excerpt?: string;
  publishedAt?: Date;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function asText(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function getExcerpt(value: string | undefined): string | undefined {
  if (!value) return undefined;

  const excerpt = value
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!excerpt) return undefined;
  return excerpt.length > 240 ? `${excerpt.slice(0, 237).trimEnd()}…` : excerpt;
}

export async function getSubstackPosts(): Promise<{ posts: SubstackPost[]; unavailable: boolean }> {
  try {
    const response = await fetch(FEED_URL, { signal: AbortSignal.timeout(10000) });
    if (!response.ok) {
      throw new Error(`Substack returned HTTP ${response.status}`);
    }

    const parser = new XMLParser({ ignoreAttributes: true, parseTagValue: false, trimValues: true });
    const feed = asRecord(parser.parse(await response.text()));
    const channel = asRecord(asRecord(feed?.rss)?.channel);
    if (!channel) {
      throw new Error('Substack returned an invalid RSS feed');
    }

    const rawItems = channel.item;
    const items = Array.isArray(rawItems) ? rawItems : rawItems ? [rawItems] : [];
    const posts = items.flatMap((rawItem): SubstackPost[] => {
      const item = asRecord(rawItem);
      const title = asText(item?.title);
      const link = asText(item?.link);
      if (!title || !link) return [];

      const url = new URL(link, SUBSTACK_URL);
      if (url.protocol !== 'https:') return [];

      const rawDate = asText(item?.pubDate);
      const parsedDate = rawDate ? new Date(rawDate) : undefined;
      const publishedAt = parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate : undefined;
      const description = asText(item?.description) ?? asText(item?.['content:encoded']);

      return [
        {
          title,
          url: url.href,
          excerpt: getExcerpt(description),
          publishedAt,
        },
      ];
    });

    return { posts: posts.slice(0, MAX_POSTS), unavailable: false };
  } catch (error) {
    console.error('Unable to load the Substack RSS feed:', error);
    return { posts: [], unavailable: true };
  }
}
