// Am I Cooked? — dashboard rendering. All dynamic content uses safe DOM construction.
import { loadAnalysis } from './api.js';
import {
  el,
  icon,
  badge,
  confidenceBadge,
  priorityBadge,
  panelHead,
  row,
  tagList,
  bulletList,
  progressBar,
  alertBox,
  externalLink,
  resourceItem,
  formatHours,
} from './components.js';

const $ = (id) => document.getElementById(id);
const arr = (v) => (Array.isArray(v) ? v : []);
const pad = (n) => String(n).padStart(2, '0');
const PRIORITY_ORDER = { high: 0, medium: 1, low: 2 };
const TYPE_LABEL = {
  language: 'Language',
  framework: 'Framework',
  library: 'Library',
  tool: 'Tool',
  cloud: 'Cloud',
  database: 'Database',
  practice: 'Practice',
  'soft-skill': 'Soft skill',
  other: 'Other',
};

// --- Roadmap progress (sessionStorage) ---------------------------------------

const progressKey = (meta) => `careerai:progress:${meta.generatedAt}`;
function loadProgress(meta) {
  try {
    return new Set(JSON.parse(sessionStorage.getItem(progressKey(meta))) || []);
  } catch {
    return new Set();
  }
}
function saveProgress(meta, done) {
  sessionStorage.setItem(progressKey(meta), JSON.stringify([...done]));
}

const sortByPriority = (items) => [...arr(items)].sort((a, b) => (PRIORITY_ORDER[a.priority] ?? 3) - (PRIORITY_ORDER[b.priority] ?? 3));

// --- Overview --------------------------------------------------------------------

function renderHeader(roles) {
  $('header-roles').replaceChildren(...roles.slice(0, 3).map((r) => badge(r)));
  if (roles.length > 3) $('header-roles').append(badge(`+${roles.length - 3}`));
}

function renderOverview(analysis, meta, roles) {
  const summary = analysis.profileSummary || {};
  $('headline').textContent = summary.headline || 'Your career snapshot';
  $('overview-text').textContent = summary.overview || '';
  $('overview-roles').replaceChildren(...roles.map((r) => badge(r, 'badge-light')));

  const generated = new Date(meta.generatedAt);
  $('overview-date').textContent = Number.isNaN(generated.getTime())
    ? ''
    : generated.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });

  const sources = meta.sources || {};
  const rows = [row('Resume', sources.resume ? 'Analyzed' : 'Not provided')];
  rows.push(
    row(
      'GitHub',
      sources.github ? externalLink(meta.githubUrl, `@${sources.github.username}`) : 'Not included',
      sources.github ? `${sources.github.repositoriesAnalyzed} recent public repositories` : null,
    ),
  );
  rows.push(row('LinkedIn', sources.linkedinText ? 'Pasted experience included' : 'Not provided'));
  if (meta.model) rows.push(row('Model', meta.model));
  $('sources').replaceChildren(...rows);

  const notices = [];
  if (arr(meta.warnings).length) notices.push(alertBox('warning', 'Some information couldn’t be included', meta.warnings));
  if (arr(analysis.dataLimitations).length) notices.push(alertBox('info', 'Notes about this analysis', analysis.dataLimitations));
  $('notices').replaceChildren(...notices);
}

function renderStats(analysis, doneCount, totalTasks) {
  const skills = analysis.skills || {};
  const strong = arr(skills.strong).length;
  const developing = arr(skills.developing).length;
  const missing = arr(skills.missing);
  const highGaps = missing.filter((s) => s.priority === 'high').length;
  const recs = arr(analysis.recommendations);
  const hours = recs.reduce((s, r) => s + (Number(r.estimatedLearningHours) || 0), 0);

  const stat = (label, meta, value, sub, extra) =>
    el('article', { className: 'panel stat' }, [
      panelHead(label, meta),
      el('div', {}, [el('div', { className: 'stat-value', text: value, attrs: extra?.id ? { id: extra.id } : {} }), el('div', { className: 'stat-sub', text: sub })]),
      extra?.node || null,
    ]);

  const progressWrap = el('div', { attrs: { id: 'stat-progress-bar' } }, [progressBar(totalTasks ? (doneCount / totalTasks) * 100 : 0, 'Roadmap progress')]);
  $('stats').replaceChildren(
    stat('Skills identified', null, strong + developing, `${strong} strong · ${developing} developing`),
    stat('Skill gaps', null, missing.length, highGaps ? `${highGaps} high priority` : 'None high priority'),
    stat('Recommendations', null, recs.length, hours ? `~${formatHours(hours)} of learning` : 'Prioritized by impact'),
    stat('Roadmap', null, `${doneCount}/${totalTasks}`, 'Tasks completed', { id: 'stat-progress', node: progressWrap }),
  );
}

// --- Skills -------------------------------------------------------------------------

function skillItem(skill, kind) {
  const isMissing = kind === 'gap';
  const inferred = skill.evidenceType === 'inferred';
  const badges = isMissing
    ? [skill.priority && priorityBadge(skill.priority)]
    : [skill.confidence && confidenceBadge(skill.confidence), badge(inferred ? 'AI inference' : 'Direct evidence')];

  const body = isMissing
    ? [
        skill.reason && el('p', { className: 'skill-text' }, [el('b', { text: 'Why · ' }), skill.reason]),
        skill.roleRelevance && el('p', { className: 'skill-text' }, [el('b', { text: 'Relevance · ' }), skill.roleRelevance]),
      ]
    : [skill.evidence && el('p', { className: 'skill-text' }, [el('b', { text: 'Evidence · ' }), skill.evidence])];

  return el('li', { className: `skill-item${inferred ? ' is-inferred' : ''}` }, [
    el('div', { className: 'skill-item-head' }, [
      el('span', { className: 'skill-name', text: skill.name }),
      skill.type && el('span', { className: 'skill-type', text: TYPE_LABEL[skill.type] || skill.type }),
    ]),
    el('div', { className: 'skill-badges' }, badges),
    ...body,
  ]);
}

function renderSkills(skills = {}) {
  const columns = [
    { kind: 'strong', key: 'strong', title: 'Strong', empty: 'None identified from the supplied profile.' },
    { kind: 'dev', key: 'developing', title: 'Developing', empty: 'None identified from the supplied profile.' },
    { kind: 'gap', key: 'missing', title: 'Missing', empty: 'No gaps identified.' },
  ];
  $('skills-grid').replaceChildren(
    ...columns.map(({ kind, key, title, empty }) => {
      const items = kind === 'gap' ? sortByPriority(skills[key]) : arr(skills[key]);
      return el('article', { className: `panel skill-col is-${kind}` }, [
        panelHead(title, `${items.length} ${items.length === 1 ? 'skill' : 'skills'}`),
        items.length
          ? el('ul', { className: 'skill-list' }, items.map((s) => skillItem(s, kind)))
          : el('p', { className: 'empty-inline', text: empty }),
      ]);
    }),
  );
}

// --- Roles ----------------------------------------------------------------------------

function renderRoles(roleAnalysis) {
  const roles = arr(roleAnalysis);
  if (!roles.length) {
    $('roles-grid').replaceChildren(el('p', { className: 'empty-inline', text: 'No role analysis was returned.' }));
    return;
  }
  $('roles-grid').replaceChildren(
    ...roles.map((r) => {
      const list = (items, emptyText) =>
        arr(items).length ? el('ul', { className: 'dot-list' }, items.map((t) => el('li', { text: t }))) : el('p', { className: 'empty-inline', text: emptyText });
      return el('article', { className: 'panel panel-hover role-card' }, [
        panelHead(r.role, `${arr(r.strengths).length} strengths · ${arr(r.gaps).length} gaps`),
        el('p', { className: 'role-summary', text: r.summary }),
        el('div', { className: 'role-cols' }, [
          el('div', { attrs: { style: '--tone: var(--green)' } }, [el('div', { className: 'mini-head', text: 'Current strengths' }), list(r.strengths, 'None identified yet.')]),
          el('div', { attrs: { style: '--tone: var(--amber)' } }, [el('div', { className: 'mini-head', text: 'Missing competencies' }), list(r.gaps, 'No major gaps identified.')]),
        ]),
      ]);
    }),
  );
}

// --- Recommendations + projects -----------------------------------------------------------

function renderRecommendations(recs) {
  const list = sortByPriority(recs);
  if (!list.length) {
    $('recs-list').replaceChildren(el('p', { className: 'empty-inline', text: 'No recommendations were returned.' }));
    return;
  }
  $('recs-list').replaceChildren(
    ...list.map((rec, i) => {
      const resources = arr(rec.learningResources);
      return el('article', { className: 'panel panel-hover rec-card', attrs: { id: `rec-${i + 1}` } }, [
        panelHead(`Skill ${pad(i + 1)}`, Number(rec.estimatedLearningHours) > 0 ? `~${formatHours(rec.estimatedLearningHours)}` : null),
        el('h3', { className: 'rec-title', text: rec.skill }),
        el('div', { className: 'rec-meta' }, [priorityBadge(rec.priority)]),
        el('p', { className: 'rec-reason', text: rec.reason }),
        el('div', { className: 'sub-label', text: 'Learning resources' }),
        resources.length
          ? el('ul', { className: 'resource-list' }, resources.map(resourceItem))
          : el('p', { className: 'empty-inline', text: 'No verified links — search the official documentation for this skill.' }),
        rec.project?.title &&
          el('div', { className: 'panel-foot' }, [
            el('a', { className: 'rec-project-link', attrs: { href: `#project-${i + 1}` } }, [
              el('span', {}, [el('small', { text: 'Suggested project' }), rec.project.title]),
              icon('arrow', 'icon-inline'),
            ]),
          ]),
      ]);
    }),
  );
}

function renderProjects(recs) {
  const projects = sortByPriority(recs)
    .map((r, i) => ({ ...r, index: i + 1 }))
    .filter((r) => r.project && r.project.title);
  if (!projects.length) {
    $('projects-grid').replaceChildren(el('p', { className: 'empty-inline', text: 'No project ideas were returned.' }));
    return;
  }
  $('projects-grid').replaceChildren(
    ...projects.map(({ project: p, skill, priority, index }) => {
      const rows = [];
      if (arr(p.keyFeatures).length) rows.push(row('Features', bulletList(p.keyFeatures, 'outcomes')));
      if (arr(p.appliesResources).length) rows.push(row('Applies', tagList(p.appliesResources, 'Resources applied')));
      if (arr(p.technologies).length) rows.push(row('Stack', tagList(p.technologies, 'Technologies')));
      if (arr(p.skillsDemonstrated).length) rows.push(row('Proves', tagList(p.skillsDemonstrated, 'Skills demonstrated')));
      if (arr(p.learningOutcomes).length) rows.push(row('Outcomes', bulletList(p.learningOutcomes, 'outcomes')));
      return el('article', { className: 'panel panel-hover project-card', attrs: { id: `project-${index}` } }, [
        panelHead(`Project ${pad(index)}`, priorityBadge(priority)),
        el('div', { className: 'project-top' }, [el('div', { className: 'project-thumb', attrs: { 'aria-hidden': 'true' } }, [icon('code')]), el('h3', { text: p.title })]),
        el('div', { className: 'gap-line' }, [badge(`Closes gap: ${skill}`, 'has-dot tone-gap badge-wrap')]),
        el('p', { className: 'project-desc', text: p.description }),
        el('ul', { className: 'rows' }, rows),
      ]);
    }),
  );
}

// --- Roadmap --------------------------------------------------------------------------------

function renderRoadmap(roadmap, meta, done) {
  const weeks = arr(roadmap);
  const allTasks = weeks.flatMap((w) => arr(w.tasks));
  const sumHours = (tasks) => tasks.reduce((s, t) => s + (Number(t.estimatedHours) || 0), 0);

  const updateIndicators = () => {
    for (const w of weeks) {
      const tasks = arr(w.tasks);
      const count = tasks.filter((t) => done.has(t.id)).length;
      const complete = tasks.length > 0 && count === tasks.length;
      const pct = tasks.length ? (count / tasks.length) * 100 : 0;
      const weekEl = $(`week-${w.week}`);
      weekEl.classList.toggle('is-complete', complete);
      weekEl.querySelector('.week-marker').replaceChildren(complete ? icon('check') : String(w.week));
      weekEl.querySelector('.week-progress-label').textContent = `${count} of ${tasks.length} tasks · ${Math.round(pct)}%`;
      weekEl.querySelector('.week-progress-slot').replaceChildren(progressBar(pct, `Week ${w.week} progress`));
    }
    const count = allTasks.filter((t) => done.has(t.id)).length;
    const total = allTasks.length;
    const pct = total ? (count / total) * 100 : 0;
    $('roadmap-overall').replaceChildren(
      el('div', { className: 'roadmap-overall-top' }, [
        el('span', { text: `Overall · ${count}/${total} tasks` }),
        el('span', { text: `${formatHours(sumHours(allTasks.filter((t) => done.has(t.id))))} of ${formatHours(sumHours(allTasks))}` }),
      ]),
      progressBar(pct, 'Overall roadmap progress'),
    );
    const stat = $('stat-progress');
    if (stat) stat.textContent = `${count}/${total}`;
    $('stat-progress-bar')?.replaceChildren(progressBar(pct, 'Roadmap progress'));
  };

  $('timeline').replaceChildren(
    ...weeks.map((w) => {
      const tasks = arr(w.tasks);
      return el('li', { className: 'week', attrs: { id: `week-${w.week}` } }, [
        el('article', { className: 'panel week-card' }, [
          panelHead(el('span', {}, [el('span', { className: 'week-marker', attrs: { 'aria-hidden': 'true' } }), `Week ${w.week}`]), formatHours(sumHours(tasks))),
          el('div', { className: 'week-grid' }, [
            el('div', { className: 'week-main' }, [
              el('h3', { text: w.title }),
              el('p', { className: 'week-objective', text: w.objective }),
              el('div', { className: 'week-progress' }, [el('span', { className: 'week-progress-label' }), el('div', { className: 'week-progress-slot' })]),
              arr(w.studyMaterials).length &&
                el('div', { className: 'week-block' }, [
                  el('div', { className: 'sub-label', text: 'Study materials' }),
                  el('ul', { className: 'resource-list' }, w.studyMaterials.map(resourceItem)),
                ]),
              el('div', { className: 'week-block' }, [
                el('div', { className: 'sub-label', text: 'Tasks' }),
                el(
                  'ul',
                  { className: 'task-list' },
                  tasks.map((t) => {
                    const inputId = `task-${t.id}`;
                    const checkbox = el('input', { attrs: { type: 'checkbox', id: inputId, checked: done.has(t.id) } });
                    const label = el('label', { className: `task${done.has(t.id) ? ' is-done' : ''}`, attrs: { for: inputId } }, [
                      checkbox,
                      el('div', { className: 'task-body' }, [
                        el('div', { className: 'task-title-row' }, [el('span', { className: 'task-title', text: t.title }), el('span', { className: 'task-hours', text: formatHours(t.estimatedHours) })]),
                        t.description && el('p', { className: 'task-desc', text: t.description }),
                      ]),
                    ]);
                    checkbox.addEventListener('change', () => {
                      if (checkbox.checked) done.add(t.id);
                      else done.delete(t.id);
                      label.classList.toggle('is-done', checkbox.checked);
                      saveProgress(meta, done);
                      updateIndicators();
                    });
                    return el('li', {}, [label]);
                  }),
                ),
              ]),
            ]),
            el('aside', { className: 'week-side' }, [
              w.project && weekProject(w.project, w.week),
              w.expectedOutcome && el('div', { className: 'week-outcome' }, [el('b', { text: 'Expected outcome' }), w.expectedOutcome]),
            ]),
          ]),
        ]),
      ]);
    }),
  );
  updateIndicators();
}

/** The week's build project: applies that week's study materials. */
function weekProject(p, week) {
  return el('div', { className: 'week-project', attrs: { 'aria-label': `Week ${week} build project` } }, [
    el('div', { className: 'week-project-head' }, [
      el('span', { className: 'project-thumb small', attrs: { 'aria-hidden': 'true' } }, [icon('hammer')]),
      el('div', {}, [el('div', { className: 'sub-label', text: week === 4 ? 'Capstone build' : 'Build project' }), el('h4', { text: p.title })]),
    ]),
    p.description && el('p', { className: 'week-project-desc', text: p.description }),
    arr(p.appliesMaterials).length && el('div', { className: 'week-project-row' }, [el('div', { className: 'sub-label', text: 'Applies' }), tagList(p.appliesMaterials, 'Materials applied')]),
    arr(p.deliverables).length &&
      el('div', { className: 'week-project-row' }, [el('div', { className: 'sub-label', text: 'Deliverables' }), el('ul', { className: 'deliverables' }, p.deliverables.map((d) => el('li', { text: d })))]),
    p.stretchGoal && el('p', { className: 'stretch' }, [el('b', { text: 'Stretch goal · ' }), p.stretchGoal]),
  ]);
}

/** Highlights the nav link for the section currently in view. */
function setupNavHighlight() {
  const links = [...document.querySelectorAll('.dash-nav a')];
  const byId = new Map(links.map((a) => [a.getAttribute('href').slice(1), a]));
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        links.forEach((a) => a.classList.remove('is-active'));
        byId.get(entry.target.id)?.classList.add('is-active');
      }
    },
    { rootMargin: '-80px 0px -60% 0px' },
  );
  byId.forEach((_, id) => $(id) && observer.observe($(id)));
}

// --- Boot ----------------------------------------------------------------------------------

function showEmpty() {
  $('empty-state').hidden = false;
  $('dashboard').hidden = true;
  $('dash-nav').hidden = true;
}

function init() {
  const data = loadAnalysis();
  if (!data) return showEmpty();

  const { analysis, meta } = data;
  try {
    const roles = arr(meta.desiredRoles).length ? meta.desiredRoles : arr(analysis.profileSummary?.targetRoles);
    const done = loadProgress(meta);
    const allTasks = arr(analysis.roadmap).flatMap((w) => arr(w.tasks));
    const doneCount = allTasks.filter((t) => done.has(t.id)).length;

    renderHeader(roles);
    renderOverview(analysis, meta, roles);
    renderStats(analysis, doneCount, allTasks.length);
    renderSkills(analysis.skills);
    renderRoles(analysis.roleAnalysis);
    renderRecommendations(analysis.recommendations);
    renderProjects(analysis.recommendations);
    renderRoadmap(analysis.roadmap, meta, done);

    $('dashboard').hidden = false;
    $('dash-nav').hidden = false;
    document.title = `${roles[0] || 'Career'} Dashboard — Am I Cooked?`;
    setupNavHighlight();
  } catch (err) {
    console.error('Failed to render analysis', err);
    showEmpty();
  }
}

init();
