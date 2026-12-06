const { AppError } = require('../middleware/error.middleware');
const { validateAnalysisRequest } = require('../utils/validators');
const { extractResumeText, deleteTempFile } = require('../services/resume.service');
const { getGithubData } = require('../services/github.service');
const { buildCandidateProfile, summarizeSources } = require('../services/profile.service');
const { analyzeCandidate } = require('../services/ai.service');
const { normalizeRoadmap } = require('../services/roadmap.service');

function health(req, res) {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    aiConfigured: Boolean(process.env.GEMINI_API_KEY),
  });
}

async function createAnalysis(req, res) {
  const filePath = req.file?.path;
  try {
    const validation = validateAnalysisRequest(req.body);
    if (!validation.success) {
      throw new AppError(validation.errors[0].message, 400, 'VALIDATION_ERROR', validation.errors);
    }
    if (!req.file) {
      throw new AppError('Please upload your resume as a PDF.', 400, 'RESUME_REQUIRED');
    }

    const { githubUrl, linkedinUrl, linkedinText, desiredRoles } = validation.data;
    const warnings = [];

    // Resume extraction and GitHub lookup are independent — run them together.
    const [resume, githubData] = await Promise.all([extractResumeText(filePath), getGithubData(githubUrl)]);
    if (githubData.warning) warnings.push(githubData.warning);
    if (linkedinUrl && !linkedinText) {
      warnings.push('LinkedIn profiles cannot be read automatically. Paste your experience text to include it in the analysis.');
    }

    const profile = buildCandidateProfile({
      resumeText: resume.text,
      githubUrl,
      githubData,
      linkedinUrl,
      linkedinText,
      desiredRoles,
    });

    const { analysis, model } = await analyzeCandidate(profile);
    analysis.roadmap = normalizeRoadmap(analysis.roadmap);
    analysis.profileSummary.targetRoles = desiredRoles;

    res.json({
      analysis,
      meta: {
        generatedAt: new Date().toISOString(),
        model,
        desiredRoles,
        sources: summarizeSources(profile),
        githubUrl: githubUrl || null,
        linkedinUrl: linkedinUrl || null,
        warnings,
      },
    });
  } finally {
    // Never retain resumes, whether processing succeeded or failed.
    await deleteTempFile(filePath);
  }
}

module.exports = { health, createAnalysis };
