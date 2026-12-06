const { z } = require('zod');

const MAX_ROLES = 5;
const MAX_ROLE_LENGTH = 80;
const MAX_LINKEDIN_TEXT = 15000;

/** Returns a parsed URL if `value` is an http(s) URL on `domain` (or a subdomain). */
function parseDomainUrl(value, domain) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (!['http:', 'https:'].includes(url.protocol)) return null;
  const host = url.hostname.toLowerCase();
  if (host !== domain && !host.endsWith(`.${domain}`)) return null;
  return url;
}

const isGithubUrl = (v) => Boolean(parseDomainUrl(v, 'github.com'));
const isLinkedinUrl = (v) => Boolean(parseDomainUrl(v, 'linkedin.com'));

function isHttpUrl(value) {
  try {
    const { protocol } = new URL(value);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

/** Accepts a JSON array string, a comma-separated string, or an array. */
function parseRoles(raw) {
  if (Array.isArray(raw)) return raw;
  if (typeof raw !== 'string' || !raw.trim()) return [];
  const trimmed = raw.trim();
  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return trimmed.split(',');
}

// Strips control characters (keeps newlines and tabs) from user text.
const cleanText = (s) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();

const optionalUrl = (check, message) =>
  z
    .string()
    .trim()
    .max(300, 'URL is too long.')
    .optional()
    .transform((v) => v || '')
    .refine((v) => v === '' || check(v), { message });

const analysisRequestSchema = z.object({
  githubUrl: optionalUrl(isGithubUrl, 'GitHub URL must be a github.com profile link, e.g. https://github.com/username.'),
  linkedinUrl: optionalUrl(isLinkedinUrl, 'LinkedIn URL must be a linkedin.com link, e.g. https://www.linkedin.com/in/username.'),
  linkedinText: z
    .string()
    .max(MAX_LINKEDIN_TEXT, `LinkedIn experience text must be under ${MAX_LINKEDIN_TEXT.toLocaleString()} characters.`)
    .optional()
    .transform((v) => cleanText(v || '')),
  desiredRoles: z
    .any()
    .transform(parseRoles)
    .pipe(
      z
        .array(z.string().transform(cleanText).pipe(z.string().max(MAX_ROLE_LENGTH, `Each role must be under ${MAX_ROLE_LENGTH} characters.`)))
        .transform((roles) => [...new Map(roles.filter(Boolean).map((r) => [r.toLowerCase(), r])).values()])
        .pipe(
          z
            .array(z.string())
            .min(1, 'Add at least one desired job role.')
            .max(MAX_ROLES, `Add at most ${MAX_ROLES} desired roles.`),
        ),
    ),
});

/** Validates multipart text fields. Returns { success, data } or { success, errors }. */
function validateAnalysisRequest(body) {
  const result = analysisRequestSchema.safeParse(body || {});
  if (result.success) return { success: true, data: result.data };
  const errors = result.error.issues.map((i) => ({ field: i.path[0] || 'request', message: i.message }));
  return { success: false, errors };
}

/**
 * Returns { url, linkKind } for an AI-suggested resource.
 * - video  -> YouTube search for "<title> <channel>" (linkKind 'youtube-search')
 * - book   -> Open Library search for "<title> <author>" (linkKind 'book-search')
 * - others -> the given URL if it is http(s) (linkKind 'direct'), else no link.
 */
function resolveResourceLink({ type, name, provider = '', url = '' }) {
  const query = encodeURIComponent(`${name} ${provider}`.trim());
  if (type === 'video') return { url: `https://www.youtube.com/results?search_query=${query}`, linkKind: 'youtube-search' };
  if (type === 'book') return { url: `https://openlibrary.org/search?q=${query}`, linkKind: 'book-search' };
  if (url && isHttpUrl(url)) return { url, linkKind: 'direct' };
  return { url: '', linkKind: 'none' };
}

module.exports = { resolveResourceLink, validateAnalysisRequest, parseDomainUrl, isGithubUrl, isLinkedinUrl, isHttpUrl, cleanText };
