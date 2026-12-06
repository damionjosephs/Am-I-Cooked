const { AppError } = require('../middleware/error.middleware');

const WEEKS = 4;
const MAX_TASKS_PER_WEEK = 6;
const MAX_MATERIALS_PER_WEEK = 4;

const str = (v) => String(v ?? '').trim();
const strList = (v) => (Array.isArray(v) ? v.map(str).filter(Boolean) : []);

/** Cleans a study resource; links were already resolved by the AI service. */
function normalizeMaterial(m) {
  return {
    name: str(m.name),
    type: m.type,
    provider: str(m.provider),
    url: m.url || '',
    linkKind: m.linkKind || 'none',
    coverage: str(m.coverage),
    isFree: Boolean(m.isFree),
    estimatedHours: normalizeHours(m.estimatedHours),
    description: str(m.description),
  };
}

function normalizeProject(p, weekNumber) {
  const title = str(p?.title);
  const deliverables = strList(p?.deliverables);
  if (!title || !deliverables.length) {
    throw new AppError(`The AI returned an incomplete project for week ${weekNumber}. Please try again.`, 502, 'ROADMAP_INVALID');
  }
  return {
    title,
    description: str(p.description),
    appliesMaterials: strList(p.appliesMaterials),
    deliverables,
    stretchGoal: str(p.stretchGoal),
  };
}

/** Rounds to the nearest half hour and clamps to a sensible range. */
const normalizeHours = (h) => {
  const n = Number(h);
  if (!Number.isFinite(n) || n <= 0) return 1;
  return Math.min(20, Math.max(0.5, Math.round(n * 2) / 2));
};

/**
 * Validates and normalizes the 4-week roadmap from the AI analysis:
 * ordered weeks 1-4, study materials, non-empty actionable tasks with hours,
 * stable task ids, a weekly build project, and every task starting incomplete.
 * No extra AI calls.
 */
function normalizeRoadmap(roadmap) {
  if (!Array.isArray(roadmap) || roadmap.length < WEEKS) {
    throw new AppError('The AI returned an incomplete roadmap. Please try again.', 502, 'ROADMAP_INVALID');
  }

  return [...roadmap]
    .sort((a, b) => Number(a.week) - Number(b.week))
    .slice(0, WEEKS)
    .map((week, i) => {
      const weekNumber = i + 1;
      const tasks = (week.tasks || [])
        .filter((t) => t && String(t.title || '').trim())
        .slice(0, MAX_TASKS_PER_WEEK)
        .map((t, j) => ({
          id: `w${weekNumber}-t${j + 1}`,
          title: String(t.title).trim(),
          description: String(t.description || '').trim(),
          estimatedHours: normalizeHours(t.estimatedHours),
          completed: false,
        }));

      if (!tasks.length || !String(week.title || '').trim() || !String(week.objective || '').trim()) {
        throw new AppError(`The AI returned an incomplete plan for week ${weekNumber}. Please try again.`, 502, 'ROADMAP_INVALID');
      }

      const studyMaterials = (week.studyMaterials || [])
        .filter((m) => m && str(m.name))
        .slice(0, MAX_MATERIALS_PER_WEEK)
        .map(normalizeMaterial);

      return {
        week: weekNumber,
        title: week.title.trim(),
        objective: week.objective.trim(),
        studyMaterials,
        tasks,
        project: normalizeProject(week.project, weekNumber),
        totalHours: tasks.reduce((sum, t) => sum + t.estimatedHours, 0),
        expectedOutcome: String(week.expectedOutcome || '').trim() || 'Complete the tasks above and add the results to your portfolio.',
      };
    });
}

module.exports = { normalizeRoadmap };
