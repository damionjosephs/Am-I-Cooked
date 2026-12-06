const axios = require('axios');
const { parseDomainUrl } = require('../utils/validators');

const MAX_REPOS = 10;
const USERNAME_RE = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i;
// github.com paths that look like usernames but aren't profiles.
const RESERVED = new Set(['orgs', 'settings', 'explore', 'topics', 'marketplace', 'features', 'about', 'login', 'join', 'sponsors', 'collections', 'trending', 'pulls', 'issues', 'notifications']);

const client = axios.create({
  baseURL: 'https://api.github.com',
  timeout: 8000,
  headers: {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'am-i-cooked-app',
  },
});

/** Returns the username from a github.com profile URL, or null if it isn't one. */
function parseGithubUsername(githubUrl) {
  const url = parseDomainUrl(githubUrl, 'github.com');
  if (!url) return null;
  const [first] = url.pathname.split('/').filter(Boolean);
  if (!first || RESERVED.has(first.toLowerCase()) || !USERNAME_RE.test(first)) return null;
  return first;
}

function authHeaders() {
  return process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {};
}

function describeGithubError(err, username) {
  const status = err.response?.status;
  if (status === 404) return `GitHub user "${username}" was not found, so GitHub projects were not included.`;
  if (status === 401) return 'The configured GitHub token was rejected, so GitHub projects were not included.';
  if (status === 403 || status === 429) {
    return 'GitHub API rate limit reached, so GitHub projects were not included. Try again later (or configure GITHUB_TOKEN).';
  }
  if (err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT') return 'GitHub took too long to respond, so GitHub projects were not included.';
  return 'GitHub could not be reached, so GitHub projects were not included.';
}

/**
 * Picks the most relevant repositories: own (non-fork, non-archived) repos first,
 * then by most recent push, then stars.
 */
function selectRepositories(repos) {
  const score = (r) => (r.fork ? 2 : 0) + (r.archived ? 1 : 0);
  return [...repos]
    .sort(
      (a, b) =>
        score(a) - score(b) ||
        new Date(b.pushed_at || b.updated_at) - new Date(a.pushed_at || a.updated_at) ||
        b.stargazers_count - a.stargazers_count,
    )
    .slice(0, MAX_REPOS)
    .map((r) => ({
      name: r.name,
      description: (r.description || '').slice(0, 300),
      language: r.language || null,
      topics: (r.topics || []).slice(0, 10),
      stars: r.stargazers_count,
      forks: r.forks_count,
      isFork: r.fork,
      updatedAt: r.pushed_at || r.updated_at,
      url: r.html_url,
    }));
}

/**
 * Fetches public profile + repositories. Never throws: failures become a warning
 * so the analysis can continue without GitHub data.
 * @returns {{ username: string|null, profile: object|null, repositories: object[], totalPublicRepos: number, warning: string|null }}
 */
async function getGithubData(githubUrl) {
  const empty = { username: null, profile: null, repositories: [], totalPublicRepos: 0, warning: null };
  if (!githubUrl) return empty;

  const username = parseGithubUsername(githubUrl);
  if (!username) {
    return { ...empty, warning: 'The GitHub link does not look like a profile URL (https://github.com/username), so it was skipped.' };
  }

  try {
    const headers = authHeaders();
    const [userRes, reposRes] = await Promise.all([
      client.get(`/users/${encodeURIComponent(username)}`, { headers }),
      client.get(`/users/${encodeURIComponent(username)}/repos`, {
        headers,
        params: { type: 'owner', sort: 'pushed', per_page: 50 },
      }),
    ]);

    const u = userRes.data;
    const repositories = selectRepositories(Array.isArray(reposRes.data) ? reposRes.data : []);
    return {
      username: u.login,
      profile: {
        name: u.name || null,
        bio: (u.bio || '').slice(0, 300) || null,
        publicRepos: u.public_repos,
        followers: u.followers,
        accountCreated: u.created_at,
        profileUrl: u.html_url,
      },
      repositories,
      totalPublicRepos: u.public_repos,
      warning: repositories.length === 0 ? `GitHub user "${u.login}" has no public repositories to analyze.` : null,
    };
  } catch (err) {
    console.warn(`GitHub fetch failed: ${err.response?.status || err.code || err.message}`);
    return { ...empty, username, warning: describeGithubError(err, username) };
  }
}

module.exports = { getGithubData, parseGithubUsername, selectRepositories, MAX_REPOS };
