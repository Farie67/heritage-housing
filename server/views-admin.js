'use strict';

/* ==========================================================================
   Admin views.

   Server-rendered for the same reasons as the client dashboard: the pages work
   with JavaScript disabled, and every value goes through esc() so no stored
   field can ever be interpreted as markup.

   Everything here reuses the esc/money/formatDate helpers from views.js so the
   admin and the client portal cannot drift apart in how they format data.
   ========================================================================== */

const { esc, money, moneyIn, formatDate, formatBytes } = require('./views');
const { passwordField, resetForm } = require('./views-parts');
const { todayIso } = require('./format');

const { logoAbsolute, faviconAbsolute, brandName } = require('./branding');
const { buildReference } = require('./references');
const { PAYMENT_METHODS, PROPERTY_TYPES, STAND_STATUSES, PROJECT_STATUSES } = require('./db');

const NAV = [
  ['/admin', 'Overview'],
  ['/admin/analytics', 'Sales'],
  /* Third element: the roles that see this link. Omitted means every role that
     can reach the page. */
  ['/admin/enquiries', 'Enquiries'],
  ['/admin/leads', 'Leads'],
  ['/admin/clients', 'Clients'],
  ['/admin/properties', 'Properties'],
  ['/admin/projects', 'Projects'],
  ['/admin/staff', 'Staff'],
  ['/admin/activity-logs', 'Activity Logs'],
  ['/admin/reminders', 'Reminders'],
  ['/admin/content', 'Content']
];

const { visiblePrefixes, getEffectiveRole } = require('./permissions');
const { maskEmail, maskPhone } = require('./format');
const { sanitizeRichText } = require('./sanitize');

/**
 * Unwraps HTML entities so already-escaped text can be read as markup.
 *
 * Some activity logs were stored with their markup already escaped
 * (`&lt;br&gt;`, `&amp;nbsp;`) rather than as tags. Handed straight to the
 * sanitiser that stays inert and the office reads the literal characters
 * "<br>". Unwrapping first lets the sanitiser see the real tag.
 *
 * This is safe only because sanitizeRichText is the gate immediately after:
 * every `<` this produces is escaped again and only bare allowlisted tags are
 * revived, so an unwrapped `<script>` is still removed. The loop is bounded so
 * a deliberately nested payload cannot be decoded into something new.
 */
const NAMED_ENTITIES = {
  nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'",
  '#39': "'", '#x27': "'", '#x27': "'"
};

function decodeEntities(html) {
  let out = String(html == null ? '' : html);

  for (let pass = 0; pass < 3; pass += 1) {
    const next = out.replace(/&(nbsp|amp|lt|gt|quot|apos|#39|#x27);/gi,
      (match, name) => {
        const key = name.toLowerCase();
        return Object.hasOwn(NAMED_ENTITIES, key) ? NAMED_ENTITIES[key] : match;
      });
    if (next === out) break;
    out = next;
  }

  return out;
}

/**
 * The body of an activity log entry, as markup.
 *
 * Unwrap the escaping, then let sanitizeRichText revive only bare allowlisted
 * tags (strong, em, p, br, ul/ol/li …). That renders the formatting the agent
 * wrote and cannot let markup through: anything not on the allowlist comes back
 * as visible text.
 */
function logBody(text) {
  return sanitizeRichText(decodeEntities(text));
}

/**
 * The nav links a given user may see.
 *
 * Driven by the same table the router enforces, so a link can never point at a
 * page that would refuse the user. The role is resolved the same way too, so an
 * email-mapped account sees exactly what the router will let it reach.
 * Hiding a link is presentation only — the router is what keeps them out.
 */
function navFor(user) {
  const role = getEffectiveRole(user);
  if (!role) return [];

  /* An entry may name the roles it belongs to. "Record Sale" is the CRM's
     purpose-built page; an administrator converts leads from the lead itself,
     so the link would only be a second way to do the same thing. */
  const allowed = (entry) => !entry[2] || entry[2].includes(role);

  const prefixes = visiblePrefixes(role);
  if (prefixes === null) return NAV.filter(allowed);          // admin: everything
  return NAV.filter((entry) => allowed(entry) && prefixes.includes(entry[0]));
}

async function adminLayout({ title, active = '', user, csrf, body }) {
  /* logoAbsolute/faviconAbsolute/brandName all read a site setting, so they are
     asynchronous. Without the awaits the template renders the string
     "[object Promise]" into src, href and alt. */
  const logo = await logoAbsolute();
  const favicon = await faviconAbsolute();
  const brand = esc(await brandName());
  const links = navFor(user).map(([href, label]) =>
    `      <a href="${href}"${href === active ? ' aria-current="page"' : ''}>${esc(label)}</a>`
  ).join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} — Heritage Admin</title>
<meta name="robots" content="noindex, nofollow">
<link rel="icon" href="${favicon}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Manrope:wght@600;700;800&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/css/styles.css">
</head>
<body>

<a class="skip-link" href="#main">Skip to content</a>

<header class="site-header admin-header">
  <a href="/admin" class="brand">
    <img class="brand-logo" src="${logo}" alt="${brand}">
    <span class="brand-tag">ADMIN</span>
  </a>
  <button class="menu-toggle" type="button" aria-expanded="false" aria-controls="adminNav" aria-label="Toggle navigation">&#9776;</button>
  <nav id="adminNav" aria-label="Admin">
${links}
    <form method="post" action="/admin/logout" class="inline-form">
      <input type="hidden" name="csrf" value="${esc(csrf)}">
      <button class="portal-btn" type="submit">Sign out</button>
    </form>
  </nav>
</header>

<main id="main">
${body}
</main>

<footer>
  <div class="container copyright">
    Signed in as ${esc(user ? user.fullName : '')} (${esc(user ? user.clientNumber : '')}) &middot;
    Heritage Housing Projects admin &middot;
    <a href="/index.html">View public site</a>
  </div>
</footer>

<script src="/assets/js/site.js" defer></script>
</body>
</html>
`;
}

/* ── Sign in ────────────────────────────────────────────────────────────── */

async function renderLogin({ error = '', csrf = '', notice = '' }) {
  const logo = await logoAbsolute();
  const favicon = await faviconAbsolute();
  const brand = esc(await brandName());
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Admin sign in — Heritage Housing Projects</title>
<meta name="robots" content="noindex, nofollow">
<link rel="icon" href="${favicon}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Manrope:wght@600;700;800&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/css/styles.css">
</head>
<body>

<a class="skip-link" href="#main">Skip to content</a>

<main id="main">
  <section class="portal-shell">
    <div class="portal-panel narrow">
      <div class="portal-brand">
        <img class="brand-logo" src="${logo}" alt="${brand}">
      </div>
      <p class="brand-tag">STAFF ADMINISTRATION</p>

      <div id="login-view">
        <h1 style="font-size:30px">Admin sign in</h1>
        <p class="muted">For Heritage staff. Client accounts sign in at the <a href="/portal.html">client portal</a>.</p>

        ${notice ? `<p class="notice info">${esc(notice)}</p>` : ''}
        ${error ? `<p class="notice error">${esc(error)}</p>` : ''}

        <form method="post" action="/admin/login" class="login-form">
          <input type="hidden" name="csrf" value="${esc(csrf)}">
          <label for="clientNumber">Staff ID</label>
          <input id="clientNumber" name="clientNumber" type="text" autocomplete="username" required autofocus>

          <label for="password">Password</label>
          ${passwordField(`<input id="password" name="password" type="password" autocomplete="current-password" required>`, 'password')}

          <button class="btn primary full" type="submit">Sign in</button>
        </form>

        <p class="muted" style="margin-top:14px;text-align:center">
          <a href="#" class="text-btn" data-password-reset="admin">Forgot password?</a>
        </p>
      </div>

${resetForm('admin')}
    </div>
  </section>
</main>
<script src="/assets/js/site.js" defer></script>
<script src="/assets/js/password-reset.js" defer></script>
</body>
</html>
`;
}

/* ── Overview ───────────────────────────────────────────────────────────── */

function renderDashboard({ counts, recent, clientsByDevelopment = [], notice = '',
  user, csrf, error = '' }) {
  const rows = recent.length
    ? recent.map((e) => `        <tr>
          <td>${esc(formatDate(e.created_at))}</td>
          <td>${esc(e.name)}</td>
          <td>${esc(e.interest)}</td>
          <td>${e.handled_at ? '<span class="status">Handled</span>' : '<span class="status open">Open</span>'}</td>
        </tr>`).join('\n')
    : '        <tr><td colspan="4">No enquiries yet.</td></tr>';

  /* Clients grouped by the development their stand belongs to. A client with
     no sale is listed last, under "Unassigned".

     The individual names are deliberately NOT listed here. With a few hundred
     clients the overview became unreadable, so each group is now a folder tile
     that links to the filtered client list — the same information, one click
     away, and the page stays a fixed size however many clients there are. */
  const folderTiles = clientsByDevelopment.length
    ? clientsByDevelopment.map((g) => `      <a class="folder-tile" href="/admin/clients?development=${encodeURIComponent(g.projectId)}">
        <span class="folder-name">${esc(g.development)}</span>
        <span class="folder-count">${esc(g.clients.length)} client${g.clients.length === 1 ? '' : 's'}</span>
      </a>`).join('\n')
    : '      <p class="muted">No clients yet.</p>';


  return `  <section class="container inner-page">
    <div class="dashboard-top">
      <div>
        <span class="eyebrow dark">OVERVIEW</span>
        <h1>Admin</h1>
        <p class="muted">Everything the office needs, in one place.</p>
      </div>
      <a class="btn outline" href="/admin/projects" style="margin-right:8px">Project Budgets</a>
      <a class="btn primary" href="/admin/enquiries">Open enquiries${counts.open_enquiries ? ` (${counts.open_enquiries})` : ''}</a>
    </div>

    ${notice ? `<p class="notice success">${esc(notice)}</p>` : ''}
    ${error ? `<p class="notice error">${esc(error)}</p>` : ''}

    <div class="portal-stat-grid">
      <div class="portal-stat"><small>Clients</small><strong>${esc(counts.clients)}</strong></div>
      <div class="portal-stat"><small>Open enquiries</small><strong>${esc(counts.open_enquiries)}</strong></div>
      <div class="portal-stat"><small>Stands listed</small><strong>${esc(counts.stands)}</strong></div>
    </div>

    <div class="portal-stat-grid">
      <div class="portal-stat"><small>Documents</small><strong>${esc(counts.documents)}</strong></div>
      <div class="portal-stat"><small>Payments recorded</small><strong>${esc(counts.payments)}</strong></div>
      <div class="portal-stat"><small>Total received</small><strong>${esc(money(counts.paid_cents))}</strong></div>
    </div>

    <div class="client-card" style="margin-top:20px">
      <h2>Latest enquiries</h2>
      <table class="portal-table">
        <caption>Most recent contact-form submissions</caption>
        <thead>
          <tr><th scope="col">Received</th><th scope="col">Name</th><th scope="col">Interest</th><th scope="col">Status</th></tr>
        </thead>
        <tbody>
${rows}
        </tbody>
      </table>
      <p style="margin-top:16px"><a class="text-btn" href="/admin/enquiries">View all enquiries &rarr;</a></p>
    </div>

    <div class="client-card" style="margin-top:20px">
      <h2>Clients by development</h2>
      <p class="field-hint" style="margin-bottom:14px">Each folder holds the clients who bought a
        stand in that development. A client with no stand yet is filed under Unassigned.</p>
      <div class="folder-grid">
${folderTiles}
      </div>
      <p style="margin-top:16px"><a class="text-btn" href="/admin/clients">View all clients &rarr;</a></p>
    </div>


  </section>`;
}

/* ── Enquiries ──────────────────────────────────────────────────────────── */

function renderEnquiries({ list, counts, user, csrf, flash, showArchived = false }) {
  const cards = list.length ? list.map((e) => `      <article class="client-card enquiry${e.handled_at ? ' handled' : ''}">
        <div class="enquiry-head">
          <div>
            <span class="status${e.handled_at ? '' : ' open'}">&#9679; ${e.handled_at ? 'HANDLED' : 'OPEN'}</span>
            <h3>${esc(e.name)}</h3>
          </div>
          <span class="muted">${esc(formatDate(e.created_at))}</span>
        </div>
        <div class="mini-grid">
          <div><small>Phone / WhatsApp</small><strong><a href="tel:${esc(e.phone)}">${esc(e.phone)}</a></strong></div>
          <div><small>Interested in</small><strong>${esc(e.interest)}</strong></div>
        </div>
        <p class="enquiry-message">${esc(e.message)}</p>
        <form method="post" action="/admin/enquiries/${esc(e.id)}/${e.handled_at ? 'reopen' : 'handle'}" class="inline-form">
          <input type="hidden" name="csrf" value="${esc(csrf)}">
          <button class="btn ${e.handled_at ? 'outline' : 'primary'}" type="submit">
            ${e.handled_at ? 'Reopen' : 'Archive'}
          </button>
        </form>
      </article>`).join('\n') : '      <p class="muted">No enquiries have been submitted yet.</p>';

  return `  <section class="container inner-page">
    <div class="dashboard-top">
      <div>
        <span class="eyebrow dark">ENQUIRIES</span>
        <h1>Enquiries</h1>
        <p class="muted">${esc(counts.open)} open of ${esc(counts.total)} total.</p>
        <p style="margin-top:10px">
          ${showArchived
    ? `<a class="btn outline" href="/admin/enquiries">Show open only</a>`
    : `<a class="btn outline" href="/admin/enquiries?archived=1">Show Archived${counts.total - counts.open > 0 ? ` (${esc(counts.total - counts.open)})` : ''}</a>`}
        </p>
      </div>
    </div>

    ${flash ? `<p class="notice success">${esc(flash)}</p>` : ''}

${cards}
  </section>`;
}

/* ── Clients ────────────────────────────────────────────────────────────── */

function renderClients({ clients, user, csrf, query = '', showArchived = false,
  developmentId = null, developmentName = null }) {
  /* One row per client — the cells are unchanged; only the table around them is
     now one table per development. */
  const clientRow = (c) => {
    const purchase = c.purchase_price_cents || 0;
    const balance = Math.max(purchase - c.paid_cents, 0);
    return `          <tr>
            <td><a href="/admin/clients/${esc(c.id)}"><strong>${esc(c.client_number)}</strong></a></td>
            <td>${esc(c.full_name)}${c.disabled ? ' <span class="status open">DISABLED</span>' : ''}${c.archived ? ' <span class="status open">ARCHIVED</span>' : ''}</td>
            <td>${c.stand_number ? esc(c.stand_number) + '<br><small class="muted">' + esc(c.project_name) + '</small>' : '<span class="muted">none</span>'}</td>
            <td>${purchase ? esc(money(purchase)) : '<span class="muted">&mdash;</span>'}</td>
            <td>${esc(money(c.paid_cents))}</td>
            <td>${purchase ? esc(money(balance)) : '<span class="muted">&mdash;</span>'}</td>
            <td>${c.agent_name ? esc(c.agent_name) : '<span class="muted">&mdash;</span>'}</td>
            <td>${esc(c.email || '')}</td>
            <td>
              <form method="post" action="/admin/clients/${esc(c.id)}/reset-password" class="inline-form"
                    data-confirm="Reset this client's password? Their current one stops working immediately.">
                <input type="hidden" name="csrf" value="${esc(csrf)}">
                <button class="text-btn" type="submit">Reset password</button>
              </form>
              &middot;
              <form method="post" action="/admin/clients/${esc(c.id)}/archive" class="inline-form"
                    ${c.archived ? '' : 'data-confirm="Archive this client? They will be signed out and hidden from this list. Their payments and records are kept."'}>
                <input type="hidden" name="csrf" value="${esc(csrf)}">
                <input type="hidden" name="archived" value="${c.archived ? '0' : '1'}">
                <button class="text-btn" type="submit">${c.archived ? 'Restore' : 'Archive'}</button>
              </form>
            </td>
          </tr>`;
  };

  const clientHead = `          <tr>
            <th scope="col">Client no.</th>
            <th scope="col">Name</th>
            <th scope="col">Stand</th>
            <th scope="col">Purchase</th>
            <th scope="col">Paid</th>
            <th scope="col">Balance</th>
            <th scope="col">Closed by</th>
            <th scope="col">Email</th>
            <th scope="col">Actions</th>
          </tr>`;

  /* Grouped by development. The query already orders by development name with
     the no-stand clients last, so one pass builds the groups in display order
     and "Unassigned" lands at the bottom without being special-cased. */
  const groups = [];
  const byDevelopment = new Map();
  for (const c of clients) {
    const name = c.project_name || 'Unassigned';
    let group = byDevelopment.get(name);
    if (!group) {
      group = { name, clients: [] };
      byDevelopment.set(name, group);
      groups.push(group);
    }
    group.clients.push(c);
  }

  const tables = groups.length
    ? groups.map((g) => `      <details class="dev-folder" open>
        <summary class="dev-group-heading">${esc(g.name)} (${esc(g.clients.length)} client${g.clients.length === 1 ? '' : 's'})</summary>
        <table class="portal-table">
          <thead>
${clientHead}
          </thead>
          <tbody>
${g.clients.map(clientRow).join('\n')}
          </tbody>
        </table>
      </details>`).join('\n\n')
    : `      <p class="muted">${showArchived
      ? 'No client accounts at all yet.'
      : 'No active client accounts. Use “Show archived” to see accounts that have been filed away.'}</p>`;

  return `  <section class="container inner-page">
    <div class="dashboard-top">
      <div>
        <span class="eyebrow dark">CLIENTS</span>
        <h1>Client accounts</h1>
        <p class="muted">${esc(clients.length)} ${showArchived ? '' : 'active '}client${clients.length === 1 ? '' : 's'}${query ? ` matching “${esc(query)}”` : ''}.</p>
      </div>
      <a class="btn primary" href="/admin/clients/new">Add a client</a>
    </div>

    <form method="get" action="/admin/clients" class="filters" role="search">
      <div class="field">
        <label for="q">Search</label>
        <input id="q" name="q" type="search" value="${esc(query)}" placeholder="Client number, name or email">
      </div>
      <div class="field">
        <label class="check-inline"><input id="show" name="show" type="checkbox" value="archived"${showArchived ? ' checked' : ''}>
          <span>Show archived</span></label>
        <p class="field-hint">Archived accounts are filed away, not deleted. Their payments and
          statements are still on record.</p>
      </div>
      ${developmentId ? `<input type="hidden" name="development" value="${esc(developmentId)}">` : ''}
      <button class="btn primary" type="submit">Search</button>
      ${query || showArchived || developmentId
    ? '<a class="btn outline" href="/admin/clients">Clear</a>' : ''}
    </form>

    ${developmentName ? `<p class="notice info">Showing clients in
      <strong>${esc(developmentName)}</strong>.
      <a href="/admin/clients">Show every client</a>.</p>` : ''}

    <div class="client-card">
${tables}
    </div>
  </section>`;
}

/* ── One client ─────────────────────────────────────────────────────────── */

function renderClientDetail({
  client, payments, stands, agents = [], documents = [], basePath, user, csrf,
  notice = '', error = '', generatedPassword = '', canModifyPayments = true, canRefund = false,
  canManageClient = true
}) {
  const purchase = client.purchase_price_cents || 0;
  /* Only confirmed money reduces the balance; anything else is money the
     office has been told about but has not verified yet. */
  const paid = payments
    .filter((p) => p.status === 'Confirmed')
    .reduce((sum, p) => sum + p.amount_cents, 0);
  const pending = payments
    .filter((p) => p.status !== 'Confirmed')
    .reduce((sum, p) => sum + p.amount_cents, 0);
  const balance = Math.max(purchase - paid, 0);

  const badges = [
    client.disabled ? '<span class="status open">DISABLED</span>' : '',
    client.archived ? '<span class="status open">ARCHIVED</span>' : '',
    client.locked_until ? '<span class="status open">LOCKED</span>' : ''
  ].filter(Boolean).join(' ');

  /* A preview of the reference the next payment will get, so the shape is
     visible before saving. The real one is generated on submit. */
  const referenceSample = buildReference({
    projectName: client.project_name,
    isTaken: () => false
  });

  /* Stands that are free, plus whichever one this client already holds. */
  const available = stands.filter((s) => !s.held_by || s.held_by === client.client_number);
  const standOptions = available.length
    ? available.map((s) => `          <option value="${esc(s.id)}"${s.id === client.stand_id ? ' selected' : ''}>${esc(s.stand_number)} — ${esc(s.project_name)} (${esc(s.size_sqm)}m&sup2;)${s.held_by ? ' — currently held' : ''}</option>`).join('\n')
    : '          <option value="">No stands available</option>';

  const paymentRows = payments.length ? payments.map((p) => {
    const confirmed = p.status === 'Confirmed';
    const refunded = Number(p.refunded_cents) || 0;
    const net = Math.max((p.amount_cents || 0) - refunded, 0);
    return `          <tr>
            <td>${esc(formatDate(p.paid_on))}</td>
            <td>${esc(p.reference)}</td>
            <td>${esc(money(net))}${refunded > 0
    ? `<br><small class="muted">Refunded ${esc(money(refunded))} of ${esc(money(p.amount_cents))}</small>`
    : ''}</td>
            <td><span class="status${confirmed ? '' : ' open'}">&#9679; ${esc(String(p.status).toUpperCase())}</span></td>
            <td class="row-actions">
              ${canModifyPayments ? `<form method="post" action="${esc(basePath)}/payments/${esc(p.id)}/status" class="inline-form">
                <input type="hidden" name="csrf" value="${esc(csrf)}">
                <input type="hidden" name="status" value="${confirmed ? 'Pending' : 'Confirmed'}">
                <button class="link-action" type="submit">${confirmed ? 'Mark pending' : 'Confirm'}</button>
              </form>
              <a class="link-action" href="${esc(basePath)}/payments/${esc(p.id)}">Edit</a>
              ${canRefund && confirmed && p.type !== 'REFUND'
    ? `<a class="link-action" href="${esc(basePath)}/payments/${esc(p.id)}/refund">Refund</a>` : ''}
              <form method="post" action="${esc(basePath)}/payments/${esc(p.id)}/delete" class="inline-form"
                    data-confirm="Delete payment ${esc(p.reference)}? This cannot be undone.">
                <input type="hidden" name="csrf" value="${esc(csrf)}">
                <button class="link-danger" type="submit">Delete</button>
              </form>`
    : '<span class="muted">Recorded</span>'}
            </td>
          </tr>`;
  }).join('\n')
    : '          <tr><td colspan="5">No payments recorded.</td></tr>';

  const documentRows = documents.length ? documents.map((d) => `        <div class="document">
          <span>${esc(d.title)}<br><small class="muted">${esc(formatBytes(d.size_bytes))} &middot; ${esc(formatDate(d.uploaded_at))}</small></span>
          <span class="document-actions">
            <a href="/admin/clients/${esc(client.id)}/documents/${esc(d.id)}/download">Download</a>
            ${canManageClient ? `<form method="post" action="${esc(basePath)}/documents/${esc(d.id)}/delete" class="inline-form"
                  data-confirm="Delete this document? The file is removed permanently.">
              <input type="hidden" name="csrf" value="${esc(csrf)}">
              <button class="link-danger" type="submit">Delete</button>
            </form>` : ''}
          </span>
        </div>`).join('\n')
    : '        <p class="muted">No documents shared with this client yet.</p>';

  return `  <section class="container inner-page">
    <p><a class="text-btn" href="/admin/clients">&larr; All clients</a></p>

    <div class="dashboard-top">
      <div>
        <span class="eyebrow dark">CLIENT</span>
        <h1>${esc(client.full_name)}</h1>
        <p class="muted">${esc(client.client_number)} &middot; joined ${esc(formatDate(client.created_at))} ${badges}</p>
      </div>
      <a class="btn primary" href="${esc(basePath)}/statement.pdf">Statement (PDF)</a>
    </div>

    ${notice ? `<p class="notice success">${esc(notice)}</p>` : ''}
    ${error ? `<p class="notice error">${esc(error)}</p>` : ''}

    ${generatedPassword ? `<div class="notice info">
      <strong>New password for ${esc(client.client_number)}</strong><br>
      <code class="pw">${esc(generatedPassword)}</code><br>
      Give this to the client — it is shown only once. Their existing sessions have been signed
      out, and only the password's hash is stored.
    </div>` : ''}

    <div class="client-grid">
      <div class="client-card">
        <h2>Account details</h2>
        <form method="post" action="${esc(basePath)}/update">
          <input type="hidden" name="csrf" value="${esc(csrf)}">

          <label for="clientNumber">Client number</label>
          <input id="clientNumber" name="clientNumber" type="text"
                 value="${esc(client.client_number)}" required maxlength="32">
          <p class="field-hint">Warning: Changing the Client Number will affect how they log in
            and how their statements are generated. Ensure it matches their Stand Number if that
            is your company policy.</p>

          <label for="fullName">Full name</label>
          <input id="fullName" name="fullName" type="text" value="${esc(client.full_name)}" required>

          <label for="email">Email</label>
          <input id="email" name="email" type="email" value="${esc(client.email || '')}">

          <button class="btn primary" type="submit">Save details</button>
        </form>
      </div>

      <div class="client-card">
        <h2>Account actions</h2>

        <form method="post" action="${esc(basePath)}/reset-password" class="stack">
          <input type="hidden" name="csrf" value="${esc(csrf)}">
          <button class="btn outline" type="submit">Reset password</button>
        </form>

        ${client.locked_until ? `<form method="post" action="${esc(basePath)}/unlock" class="stack">
          <input type="hidden" name="csrf" value="${esc(csrf)}">
          <button class="btn outline" type="submit">Unlock account</button>
        </form>` : ''}

        <form method="post" action="${esc(basePath)}/disable" class="stack"
              ${client.disabled ? '' : 'data-confirm="Disable this account? They will be signed out immediately."'}>
          <input type="hidden" name="csrf" value="${esc(csrf)}">
          <input type="hidden" name="disabled" value="${client.disabled ? '0' : '1'}">
          <button class="btn ${client.disabled ? 'primary' : 'outline'}" type="submit">
            ${client.disabled ? 'Re-enable account' : 'Disable account'}
          </button>
        </form>

        <form method="post" action="${esc(basePath)}/archive" class="stack"
              ${client.archived ? '' : 'data-confirm="Archive this client? They will be signed out and hidden from the clients list. Their payments, documents and statements are all kept."'}>
          <input type="hidden" name="csrf" value="${esc(csrf)}">
          <input type="hidden" name="archived" value="${client.archived ? '0' : '1'}">
          <button class="btn ${client.archived ? 'primary' : 'outline'}" type="submit">
            ${client.archived ? 'Restore to active list' : 'Archive client'}
          </button>
        </form>
      </div>
    </div>

    <div class="client-grid" style="margin-top:20px">
      <div class="client-card">
        <h2>Stand</h2>
        ${client.stand_number ? `
        <div class="mini-grid">
          <div><small>Stand</small><strong>${esc(client.stand_number)}</strong></div>
          <div><small>Project</small><strong>${esc(client.project_name)}</strong></div>
          <div><small>Size</small><strong>${esc(client.size_sqm)}m&sup2;</strong></div>
          <div><small>Status</small><strong>${esc(client.ownership_status)}</strong></div>
          <div><small>Purchase price</small><strong>${esc(money(purchase))}</strong></div>
          <div><small>Purchased</small><strong>${esc(formatDate(client.purchase_date))}</strong></div>
        </div>
        ${canManageClient ? `<form method="post" action="${esc(basePath)}/unlink" class="stack"
              data-confirm="Unlink this stand? The stand becomes available again.">
          <input type="hidden" name="csrf" value="${esc(csrf)}">
          <button class="btn outline" type="submit">Unlink stand</button>
        </form>` : ''}` : `
        <p class="muted">No stand linked to this client yet.</p>
        <form method="post" action="${esc(basePath)}/stand">
          <input type="hidden" name="csrf" value="${esc(csrf)}">
          <label for="standId">Stand</label>
          <select id="standId" name="standId" required>
${standOptions}
          </select>

          <label for="price">Purchase price (US$)</label>
          <input id="price" name="price" type="text" inputmode="decimal" placeholder="5500.00" required>

          <label for="purchaseDate">Purchase date</label>
          <input id="purchaseDate" name="purchaseDate" type="date" value="${esc(new Date().toISOString().slice(0, 10))}" required>

          <label for="ownershipStatus">Status</label>
          <select id="ownershipStatus" name="ownershipStatus">
            <option>Servicing in progress</option>
            <option>Awaiting transfer</option>
            <option>Transferred</option>
            <option>Paid up</option>
          </select>

          <label for="agentId">Sales agent</label>
          <select id="agentId" name="agentId">
            <option value="">Not recorded</option>
            ${agents.map((a) => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join('\n            ')}
          </select>

          <button class="btn primary" type="submit">Link stand</button>
        </form>`}
      </div>

      <div class="client-card dark">
        <span class="eyebrow">ACCOUNT BALANCE</span>
        <div class="balance">${esc(money(balance))}</div>
        <p>Outstanding balance on this property account.</p>
        <div class="progress" role="img" aria-label="${purchase ? Math.min(Math.round((paid / purchase) * 100), 100) : 0}% of the purchase price has been paid">
          <span style="width:${purchase ? Math.min(Math.round((paid / purchase) * 100), 100) : 0}%"></span>
        </div>
        <p style="margin-top:10px">${esc(money(paid))} paid of ${esc(money(purchase))}</p>
        ${pending ? `<p class="field-hint">${esc(money(pending))} recorded but not yet confirmed, so it is not counted above.</p>` : ''}
      </div>
    </div>

    <div class="client-card" style="margin-top:20px">
      <h2>Payments</h2>
      <table class="portal-table">
        <caption>Payments recorded against this account</caption>
        <thead>
          <tr>
            <th scope="col">Date</th><th scope="col">Reference</th><th scope="col">Amount</th>
            <th scope="col">Status</th><th scope="col">Action</th>
          </tr>
        </thead>
        <tbody>
${paymentRows}
        </tbody>
      </table>
    </div>

    <div class="client-card" style="margin-top:20px">
      <h2>Record a payment</h2>
      <form method="post" action="${esc(basePath)}/payments" class="payment-form">
        <input type="hidden" name="csrf" value="${esc(csrf)}">
        <div class="field">
          <label for="paidOn">Date received</label>
          <input id="paidOn" name="paidOn" type="date" value="${esc(new Date().toISOString().slice(0, 10))}" required>
        </div>
        <div class="field">
          <label for="referencePreview">Reference</label>
          <input id="referencePreview" type="text" value="${esc(referenceSample)}" readonly>
          <p class="field-hint">Generated on save from the project initials and the time of entry — no need to type one.</p>
        </div>
        <div class="field">
          <label for="amount">Amount (US$)</label>
          <input id="amount" name="amount" type="text" inputmode="decimal" placeholder="1500.00" required>
        </div>
        <div class="field">
          <label for="paymentStatus">Status</label>
          <select id="paymentStatus" name="status">
            <option>Confirmed</option>
            <option>Pending</option>
          </select>
        </div>
        <div class="field">
          <label for="paymentMethod">Payment method</label>
          <select id="paymentMethod" name="method">
            <option value="">Not recorded</option>
${PAYMENT_METHODS.map((mth) => `            <option>${esc(mth)}</option>`).join('\n')}
          </select>
        </div>
        <div class="field">
          <label for="paymentNotes">Notes</label>
          <input id="paymentNotes" name="notes" type="text" maxlength="300" placeholder="optional">
        </div>
        <div class="field field-submit">
          <button class="btn primary" type="submit">Add payment</button>
        </div>
      </form>
      <p class="field-hint">Amounts are stored as whole cents, so the arithmetic on the client's statement is always exact.</p>
    </div>

    <div class="client-card" style="margin-top:20px">
      <h2>Documents</h2>
      <p class="field-hint">PDF files only, up to 8 MB. They are stored outside the web root and streamed
        only to the client they belong to — an admin download is authorised separately.</p>
      <div class="document-list">
${documentRows}
      </div>

      <form method="post" action="${esc(basePath)}/documents" enctype="multipart/form-data" class="upload-form">
        <input type="hidden" name="csrf" value="${esc(csrf)}">
        <div class="field">
          <label for="docTitle">Document title</label>
          <input id="docTitle" name="title" type="text" required maxlength="120" placeholder="e.g. Agreement of Sale">
        </div>
        <div class="field">
          <label for="docFile">PDF file</label>
          <input id="docFile" name="file" type="file" accept="application/pdf,.pdf" required>
        </div>
        <div class="field field-submit">
          <button class="btn primary" type="submit">Upload document</button>
        </div>
      </form>
    </div>
  </section>`;
}

/* ── New client ─────────────────────────────────────────────────────────── */

function renderNewClient({ suggestedNumber, user, csrf, error = '', created = null }) {
  return `  <section class="container inner-page">
    <p><a class="text-btn" href="/admin/clients">&larr; All clients</a></p>

    <div class="dashboard-top">
      <div>
        <span class="eyebrow dark">NEW CLIENT</span>
        <h1>Add a client</h1>
        <p class="muted">A password is generated for you and shown once.</p>
      </div>
    </div>

    ${error ? `<p class="notice error">${esc(error)}</p>` : ''}

    ${created ? `<div class="notice info">
      <strong>Client ${esc(created.clientNumber)} created</strong><br>
      Password: <code class="pw">${esc(created.password)}</code><br>
      Give these to the client now — the password is shown once and only its hash is stored.
      They can sign in at <a href="/portal.html">/portal.html</a>.
    </div>` : ''}

    <div class="client-card">
      <form method="post" action="/admin/clients">
        <input type="hidden" name="csrf" value="${esc(csrf)}">

        <label for="clientNumber">Client number</label>
        <input id="clientNumber" name="clientNumber" type="text" value="${esc(suggestedNumber)}" required maxlength="32">
        <p class="field-hint">Printed on statements, so it cannot be changed later.</p>

        <label for="fullName">Full name</label>
        <input id="fullName" name="fullName" type="text" required maxlength="120">

        <label for="email">Email <span class="optional">(optional)</span></label>
        <input id="email" name="email" type="email" maxlength="160">

        <button class="btn primary" type="submit">Create client</button>
      </form>
    </div>
  </section>`;
}

/* ── Project progress ───────────────────────────────────────────────────── */

const STATE_LABEL = { done: 'Completed', current: 'In progress', pending: 'Pending' };

function stateOptions(selected) {
  return ['done', 'current', 'pending']
    .map((s) => `            <option value="${s}"${s === selected ? ' selected' : ''}>${STATE_LABEL[s]}</option>`)
    .join('\n');
}

/** A <select> from a plain list of strings. */
function optionsFrom(list, selected) {
  return list.map((v) => `            <option${String(selected) === String(v) ? ' selected' : ''}>${esc(v)}</option>`).join('\n');
}

/** A <select> of projects, by id. */
function projectOptions(projects, selected) {
  return projects.map((p) => `            <option value="${esc(p.id)}"${String(selected) === String(p.id) ? ' selected' : ''}>${esc(p.name)}</option>`).join('\n');
}

/* The tag colour is purely to make a long table scannable. */
function statusTag(status) {
  const tone = status === 'Available' ? 'tag-deposit'
    : status === 'Sold' ? 'tag-refund'
      : 'tag-installment';
  return `<span class="tag ${tone}">${esc(status)}</span>`;
}

/* ── Properties (stands) ────────────────────────────────────────────────── */

function propertyFields({ stand = {}, projects, csrf, fixedBranchName = null }) {
  const price = stand.price_cents ? (stand.price_cents / 100).toFixed(2) : '';
  return `        <div class="field">
          <label for="p-project">Development</label>
          ${fixedBranchName
    ? `<p class="field-hint" style="margin:0 0 6px">Showing developments in ${esc(fixedBranchName)} only.</p>`
    : ''}
          <select id="p-project" name="project" required>
${projectOptions(projects, stand.project_id)}
          </select>
        </div>
        <div class="field">
          <label for="p-number">Stand / property number</label>
          <input id="p-number" name="standNumber" type="text" value="${esc(stand.stand_number || '')}" required maxlength="40">
          <p class="field-hint">This is what clients see, for example HP-0245.</p>
        </div>
        <div class="field">
          <label for="p-size">Size (m&sup2;)</label>
          <input id="p-size" name="sizeSqm" type="number" min="1" step="1" value="${esc(stand.size_sqm || '')}" required>
        </div>
        <div class="field">
          <label for="p-type">Type</label>
          <select id="p-type" name="type" required>
${optionsFrom(PROPERTY_TYPES, stand.type)}
          </select>
        </div>
        <div class="field">
          <label for="p-price">Price</label>
          <input id="p-price" name="price" type="text" inputmode="decimal" value="${esc(price)}" placeholder="leave blank for on request">
        </div>
        <div class="field">
          <label for="p-currency">Currency</label>
          <input id="p-currency" name="currency" type="text" value="${esc(stand.currency || 'US$')}" maxlength="8">
        </div>
        <div class="field">
          <label for="p-status">Status</label>
          <select id="p-status" name="status" required>
${optionsFrom(STAND_STATUSES, stand.status)}
          </select>
          <p class="field-hint">Status belongs to this property alone. Only <strong>Available</strong>
            ones are offered on the website.</p>
        </div>
        <div class="field">
          <label for="p-location">Location / details</label>
          <input id="p-location" name="location" type="text" value="${esc(stand.location || '')}" maxlength="200" placeholder="inherits the development location if blank">
        </div>
        <div class="field">
          <label for="p-image">Photograph URL</label>
          <input id="p-image" name="imageUrl" type="text" value="${esc(stand.image_url || '')}" maxlength="400" placeholder="https://...">
        </div>
        <div class="field field-wide">
          <label for="p-description">Description</label>
          <textarea id="p-description" name="description" rows="3" maxlength="2000" placeholder="anything specific to this property">${esc(stand.description || '')}</textarea>
        </div>
        <div class="field field-submit">
          <button class="btn primary" type="submit">Save property</button>
        </div>`;
}

function renderProperties({ stands, projects, user, csrf, notice = '', error = '',
  canModify = true, fixedBranchName = null }) {
  const available = stands.filter((s) => s.status === 'Available').length;
  const sold = stands.filter((s) => s.status === 'Sold').length;

  /* One row per stand — the cells are unchanged; only the table around them is
     now one table per development. */
  const standRow = (s) => `          <tr>
            <td><a href="/admin/properties/${esc(s.id)}"><strong>${esc(s.stand_number)}</strong></a></td>
            <td>${esc(s.project_name)}</td>
            <td>${esc(s.size_sqm)}m&sup2;</td>
            <td>${esc(s.type)}</td>
            <td>${s.price_cents == null
    ? '<span class="muted">on request</span>'
    : esc(moneyIn(s.price_cents, s.currency))}</td>
            <td>${statusTag(s.status)}${s.coming_soon
    ? ' <span class="tag tag-installment">Coming soon</span>' : ''}</td>
            <td class="actions">
              ${canModify ? `<a class="text-btn" href="/admin/properties/${esc(s.id)}">Edit</a>
              &middot;
              <form method="post" action="/admin/properties/${esc(s.id)}/coming-soon" class="inline-form">
                <input type="hidden" name="csrf" value="${esc(csrf)}">
                <input type="hidden" name="comingSoon" value="${s.coming_soon ? '0' : '1'}">
                <button class="text-btn" type="submit">${s.coming_soon ? 'Clear coming soon' : 'Mark coming soon'}</button>
              </form>
              ${s.sale_count
    ? `<span class="muted"> &middot; ${esc(s.sale_count)} sale, locked</span>`
    : ` &middot; <form method="post" action="/admin/properties/${esc(s.id)}/delete" class="inline-form"
                      data-confirm="Delete ${esc(s.stand_number)}? This cannot be undone.">
                  <input type="hidden" name="csrf" value="${esc(csrf)}">
                  <button class="link-danger" type="submit">Delete</button>
                </form>`}`
    : `<a class="text-btn" href="/admin/properties/${esc(s.id)}">View</a>`}
            </td>
          </tr>`;

  const standHead = `          <tr>
            <th scope="col">Stand No.</th><th scope="col">Development</th><th scope="col">Size</th>
            <th scope="col">Type</th><th scope="col">Price</th><th scope="col">Status</th>
            <th scope="col">Actions</th>
          </tr>`;

  /* Grouped by development. The query already orders by development name then
     stand number, so one pass builds the groups in display order. Every stand
     belongs to a development (the query inner-joins projects), so there is no
     unassigned case to place last. */
  const groups = [];
  const byDevelopment = new Map();
  for (const s of stands) {
    const name = s.project_name || 'Unassigned';
    let group = byDevelopment.get(name);
    if (!group) {
      group = { name, stands: [] };
      byDevelopment.set(name, group);
      groups.push(group);
    }
    group.stands.push(s);
  }

  const tables = groups.length
    ? groups.map((g) => `      <details class="dev-folder" open>
        <summary class="dev-group-heading">${esc(g.name)} (${esc(g.stands.length)} stand${g.stands.length === 1 ? '' : 's'})</summary>
        <table class="portal-table">
          <thead>
${standHead}
          </thead>
          <tbody>
${g.stands.map(standRow).join('\n')}
          </tbody>
        </table>
      </details>`).join('\n\n')
    : '      <p class="muted">No properties yet. Add the first one below.</p>';

  return `  <section class="container inner-page">
    <div class="dashboard-top">
      <div>
        <span class="eyebrow dark">PROPERTIES</span>
        <h1>Available properties</h1>
        <p class="muted">These are the stands shown on the website. Editing one here changes what
          clients see on the properties page immediately.</p>
      </div>
    </div>

    ${notice ? `<p class="notice success">${esc(notice)}</p>` : ''}
    ${error ? `<p class="notice error">${esc(error)}</p>` : ''}

    <div class="kpi-grid">
      <div class="kpi"><span class="kpi-label">Properties</span><strong class="kpi-value">${esc(stands.length)}</strong></div>
      <div class="kpi"><span class="kpi-label">Available</span><strong class="kpi-value good">${esc(available)}</strong></div>
      <div class="kpi"><span class="kpi-label">Sold</span><strong class="kpi-value">${esc(sold)}</strong></div>
    </div>

    <div class="client-card">
${tables}
      <p class="field-hint" style="margin-top:12px">Open a property to edit or delete it.</p>
    </div>

    <div class="client-card" style="margin-top:20px">
      <h2>Add a property</h2>
      <form method="post" action="/admin/properties" class="payment-form">
        <input type="hidden" name="csrf" value="${esc(csrf)}">
${propertyFields({ stand: { status: 'Available', type: 'Residential' }, projects, csrf, fixedBranchName })}
      </form>
    </div>
  </section>`;
}

/* ── Leads ──────────────────────────────────────────────────────────────── */

/* The pipeline stages, from the one place they are defined. */
const { LEAD_STATUSES } = require('./lead-input');

function renderLeads({ leads = [], agents = [], projects = [], user, csrf,
  values = {}, readOnly = false, notice = '', error = '' }) {
  /* What was typed, so a rejected form comes back filled in rather than blank. */
  const v = (key) => esc(values[key] == null ? '' : values[key]);

  /* Only a true administrator sees a lead's contact details in full. The office
     roles may know a lead exists — that is the point of showing them the table —
     but not how to reach the person directly. Derived here rather than passed in,
     so no call site can forget it. Masking is presentation only; anyone who can
     open the lead can still see the full record there. */
  const maskContacts = getEffectiveRole(user) !== 'admin';
  const showContact = (value, mask) => (value
    ? esc(maskContacts ? mask(value) : value)
    : '<span class="muted">&mdash;</span>');
  /* One row, reused inside every folder.
     The "Assigned to" column is gone: the folder heading now says whose leads
     these are, so repeating it on every row was noise. */
  /* A lead the office filed is marked in red across the whole row — the same
     marker the staff portal uses, so both views agree on what "Admin Assigned"
     means.

     The colour sits on the <tr> and inherits into every cell. That works because
     .portal-table td sets text-align, padding and border-bottom but no colour of
     its own, so nothing overrides the inherited value. The muted "&mdash;"
     placeholders and the View link keep their own colours, which is right —
     they are not the row's data. */
  const leadRow = (l) => `            <tr${l.created_by === 'admin' ? ' style="color:var(--red)"' : ''}>
              <td><strong>${esc(l.full_name)}</strong></td>
              <td>${showContact(l.phone, maskPhone)}</td>
              <td>${showContact(l.email, maskEmail)}</td>
              <td>${l.source ? esc(l.source) : '<span class="muted">&mdash;</span>'}</td>
              <td>${esc(l.status)}</td>
              <td>${l.budget ? esc(l.budget) : '<span class="muted">&mdash;</span>'}</td>
              <td>${l.follow_up_date ? esc(l.follow_up_date) : '<span class="muted">&mdash;</span>'}</td>
              <td>${esc(formatDate(l.created_at))}</td>
              <td class="actions"><a class="text-btn" href="/admin/leads/${esc(l.id)}">View</a></td>
            </tr>`;

  const leadHead = `            <tr>
              <th scope="col">Name</th>
              <th scope="col">Phone</th>
              <th scope="col">Email</th>
              <th scope="col">Source</th>
              <th scope="col">Status</th>
              <th scope="col">Budget</th>
              <th scope="col">Follow-up</th>
              <th scope="col">Added</th>
              <th scope="col">Actions</th>
            </tr>`;

  /* Grouped by agent, in the order the query returned them: unowned first, then
     each agent alphabetically, newest lead first inside each folder.
     A Map keyed on the name rather than a run-detector, so it stays correct even
     if the ordering ever changes underneath it. */
  const byAgent = new Map();
  for (const l of leads) {
    const key = l.agent_name || 'Unassigned';
    if (!byAgent.has(key)) byAgent.set(key, []);
    byAgent.get(key).push(l);
  }

  const folders = byAgent.size
    ? [...byAgent.entries()].map(([name, list]) => `      <details class="dev-folder" open>
        <summary class="dev-group-heading">${esc(name)} (${esc(list.length)} lead${list.length === 1 ? '' : 's'})</summary>
        <table class="portal-table">
          <thead>
${leadHead}
          </thead>
          <tbody>
${list.map(leadRow).join('\n')}
          </tbody>
        </table>
      </details>`).join('\n\n')
    : '      <p class="muted">No leads yet. Add the first one below.</p>';

  return `  <section class="container inner-page">
    <div class="dashboard-top">
      <div>
        <span class="eyebrow dark">LEADS</span>
        <h1>Leads</h1>
        <p class="muted">Enquiries that have not become clients yet. A lead can be assigned to
          one sales agent, or left unowned.</p>
      </div>
    </div>

    ${notice ? `<p class="notice success">${esc(notice)}</p>` : ''}
    ${error ? `<p class="notice error">${esc(error)}</p>` : ''}

    <div class="client-card">
${folders}
      <p class="field-hint" style="margin-top:12px">Open a lead to view, edit or convert it.</p>
    </div>

    ${readOnly ? '' : `<div class="client-card" style="margin-top:20px">
      <h2>Add a lead</h2>
      <form method="post" action="/admin/leads">
        <input type="hidden" name="csrf" value="${esc(csrf)}">

        <label for="l-name">Name</label>
        <input id="l-name" name="fullName" type="text" required maxlength="120" value="${v('fullName')}">

        <label for="l-phone">Phone</label>
        <input id="l-phone" name="phone" type="tel" maxlength="40" value="${v('phone')}">

        <label for="l-email">Email</label>
        <input id="l-email" name="email" type="email" maxlength="160" value="${v('email')}">

        <label for="l-source">Source</label>
        <input id="l-source" name="source" type="text" maxlength="60" placeholder="Walk-in, referral, website…" value="${v('source')}">

        <label for="l-budget">Budget</label>
        <input id="l-budget" name="budget" type="text" maxlength="60" placeholder="US$5,000" value="${v('budget')}">

        <label for="l-project">Location of interest</label>
        <select id="l-project" name="projectId">
          <option value="">Not decided yet</option>
${projects.map((p) => `          <option value="${esc(p.id)}"${String(values.projectId) === String(p.id) ? ' selected' : ''}>${esc(p.name)}</option>`).join('\n')}
        </select>

        <label for="l-agent">Assign to agent</label>
        <select id="l-agent" name="assignedAgentId">
          <option value="">Unassigned</option>
${agents.map((a) => `          <option value="${esc(a.id)}"${String(values.assignedAgentId) === String(a.id) ? ' selected' : ''}>${esc(a.name)}</option>`).join('\n')}
        </select>

        <button class="btn primary" type="submit">Add lead</button>
      </form>
    </div>`}
  </section>`;
}

/* ── Staff (sales agents) ───────────────────────────────────────────────── */

/**
 * One lead, in full, for the office.
 *
 * Unlike the staff version this can edit the budget and reassign the lead, so
 * it takes the agent list as well as the lead.
 */
function renderAdminLeadDetail({ lead, notes = [], agents = [], availableStands = [],
  user, csrf, readOnly = false, notice = '', error = '' }) {
  const noteItems = notes.length ? notes.map((n) => `        <li>
          <span class="muted">${esc(formatDate(n.created_at))} &middot; ${esc(n.agent_name)}</span><br>
          ${esc(n.note_text)}
        </li>`).join('\n')
    : '        <li class="muted">No notes on this lead yet.</li>';

  const field = (label, value) => `          <div><small>${esc(label)}</small><strong>${value
    ? esc(value) : '&mdash;'}</strong></div>`;

  const agentOptions = [
    `          <option value=""${lead.assigned_agent_id ? '' : ' selected'}>Unassigned</option>`,
    ...agents.map((a) => `          <option value="${esc(a.id)}"${a.id === lead.assigned_agent_id ? ' selected' : ''}>${esc(a.name)}</option>`)
  ].join('\n');

  /* Only free stands, already filtered by the query. A lead that has been won
     gets a note instead of a second conversion form — the route refuses a
     repeat anyway, but offering the button would be a trap. */
  const standOptions = availableStands.map((s) =>
    `          <option value="${esc(s.id)}">${esc(s.stand_number)} &mdash; ${esc(s.project_name)}</option>`).join('\n');

  const convertCard = lead.status === 'Won' ? `
    <div class="client-card" style="margin-top:20px">
      <h2>Converted</h2>
      <p class="muted" style="margin:0">This lead is marked Won, so a client account has already
        been created from it.</p>
    </div>` : `
    <div class="client-card" style="margin-top:20px">
      <h2>Convert to Client</h2>
      <p class="field-hint" style="margin-bottom:14px">Creates a client portal account for this
        lead, links the stand, marks the stand Sold and the lead Won. The password is shown once
        on the next screen.</p>

      ${availableStands.length ? `
      <form method="post" action="/admin/leads/${esc(lead.id)}/convert"
            data-confirm="Convert this lead? A client account is created and the stand is marked sold.">
        <input type="hidden" name="csrf" value="${esc(csrf)}">

        <label for="standId">Stand</label>
        <select id="standId" name="standId" required>
          <option value="">Choose a stand&hellip;</option>
${standOptions}
        </select>

        <label for="price">Purchase price (US$)</label>
        <input id="price" name="price" type="text" inputmode="decimal" placeholder="5500.00" required>

        <button class="btn primary" type="submit">Confirm Conversion</button>
      </form>` : `<p class="notice">There are no free stands to convert onto. Add a property, or
        free one up, then come back.</p>`}
    </div>`;

  return `  <section class="container inner-page">
    <p><a class="text-btn" href="/admin/leads">&larr; All leads</a></p>

    <div class="dashboard-top">
      <div>
        <span class="eyebrow dark">LEAD</span>
        <h1>${esc(lead.full_name)}</h1>
        <p class="muted">${esc(lead.status)}${lead.agent_name
      ? ` &middot; assigned to ${esc(lead.agent_name)}` : ' &middot; unassigned'}</p>
      </div>
    </div>

    ${notice ? `<p class="notice success">${esc(notice)}</p>` : ''}
    ${error ? `<p class="notice error">${esc(error)}</p>` : ''}

    <div class="client-card">
      <h2>Details</h2>
      <div class="mini-grid">
${field('Phone', lead.phone)}
${field('Email', lead.email)}
${field('Source', lead.source)}
${field('Location of interest', lead.project_name)}
${field('Status', lead.status)}
${field('Budget', lead.budget)}
${field('Follow-up date', lead.follow_up_date)}
${field('Added', formatDate(lead.created_at))}
      </div>
    </div>
${readOnly ? `<p class="field-hint" style="margin-top:20px">Your role is view-only on leads, so
      there is nothing to edit here.</p>` : `${convertCard}

    <div class="client-card" style="margin-top:20px">
      <h2>Update this lead</h2>
      <form method="post" action="/admin/leads/${esc(lead.id)}/update">
        <input type="hidden" name="csrf" value="${esc(csrf)}">

        <label for="status">Status</label>
        <select id="status" name="status">
${LEAD_STATUSES.map((s) => `          <option${s === lead.status ? ' selected' : ''}>${esc(s)}</option>`).join('\n')}
        </select>

        <label for="budget">Budget</label>
        <input id="budget" name="budget" type="text" maxlength="60" value="${esc(lead.budget || '')}">

        <label for="followUpDate">Follow-up date</label>
        <input id="followUpDate" name="followUpDate" type="date" value="${esc(lead.follow_up_date || '')}">

        <label for="assignedAgentId">Assigned to</label>
        <select id="assignedAgentId" name="assignedAgentId">
${agentOptions}
        </select>

        <label for="notes">Notes</label>
        <textarea id="notes" name="notes" rows="3" maxlength="2000">${esc(lead.notes || '')}</textarea>

        <button class="btn primary" type="submit">Save changes</button>
      </form>
    </div>`}

    <div class="client-card" style="margin-top:20px">
      <h2>Timeline (${notes.length})</h2>
      <p class="field-hint" style="margin-bottom:14px">Read-only. Notes are written by the
        sales agent from their staff dashboard.</p>
      <ul style="margin:0;padding-left:18px">
${noteItems}
      </ul>
    </div>
  </section>`;
}


/**
 * True when an address is worth sending to.
 *
 * Lead conversion writes a placeholder at the company's own domain when a lead
 * had no email (client-0771234567@heritagehousing.co.zw). Mail to it bounces,
 * so the overview marks those clients "(no email)" and the send run skips them.
 */
function usableEmail(email) {
  const value = String(email || '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(value)) return false;
  return !value.toLowerCase().endsWith('@heritagehousing.co.zw');
}

/** How a panel role is shown to the office. */
const ROLE_LABELS = {  admin: 'Administrator',
  manager: 'Manager',
  /* The same person, whichever value the account carries. 'md' is accepted as a
     spelling of the role but 'ceo' is what the permissions table uses. */
  ceo: 'Managing Director',
  md: 'Managing Director',
  finance: 'Finance',
  hr: 'HR'
};

/**
 * The actions on one row: Edit, then Archive (or Restore, once archived).
 *
 * `ref` is "a-5" or "u-5" — agent or user. The two tables have independent id
 * sequences, so a bare id would be ambiguous and could act on the wrong record.
 * admin.js strips the prefix back off.
 *
 * data-confirm, not onclick: the site sends script-src 'self' without
 * 'unsafe-inline', so an inline handler is dropped silently and the button would
 * fire on the first click with no prompt at all.
 */
function rowActions(ref, csrf, label, archived) {
  const action = archived
    ? `<form method="post" action="/admin/staff/${esc(ref)}/restore" class="inline-form"
                    data-confirm="${esc(`Put ${label} back on the team? They will be able to sign in again.`)}">
                <input type="hidden" name="csrf" value="${esc(csrf)}">
                <button class="text-btn" type="submit">Restore</button>
              </form>`
    : `<form method="post" action="/admin/staff/${esc(ref)}/archive" class="inline-form"
                    data-confirm="${esc(`Archive ${label}? They can no longer sign in. Their leads, sales and history are kept, and you can restore them later.`)}">
                <input type="hidden" name="csrf" value="${esc(csrf)}">
                <button class="text-btn" type="submit">Archive</button>
              </form>`;

  return `              <a class="text-btn" href="/admin/staff/${esc(ref)}/edit">Edit</a>
              ${action}`;
}

function renderStaff({ agents = [], accounts = [], branches = [], showArchived = false,
  user, csrf, notice = '', error = '', generatedPassword = '', generatedFor = '' }) {
  /* Edit, Archive and Reset password are the Super Admin's alone. HR can open
     this page and see who is on the team, but may not change anyone's account.
     admin.js refuses the same actions server-side, so hiding the buttons is
     convenience, not the control. */
  const canManage = getEffectiveRole(user) === 'admin';

  const agentsActions = (a) => (canManage
    ? `<form method="post" action="/admin/staff/${esc(a.id)}/reset-password" class="inline-form"
                    data-confirm="Reset this agent's password? Their current one stops working and they are signed out.">
                <input type="hidden" name="csrf" value="${esc(csrf)}">
                <button class="text-btn" type="submit">Reset password</button>
              </form>
${rowActions(`a-${a.id}`, csrf, a.name, !a.active)}`
    : '<span class="muted">View only</span>');

  const accountsActions = (u) => (canManage
    ? `<form method="post" action="/admin/staff/user/${esc(u.id)}/reset-password" class="inline-form"
                    data-confirm="Reset ${esc(u.full_name)}'s password? Their current one stops working and they are signed out.">
                <input type="hidden" name="csrf" value="${esc(csrf)}">
                <button class="text-btn" type="submit">Reset password</button>
              </form>
${rowActions(`u-${u.id}`, csrf, u.full_name, Boolean(u.archived))}`
    : '<span class="muted">View only</span>');
  const rows = agents.length ? agents.map((a) => `          <tr>
            <td><strong>${esc(a.name)}</strong>${a.active ? '' : ' <span class="status open">ARCHIVED</span>'}</td>
            <td>${a.email ? esc(a.email) : '<span class="muted">&mdash;</span>'}</td>
            <td>${a.phone ? esc(a.phone) : '<span class="muted">&mdash;</span>'}</td>
            <td>${a.has_password
    ? '<span class="status">Can sign in</span>'
    : '<span class="status open">No login</span>'}</td>
            <td class="actions">
              ${agentsActions(a)}
            </td>
          </tr>`).join('\n')
    : '          <tr><td colspan="5">No agents yet. Add the first one below.</td></tr>';

  /* Panel accounts are rows in users, not agents — a different table with a
     different role column, so they get their own table rather than being
     squeezed into the agents grid.

     The role shown is the EFFECTIVE one. The database stores 'admin' for every
     executive because its CHECK cannot hold the new values, so printing
     u.role here would label the CEO and the Finance manager as administrators. */
  const accountRows = accounts.length ? accounts.map((u) => `          <tr>
            <td><strong>${esc(u.full_name)}</strong></td>
            <td>${u.email ? esc(u.email) : '<span class="muted">&mdash;</span>'}</td>
            <td><span class="status">${esc(ROLE_LABELS[getEffectiveRole(u)] || getEffectiveRole(u))}</span></td>
            <td>${esc(u.client_number)}</td>
            <td class="actions">
              ${accountsActions(u)}
            </td>
          </tr>`).join('\n')
    : '          <tr><td colspan="5">No panel accounts yet.</td></tr>';

  return `  <section class="container inner-page">
    <div class="dashboard-top">
      <div>
        <span class="eyebrow dark">STAFF</span>
        <h1>Staff</h1>
        <p class="muted">The sales agents. They sign in at /staff/login and can be credited as the
          person who closed a sale.</p>
      </div>
    </div>

    ${notice ? `<p class="notice success">${esc(notice)}</p>` : ''}
    ${error ? `<p class="notice error">${esc(error)}</p>` : ''}

    ${generatedPassword ? `
    <div class="notice info">
      <strong>Give this password to ${esc(generatedFor)}.</strong>
      <p style="font-family:monospace;font-size:1.1rem;margin:8px 0;word-break:break-all">${esc(generatedPassword)}</p>
      <p style="margin:0">It is shown once and is not stored anywhere. If it is lost, use
        Reset password.</p>
    </div>` : ''}

    <!-- Active staff by default; archived ones only when asked for, so nobody
         is mistaken for a current member of the team. -->
    <p style="margin:18px 0 12px">
      ${showArchived
    ? '<a class="btn outline" href="/admin/staff">&larr; Back to active staff</a>'
    : '<a class="btn outline" href="/admin/staff?show=archived">Show archived staff</a>'}
    </p>

    <div class="client-card">
      <table class="portal-table">
        <caption>${showArchived ? 'Archived sales agents' : 'Every sales agent'}</caption>
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">Email</th>
            <th scope="col">Phone</th>
            <th scope="col">Login</th>
            <th scope="col">Actions</th>
          </tr>
        </thead>
        <tbody>
${rows}
        </tbody>
      </table>
    </div>

    <div class="client-card" style="margin-top:20px">
      <table class="portal-table">
        <caption>Panel accounts — everyone who signs in at /admin/login</caption>
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">Email</th>
            <th scope="col">Role</th>
            <th scope="col">Staff ID</th>
            <th scope="col">Actions</th>
          </tr>
        </thead>
        <tbody>
${accountRows}
        </tbody>
      </table>
    </div>

    <div class="client-card" style="margin-top:20px">
      <h2>Add a team member</h2>
      <p class="field-hint">A password is generated and shown once after saving. A Sales
        Agent gets a staff-portal login; the other roles get an admin-panel account instead.</p>
      <form method="post" action="/admin/staff">
        <input type="hidden" name="csrf" value="${esc(csrf)}">

        <label for="s-role">Role</label>
        <select id="s-role" name="role">
          <option value="agent" selected>Sales Agent</option>
          <option value="admin">Administrator</option>
          <option value="ceo">Managing Director</option>
          <option value="finance">Finance</option>
          <option value="hr">HR</option>
        </select>

        <label for="s-name">Name</label>
        <input id="s-name" name="name" type="text" required maxlength="120">

        <label for="s-email">Email</label>
        <input id="s-email" name="email" type="email" maxlength="160">

        <label for="s-phone">Phone</label>
        <input id="s-phone" name="phone" type="tel" maxlength="40">

        <label for="s-branch" id="s-branch-label">Home Branch (Agent)</label>
        <select id="s-branch" name="branchId">
          <option value="">No branch</option>
${branches.map((b) => `<option value="${esc(b.id)}">${esc(b.name)}</option>`).join('\n')}
        </select>
        <p class="field-hint" id="s-branch-hint">For a sales agent this is their home branch,
          which decides the staff list and activity logs they appear in — it does
          <strong>not</strong> limit which properties they can sell.</p>

        <button class="btn primary" type="submit">Add team member</button>
      </form>
    </div>
  </section>`;
}

/* ── Edit one staff member ──────────────────────────────────────────────── */

/**
 * The panel roles a user account can hold, in the order the office thinks of
 * them.
 *
 * The value is what the record is compared against when pre-selecting the
 * current role, so it must be a stored role — not a display label. 'ceo' covers
 * the Managing Director; 'md' is accepted elsewhere as a spelling of the same
 * thing, but is not offered here so one account cannot carry two values.
 *
 * 'manager' is deliberately absent. Nothing in the database identifies a manager
 * — the role cannot be stored, there is no staff-ID prefix for it and no address
 * mapping — so choosing it would quietly produce a full administrator, which is
 * the opposite of what a read-only manager is for. Administrator and Managing
 * Director cover what the office actually needs.
 */
const PANEL_ROLE_CHOICES = ['admin', 'ceo', 'finance', 'hr'];
/**
 * Edit page for one member of staff.
 *
 * `kind` is 'agent' or 'user' and decides which record is being edited. A Sales
 * Agent has no role column at all — that is what makes them an agent — so the
 * role is shown as fixed text rather than a select that could be changed into
 * something the agents table cannot hold.
 */
function renderStaffEdit({ kind, record, user, csrf, notice = '', error = '' }) {
  const isAgent = kind === 'agent';
  const ref = `${isAgent ? 'a' : 'u'}-${record.id}`;
  const name = isAgent ? record.name : record.full_name;
  const email = record.email || '';

  /* Pre-select by EFFECTIVE role. Every executive is stored as 'admin', so
     comparing against record.role would open this page showing "Administrator"
     for the Managing Director and invite someone to "correct" it. */
  const currentRole = isAgent ? 'agent' : getEffectiveRole(record);

  const roleField = isAgent
    ? `        <label for="e-role">Role</label>
        <input id="e-role" type="text" value="Sales Agent" disabled>`
    : `        <label for="e-role">Role</label>
        <select id="e-role" name="role">
${PANEL_ROLE_CHOICES.map((r) => `          <option value="${esc(r)}"${r === currentRole ? ' selected' : ''}>${esc(ROLE_LABELS[r] || r)}</option>`).join('\n')}
        </select>`;

  return `  <section class="container inner-page">
    <p><a class="text-btn" href="/admin/staff">&larr; Back to staff</a></p>

    <div class="dashboard-top">
      <div>
        <span class="eyebrow dark">STAFF</span>
        <h1>${esc(name)}</h1>
        <p class="muted">${isAgent ? 'Sales Agent' : esc(ROLE_LABELS[record.role] || record.role)}
          ${isAgent ? '' : ` &middot; ${esc(record.client_number)}`}</p>
      </div>
    </div>

    ${notice ? `<p class="notice success">${esc(notice)}</p>` : ''}
    ${error ? `<p class="notice error">${esc(error)}</p>` : ''}

    <div class="client-card">
      <h2>Details</h2>
      <form method="post" action="/admin/staff/${esc(ref)}/edit">
        <input type="hidden" name="csrf" value="${esc(csrf)}">

        <label for="e-name">Name</label>
        <input id="e-name" name="name" type="text" required maxlength="120" value="${esc(name)}">

        <label for="e-email">Email</label>
        <input id="e-email" name="email" type="email" maxlength="160" value="${esc(email)}">

${isAgent ? `        <label for="e-phone">Phone</label>
        <input id="e-phone" name="phone" type="tel" maxlength="40" value="${esc(record.phone || '')}">

` : ''}${roleField}

        <button class="btn primary" type="submit">Save changes</button>
      </form>
    </div>
  </section>`;
}



/* ── Reminders ──────────────────────────────────────────────────────────── */

/**
 * Overdue clients and the button that emails them.
 *
 * A page of its own rather than a card on the Overview: the list is long enough
 * to dominate that page, and running the check is a deliberate act that
 * deserves its own place.
 */
function renderReminders({ overdue = [], canRun = false, notice = '', error = '', user, csrf }) {
  const sendable = overdue.filter((c) => usableEmail(c.email)).length;

  const rows = overdue.length
    ? overdue.map((c) => `          <tr>
            <td><a href="/admin/clients/${esc(c.client_id)}"><strong>${esc(c.name)}</strong></a>
              ${usableEmail(c.email) ? '' : ' <span class="muted">(no email)</span>'}</td>
            <td>${esc(c.stand_number)}</td>
            <td>${esc(money(c.balance_cents))}</td>
            <td>${c.last_payment_date ? esc(formatDate(c.last_payment_date)) : '<span class="muted">never</span>'}</td>
          </tr>`).join('\n')
    : '          <tr><td colspan="4">No overdue payments found.</td></tr>';

  return `  <section class="container inner-page">
    <div class="dashboard-top">
      <div>
        <span class="eyebrow dark">REMINDERS</span>
        <h1>Payment reminders</h1>
        <p class="muted">Clients with an outstanding balance who have not paid for more than 30 days.</p>
      </div>
    </div>

    ${notice ? `<p class="notice success">${esc(notice)}</p>` : ''}
    ${error ? `<p class="notice error">${esc(error)}</p>` : ''}

    <div class="client-card">
      <h2>Automated Reminders</h2>
      <p class="field-hint" style="margin-bottom:14px">Running the check emails each client below once.
        A client with no real address is marked and skipped.</p>

      <table class="portal-table">
        <caption>${overdue.length} client${overdue.length === 1 ? '' : 's'} overdue</caption>
        <thead>
          <tr><th scope="col">Name</th><th scope="col">Stand</th>
              <th scope="col">Balance</th><th scope="col">Last payment</th></tr>
        </thead>
        <tbody>
${rows}
        </tbody>
      </table>

      <p style="margin-top:16px">
        ${canRun
    ? `<form method="post" action="/admin/reminders/run" class="inline-form"
               data-confirm="Email ${sendable} client(s) a payment reminder now?">
             <input type="hidden" name="csrf" value="${esc(csrf)}">
             <button class="btn primary" type="submit">Run Reminder Check</button>
           </form>`
    : '<span class="muted">Only an Administrator can send reminders.</span>'}
      </p>
    </div>
  </section>`;
}

/* ── Projects: budgets and cost tracking ─────────────────────────────────
   Rendered as a section on the existing Projects pages rather than at new
   URLs: /admin/projects already lists the developments, and a budget belongs
   to a development. */

/** KPI + table of every project's budget, spend and remaining. */
function renderProjectBudgets({ projects = [], user, csrf, notice = '', error = '' }) {
  const totalBudget = projects.reduce((s2, p2) => s2 + (p2.budget_cents || 0), 0);
  const totalSpent = projects.reduce((s2, p2) => s2 + (p2.spent_cents || 0), 0);

  const rows = projects.length
    ? projects.map((p2) => {
      const over = (p2.remaining_cents || 0) < 0;
      return `          <tr>
            <td><a href="/admin/projects/${esc(p2.id)}"><strong>${esc(p2.name)}</strong></a></td>
            <td>${esc(p2.location)}</td>
            <td>${esc(money(p2.budget_cents))}</td>
            <td>${esc(money(p2.spent_cents))}</td>
            <td>${over
    ? `<span class="status open">${esc(money(Math.abs(p2.remaining_cents)))} over</span>`
    : esc(money(p2.remaining_cents))}</td>
            <td><span class="status">${esc(p2.status)}</span></td>
          </tr>`;
    }).join('\n')
    : '          <tr><td colspan="6">No projects yet.</td></tr>';

  return `    <div class="client-card" style="margin-top:20px">
      <h2>Projects &amp; Cost Tracking</h2>

      ${notice ? `<p class="notice success">${esc(notice)}</p>` : ''}
      ${error ? `<p class="notice error">${esc(error)}</p>` : ''}

      <div class="portal-stat-grid">
        <div class="portal-stat"><small>Total budget allocated</small><strong>${esc(money(totalBudget))}</strong></div>
        <div class="portal-stat"><small>Total spent</small><strong>${esc(money(totalSpent))}</strong></div>
        <div class="portal-stat"><small>Remaining</small><strong>${esc(money(totalBudget - totalSpent))}</strong></div>
      </div>

      <table class="portal-table" style="margin-top:18px">
        <caption>Budget against recorded cost, per development</caption>
        <thead>
          <tr><th scope="col">Project</th><th scope="col">Location</th><th scope="col">Budget</th>
              <th scope="col">Spent</th><th scope="col">Remaining</th><th scope="col">Status</th></tr>
        </thead>
        <tbody>
${rows}
        </tbody>
      </table>
    </div>`;
}

/** Budget, spend, the cost form and the cost ledger for one project. */
function renderProjectBudget({ project, user, csrf, notice = '', error = '', values = {} }) {
  const v = (k) => esc(values[k] == null ? '' : values[k]);

  const rows = project.costs.length
    ? project.costs.map((c) => `          <tr>
            <td>${esc(formatDate(c.date))}</td>
            <td>${esc(c.description)}</td>
            <td>${esc(money(c.amount_cents))}</td>
            <td class="actions">
              <form method="post" action="/admin/projects/${esc(project.id)}/costs/${esc(c.id)}/delete"
                    class="inline-form" data-confirm="Delete this cost? It cannot be undone.">
                <input type="hidden" name="csrf" value="${esc(csrf)}">
                <button class="link-danger" type="submit">Delete</button>
              </form>
            </td>
          </tr>`).join('\n')
    : '          <tr><td colspan="4">No costs recorded yet.</td></tr>';

  const over = project.remaining_cents < 0;

  return `  <section class="container inner-page">
    <p><a class="text-btn" href="/admin/projects/${esc(project.id)}">&larr; Back to Project</a></p>

    <div class="dashboard-top">
      <div>
        <span class="eyebrow dark">PROJECT</span>
        <h1>${esc(project.name)}</h1>
        <p class="muted">Budget and recorded costs for ${esc(project.name)}.</p>
      </div>
    </div>

    <div class="client-card">
      <h2>Budget &amp; Costs</h2>

      ${notice ? `<p class="notice success">${esc(notice)}</p>` : ''}
      ${error ? `<p class="notice error">${esc(error)}</p>` : ''}

      <div class="portal-stat-grid">
        <div class="portal-stat"><small>Budget</small><strong>${esc(money(project.budget_cents))}</strong></div>
        <div class="portal-stat"><small>Total spent</small><strong>${esc(money(project.spent_cents))}</strong></div>
        <div class="portal-stat"><small>${over ? 'Over budget by' : 'Remaining'}</small><strong>${esc(money(Math.abs(project.remaining_cents)))}</strong></div>
      </div>

      <h3 style="margin-top:20px">Budget</h3>
      <form method="post" action="/admin/projects/${esc(project.id)}/budget" class="inline-form">
        <input type="hidden" name="csrf" value="${esc(csrf)}">
        <label for="pc-budget">Total budget (US$)</label>
        <input id="pc-budget" name="budget" type="text" inputmode="decimal"
               placeholder="e.g. 250000.00" value="${esc((project.budget_cents / 100).toFixed(2))}">
        <button class="btn primary" type="submit">Save budget</button>
      </form>

      <h3 style="margin-top:24px">Record a cost</h3>
      <form method="post" action="/admin/projects/${esc(project.id)}/costs">
        <input type="hidden" name="csrf" value="${esc(csrf)}">
        <label for="pc-desc">Description</label>
        <input id="pc-desc" name="description" type="text" maxlength="200" required value="${v('description')}">
        <label for="pc-amount">Amount (US$)</label>
        <input id="pc-amount" name="amount" type="text" inputmode="decimal" placeholder="e.g. 1200.00" required value="${v('amount')}">
        <label for="pc-date">Date</label>
        <input id="pc-date" name="date" type="date" value="${v('date') || esc(todayIso())}">
        <button class="btn primary" type="submit">Record cost</button>
      </form>

      <h3 style="margin-top:24px">Costs</h3>
      <table class="portal-table">
        <caption>Every cost recorded against ${esc(project.name)}</caption>
        <thead>
          <tr><th scope="col">Date</th><th scope="col">Description</th><th scope="col">Amount</th><th scope="col">Actions</th></tr>
        </thead>
        <tbody>
${rows}
        </tbody>
      </table>
    </div>`;
}

/* ── Activity logs ──────────────────────────────────────────────────────── */
function renderActivityLogs({ logs = [], agents = [], user, csrf,
  agentId = null, sortOrder = 'DESC', date = '', today = '',
  showBoards = false, topSales = [], salesPeriod = 'all', overdueByAgent = [],
  meetingTargets = [], meetings = [], fixedBranchName = null,
  notice = '', error = '' }) {
  /* Existing feedback, then the form to add more. The reveal is a <details>
     rather than a script, for the same reason as everywhere else: script-src
     'self' drops inline handlers without an error.
     The hidden fields carry the current day, agent and order, so saving a
     comment returns the office to the view they were reading. */
  const commentsFor = (g) => {
    const existing = (g.comments || []).map((c) => `            <div class="notice info" style="margin:8px 0 0">
              <strong>Admin Feedback</strong>
              <span class="muted">&middot; ${esc(formatDate(c.created_at))}${c.admin_name
    ? ` &middot; ${esc(c.admin_name)}` : ''}</span><br>
              ${esc(c.comment_text)}
            </div>`).join('\n');

    return `${existing}
            <details style="margin-top:8px">
              <summary class="text-btn">Add Comment</summary>
              <form method="post" action="/admin/activity-logs/${esc(g.id)}/comment"
                    style="margin-top:8px;min-width:240px">
                <input type="hidden" name="csrf" value="${esc(csrf)}">
                <input type="hidden" name="date" value="${esc(date)}">
                ${agentId ? `<input type="hidden" name="agent" value="${esc(agentId)}">` : ''}
                ${sortOrder === 'ASC' ? '<input type="hidden" name="sort" value="asc">' : ''}
                <label for="c-${esc(g.id)}">Comment</label>
                <input id="c-${esc(g.id)}" name="commentText" type="text" maxlength="1000" required>
                <button class="btn primary" type="submit">Save comment</button>
              </form>
            </details>`;
  };

  const rows = logs.length ? logs.map((g) => `          <tr>
            <td>${esc(formatDate(g.created_at))}</td>
            <td>${esc(g.agent_name)}</td>
            <td><div class="rich-text">${logBody(g.log_text)}</div>${commentsFor(g)}</td>
          </tr>`).join('\n')
    : '          <tr><td colspan="3">No activity reported on this date.</td></tr>';

  const agentOptions = agents.map((a) =>
    `          <option value="${esc(a.id)}"${String(a.id) === String(agentId) ? ' selected' : ''}>${esc(a.name)}</option>`).join('\n');

  return `  <section class="container inner-page">
    <div class="dashboard-top">
      <div>
        <span class="eyebrow dark">ACTIVITY</span>
        <h1>Activity Logs</h1>
        <p class="muted">Every update the sales team has posted from their staff dashboard,
          one day at a time.</p>
      </div>
    </div>

    <!-- One day at a time, using the browser's own date picker. The agent and
         sort choices are carried through as hidden fields so changing the date
         does not silently drop them. -->
    <form method="get" action="/admin/activity-logs" class="filters">
      <div class="field">
        <label for="f-date">Filter by date</label>
        <input id="f-date" type="date" name="date" value="${esc(date)}"${today
    ? ` max="${esc(today)}"` : ''}>
      </div>
      <div class="field">
        <label for="f-agent">Agent</label>
        <select id="f-agent" name="agent">
          <option value="">All agents</option>
${agentOptions}
        </select>
      </div>
      <div class="field">
        <label for="f-sort">Sort by date</label>
        <select id="f-sort" name="sort">
          <option value="desc"${sortOrder === 'ASC' ? '' : ' selected'}>Newest first</option>
          <option value="asc"${sortOrder === 'ASC' ? ' selected' : ''}>Oldest first</option>
        </select>
      </div>
      <button class="btn primary" type="submit">View</button>
      ${agentId || sortOrder === 'ASC' || (today && date !== today)
    ? `<a class="btn outline" href="/admin/activity-logs">Today</a>` : ''}
    </form>

    
    ${showBoards ? `    <div class="client-grid" style="grid-template-columns:repeat(auto-fit, minmax(320px, 1fr));margin:24px 0">
      <div class="client-card">
        <h3>Top Sales Agents</h3>
        <div class="tabs" style="padding-bottom:0;border-bottom:0;margin:10px 0 8px">
          <a href="/admin/activity-logs?sales_period=all"   ${salesPeriod === 'all'   ? 'aria-current="page"' : ''}>All Time</a>
          <a href="/admin/activity-logs?sales_period=month" ${salesPeriod === 'month' ? 'aria-current="page"' : ''}>This Month</a>
          <a href="/admin/activity-logs?sales_period=week"  ${salesPeriod === 'week'  ? 'aria-current="page"' : ''}>This Week</a>
        </div>
        <p class="field-hint" style="margin-bottom:12px">${salesPeriod === 'all'
    ? 'Stands sold, all time.' : salesPeriod === 'month'
      ? 'Stands sold this month.' : 'Stands sold in the last 7 days.'}</p>
        ${topSales.length
    ? `<ol style="margin:0;padding-left:20px">
          ${topSales.map((r, i) => `<li style="margin-bottom:6px${i === 0 ? ';font-weight:700;color:var(--gold)' : ''}">
            ${esc(r.name)} &mdash; ${esc(r.sales)} sale${r.sales === 1 ? '' : 's'}</li>`).join('\n          ')}
        </ol>`
    : '<p class="muted">No sales recorded in this period.</p>'}
      </div>

      <div class="client-card">
        <h3>Most Overdue Follow-ups</h3>
        <p class="field-hint" style="margin-bottom:12px">Open leads past their follow-up date,
          most overdue first.</p>
        ${overdueByAgent.length
    ? `<ol style="margin:0;padding-left:20px">
          ${overdueByAgent.map((r) => `<li style="margin-bottom:8px">
            ${esc(r.agent_name)} &mdash; ${esc(r.overdue)} overdue
            <details style="margin-top:4px"><summary class="text-btn" style="cursor:pointer">View records</summary>
              <ul style="margin:6px 0 0 0;padding-left:18px;font-size:.9rem">
                ${r.records.map((x) => `<li>${esc(x.full_name)}${x.phone ? ` &middot; ${esc(x.phone)}` : ''}
                  &middot; due ${esc(formatDate(x.follow_up_date))} &middot; ${esc(x.status)}</li>`).join('\n                ')}
              </ul>
            </details>
          </li>`).join('\n          ')}
        </ol>`
    : '<p class="notice success" style="margin:0;font-size:1rem">No overdue follow-ups.</p>'}
      </div>
    </div>` : ''}

<h3>Activity for ${esc(date)}</h3>

    ${notice ? `<p class="notice success">${esc(notice)}</p>` : ''}
    ${error ? `<p class="notice error">${esc(error)}</p>` : ''}

    <div class="client-card">
      <table class="portal-table">
        <caption>Activity log — ${esc(logs.length)} ${logs.length === 1 ? 'entry' : 'entries'}</caption>
        <thead>
          <tr>
            <th scope="col">Date</th>
            <th scope="col">Agent</th>
            <th scope="col">Update</th>
          </tr>
        </thead>
        <tbody>
${rows}
        </tbody>
      </table>
    </div>

    <div class="client-card" style="margin-top:24px">
      <h3>Schedule a Meeting</h3>
      <p class="field-hint">Sends the agent a secure link to the portal. Only the
        meeting URL you paste here is stored &mdash; no calendar or video service is connected.</p>

      <form method="post" action="/admin/meetings">
        <input type="hidden" name="csrf" value="${esc(csrf)}">

        <div class="field">
          <label for="m-title">Title</label>
          <input id="m-title" name="title" type="text" required maxlength="120"
                 placeholder="Site visit, contract signing...">
        </div>

        <div class="field">
          <label for="m-target">Choose attendee (Agent or Admin)</label>
          <select id="m-target" name="target" required>
            <option value="">Choose who the meeting is with</option>
${meetingTargets.map((t) => `            <option value="${esc(t.type)}:${esc(t.id)}">${esc(t.name)}${t.label ? ` &mdash; ${esc(t.label)}` : ''}</option>`).join('\n')}
          </select>
        </div>

        <div class="field">
          <label for="m-platform">Platform</label>
          <select id="m-platform" name="platform">
            <option value="Zoom">Zoom</option>
            <option value="Google Meet">Google Meet</option>
            <option value="Other">Other</option>
          </select>
        </div>

        <div class="field">
          <label for="m-link">Meeting link</label>
          <input id="m-link" name="meetingLink" type="url" maxlength="400"
                 placeholder="https://zoom.us/j/...">
        </div>

        <div class="field">
          <label for="m-when">Date and time</label>
          <input id="m-when" name="scheduledAt" type="datetime-local" required>
        </div>

        ${fixedBranchName
    ? `<p class="field-hint">Targets are limited to ${esc(fixedBranchName)}, your branch.</p>`
    : ''}

        <button class="btn primary" type="submit">Schedule meeting and notify</button>
      </form>

      ${meetings.length ? `<h4 style="margin-top:24px">Recently scheduled</h4>
      <table class="portal-table">
        <thead><tr><th>When</th><th>Title</th><th>With</th><th>Platform</th></tr></thead>
        <tbody>
${meetings.slice(0, 10).map((m) => `          <tr>
            <td>${esc(m.scheduled_at)}</td>
            <td>${esc(m.title)}</td>
            <td>${esc(m.target_name || 'Unknown')}</td>
            <td>${esc(m.platform || '')}</td>
          </tr>`).join('\n')}
        </tbody>
      </table>` : ''}
    </div>
  </section>`;
}

function renderPropertyEdit({ stand, projects, user, csrf, notice = '', error = '',
  canModify = true, fixedBranchName = null }) {
  const canDelete = canModify && stand.sale_count === 0;

  return `  <section class="container inner-page">
    <p><a class="text-btn" href="/admin/properties">&larr; All properties</a></p>

    <div class="dashboard-top">
      <div>
        <span class="eyebrow dark">PROPERTY</span>
        <h1>${esc(stand.stand_number)}</h1>
        <p class="muted">${esc(stand.project_name)} &middot; ${esc(stand.size_sqm)}m&sup2; &middot; ${statusTag(stand.status)}</p>
      </div>
    </div>

    ${notice ? `<p class="notice success">${esc(notice)}</p>` : ''}
    ${error ? `<p class="notice error">${esc(error)}</p>` : ''}

    <div class="client-card">
      <h2>Property details</h2>
      ${canModify ? '' : `<p class="field-hint">Your role can add new properties but not change an
        existing one, so this card is read-only.</p>`}
      <form method="post" action="/admin/properties/${esc(stand.id)}" class="payment-form">
        <input type="hidden" name="csrf" value="${esc(csrf)}">
${propertyFields({ stand, projects, csrf, fixedBranchName })}
      </form>
    </div>

    <div class="client-card" style="margin-top:20px">
      <h2>Remove this property</h2>
      ${canDelete
    ? `<p class="muted">This property has no sales against it, so it can be removed safely.</p>
      <form method="post" action="/admin/properties/${esc(stand.id)}/delete" class="inline-form"
            data-confirm="Delete ${esc(stand.stand_number)}? This cannot be undone.">
        <input type="hidden" name="csrf" value="${esc(csrf)}">
        <button class="link-danger" type="submit">Delete property</button>
      </form>`
    : `<p class="notice info">This property has ${esc(stand.sale_count)} sale recorded against it, so it
        cannot be deleted — removing it would orphan a client's purchase, their payments and the
        sales analytics. Mark it <strong>Sold</strong> instead, or cancel the sale first.</p>`}
    </div>
  </section>`;
}

/**
 * "25 Properties | 18 Available | 5 Sold | 2 Reserved"
 *
 * Counted from the properties themselves on every render, so it can never
 * disagree with the list underneath it.
 */
function propertyBreakdown(p) {
  const n = (v) => Number(v) || 0;
  const parts = [
    `${n(p.property_count)} ${n(p.property_count) === 1 ? 'Property' : 'Properties'}`,
    `${n(p.available_count)} Available`,
    `${n(p.sold_count)} Sold`,
    `${n(p.reserved_count)} Reserved`
  ];
  if (n(p.on_hold_count)) parts.push(`${n(p.on_hold_count)} On hold`);
  return parts.join(' | ');
}

/* ── Developments (projects) ────────────────────────────────────────────── */

function projectFields({ project = {}, csrf }) {
  return `        <div class="field">
          <label for="pr-name">Name</label>
          <input id="pr-name" name="name" type="text" value="${esc(project.name || '')}" required maxlength="80">
          <p class="field-hint">Shown on the website, in the client portal and throughout the sales analytics.</p>
        </div>
        <div class="field">
          <label for="pr-location">Location</label>
          <input id="pr-location" name="location" type="text" value="${esc(project.location || '')}" required maxlength="120">
        </div>
        <div class="field">
          <label for="pr-type">Type</label>
          <select id="pr-type" name="type" required>
${optionsFrom(PROPERTY_TYPES, project.type)}
          </select>
        </div>
        <div class="field">
          <label for="pr-status">Status</label>
          <select id="pr-status" name="status" required>
${optionsFrom(PROJECT_STATUSES, project.status)}
          </select>
        </div>
        <div class="field">
          <label for="pr-image">Photograph URL</label>
          <input id="pr-image" name="imageUrl" type="text" value="${esc(project.image_url || '')}" maxlength="400" placeholder="https://...">
        </div>
        <div class="field">
          <label for="pr-soldout">Availability</label>
          <label class="check-inline"><input id="pr-soldout" name="soldOut" type="checkbox"${project.sold_out ? ' checked' : ''}>
            <span>Sold out &mdash; no stands remaining</span></label>
          <p class="field-hint">Stamps the development as sold out on the website and removes its
            stands from the available properties list.</p>
        </div>
        <div class="field field-wide">
          <label for="pr-description">Short description</label>
          <textarea id="pr-description" name="description" rows="4" maxlength="2000">${esc(project.description || '')}</textarea>
          <p class="field-hint">One or two sentences. Used on the card in the developments list.</p>
        </div>
        <div class="field field-wide">
          <label for="pr-long">Full overview</label>
          <textarea id="pr-long" name="longDescription" rows="6" maxlength="8000" placeholder="The longer write-up shown on this development's own page.">${esc(project.long_description || '')}</textarea>
          <p class="field-hint">Shown under "About" on the development's page. Leave a blank line
            between paragraphs.</p>
        </div>
        <div class="field field-wide">
          <label for="pr-features">Main features (one per line)</label>
          <textarea id="pr-features" name="features" rows="4" maxlength="4000" placeholder="Location: positioned next to ...">${esc(project.features || '')}</textarea>
          <p class="field-hint">Each line becomes a bullet. Start a line with a word and a colon
            &mdash; "Location: &hellip;" &mdash; to show it as a heading.</p>
        </div>
        <div class="field field-submit">
          <button class="btn primary" type="submit">Save development</button>
        </div>`;
}

function renderProjects({ projects, user, csrf, notice = '', error = '' }) {
  const rows = projects.length ? projects.map((p) => `        <tr>
          <td><a href="/admin/projects/${esc(p.id)}"><strong>${esc(p.name)}</strong></a></td>
          <td>${esc(p.location)}</td>
          <td>${esc(p.status)}</td>
          <td>${p.sold_out
    ? '<span class="tag tag-refund">Sold out</span>'
    : '<span class="tag tag-deposit">Selling</span>'}</td>
          <td>${p.coming_soon
    ? '<span class="tag tag-installment">Coming soon</span>'
    : '<span class="muted">&mdash;</span>'}</td>
          <td class="breakdown">${esc(propertyBreakdown(p))}</td>
          <td>
            <a class="text-btn" href="/admin/projects/${esc(p.id)}">Open</a>
            &middot;
            <form method="post" action="/admin/projects/${esc(p.id)}/sold-out" class="inline-form">
              <input type="hidden" name="csrf" value="${esc(csrf)}">
              <input type="hidden" name="soldOut" value="${p.sold_out ? '0' : '1'}">
              <button class="text-btn" type="submit">${p.sold_out ? 'Mark selling again' : 'Mark sold out'}</button>
            </form>
            &middot;
            <form method="post" action="/admin/projects/${esc(p.id)}/coming-soon" class="inline-form">
              <input type="hidden" name="csrf" value="${esc(csrf)}">
              <input type="hidden" name="comingSoon" value="${p.coming_soon ? '0' : '1'}">
              <button class="text-btn" type="submit">${p.coming_soon ? 'Clear coming soon' : 'Mark coming soon'}</button>
            </form>
            &middot;
            <form method="post" action="/admin/projects/${esc(p.id)}/delete" class="inline-form"
                  data-confirm="Are you sure? This will delete all associated properties.">
              <input type="hidden" name="csrf" value="${esc(csrf)}">
              <button class="link-danger" type="submit">Delete</button>
            </form>
          </td>
        </tr>`).join('\n')
    : '        <tr><td colspan="7">No developments yet.</td></tr>';

  return `  <section class="container inner-page">
    <div class="dashboard-top">
      <div>
        <span class="eyebrow dark">DEVELOPMENTS</span>
        <h1>Projects</h1>
        <p class="muted">Edit a development's name and details, and the progress timeline clients
          see in their portal.</p>
      </div>
    </div>

    ${notice ? `<p class="notice success">${esc(notice)}</p>` : ''}
    ${error ? `<p class="notice error">${esc(error)}</p>` : ''}

    <div class="client-card">
      <table class="portal-table">
        <caption>Every development and its progress steps</caption>
        <thead>
          <tr>
            <th scope="col">Development</th><th scope="col">Location</th>
            <th scope="col">Build status</th><th scope="col">Availability</th>
            <th scope="col">Announcement</th>
            <th scope="col">Properties</th><th scope="col">Actions</th>
          </tr>
        </thead>
        <tbody>
${rows}
        </tbody>
      </table>
      <p class="field-hint" style="margin-top:12px">Open a development to rename it or edit its details.</p>
    </div>

    <div class="client-card" style="margin-top:20px">
      <h2>Add a development</h2>
      <form method="post" action="/admin/projects" class="payment-form">
        <input type="hidden" name="csrf" value="${esc(csrf)}">
${projectFields({ project: { type: 'Residential', status: 'Development' }, csrf })}
      </form>
    </div>
  </section>`;
}

function renderProjectDetail({ project, stands = [], pricing = [], steps, user, csrf,
  extra = '',
  notice = '', error = '' }) {
  /* The published price list. Amounts stay as typed text because the list
     legitimately contains ranges. */
  const priceRows = pricing.length ? pricing.map((r) => `      <div class="progress-edit">
        <form method="post" action="/admin/projects/${esc(project.id)}/pricing/${esc(r.id)}" class="progress-row">
          <input type="hidden" name="csrf" value="${esc(csrf)}">
          <label class="sr-only" for="ps-${esc(r.id)}">Stand size</label>
          <input id="ps-${esc(r.id)}" name="sizeLabel" type="text" value="${esc(r.size_label)}" required maxlength="60">
          <label class="sr-only" for="pc-${esc(r.id)}">Cash price</label>
          <input id="pc-${esc(r.id)}" name="cash" type="text" value="${esc(r.cash || '')}" placeholder="cash" maxlength="40">
          <label class="sr-only" for="pk-${esc(r.id)}">Credit price</label>
          <input id="pk-${esc(r.id)}" name="credit" type="text" value="${esc(r.credit || '')}" placeholder="credit" maxlength="40">
          <label class="sr-only" for="pd-${esc(r.id)}">Minimum deposit</label>
          <input id="pd-${esc(r.id)}" name="deposit" type="text" value="${esc(r.deposit || '')}" placeholder="deposit" maxlength="40">
          <button class="btn outline" type="submit">Save</button>
        </form>
        <form method="post" action="/admin/projects/${esc(project.id)}/pricing/${esc(r.id)}/delete"
              class="inline-form" data-confirm="Delete this price row?">
          <input type="hidden" name="csrf" value="${esc(csrf)}">
          <button class="link-danger" type="submit">Delete</button>
        </form>
      </div>`).join('\n')
    : '      <p class="muted">No price list yet.</p>';

  /* Every property belonging to this development. One development, many
     properties — this list is the whole point of the parent record. */
  const propertyRows = stands.length ? stands.map((s) => `          <tr>
            <td><a href="/admin/properties/${esc(s.id)}"><strong>${esc(s.stand_number)}</strong></a></td>
            <td>${esc(s.size_sqm)}m&sup2;</td>
            <td>${esc(s.type)}</td>
            <td>${s.price_cents == null
    ? '<span class="muted">on request</span>'
    : esc(moneyIn(s.price_cents, s.currency))}</td>
            <td>${statusTag(s.status)}</td>
            <td>${s.sale_count ? `${esc(s.sale_count)} sale` : '&mdash;'}</td>
            <td><a class="text-btn" href="/admin/properties/${esc(s.id)}">Edit</a></td>
          </tr>`).join('\n')
    : '          <tr><td colspan="7">No properties in this development yet. Add the first one below.</td></tr>';

  const stepRows = steps.length ? steps.map((s) => `      <div class="progress-edit">
        <form method="post" action="/admin/projects/${esc(project.id)}/progress/${esc(s.id)}" class="progress-row">
          <input type="hidden" name="csrf" value="${esc(csrf)}">
          <label class="sr-only" for="label-${esc(s.id)}">Label for step ${esc(s.position)}</label>
          <input id="label-${esc(s.id)}" name="label" type="text" value="${esc(s.label)}" required maxlength="120">
          <label class="sr-only" for="state-${esc(s.id)}">State for ${esc(s.label)}</label>
          <select id="state-${esc(s.id)}" name="state">
${stateOptions(s.state)}
          </select>
          <button class="btn outline" type="submit">Save</button>
        </form>
        <form method="post" action="/admin/projects/${esc(project.id)}/progress/${esc(s.id)}/delete"
              class="inline-form" data-confirm="Delete this step?">
          <input type="hidden" name="csrf" value="${esc(csrf)}">
          <button class="link-danger" type="submit">Delete</button>
        </form>
      </div>`).join('\n')
    : '      <p class="muted">No progress steps yet.</p>';

  return `  <section class="container inner-page">
    <p><a class="text-btn" href="/admin/projects">&larr; All projects</a></p>
    <p style="margin-top:10px"><a class="btn primary" href="/admin/projects/${esc(project.id)}/budget">Manage Budget &amp; Costs &rarr;</a></p>

    <div class="dashboard-top">
      <div>
        <span class="eyebrow dark">DEVELOPMENT</span>
        <h1>${esc(project.name)}</h1>
        <p class="muted">${esc(project.location)} &middot; ${esc(project.status)}</p>
      </div>
    </div>

    ${notice ? `<p class="notice success">${esc(notice)}</p>` : ''}
    ${error ? `<p class="notice error">${esc(error)}</p>` : ''}

    <div class="client-card">
      <h2>Development details</h2>
      <p class="field-hint">Renaming a development updates the website, the client portal and every
        sales report at once — the analytics read the name, not a copy of it.</p>
      <form method="post" action="/admin/projects/${esc(project.id)}" class="payment-form">
        <input type="hidden" name="csrf" value="${esc(csrf)}">
${projectFields({ project, csrf })}
      </form>
    </div>

    <div class="client-card" style="margin-top:20px">
      <h2>Stand sizes and pricing</h2>
      <p class="field-hint">The published price list shown on this development's own page. Amounts
        are free text, so a range such as &ldquo;&dollar;2,000 &ndash; &dollar;4,000&rdquo; is fine.</p>
${priceRows}

      <h3 style="margin-top:24px">Add a price row</h3>
      <form method="post" action="/admin/projects/${esc(project.id)}/pricing" class="payment-form">
        <input type="hidden" name="csrf" value="${esc(csrf)}">
        <div class="field">
          <label for="new-size">Stand size</label>
          <input id="new-size" name="sizeLabel" type="text" placeholder="200 sqm" required maxlength="60">
        </div>
        <div class="field">
          <label for="new-cash">Cash price</label>
          <input id="new-cash" name="cash" type="text" placeholder="$5,500" maxlength="40">
        </div>
        <div class="field">
          <label for="new-credit">Credit price</label>
          <input id="new-credit" name="credit" type="text" placeholder="$6,500" maxlength="40">
        </div>
        <div class="field">
          <label for="new-deposit">Minimum deposit</label>
          <input id="new-deposit" name="deposit" type="text" placeholder="$3,000" maxlength="40">
        </div>
        <div class="field field-submit">
          <button class="btn primary" type="submit">Add price row</button>
        </div>
      </form>
    </div>

    <div class="client-card" style="margin-top:20px">
      <h2>Properties in this development</h2>
      <p class="field-hint">${esc(propertyBreakdown(project))}</p>
      <table class="portal-table">
        <caption>Every individual property belonging to ${esc(project.name)}</caption>
        <thead>
          <tr>
            <th scope="col">Stand No.</th><th scope="col">Size</th><th scope="col">Type</th>
            <th scope="col">Price</th><th scope="col">Status</th><th scope="col">Sales</th>
            <th scope="col">Actions</th>
          </tr>
        </thead>
        <tbody>
${propertyRows}
        </tbody>
      </table>
    </div>

    <div class="client-card" style="margin-top:20px">
      <h2>Add a property to ${esc(project.name)}</h2>
      <p class="field-hint">This adds one more individual property. The development already exists,
        so it is not created again.</p>
      <form method="post" action="/admin/properties" class="payment-form">
        <input type="hidden" name="csrf" value="${esc(csrf)}">
        <input type="hidden" name="returnTo" value="development">
${propertyFields({
    stand: { project_id: project.id, status: 'Available', type: 'Residential', currency: 'US$' },
    projects: [project],
    csrf
  })}
      </form>
    </div>

    <div class="client-card" style="margin-top:20px">
      <h2>Timeline</h2>
      <p class="field-hint">Steps appear in this order in the client's portal.</p>
${stepRows}
    </div>

    <div class="client-card" style="margin-top:20px">
      <h2>Add a step</h2>
      <form method="post" action="/admin/projects/${esc(project.id)}/progress" class="progress-row">
        <input type="hidden" name="csrf" value="${esc(csrf)}">
        <label class="sr-only" for="newLabel">New step label</label>
        <input id="newLabel" name="label" type="text" required maxlength="120" placeholder="e.g. Roads and drainage">
        <label class="sr-only" for="newState">New step state</label>
        <select id="newState" name="state">
${stateOptions('pending')}
        </select>
        <button class="btn primary" type="submit">Add step</button>
      </form>
    </div>
${extra}
  </section>`;
}

/* ── Site content ───────────────────────────────────────────────────────── */

function renderContentIndex({ pages, user, csrf }) {
  const cards = pages.map((p) => `      <article class="client-card">
        <h2><a href="/admin/content/${esc(p.key)}">${esc(p.label)}</a></h2>
        <p class="muted">${esc(p.file)} &middot; ${esc(p.sections)} section${p.sections === 1 ? '' : 's'}</p>
        <a class="btn outline" href="/admin/content/${esc(p.key)}">Edit ${esc(p.label.toLowerCase())}</a>
      </article>`).join('\n');

  return `  <section class="container inner-page">
    <div class="dashboard-top">
      <div>
        <span class="eyebrow dark">CONTENT</span>
        <h1>Site content</h1>
        <p class="muted">Everything on the public pages, edited here. Changes appear immediately.</p>
      </div>
      <a class="btn primary" href="/admin/settings">Site settings &amp; logo</a>
    </div>

    <div class="content-grid">
${cards}
    </div>
  </section>`;
}

/** One input, bound to a form declared elsewhere on the page. */
function fieldInput(sectionKey, item, field, value, formId) {
  const name = `f:${sectionKey}:${item}:${field.key}`;
  const id = `${formId}-${field.key}-${item}`;
  const label = `        <label for="${id}">${esc(field.label)}</label>`;
  const multiline = field.type === 'textarea' || field.type === 'lines';

  if (multiline) {
    const rows = field.type === 'lines' ? 5 : 3;
    return `${label}
        <textarea id="${id}" name="${esc(name)}" form="${esc(formId)}" rows="${rows}">${esc(value)}</textarea>`;
  }
  return `${label}
        <input id="${id}" name="${esc(name)}" form="${esc(formId)}" type="text" value="${esc(value)}">`;
}

function renderContentPage({ page, sections, pages, user, csrf, notice = '', error = '' }) {
  const tabs = pages.map((p) =>
    `      <a href="/admin/content/${esc(p.key)}"${p.key === page.key ? ' aria-current="page"' : ''}>${esc(p.label)}</a>`
  ).join('\n');

  /* Forms are declared empty and referenced by id from the inputs and buttons
     they belong to. That avoids nesting one form inside another, which the
     add/delete controls would otherwise require. */
  const forms = [];
  const body = sections.map((s) => {
    const saveId = `save-${s.key}`;
    forms.push(`    <form id="${esc(saveId)}" method="post" action="/admin/content/${esc(page.key)}/save"></form>`);
    forms.push(`    <input type="hidden" name="csrf" value="${esc(csrf)}" form="${esc(saveId)}">`);

    let items = '';

    if (s.repeat) {
      items = s.items.map((it) => {
        const delId = `del-${s.key}-${it.item}`;
        forms.push(`    <form id="${esc(delId)}" method="post" action="/admin/content/${esc(page.key)}/${esc(s.key)}/${esc(it.item)}/delete"></form>`);
        forms.push(`    <input type="hidden" name="csrf" value="${esc(csrf)}" form="${esc(delId)}">`);

        const fields = s.fields.map((f) => fieldInput(s.key, it.item, f, it.values[f.key], saveId)).join('\n');
        return `      <fieldset class="content-item">
        <legend>Item ${esc(it.item)}</legend>
${fields}
        <button class="link-danger" type="submit" form="${esc(delId)}"
                onclick="return confirm('Delete item ${esc(it.item)} from ${esc(s.label)}?');">Delete this item</button>
      </fieldset>`;
      }).join('\n');

      const addId = `add-${s.key}`;
      forms.push(`    <form id="${esc(addId)}" method="post" action="/admin/content/${esc(page.key)}/${esc(s.key)}/add"></form>`);
      forms.push(`    <input type="hidden" name="csrf" value="${esc(csrf)}" form="${esc(addId)}">`);

      if (!s.items.length) items = '      <p class="muted">No items yet. Add one below.</p>';

      items += `
      <button class="btn outline" type="submit" form="${esc(addId)}">Add another item</button>`;
    } else {
      items = s.fields.map((f) => fieldInput(s.key, 0, f, s.values[f.key], saveId)).join('\n');
    }

    return `    <div class="client-card" style="margin-top:20px">
      <h2>${esc(s.label)}</h2>
${items}
      <p style="margin-top:16px"><button class="btn primary" type="submit" form="${esc(saveId)}">Save ${esc(s.label)}</button></p>
    </div>`;
  }).join('\n');

  return `  <section class="container inner-page">
${forms.join('\n')}

    <p><a class="text-btn" href="/admin/content">&larr; All content</a></p>

    <div class="dashboard-top">
      <div>
        <span class="eyebrow dark">CONTENT</span>
        <h1>${esc(page.label)}</h1>
        <p class="muted">Saved section by section. Changes show on the site immediately.</p>
      </div>
    </div>

    <div class="tabs">
${tabs}
    </div>

    ${notice ? `<p class="notice success">${esc(notice)}</p>` : ''}
    ${error ? `<p class="notice error">${esc(error)}</p>` : ''}

${body}
  </section>`;
}

/* ── Site settings and logo ─────────────────────────────────────────────── */

function renderSettings({ schema, values, logo, user, csrf, notice = '', error = '' }) {
  const fields = schema.map((s) => `        <label for="s-${esc(s.key)}">${esc(s.label)}</label>
        <input id="s-${esc(s.key)}" name="s:${esc(s.key)}" type="text" value="${esc(values[s.key] ?? '')}">`).join('\n');

  return `  <section class="container inner-page">
    <p><a class="text-btn" href="/admin/content">&larr; All content</a></p>

    <div class="dashboard-top">
      <div>
        <span class="eyebrow dark">SETTINGS</span>
        <h1>Site settings &amp; logo</h1>
        <p class="muted">Used across every page: header, footer and contact details.</p>
      </div>
    </div>

    ${notice ? `<p class="notice success">${esc(notice)}</p>` : ''}
    ${error ? `<p class="notice error">${esc(error)}</p>` : ''}

    <div class="client-grid">
      <div class="client-card">
        <h2>Site settings</h2>
        <form method="post" action="/admin/settings">
          <input type="hidden" name="csrf" value="${esc(csrf)}">
${fields}
          <button class="btn primary" type="submit">Save settings</button>
        </form>
      </div>

      <div class="client-card">
        <h2>Logo</h2>
        <p class="field-hint">Shown in the header and footer of every page, and as the browser tab icon.</p>
        <img class="logo-preview" src="${esc(logo.absolute)}" alt="Current logo">

        <form method="post" action="/admin/logo" enctype="multipart/form-data" class="upload-form">
          <input type="hidden" name="csrf" value="${esc(csrf)}">
          <div class="field">
            <label for="logoFile">Replace logo</label>
            <input id="logoFile" name="logo" type="file" accept="image/svg+xml,image/png,image/jpeg,image/webp,.svg,.png,.jpg,.jpeg,.webp" required>
          </div>
          <div class="field field-submit">
            <button class="btn primary" type="submit">Upload logo</button>
          </div>
        </form>

        ${logo.custom ? `<form method="post" action="/admin/logo/remove" style="margin-top:14px">
          <input type="hidden" name="csrf" value="${esc(csrf)}">
          <button class="btn outline" type="submit">Revert to the default logo</button>
        </form>` : '<p class="field-hint">Currently using the bundled default.</p>'}
      </div>
    </div>
  </section>`;
}

/* ── Edit one payment ───────────────────────────────────────────────────── */

/**
 * The refund form. A refund is recorded as a NEW payment row of type REFUND
 * pointing back at the payment it reverses — the original is never touched, so
 * the ledger keeps both halves of the story.
 */
function renderPaymentRefund({ client, payment, refundedCents = 0, user, csrf, error = '' }) {
  const remaining = Math.max((payment.amount_cents || 0) - refundedCents, 0);
  const today = new Date().toISOString().slice(0, 10);

  return `  <section class="container inner-page">
    <p><a class="text-btn" href="/admin/clients/${esc(client.id)}">&larr; Back to client</a></p>

    <div class="dashboard-top">
      <div>
        <span class="eyebrow dark">REFUND</span>
        <h1>Refund ${esc(money(payment.amount_cents))}</h1>
        <p class="muted">${esc(client.full_name)} &middot; ${esc(payment.reference)} &middot; ${esc(formatDate(payment.paid_on))}</p>
      </div>
    </div>

    ${error ? `<p class="notice error">${esc(error)}</p>` : ''}

    <div class="client-card">
      ${remaining <= 0
    ? '<p class="notice">This payment has been fully refunded. Nothing further can be refunded against it.</p>'
    : `<p class="muted">Paid ${esc(money(payment.amount_cents))}, already refunded ${esc(money(refundedCents))}.
           <strong>${esc(money(remaining))}</strong> can still be refunded.</p>
      <form method="post" action="/admin/clients/${esc(client.id)}/payments/${esc(payment.id)}/refund">
        <input type="hidden" name="csrf" value="${esc(csrf)}">

        <label for="rf-amount">Refund amount</label>
        <input id="rf-amount" name="amount" type="text" required
               placeholder="${esc((remaining / 100).toFixed(2))}">
        <p class="field-hint">Cannot exceed ${esc(money(remaining))}.</p>

        <label for="rf-date">Refund date</label>
        <input id="rf-date" name="paidOn" type="date" required value="${esc(today)}">

        <label for="rf-reason">Reason</label>
        <textarea id="rf-reason" name="reason" rows="3" required maxlength="500"
                  placeholder="Why is this money being returned?"></textarea>

        <button class="btn primary" type="submit">Record refund</button>
      </form>`}
    </div>
  </section>`;
}

function renderPaymentEdit({ client, payment, basePath, user, csrf, error = '' }) {
  const confirmed = payment.status === 'Confirmed';
  const amount = (payment.amount_cents / 100).toFixed(2);

  return `  <section class="container inner-page">
    <p><a class="text-btn" href="${esc(basePath)}">&larr; ${esc(client.full_name)}</a></p>

    <div class="dashboard-top">
      <div>
        <span class="eyebrow dark">PAYMENT</span>
        <h1>Edit payment</h1>
        <p class="muted">${esc(client.client_number)} &middot; ${esc(client.full_name)}</p>
      </div>
    </div>

    ${error ? `<p class="notice error">${esc(error)}</p>` : ''}

    <div class="client-card">
      <form method="post" action="${esc(basePath)}/payments/${esc(payment.id)}">
        <input type="hidden" name="csrf" value="${esc(csrf)}">

        <label for="paidOn">Date received</label>
        <input id="paidOn" name="paidOn" type="date" value="${esc(String(payment.paid_on).slice(0, 10))}" required>

        <label for="reference">Reference</label>
        <input id="reference" type="text" value="${esc(payment.reference)}" readonly>
        <p class="field-hint">Generated when the payment was recorded, so it cannot be changed.</p>

        <label for="amount">Amount (US$)</label>
        <input id="amount" name="amount" type="text" inputmode="decimal" value="${esc(amount)}" required>

        <label for="status">Status</label>
        <select id="status" name="status">
          <option${confirmed ? ' selected' : ''}>Confirmed</option>
          <option${confirmed ? '' : ' selected'}>Pending</option>
        </select>
        <p class="field-hint">Only <strong>Confirmed</strong> payments reduce the client's balance.</p>

        <button class="btn primary" type="submit">Save payment</button>
      </form>
    </div>

    <div class="client-card" style="margin-top:20px">
      <h2>Delete this payment</h2>
      <p class="muted">Removing it changes the client's balance. This cannot be undone.</p>
      <form method="post" action="${esc(basePath)}/payments/${esc(payment.id)}/delete"
            data-confirm="Delete payment ${esc(payment.reference)}? This cannot be undone.">
        <input type="hidden" name="csrf" value="${esc(csrf)}">
        <button class="link-danger" type="submit">Delete payment</button>
      </form>
    </div>
  </section>`;
}

module.exports = {
  adminLayout, renderLogin, renderDashboard, renderEnquiries, renderClients,
  renderClientDetail, renderNewClient, renderProjects, renderProjectDetail,
  renderContentIndex, renderContentPage, renderSettings, renderPaymentEdit, renderPaymentRefund,
  renderProperties, renderPropertyEdit, renderStaff, renderLeads, renderAdminLeadDetail,
  renderActivityLogs, renderStaffEdit, renderProjectBudgets, renderProjectBudget, renderReminders
};
