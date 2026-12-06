const { GoogleGenAI, ApiError } = require('@google/genai');
const { z } = require('zod');
const { AppError } = require('../middleware/error.middleware');
const { SYSTEM_INSTRUCTION, buildAnalysisPrompt, buildRepairPrompt } = require('../prompts/resume-analysis.prompt');
const { resolveResourceLink } = require('../utils/validators');

const DEFAULT_MODEL = 'gemini-3.5-flash';
const REQUEST_TIMEOUT_MS = 150_000;

// ---------------------------------------------------------------------------
// Response contract — the single source of truth for both Gemini's structured
// output (converted to JSON Schema) and server-side validation.
// ---------------------------------------------------------------------------
const Level = z.enum(['high', 'medium', 'low']);
const SkillType = z.enum(['language', 'framework', 'library', 'tool', 'cloud', 'database', 'practice', 'soft-skill', 'other']);

const PresentSkill = z.object({
  name: z.string().min(1),
  type: SkillType,
  evidence: z.string().min(1).describe('Concrete evidence from the supplied materials.'),
  evidenceType: z.enum(['direct', 'inferred']),
  confidence: Level,
});

const MissingSkill = z.object({
  name: z.string().min(1),
  type: SkillType,
  reason: z.string().min(1).describe('Why it is considered not demonstrated in the supplied profile.'),
  roleRelevance: z.string().min(1).describe('Which target role(s) it matters for and why.'),
  priority: Level,
});

// One shape for every learning resource (recommendations + roadmap study materials).
const Resource = z.object({
  name: z.string().min(1).describe('Exact, real title of the course, playlist, book, or doc site. Never invent titles.'),
  type: z.enum(['video', 'course', 'book', 'documentation', 'tutorial', 'article', 'interactive', 'other']),
  provider: z.string().describe('Author(s) for books, channel name for YouTube, or organization (e.g. "freeCodeCamp.org", "MIT OpenCourseWare", "Marijn Haverbeke").'),
  url: z.string().describe('https:// URL for documentation, courses and articles you are confident exist; use "" for YouTube videos and books (the app builds search links for those).'),
  coverage: z.string().describe('Exactly what to study, e.g. "Chapters 3-5", "Lectures 1-6", "Sections: Routing, Middleware". "" if the whole resource.'),
  isFree: z.boolean(),
  estimatedHours: z.number(),
  description: z.string().describe('One sentence on what it teaches and why it fits this candidate.'),
});

const Project = z.object({
  title: z.string().min(1),
  description: z.string().min(1).describe('Specific scenario, users and problem — not a generic app. Tie it to the candidate\'s background or interests.'),
  keyFeatures: z.array(z.string()).describe('3-5 concrete features to implement.'),
  appliesResources: z.array(z.string()).describe('Names of the learning resources whose material this project puts into practice.'),
  technologies: z.array(z.string()),
  skillsDemonstrated: z.array(z.string()),
  learningOutcomes: z.array(z.string()),
});

const Task = z.object({
  title: z.string().min(1).describe('Actionable step; reference the material or project part, e.g. "Read Pro Git ch. 3" or "Build the upload endpoint".'),
  description: z.string(),
  estimatedHours: z.number(),
  completed: z.boolean(),
});

const WeekProject = z.object({
  title: z.string().min(1),
  description: z.string().min(1).describe('What to build this week and how it applies this week\'s study materials. Builds on the previous week\'s project.'),
  appliesMaterials: z.array(z.string()).min(1).describe('Names of this week\'s study materials that the project applies.'),
  deliverables: z.array(z.string()).min(1).describe('Concrete, checkable outputs (endpoints, features, tests, a deployed URL, a README section).'),
  stretchGoal: z.string(),
});

const RoadmapWeek = z.object({
  week: z.number(),
  title: z.string().min(1),
  objective: z.string().min(1),
  studyMaterials: z.array(Resource).min(2).describe('2-4 items. Include at least one free video course and one book (with chapters) across the week where relevant.'),
  tasks: z.array(Task).min(1),
  project: WeekProject,
  expectedOutcome: z.string().min(1),
});

const AnalysisSchema = z.object({
  profileSummary: z.object({
    headline: z.string().min(1).describe('One-line professional headline based on the evidence.'),
    overview: z.string().min(1).describe('3-5 sentence overview of the candidate relative to their target roles.'),
    targetRoles: z.array(z.string()),
  }),
  skills: z.object({
    strong: z.array(PresentSkill),
    developing: z.array(PresentSkill),
    missing: z.array(MissingSkill),
  }),
  roleAnalysis: z
    .array(
      z.object({
        role: z.string().min(1),
        strengths: z.array(z.string()),
        gaps: z.array(z.string()),
        summary: z.string().min(1),
      }),
    )
    .min(1),
  recommendations: z
    .array(
      z.object({
        skill: z.string().min(1),
        priority: Level,
        reason: z.string().min(1),
        estimatedLearningHours: z.number(),
        learningResources: z.array(Resource),
        project: Project,
      }),
    )
    .min(1),
  roadmap: z.array(RoadmapWeek).length(4),
  dataLimitations: z.array(z.string()).describe('Caveats about missing or limited input data.'),
});

function toGeminiJsonSchema(schema) {
  const json = z.toJSONSchema(schema, { target: 'draft-2020-12' });
  delete json.$schema;
  return json;
}

const RESPONSE_JSON_SCHEMA = toGeminiJsonSchema(AnalysisSchema);

// ---------------------------------------------------------------------------

let client;
function getClient() {
  if (!process.env.GEMINI_API_KEY) {
    throw new AppError(
      'The AI service is not configured. Set GEMINI_API_KEY in the server .env file.',
      503,
      'AI_NOT_CONFIGURED',
    );
  }
  client ??= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  return client;
}

const getModel = () => process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;

function mapGeminiError(err, model) {
  if (err instanceof AppError) return err;
  if (err?.name === 'AbortError' || err?.name === 'TimeoutError') {
    return new AppError('The AI analysis took too long. Please try again.', 504, 'AI_TIMEOUT');
  }
  const status = err instanceof ApiError ? err.status : err?.status;
  console.error(`Gemini error (${status ?? 'no status'}): ${String(err?.message).slice(0, 300)}`);
  if (status === 400 && /api key/i.test(err.message)) {
    return new AppError('The AI service rejected the configured API key.', 502, 'AI_AUTH_FAILED');
  }
  if (status === 401 || status === 403) {
    return new AppError('The AI service rejected the configured API key.', 502, 'AI_AUTH_FAILED');
  }
  if (status === 404) {
    return new AppError(
      `The configured Gemini model "${model}" is not available for this API key. Set GEMINI_MODEL to an available model.`,
      502,
      'AI_MODEL_UNAVAILABLE',
    );
  }
  if (status === 429) {
    return new AppError('The AI service is receiving too many requests right now. Please wait a minute and try again.', 429, 'AI_RATE_LIMITED');
  }
  if (status >= 500) {
    return new AppError('The AI service is temporarily unavailable. Please try again shortly.', 502, 'AI_UNAVAILABLE');
  }
  return new AppError('The AI analysis failed. Please try again.', 502, 'AI_ERROR');
}

async function callGemini(contents, model) {
  const response = await getClient().models.generateContent({
    model,
    contents,
    config: {
      systemInstruction: SYSTEM_INSTRUCTION,
      responseMimeType: 'application/json',
      responseJsonSchema: RESPONSE_JSON_SCHEMA,
      temperature: 0.4,
      maxOutputTokens: 32768,
      abortSignal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    },
  });

  const blockReason = response.promptFeedback?.blockReason;
  if (blockReason) {
    throw new AppError('The AI service declined to analyze this content.', 422, 'AI_BLOCKED');
  }
  return { text: response.text || '', finishReason: response.candidates?.[0]?.finishReason };
}

/** Parses and validates model output. Returns { data } or { issues }. */
function parseAnalysis(text, finishReason) {
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    const truncated = finishReason === 'MAX_TOKENS' ? ' The output was cut off; be more concise.' : '';
    return { issues: [`Response was not valid JSON.${truncated}`] };
  }
  const result = AnalysisSchema.safeParse(json);
  if (!result.success) {
    return { issues: result.error.issues.slice(0, 15).map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`) };
  }
  return { data: result.data };
}

/**
 * Gives every resource a safe link. YouTube videos and books get search links
 * (models often invent video IDs / book URLs); other types keep their URL only if
 * it is a valid http(s) URL.
 */
function resolveLinks(analysis) {
  const resolve = (r) => Object.assign(r, resolveResourceLink(r));
  for (const rec of analysis.recommendations) rec.learningResources.forEach(resolve);
  for (const week of analysis.roadmap) week.studyMaterials.forEach(resolve);
  return analysis;
}

/**
 * Sends a normalized candidate profile to Gemini and returns a validated analysis.
 * Makes at most one repair attempt if the output fails validation.
 */
async function analyzeCandidate(profile) {
  const model = getModel();
  const prompt = buildAnalysisPrompt(profile);
  const contents = [{ role: 'user', parts: [{ text: prompt }] }];

  try {
    const first = await callGemini(contents, model);
    let parsed = parseAnalysis(first.text, first.finishReason);

    if (parsed.issues) {
      console.warn(`Gemini output failed validation (${parsed.issues.length} issues); attempting one repair.`);
      const repairContents = [
        ...contents,
        { role: 'model', parts: [{ text: first.text.slice(0, 20000) || '(empty)' }] },
        { role: 'user', parts: [{ text: buildRepairPrompt(first.text, parsed.issues) }] },
      ];
      const second = await callGemini(repairContents, model);
      parsed = parseAnalysis(second.text, second.finishReason);
      if (parsed.issues) {
        throw new AppError(
          'The AI returned an incomplete analysis. Please try again.',
          502,
          'AI_INVALID_OUTPUT',
        );
      }
    }

    return { analysis: resolveLinks(parsed.data), model };
  } catch (err) {
    throw mapGeminiError(err, model);
  }
}

module.exports = { analyzeCandidate, AnalysisSchema, RESPONSE_JSON_SCHEMA, parseAnalysis, getModel };
