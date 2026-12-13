const PREFIX = "#project-";

/**
 * The slug of the Project that a URL hash opens, or null when the hash names
 * no known Project or is malformed.
 */
export function projectSlug(hash: string, slugs: readonly string[]): string | null {
  if (!hash.startsWith(PREFIX)) return null;
  let slug: string;
  try {
    slug = decodeURIComponent(hash.slice(PREFIX.length));
  } catch {
    // A malformed percent-encoding, such as `#project-%E0`.
    return null;
  }
  return slugs.includes(slug) ? slug : null;
}
