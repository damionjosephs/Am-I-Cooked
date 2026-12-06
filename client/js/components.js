// Am I Cooked? — safe DOM rendering helpers.
// Dynamic (user- or AI-supplied) strings are only ever set via textContent / attributes.

/**
 * Creates an element. `children` may be strings (rendered as text), nodes, or falsy (skipped).
 * @param {string} tag
 * @param {Record<string, any>} [props] className, text, attrs, dataset, on
 * @param {Array<Node|string|null|false|undefined>} [children]
 */
export function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  const { className, text, attrs, dataset, on } = props;
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  if (attrs) for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null && v !== false) node.setAttribute(k, v === true ? '' : String(v));
  if (dataset) Object.assign(node.dataset, dataset);
  if (on) for (const [evt, fn] of Object.entries(on)) node.addEventListener(evt, fn);
  for (const child of [].concat(children)) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

/** Static, developer-authored SVG icon markup (never user content). */
const ICONS = {
  check: '<path d="M20 6L9 17l-5-5"/>',
  arrow: '<path d="M7 17L17 7M8 7h9v9"/>',
  play: '<circle cx="12" cy="12" r="10"/><path d="M10 8l6 4-6 4z"/>',
  hammer: '<path d="M15 12l-8.5 8.5a2.1 2.1 0 01-3-3L12 9M17.6 15L22 10.6M20 8.5L15.5 4a4 4 0 00-5.6 0L9 5l6 6 1-1 3 3 1-1"/>',
  x: '<path d="M18 6L6 18M6 6l12 12"/>',
  alert: '<path d="M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0zM12 9v4M12 17h.01"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
  external: '<path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6M15 3h6v6M10 14L21 3"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 016.5 17H20V2H6.5A2.5 2.5 0 004 4.5v15zM20 17v5H6.5A2.5 2.5 0 014 19.5"/>',
  code: '<path d="M16 18l6-6-6-6M8 6l-6 6 6 6"/>',
  target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
  sparkle: '<path d="M12 3l1.9 5.8L20 10l-5 3.6L16.5 20 12 16.5 7.5 20 9 13.6 4 10l6.1-1.2z"/>',
  flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1zM4 22v-7"/>',
  trophy: '<path d="M6 9H4.5a2.5 2.5 0 010-5H6M18 9h1.5a2.5 2.5 0 000-5H18M4 22h16M10 14.7V17c0 .6-.5 1-1 1.2C7.9 18.8 7 20.2 7 22M14 14.7V17c0 .6.5 1 1 1.2 1.1.6 2 2 2 3.8M18 2H6v7a6 6 0 0012 0V2z"/>',
  layers: '<path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/>',
  github: '<path d="M9 19c-5 1.5-5-2.5-7-3m14 6v-3.9a3.4 3.4 0 00-.9-2.6c3.1-.4 6.4-1.5 6.4-7A5.4 5.4 0 0020 4.8 5 5 0 0019.9 1S18.7.6 16 2.5a13.4 13.4 0 00-7 0C6.3.6 5.1 1 5.1 1A5 5 0 005 4.8a5.4 5.4 0 00-1.5 3.7c0 5.4 3.3 6.6 6.4 7a3.4 3.4 0 00-.9 2.6V22"/>',
  file: '<path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/>',
  user: '<path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  folder: '<path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z"/>',
};

export function icon(name, className = '') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  if (className) svg.setAttribute('class', className);
  svg.innerHTML = ICONS[name] || ''; // static markup from the ICONS table only
  return svg;
}

/** Returns the URL string if it's a valid http(s) URL, otherwise null. */
export function safeUrl(value) {
  try {
    const url = new URL(String(value));
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

/** External link that opens in a new tab, or plain text if the URL is unsafe. */
export function externalLink(href, text, className = '') {
  const url = safeUrl(href);
  if (!url) return el('span', { className, text });
  return el('a', { className, attrs: { href: url, target: '_blank', rel: 'noopener noreferrer' } }, [text, icon('arrow', 'icon-inline')]);
}

export function badge(text, variant = '') {
  return el('span', { className: `badge ${variant}`.trim(), text });
}

const LEVEL_LABEL = { high: 'High', medium: 'Medium', low: 'Low' };

const CONFIDENCE_TONE = { high: 'tone-strong', medium: 'tone-dev', low: 'tone-gap' };
const PRIORITY_TONE = { high: 'tone-high', medium: 'tone-gap', low: 'tone-muted' };

export function confidenceBadge(level) {
  return badge(`${LEVEL_LABEL[level] || level} confidence`, `has-dot ${CONFIDENCE_TONE[level] || 'tone-muted'}`);
}

export function priorityBadge(level) {
  return badge(`${LEVEL_LABEL[level] || level} priority`, `has-dot ${PRIORITY_TONE[level] || 'tone-muted'}`);
}

/** Bento panel header: label on the left, muted meta on the right. */
export function panelHead(label, meta) {
  return el('div', { className: 'panel-head' }, [
    label instanceof Node ? label : el('span', { text: label }),
    meta !== undefined && meta !== null && meta !== false
      ? meta instanceof Node && meta.classList?.contains('panel-meta')
        ? meta
        : el('span', { className: 'panel-meta' }, [meta])
      : null,
  ]);
}

/** Timeline-style row: muted key on the left, title + optional sub on the right. */
export function row(key, title, sub) {
  return el('li', { className: 'row' }, [
    el('span', { className: 'row-key', text: key }),
    el('div', {}, [el('div', { className: 'row-title' }, [title]), sub ? el('div', { className: 'row-sub' }, [sub]) : null]),
  ]);
}

const RESOURCE_TYPE = {
  video: ['Video', 'play'],
  course: ['Course', 'layers'],
  book: ['Book', 'book'],
  documentation: ['Docs', 'file'],
  tutorial: ['Tutorial', 'code'],
  article: ['Article', 'file'],
  interactive: ['Interactive', 'code'],
  other: ['Resource', 'file'],
};
const LINK_HINT = { 'youtube-search': 'Find on YouTube', 'book-search': 'Find on Open Library' };

/** One learning resource: type icon, linked title, provider/coverage, free/paid, hours, description. */
export function resourceItem(r) {
  const [typeLabel, typeIcon] = RESOURCE_TYPE[r.type] || RESOURCE_TYPE.other;
  const subParts = [r.provider, r.coverage].filter(Boolean).join(' · ');
  return el('li', { className: 'resource' }, [
    el('span', { className: 'resource-icon', attrs: { title: typeLabel } }, [icon(typeIcon)]),
    el('div', { className: 'resource-body' }, [
      el('div', { className: 'resource-title' }, [externalLink(r.url, r.name)]),
      subParts && el('div', { className: 'resource-sub', text: subParts }),
      r.description && el('p', { className: 'resource-desc', text: r.description }),
      LINK_HINT[r.linkKind] && safeUrl(r.url) && el('span', { className: 'resource-hint', text: LINK_HINT[r.linkKind] }),
    ]),
    el('div', { className: 'resource-meta' }, [
      badge(typeLabel),
      typeof r.isFree === 'boolean' && badge(r.isFree ? 'Free' : 'Paid', `has-dot ${r.isFree ? 'tone-strong' : 'tone-muted'}`),
      Number(r.estimatedHours) > 0 && el('span', { className: 'resource-hours', text: `~${formatHours(r.estimatedHours)}` }),
    ]),
  ]);
}

export function tagList(items, label) {
  const list = el('ul', { className: 'tag-list', attrs: label ? { 'aria-label': label } : {} });
  for (const item of items || []) list.append(el('li', { className: 'tag', text: item }));
  return list;
}

export function bulletList(items, className = 'bullet-list', emptyText = 'None identified.') {
  if (!items || !items.length) return el('p', { className: 'empty-inline', text: emptyText });
  return el('ul', { className }, items.map((t) => el('li', { text: t })));
}

export function progressBar(percent, label) {
  const p = Math.max(0, Math.min(100, Math.round(percent)));
  const bar = el('div', { className: 'progress-bar' });
  bar.style.width = `${p}%`;
  return el(
    'div',
    {
      className: `progress${p === 100 ? ' is-complete' : ''}`,
      attrs: { role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': p, 'aria-label': label },
    },
    [bar],
  );
}

export function alertBox(variant, title, items) {
  const body = el('div', {}, [title && el('div', { className: 'alert-title', text: title }), items?.length ? bulletList(items, '') : null]);
  return el('div', { className: `alert alert-${variant}`, attrs: { role: variant === 'error' ? 'alert' : 'status' } }, [
    icon(variant === 'error' || variant === 'warning' ? 'alert' : 'info'),
    body,
  ]);
}

export function formatHours(h) {
  const n = Number(h) || 0;
  return `${Number.isInteger(n) ? n : n.toFixed(1)} hr${n === 1 ? '' : 's'}`;
}

export function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
