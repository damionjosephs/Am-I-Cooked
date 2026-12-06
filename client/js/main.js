// Am I Cooked? — onboarding page: form, uploads, role tags, validation, submission.
import { submitAnalysis, checkHealth, saveAnalysis, ApiError } from './api.js';
import { el, icon, alertBox, formatBytes } from './components.js';

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_ROLES = 5;
const MAX_LINKEDIN = 15000;
const ROLE_SUGGESTIONS = ['Full Stack Developer', 'Backend Developer', 'Frontend Developer', 'Software Engineer', 'DevOps Engineer', 'Data Engineer'];
const LOADING_MESSAGES = [
  'Extracting your professional experience...',
  'Analyzing your GitHub projects...',
  'Identifying your technical skills...',
  'Comparing your profile with your target roles...',
  'Building your personalized roadmap...',
];
const LOADING_STEPS = ['Reading resume', 'Reviewing GitHub projects', 'Mapping your skills', 'Comparing to target roles', 'Building your roadmap'];

const $ = (id) => document.getElementById(id);
const form = $('analysis-form');
const fileInput = $('resume');
const dropzone = $('dropzone');
const fileCard = $('file-card');
const roleInput = $('role-input');
const roleChips = $('role-chips');
const suggestionsBox = $('role-suggestions');
const submitBtn = $('submit-btn');

const state = { file: null, roles: [], submitting: false };

// --- Field errors -------------------------------------------------------------

function setFieldError(field, message) {
  const errorEl = $(`${field}-error`);
  if (errorEl) errorEl.textContent = message || '';
  const control = field === 'resume' ? dropzone : field === 'roles' ? roleInput : $(field);
  if (control) control.setAttribute('aria-invalid', message ? 'true' : 'false');
}

function showFormError(title, messages) {
  const box = $('form-error');
  $('form-error-title').textContent = title;
  const body = $('form-error-body');
  body.replaceChildren();
  if (messages.length === 1) body.append(el('p', { text: messages[0] }));
  else if (messages.length) body.append(el('ul', {}, messages.map((m) => el('li', { text: m }))));
  box.hidden = false;
  box.focus({ preventScroll: true });
  box.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function hideFormError() {
  $('form-error').hidden = true;
}

// --- Resume upload --------------------------------------------------------------

function validateFile(file) {
  if (!file) return 'Please upload your resume as a PDF.';
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  if (!isPdf) return 'Only PDF files are accepted.';
  if (file.size === 0) return 'This file is empty.';
  if (file.size > MAX_FILE_BYTES) return `This file is ${formatBytes(file.size)}. The maximum size is 5 MB.`;
  return '';
}

function setFile(file) {
  const error = validateFile(file);
  if (error) {
    setFieldError('resume', error);
    fileInput.value = '';
    return;
  }
  state.file = file;
  setFieldError('resume', '');
  $('file-name').textContent = file.name;
  $('file-meta').textContent = `${formatBytes(file.size)} · Ready to analyze`;
  dropzone.hidden = true;
  fileCard.hidden = false;
}

function clearFile() {
  state.file = null;
  fileInput.value = '';
  fileCard.hidden = true;
  dropzone.hidden = false;
  fileInput.focus();
}

fileInput.addEventListener('change', () => fileInput.files[0] && setFile(fileInput.files[0]));
$('remove-file').addEventListener('click', clearFile);
$('replace-file').addEventListener('click', () => fileInput.click());

['dragenter', 'dragover'].forEach((evt) =>
  dropzone.addEventListener(evt, (e) => {
    e.preventDefault();
    dropzone.classList.add('is-dragover');
  }),
);
['dragleave', 'dragend', 'drop'].forEach((evt) =>
  dropzone.addEventListener(evt, (e) => {
    e.preventDefault();
    if (evt === 'dragleave' && dropzone.contains(e.relatedTarget)) return;
    dropzone.classList.remove('is-dragover');
  }),
);
dropzone.addEventListener('drop', (e) => {
  const files = e.dataTransfer?.files;
  if (!files?.length) return;
  if (files.length > 1) return setFieldError('resume', 'Please drop a single PDF file.');
  setFile(files[0]);
});
// Dropping a file elsewhere on the page shouldn't navigate away from the form.
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => e.preventDefault());

// --- Role tags ------------------------------------------------------------------

function renderRoles() {
  roleChips.replaceChildren(
    ...state.roles.map((role, i) =>
      el('li', { className: 'chip' }, [
        el('span', { text: role }),
        el(
          'button',
          {
            className: 'chip-remove',
            attrs: { type: 'button', 'aria-label': `Remove ${role}` },
            on: { click: () => removeRole(i) },
          },
          [icon('x')],
        ),
      ]),
    ),
  );
  const chosen = new Set(state.roles.map((r) => r.toLowerCase()));
  suggestionsBox.querySelectorAll('.suggestion').forEach((btn) => {
    btn.hidden = chosen.has(btn.textContent.toLowerCase());
  });
  const full = state.roles.length >= MAX_ROLES;
  roleInput.disabled = full;
  $('add-role').disabled = full;
  roleInput.placeholder = full ? 'Maximum of 5 roles reached' : 'e.g. Backend Developer';
}

function addRole(raw) {
  const role = raw.replace(/\s+/g, ' ').trim();
  if (!role) return false;
  if (state.roles.length >= MAX_ROLES) {
    setFieldError('roles', `You can add up to ${MAX_ROLES} roles.`);
    return false;
  }
  if (state.roles.some((r) => r.toLowerCase() === role.toLowerCase())) {
    setFieldError('roles', `"${role}" is already added.`);
    return false;
  }
  state.roles.push(role.slice(0, 80));
  setFieldError('roles', '');
  renderRoles();
  return true;
}

function removeRole(index) {
  state.roles.splice(index, 1);
  renderRoles();
  roleInput.focus();
  setFieldError('roles', '');
}

function commitRoleInput() {
  // Allow pasting "Backend Developer, DevOps Engineer"
  const parts = roleInput.value.split(',');
  let added = false;
  for (const part of parts) added = addRole(part) || added;
  if (added || !roleInput.value.trim()) roleInput.value = '';
}

roleInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ',') {
    e.preventDefault();
    commitRoleInput();
  } else if (e.key === 'Backspace' && !roleInput.value && state.roles.length) {
    removeRole(state.roles.length - 1);
  }
});
$('add-role').addEventListener('click', () => {
  commitRoleInput();
  roleInput.focus();
});
for (const role of ROLE_SUGGESTIONS) {
  suggestionsBox.append(
    el('button', { className: 'suggestion', text: role, attrs: { type: 'button' }, on: { click: () => addRole(role) } }),
  );
}

// --- Text fields ------------------------------------------------------------------

const linkedinText = $('linkedinText');
linkedinText.addEventListener('input', () => {
  $('linkedinText-count').textContent = `${linkedinText.value.length.toLocaleString()} / ${MAX_LINKEDIN.toLocaleString()}`;
});

function hostMatches(value, domain) {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    return ['http:', 'https:'].includes(url.protocol) && (host === domain || host.endsWith(`.${domain}`));
  } catch {
    return false;
  }
}

/** Adds https:// when the user typed "github.com/name". */
function normalizeUrl(value) {
  const v = value.trim();
  if (!v) return '';
  return /^https?:\/\//i.test(v) ? v : `https://${v}`;
}

const URL_RULES = {
  githubUrl: {
    domain: 'github.com',
    message: 'Enter a github.com profile URL, e.g. https://github.com/username',
    test: (v) => hostMatches(v, 'github.com') && new URL(v).pathname.split('/').filter(Boolean).length >= 1,
  },
  linkedinUrl: {
    domain: 'linkedin.com',
    message: 'Enter a linkedin.com URL, e.g. https://www.linkedin.com/in/username',
    test: (v) => hostMatches(v, 'linkedin.com'),
  },
};

function validateUrlField(field) {
  const input = $(field);
  const value = normalizeUrl(input.value);
  if (value && value !== input.value.trim()) input.value = value;
  const error = value && !URL_RULES[field].test(value) ? URL_RULES[field].message : '';
  setFieldError(field, error);
  return error;
}

for (const field of Object.keys(URL_RULES)) {
  $(field).addEventListener('blur', () => validateUrlField(field));
  $(field).addEventListener('input', () => $(`${field}-error`).textContent && setFieldError(field, ''));
}

// --- Validation ---------------------------------------------------------------------

function validateForm() {
  if (roleInput.value.trim()) commitRoleInput(); // count a typed-but-not-added role

  const errors = [];
  const fileError = validateFile(state.file);
  setFieldError('resume', fileError);
  if (fileError) errors.push(fileError);

  for (const field of Object.keys(URL_RULES)) {
    const e = validateUrlField(field);
    if (e) errors.push(e);
  }

  const textError = linkedinText.value.length > MAX_LINKEDIN ? 'LinkedIn experience text is too long.' : '';
  setFieldError('linkedinText', textError);
  if (textError) errors.push(textError);

  const rolesError = state.roles.length ? '' : 'Add at least one desired job role.';
  setFieldError('roles', rolesError);
  if (rolesError) errors.push(rolesError);

  return errors;
}

// --- Loading overlay ------------------------------------------------------------------

const loading = {
  timers: [],
  start() {
    const overlay = $('loading-overlay');
    const msg = $('loading-message');
    const stepsEl = $('loading-steps');
    stepsEl.replaceChildren(...LOADING_STEPS.map((s) => el('li', {}, [el('span', { className: 'step-dot' }), s])));
    const items = [...stepsEl.children];
    let index = 0;
    const startedAt = Date.now();

    const setStep = (i) => {
      items.forEach((li, j) => {
        li.classList.toggle('is-done', j < i);
        li.classList.toggle('is-active', j === i);
      });
      msg.classList.add('is-fading');
      setTimeout(() => {
        msg.textContent = LOADING_MESSAGES[i];
        msg.classList.remove('is-fading');
      }, 250);
    };

    overlay.hidden = false;
    document.body.style.overflow = 'hidden';
    msg.textContent = LOADING_MESSAGES[0];
    setStep(0);
    // Steps are indicative; the final step stays active until the server responds.
    this.timers.push(
      setInterval(() => {
        if (index < LOADING_STEPS.length - 1) setStep(++index);
      }, 6000),
      setInterval(() => {
        $('loading-elapsed').textContent = `${Math.round((Date.now() - startedAt) / 1000)}s`;
      }, 1000),
    );
  },
  complete() {
    this.timers.forEach(clearInterval);
    this.timers = [];
    $('loading-steps').querySelectorAll('li').forEach((li) => {
      li.classList.remove('is-active');
      li.classList.add('is-done');
    });
    $('loading-message').textContent = 'Analysis complete! Opening your dashboard...';
  },
  stop() {
    this.timers.forEach(clearInterval);
    this.timers = [];
    $('loading-overlay').hidden = true;
    $('loading-elapsed').textContent = '0s';
    document.body.style.overflow = '';
  },
};

function setSubmitting(isSubmitting) {
  state.submitting = isSubmitting;
  submitBtn.disabled = isSubmitting;
  submitBtn.querySelector('span').textContent = isSubmitting ? 'Analyzing…' : 'Analyze My Profile';
  form.setAttribute('aria-busy', String(isSubmitting));
}

// --- Submit ------------------------------------------------------------------------------

const FIELD_FOR_SERVER = { githubUrl: 'githubUrl', linkedinUrl: 'linkedinUrl', linkedinText: 'linkedinText', desiredRoles: 'roles' };

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (state.submitting) return;
  hideFormError();

  const errors = validateForm();
  if (errors.length) {
    showFormError('Please fix the following', errors);
    return;
  }

  setSubmitting(true);
  loading.start();
  try {
    const result = await submitAnalysis({
      resume: state.file,
      githubUrl: $('githubUrl').value.trim(),
      linkedinUrl: $('linkedinUrl').value.trim(),
      linkedinText: linkedinText.value.trim(),
      desiredRoles: state.roles,
    });
    saveAnalysis(result);
    loading.complete();
    setTimeout(() => window.location.assign('dashboard.html'), 600);
  } catch (err) {
    loading.stop();
    setSubmitting(false);
    const message = err instanceof ApiError ? err.message : 'Something unexpected happened. Please try again.';
    for (const d of err.details || []) {
      if (FIELD_FOR_SERVER[d.field]) setFieldError(FIELD_FOR_SERVER[d.field], d.message);
    }
    if (['INVALID_PDF', 'PDF_UNREADABLE', 'PDF_EMPTY', 'PDF_TOO_LONG', 'PDF_ENCRYPTED', 'INVALID_FILE_TYPE', 'LIMIT_FILE_SIZE'].includes(err.code)) {
      setFieldError('resume', message);
    }
    showFormError('We couldn’t complete your analysis', [message]);
  }
});

// If the user navigates back from the dashboard, make sure the overlay isn't stuck.
window.addEventListener('pageshow', (e) => {
  if (e.persisted) {
    loading.stop();
    setSubmitting(false);
  }
});

// --- Server availability ----------------------------------------------------------

checkHealth()
  .then((health) => {
    if (!health.aiConfigured) {
      form.prepend(
        alertBox('warning', 'AI service not configured', [
          'The server is missing its Gemini API key, so analyses will fail until GEMINI_API_KEY is set in .env.',
        ]),
      );
    }
  })
  .catch(() => {
    form.prepend(alertBox('error', 'Server unreachable', ['Could not reach the server. Make sure it is running.']));
  });

renderRoles();
