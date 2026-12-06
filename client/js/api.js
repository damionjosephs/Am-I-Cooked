// Am I Cooked? — backend communication helpers.

const API_BASE = '/api';
const ANALYSIS_TIMEOUT_MS = 180_000;
export const STORAGE_KEY = 'careerai:analysis';

/** Error with a user-facing message, HTTP status, and optional field details. */
export class ApiError extends Error {
  constructor(message, { status = 0, code = 'UNKNOWN', details = [] } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function parseResponse(res) {
  let body = null;
  try {
    body = await res.json();
  } catch {
    // Non-JSON response (e.g. proxy error page)
  }
  if (!res.ok) {
    const err = body?.error;
    throw new ApiError(err?.message || `The server responded with an error (${res.status}). Please try again.`, {
      status: res.status,
      code: err?.code,
      details: err?.details || [],
    });
  }
  if (!body) throw new ApiError('The server returned an unexpected response.', { status: res.status });
  return body;
}

async function request(path, options = {}, timeoutMs = 15_000) {
  let res;
  try {
    res = await fetch(`${API_BASE}${path}`, { ...options, signal: AbortSignal.timeout(timeoutMs) });
  } catch (err) {
    if (err.name === 'TimeoutError' || err.name === 'AbortError') {
      throw new ApiError('The request took too long. Please try again.', { code: 'TIMEOUT' });
    }
    throw new ApiError('Could not reach the server. Check that it is running and try again.', { code: 'NETWORK' });
  }
  return parseResponse(res);
}

/**
 * Submits candidate information for analysis.
 * @param {{ resume: File, githubUrl?: string, linkedinUrl?: string, linkedinText?: string, desiredRoles: string[] }} input
 * @returns {Promise<{ analysis: object, meta: object }>}
 */
export function submitAnalysis({ resume, githubUrl = '', linkedinUrl = '', linkedinText = '', desiredRoles }) {
  const form = new FormData();
  form.append('resume', resume, resume.name);
  form.append('githubUrl', githubUrl);
  form.append('linkedinUrl', linkedinUrl);
  form.append('linkedinText', linkedinText);
  form.append('desiredRoles', JSON.stringify(desiredRoles));
  // No Content-Type header: the browser sets multipart/form-data with the boundary.
  return request('/analysis', { method: 'POST', body: form }, ANALYSIS_TIMEOUT_MS);
}

/** @returns {Promise<{ status: string, aiConfigured: boolean }>} */
export function checkHealth() {
  return request('/health', { method: 'GET' }, 5000);
}

// --- Session storage --------------------------------------------------------

export function saveAnalysis(result) {
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(result));
}

/** Returns the stored { analysis, meta } or null if missing/corrupt. */
export function loadAnalysis() {
  try {
    const data = JSON.parse(sessionStorage.getItem(STORAGE_KEY));
    return data && data.analysis && data.meta ? data : null;
  } catch {
    return null;
  }
}

export function clearAnalysis() {
  sessionStorage.removeItem(STORAGE_KEY);
}
