const { cleanText } = require('../utils/validators');

const LIMITS = {
  resumeText: 30000,
  linkedinText: 10000,
};

const truncate = (text, max) => (text.length > max ? `${text.slice(0, max)}\n[...truncated]` : text);

/**
 * Combines everything we know about the candidate into one normalized object.
 * The AI service only ever sees this shape, regardless of where data came from.
 */
function buildCandidateProfile({ resumeText, githubUrl, githubData, linkedinUrl, linkedinText, desiredRoles }) {
  return {
    resumeText: truncate(cleanText(resumeText || ''), LIMITS.resumeText),
    githubUrl: githubUrl || null,
    githubData: {
      username: githubData?.username || null,
      profile: githubData?.profile || null,
      totalPublicRepos: githubData?.totalPublicRepos || 0,
      repositories: githubData?.repositories || [],
    },
    linkedinUrl: linkedinUrl || null,
    linkedinText: truncate(cleanText(linkedinText || ''), LIMITS.linkedinText),
    desiredRoles: [...desiredRoles],
  };
}

/** Describes which sources fed into the analysis (shown on the dashboard). */
function summarizeSources(profile) {
  return {
    resume: Boolean(profile.resumeText),
    github: profile.githubData.repositories.length
      ? { username: profile.githubData.username, repositoriesAnalyzed: profile.githubData.repositories.length }
      : null,
    linkedinUrl: Boolean(profile.linkedinUrl),
    linkedinText: Boolean(profile.linkedinText),
  };
}

module.exports = { buildCandidateProfile, summarizeSources };
