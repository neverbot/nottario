import { LitElement, html, css, nothing } from '/static/vendor/lit/lit.js';
import { formatDate, formatRelativeTime } from '/static/time.js';
import { PROJECT_VIEWS, viewByKey } from '/static/views.js';
import { approxTokens, formatBytes, formatCount, perCall, shortToolName } from '/static/usage.js';
import { MCP_CLIENTS, mcpEndpoint, setupSnippet } from '/static/mcp-setup.js';
import { buttonStyles } from '/static/components/buttons.js';
import { tableStyles, dialogStyles } from '/static/components/surfaces.js';
import { formStyles, selectStyles } from '/static/components/forms.js';
import { badgeStyles } from '/static/components/badges.js';
import { EscController } from '/static/components/esc.js';
import { toast } from '/static/components/toast.js';
import { formButton } from '/static/components/form-button.js';
import { confirm } from '/static/components/confirm-dialog.js';
import { pencilIcon } from '/static/components/icons.js';
import { copyToClipboard } from '/static/utils/clipboard.js';
import { tableActionStyles } from '/static/components/table-actions.js';
import { addRowStyles } from '/static/components/add-row.js';
import '/static/components/color-swatches.js';
import { BRAND_ROLE_PALETTE } from '/static/components/color-swatches.js';
import '/static/components/field.js';
import '/static/components/avatar.js';
import '/static/components/tabs.js';
import '/static/components/page-header.js';

const IDLE_RANGE_MSG = 'Enter a whole number of minutes from 5 to 1440.';

class NottarioProjectSettings extends LitElement {
  static properties = {
    me: { type: Object },
    projectId: { type: String },
    project: { state: true },
    roles: { state: true },
    members: { state: true },
    priorities: { state: true },
    users: { state: true },
    activeTab: { state: true },
    error: { state: true },
    tokens: { state: true },
    showIssueToken: { state: true },
    issuedToken: { state: true },
    tokenError: { state: true },
    // Inline-confirm UX for the destructive Revoke action: id of the
    // token currently armed (Yes/Cancel shown in the row), or null.
    // Revoked tokens are folded under a "Show N revoked" toggle.
    _showRevoked: { state: true },
    // Which "Copy …" button most recently fired its post-click ack
    // flash. Cleared on a timeout from the click handler.
    _copyAck: { state: true },
    // Currently-picked colour in the add-role swatch grid; null means
    // "use the suggested default" (first palette entry not yet in use).
    _addRoleColor: { state: true },
    // In-place row editor for an existing role: id of the row in
    // edit mode (only one at a time), plus draft label / colour. All
    // null when no row is being edited.
    _editingRoleId: { state: true },
    _editRoleLabel: { state: true },
    _editRoleColor: { state: true },
    // MCP usage section: the loaded summary (null until fetched), the
    // window in days, whether every tool is listed, and a load error.
    _usage: { state: true },
    _usageDays: { state: true },
    _usageAllTools: { state: true },
    _usageError: { state: true },
    // Inline validation message for the Live idle-minutes field in
    // Settings > General; empty when the value is valid.
    _idleError: { state: true },
    // Client picked in the token-issued dialog's setup snippet.
    _setupClient: { state: true },
  };

  static styles = [
    buttonStyles,
    tableStyles,
    dialogStyles,
    formStyles,
    selectStyles,
    badgeStyles,
    tableActionStyles,
    addRowStyles,
    css`
    :host { display: block; box-sizing: border-box; }
    * { box-sizing: border-box; }

    .color-dot {
      display: inline-block;
      width: 10px;
      height: 10px;
      border-radius: 50%;
      vertical-align: middle;
      margin-right: 6px;
    }
    /* Role row in edit mode: inline form (label input + Save/Cancel)
       in the Label cell, the swatch picker in the Color cell. The
       form is a real <form> so Enter submits and formButton can ack
       on Save. */
    /* Role edit row layout. The actual input chrome lives in
       .inline-field (forms.js); only the flex layout is
       page-specific here. */
    .role-edit-row .role-edit-form {
      display: flex;
      gap: 8px;
      align-items: center;
    }
    .role-edit-row .role-edit-form .inline-field { flex: 1; min-width: 0; }
    .role-edit-row .role-edit-form .btn {
      padding: 4px 10px;
      font-size: 13px;
    }

    /* Numeric-only width + tabular alignment for priority values.
       The border + focus ring come from .inline-field (forms.js). */
    .inline-num {
      width: 84px;
      font-variant-numeric: tabular-nums;
    }

    .mono { font-family: ui-monospace, SFMono-Regular, monospace; font-size: 12px; }

    /* Member cells */
    .user-cell { display: flex; align-items: center; gap: 10px; }
    .user-cell .user-text { line-height: 1.3; }
    .user-cell .login { color: var(--fg-muted); font-family: ui-monospace, SFMono-Regular, monospace; font-size: 11px; }
    /* project-settings-only override: separation from inline name. */
    .badge.admin { margin-left: 6px; }
    .error { color: var(--danger); margin-bottom: 8px; font-size: 13px; }
    .idle-input { max-width: 96px; font-variant-numeric: tabular-nums; }
    .idle-input[aria-invalid='true'] { border-color: var(--danger); }
    .field-error { color: var(--danger); font-size: 12px; margin-top: 4px; }
    .owner-row {
      display: flex;
      align-items: center;
      gap: 12px;
      margin: 0 0 14px;
      padding: 10px 12px;
      border: 1px solid var(--border);
      border-radius: 6px;
      background: var(--bg-subtle);
    }
    .owner-row .lbl {
      font-weight: 600;
      color: var(--fg);
      min-width: 60px;
    }
    tr[draggable] { cursor: grab; }
    tr.dragging { opacity: 0.45; }
    tr.drag-over td:first-child { box-shadow: inset 2px 0 0 0 var(--brand-blue); }
    .drag-handle {
      color: var(--gray-5);
      cursor: grab;
      user-select: none;
      padding: 0 6px;
      font-family: ui-monospace, monospace;
    }

    /* MCP tab: four stacked sections divided by a hairline. */
    .mcp-section {
      margin-top: 28px;
      padding-top: 20px;
      border-top: 1px solid var(--border);
      box-sizing: border-box;
    }
    .mcp-section.first { margin-top: 0; padding-top: 0; border-top: 0; }
    .mcp-section h3 { margin: 0 0 6px; font-size: 16px; font-weight: 600; }
    .section-head {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
      margin-bottom: 6px;
    }
    .section-head h3 { margin: 0; }
    .section-head .spacer { flex: 1; }
    .mcp-section p.helper { margin: 0 0 14px; max-width: 70ch; }
    .endpoint {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .endpoint-url {
      font-family: ui-monospace, SFMono-Regular, "SF Mono", monospace;
      font-size: 13px;
      padding: 5px 10px;
      background: var(--bg-subtle);
      border: 1px solid var(--border);
      border-radius: 6px;
      user-select: all;
      word-break: break-all;
    }
    .table-scroll { overflow-x: auto; }
    .mcp-section .more { margin-top: 8px; }
    .with-unit { display: inline-flex; align-items: center; gap: 8px; }
    .secret-row { display: flex; align-items: center; gap: 8px; }
    .secret-row .secret { flex: 1; min-width: 0; }
    .snippet-note { margin: 6px 0 0; }
    .defaults-form {
      display: flex;
      align-items: center;
      gap: 12px;
      margin-bottom: 4px;
    }
    .defaults-form nottario-field { margin-bottom: 0; }
    .readonly-setting { margin: 0 0 8px; }
    .setup-head {
      display: flex;
      align-items: center;
      gap: 8px;
      margin: 16px 0 0;
      font-size: 13px;
    }
    .usage-total {
      display: flex;
      flex-wrap: wrap;
      gap: 6px 22px;
      margin: 0 0 18px;
      font-size: 13px;
      color: var(--fg-muted);
    }
    .usage-total strong {
      color: var(--fg);
      font-size: 15px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      margin-right: 4px;
    }
    .usage h4 {
      margin: 18px 0 8px;
      font-size: 13px;
      font-weight: 600;
    }
    .usage td.num, .usage th.num {
      text-align: right;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    /* Share of the bytes sent to agents: a thin flat bar behind the
       number, so the heaviest tools stand out when scanning. */
    .share {
      display: inline-block;
      width: 56px;
      height: 6px;
      margin-left: 8px;
      border-radius: 3px;
      background: var(--gray-2);
      vertical-align: middle;
      overflow: hidden;
    }
    .share > span {
      display: block;
      height: 100%;
      background: var(--accent);
    }
    .usage .more {
      margin-top: 8px;
    }
    .usage .err { color: var(--danger); }

    /* Access tokens */
    .secret-banner {
      background: var(--tint-yellow);
      border: 1px solid var(--badge-warning-border);
      border-radius: 6px;
      padding: 12px;
      margin-bottom: 12px;
      color: var(--warning-text);
      box-sizing: border-box;
    }
    .secret {
      font-family: ui-monospace, SFMono-Regular, "SF Mono", monospace;
      padding: 8px 12px;
      background: var(--bg-subtle);
      border: 1px solid var(--border);
      border-radius: 4px;
      word-break: break-all;
      user-select: all;
      box-sizing: border-box;
      font-size: 12px;
    }
    .snippet {
      font-family: ui-monospace, SFMono-Regular, "SF Mono", monospace;
      padding: 10px 12px;
      background: var(--bg-subtle);
      border: 1px solid var(--border);
      border-radius: 6px;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      box-sizing: border-box;
      font-size: 12px;
      margin-top: 12px;
    }
    /* Default panel sits at the form's tighter 420; the issued-secret
       state widens to 560 (qualified by the .panel.wide class) so the
       install snippet doesn't wrap mid-flag. */
    .dialog .panel { width: 420px; }
    .dialog .panel.wide { width: 560px; }
    .dialog .panel h3 { margin: 0 0 16px 0; }
    .muted { color: var(--fg-muted); }
    /* Status pill: a small dot + label so the column scans at a
       glance in a list of many tokens. The dot carries the
       semantics; the text is the AA fallback. */
    .status {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-weight: 500;
    }
    .status::before {
      content: '';
      display: inline-block;
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: currentColor;
    }
    .status.active { color: var(--success); }
    .status.revoked { color: var(--fg-muted); font-weight: 400; }
    /* Non-member empty state — tokenised. */
    .tokens-locked {
      margin: 0;
      padding: 24px;
      text-align: center;
      color: var(--fg-muted);
      background: var(--bg);
      border: 1px dashed var(--border);
      border-radius: 8px;
    }
    /* Copy ack: the same button briefly swaps chrome so the user
       sees the click landed. Two states — success flips the button
       to the filled success chrome (green fill, white text);
       failure keeps the secondary chrome but tints the label red
       and widens the message so the fallback (select-all on the
       visible text) is discoverable. Both states preserve the
       button footprint — no layout shift. */
    .btn.copy-ok {
      background: var(--success);
      border-color: rgba(31, 35, 40, 0.15);
      color: var(--fg-on-accent);
    }
    .btn.copy-ok:hover { background: var(--success-hover); }
    .btn.copy-err { color: var(--danger); border-color: rgba(207, 34, 46, 0.35); }
    .btn.copy-err:hover { background: var(--tint-red); border-color: var(--danger); }
  `,
  ];

  constructor() {
    super();
    this.project = null;
    this.roles = [];
    this.members = [];
    this.priorities = [];
    this.users = [];
    this.activeTab = 'general';
    this.error = '';
    this.tokens = null;
    this._usage = null;
    this._usageDays = 30;
    this._usageAllTools = false;
    this._usageError = '';
    this._usageLoading = false;
    this.showIssueToken = false;
    this.issuedToken = null;
    this.tokenError = '';
    this._showRevoked = false;
    // Set once the issued secret (or a snippet holding it) is copied,
    // so closing the panel before that asks first.
    this._secretCopied = false;
    this._copyAck = null;
    this._addRoleColor = null;
    this._editingRoleId = null;
    this._editRoleLabel = '';
    this._editRoleColor = '';
    new EscController(this, (e) => {
      if (this.showIssueToken) {
        this._requestCloseTokenDialog();
        e.stopPropagation();
        return;
      }
      if (this._editingRoleId) {
        this._cancelRoleEdit();
        e.stopPropagation();
      }
    });
  }

  connectedCallback() {
    super.connectedCallback();
    this.load();
  }

  updated(changed) {
    if (changed.has('projectId')) this.load();
    // autofocus does not fire on markup Lit renders after load.
    if (changed.has('showIssueToken') && this.showIssueToken && !this.issuedToken) {
      this.renderRoot.querySelector('.dialog input[name="name"]')?.focus();
    }
  }

  async load() {
    if (!this.projectId) return;
    try {
      const [pr, rr, mr, qr, ur] = await Promise.all([
        fetch(`/api/projects/${this.projectId}`),
        fetch(`/api/projects/${this.projectId}/roles`),
        fetch(`/api/projects/${this.projectId}/members`),
        fetch(`/api/projects/${this.projectId}/priorities`),
        fetch(`/api/users`),
      ]);
      if (!pr.ok) throw new Error('project not found');
      this.project = await pr.json();
      this.roles = (await rr.json()).roles || [];
      this.members = (await mr.json()).members || [];
      this.priorities = (await qr.json()).priorities || [];
      this.users = ur.ok ? (await ur.json()).users || [] : [];
    } catch (e) {
      this.error = e.message;
    }
  }

  // Default for the add-role form: first palette colour no existing
  // role is using, falling back to the first if every colour is
  // taken. The palette itself lives in components/color-swatches.js.
  _nextRoleColor() {
    const used = new Set((this.roles || []).map((r) => (r.color || '').toLowerCase()));
    return BRAND_ROLE_PALETTE.find((c) => !used.has(c)) || BRAND_ROLE_PALETTE[0];
  }

  async addRole(e) {
    const form = e.target;
    const payload = {
      key: form.key.value.trim(),
      label: form.label.value.trim(),
      color: form.color.value.trim(),
    };
    try {
      await formButton(e, async () => {
        const res = await fetch(`/api/projects/${this.projectId}/roles`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!res.ok) throw new Error((await res.json()).error || 'failed');
        form.reset();
        this._addRoleColor = null; // re-suggest the next free palette colour
        await this.load();
      });
    } catch (err) {
      this.error = err.message;
      toast.error(`Couldn't add role: ${err.message}`);
    }
  }

  _renderRoleRowRest(r, canDrag) {
    return html`
      <tr draggable=${canDrag ? 'true' : 'false'}
          data-id=${r.id}
          @dragstart=${(e) => this._dragStart(e, r.id)}
          @dragend=${(e) => this._dragEnd(e)}
          @dragover=${(e) => this._dragOver(e)}
          @dragleave=${(e) => this._dragLeave(e)}
          @drop=${(e) => this._drop(e, r.id)}>
        ${canDrag ? html`<td class="drag-handle" title="Drag to reorder">⋮⋮</td>` : null}
        <td class="mono">${r.key}</td>
        <td>${r.label}</td>
        <td>
          ${
            r.color
              ? html`<span class="color-dot" style=${`background:${r.color}`}></span><span class="mono" style="font-size:11px">${r.color}</span>`
              : html`<span class="muted">—</span>`
          }
        </td>
        <td class="row-actions">
          ${
            canDrag
              ? html`
              <button class="edit" title="Edit role" aria-label="Edit role"
                      @click=${() => this._startRoleEdit(r)}>
                ${pencilIcon()}
              </button>
              <button class="delete" title="Delete role" aria-label="Delete role"
                      @click=${() => this.deleteRole(r.id)}>✕</button>`
              : null
          }
        </td>
      </tr>
    `;
  }

  _renderRoleRowEditing(r) {
    // The form spans the label cell only — Save and Cancel live in
    // the row-actions cell where Edit / Delete used to sit, so the
    // editing affordance doesn't fragment the row's left-to-right
    // alignment. The form id wires submit-from-outside the form.
    const formId = `edit-role-${r.id}`;
    return html`
      <tr class="role-edit-row" data-id=${r.id}>
        <td class="drag-handle" aria-hidden="true">⋮⋮</td>
        <td class="mono">${r.key}</td>
        <td>
          <form id=${formId}
                @submit=${(e) => this.updateRole(e, r.id)}
                class="role-edit-form">
            <input type="text"
                   class="inline-field"
                   .value=${this._editRoleLabel}
                   @input=${(e) => (this._editRoleLabel = e.target.value)}
                   aria-label="Role label"
                   required
                   autofocus>
          </form>
        </td>
        <td>
          <nottario-color-swatches
            .value=${this._editRoleColor}
            aria-label="Role colour"
            @change=${(e) => (this._editRoleColor = e.detail.value)}>
          </nottario-color-swatches>
        </td>
        <td class="row-actions row-actions-edit">
          <button type="submit" form=${formId}
                  class="btn primary edit-save">Save</button>
          <button type="button" class="btn"
                  @click=${() => this._cancelRoleEdit()}>Cancel</button>
        </td>
      </tr>
    `;
  }

  _startRoleEdit(role) {
    this._editingRoleId = role.id;
    this._editRoleLabel = role.label || '';
    this._editRoleColor = role.color || BRAND_ROLE_PALETTE[0];
  }

  _cancelRoleEdit() {
    this._editingRoleId = null;
    this._editRoleLabel = '';
    this._editRoleColor = '';
  }

  async updateRole(e, id) {
    const payload = {
      label: this._editRoleLabel.trim(),
      color: this._editRoleColor.trim(),
    };
    if (!payload.label) {
      toast.error('Role label is required.');
      e.preventDefault();
      return;
    }
    try {
      await formButton(e, async () => {
        const res = await fetch(`/api/projects/${this.projectId}/roles/${id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          throw new Error((await res.json().catch(() => ({}))).error || 'failed');
        }
        this._cancelRoleEdit();
        await this.load();
      });
      toast.success('Role updated.');
    } catch (err) {
      this.error = err.message;
      toast.error(`Couldn't update role: ${err.message}`);
    }
  }

  async deleteRole(id) {
    const ok = await confirm({
      title: 'Delete this role?',
      body: 'Tasks targeting this role will lose their role assignment.',
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    try {
      const res = await fetch(`/api/projects/${this.projectId}/roles/${id}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        // Surface the server's JSON `error` field when present so
        // FK/precondition failures don't collapse to "delete failed".
        let msg = `HTTP ${res.status}`;
        try {
          const j = await res.json();
          if (j?.error) msg = j.error;
        } catch (_) {}
        throw new Error(msg);
      }
      await this.load();
      toast.success('Role removed.');
    } catch (err) {
      this.error = err.message;
      toast.error(`Couldn't remove role: ${err.message}`);
    }
  }

  async upsertPriority(key, value, position) {
    try {
      const res = await fetch(`/api/projects/${this.projectId}/priorities`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key, value: Number(value), position: Number(position) }),
      });
      if (!res.ok) throw new Error((await res.json()).error || 'failed');
      await this.load();
    } catch (err) {
      this.error = err.message;
      throw err;
    }
  }

  async addPriority(e) {
    const f = e.target;
    const pos = this.priorities.length;
    try {
      await formButton(e, async () => {
        await this.upsertPriority(f.key.value.trim(), f.value.value, pos);
        f.reset();
      });
    } catch (err) {
      toast.error(`Couldn't add priority: ${err.message}`);
    }
  }

  async deletePriority(key) {
    const ok = await confirm({
      title: `Delete priority "${key}"?`,
      body: 'Tasks using this bucket will keep their numeric priority but the bucket name disappears.',
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    try {
      const res = await fetch(
        `/api/projects/${this.projectId}/priorities/${encodeURIComponent(key)}`,
        {
          method: 'DELETE',
        },
      );
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'delete failed');
      await this.load();
      toast.success(`Priority "${key}" removed.`);
    } catch (err) {
      this.error = err.message;
      toast.error(`Couldn't remove priority: ${err.message}`);
    }
  }

  back() {
    window.nottarioNavigate('/');
  }

  render() {
    if (!this.project) {
      return html`<div>Loading…${this.error ? html`<div class="error">${this.error}</div>` : ''}</div>`;
    }
    const tabs = [
      { id: 'general', label: 'General', body: () => this.renderGeneral() },
      { id: 'roles', label: 'Roles', body: () => this.renderRoles() },
      { id: 'priorities', label: 'Priorities', body: () => this.renderPriorities() },
      { id: 'members', label: 'Members', body: () => this.renderMembers() },
      { id: 'mcp', label: 'MCP', body: () => this.renderMCP() },
    ];
    const active = tabs.find((t) => t.id === this.activeTab) || tabs[0];
    return html`
      <nottario-page-header
        title="Settings"
        .subtitle=${this.project.slug}>
      </nottario-page-header>
      <nottario-tabs
        .options=${tabs.map((t) => ({ id: t.id, label: t.label }))}
        .value=${active.id}
        @change=${(e) => (this.activeTab = e.detail.value)}>
      </nottario-tabs>
      ${this.error ? html`<div class="error">${this.error}</div>` : null}
      ${active.body()}
    `;
  }

  renderGeneral() {
    const p = this.project;
    const admin = this.me?.is_admin;
    const currentView = viewByKey(p.default_view || 'board/kanban');
    if (!admin) {
      return html`
        <dl>
          <dt><strong>Name</strong></dt><dd>${p.name}</dd>
          <dt><strong>Description</strong></dt><dd>${p.description || html`<span class="muted">none</span>`}</dd>
          <dt><strong>Primary language</strong></dt><dd>${p.primary_language || html`<span class="muted">none</span>`}</dd>
          <dt><strong>Project type</strong></dt><dd>${p.project_type || html`<span class="muted">none</span>`}</dd>
          <dt><strong>Default view</strong></dt><dd>${currentView.label}</dd>
          <dt><strong>Cycle label</strong></dt><dd>${p.cycle_label || 'sprint'}</dd>
          <dt><strong>Live idle after</strong></dt><dd>${p.live_idle_minutes || 30} minutes</dd>
        </dl>
      `;
    }
    return html`
      <form class="general-form" @submit=${(e) => this.saveGeneral(e)}>
        <nottario-field label="Name">
          <input name="name" required .value=${p.name}>
        </nottario-field>
        <nottario-field label="Description">
          <input name="description" .value=${p.description || ''}>
        </nottario-field>
        <div style="display:flex;gap:12px">
          <nottario-field label="Primary language" style="flex:1">
            <input name="primary_language" placeholder="go, typescript, python…"
                   .value=${p.primary_language || ''}>
          </nottario-field>
          <nottario-field label="Project type" style="flex:1">
            <input name="project_type" placeholder="web-app, cli-tool, library…"
                   .value=${p.project_type || ''}>
          </nottario-field>
        </div>
        <nottario-field label="Default view" hint="where a project card on the home page navigates">
          <select name="default_view" style="max-width:260px">
            ${PROJECT_VIEWS.map(
              (v) => html`
              <option value=${v.key} ?selected=${v.key === currentView.key}>${v.label}</option>
            `,
            )}
          </select>
        </nottario-field>
        <nottario-field label="Cycle label" hint="e.g. sprint, iteration, milestone — used when auto-naming new cycles">
          <input name="cycle_label" .value=${p.cycle_label || 'sprint'} style="max-width:260px">
        </nottario-field>
        <nottario-field label="Live: mark work idle after" hint="minutes without agent activity, 5 to 1440">
          <input name="live_idle_minutes" class="idle-input"
                 aria-label="Live: mark work idle after, in minutes" type="number" min="5" max="1440" step="1" required
                 .value=${String(p.live_idle_minutes || 30)}
                 aria-invalid=${this._idleError ? 'true' : 'false'}
                 aria-describedby=${this._idleError ? 'idle-error' : nothing}
                 @invalid=${(e) => {
                   e.preventDefault();
                   this._idleError = IDLE_RANGE_MSG;
                 }}
                 @input=${() => {
                   this._idleError = '';
                 }}>
          ${this._idleError ? html`<div class="field-error" id="idle-error" role="alert">${this._idleError}</div>` : null}
        </nottario-field>
        <div class="actions-row" style="justify-content:flex-end;margin-top:8px">
          <button type="submit" class="btn primary">Save changes</button>
        </div>
      </form>
    `;
  }

  // The MCP tab holds everything about agents reaching this project:
  // where to connect, the access tokens they authenticate with, the
  // defaults they get, and what they have used.
  renderMCP() {
    const url = mcpEndpoint(window.location.origin);
    return html`
      <section class="mcp-section first" aria-labelledby="connect-title">
        <h3 id="connect-title">Connect</h3>
        <p class="helper">
          Agents reach this project through Nottario's MCP server. Each agent
          sends an access token in an <code>Authorization: Bearer</code> header,
          and a token works only on this project.
        </p>
        <div class="endpoint">
          <code class="endpoint-url">${url}</code>
          <button class=${this._copyBtnClass('endpoint')}
                  @click=${() => this._copyAndAck(url, 'endpoint')}>
            ${this._copyBtnLabel('endpoint', 'Copy URL')}
          </button>
        </div>
      </section>
      ${this.renderTokens()}
      ${this._isMember() ? this._renderAgentDefaults() : null}
      ${this._isMember() ? this._renderUsage() : null}
    `;
  }

  _renderAgentDefaults() {
    const p = this.project;
    const size = p.mcp_page_size || 50;
    const help = html`Agents that call <code>tasks.list</code> without a
      <code>limit</code> get this many tasks per page, from 1 to 500.`;
    return html`
      <section class="mcp-section" aria-labelledby="defaults-title">
        <h3 id="defaults-title">Agent defaults</h3>
        ${
          this.me?.is_admin
            ? html`
            <form class="defaults-form" @submit=${(e) => this.saveMCPPageSize(e)}>
              <nottario-field label="Tasks per page in tasks.list">
                <span class="with-unit">
                  <input name="mcp_page_size" class="inline-field idle-input" type="number"
                         aria-label="Tasks per page in tasks.list"
                         min="1" max="500" step="1" required
                         .value=${String(size)}>
                  <span class="muted">tasks</span>
                  <button type="submit" class="btn secondary">Save</button>
                </span>
              </nottario-field>
            </form>
            <p class="helper">${help}</p>`
            : html`
            <p class="readonly-setting">
              <strong>Tasks per page in tasks.list:</strong> ${size}
              <span class="muted">(set by an admin)</span>
            </p>
            <p class="helper">${help}</p>`
        }
      </section>
    `;
  }

  // ---- MCP usage ----

  async _loadUsage(days) {
    this._usageDays = days;
    this._usageError = '';
    try {
      const res = await fetch(`/api/projects/${this.projectId}/mcp-usage?days=${days}`);
      if (!res.ok)
        throw new Error((await res.json().catch(() => ({}))).error || 'failed to load usage');
      const data = await res.json();
      // A slower response for an older window must not overwrite the
      // one the user picked last.
      if (this._usageDays === days) this._usage = data;
    } catch (e) {
      this._usageError = e.message;
      this._usage = {
        days,
        tools: [],
        tokens: [],
        total: { calls: 0, bytes_in: 0, bytes_out: 0, errors: 0 },
      };
    }
  }

  _renderUsage() {
    if (this._usage === null || this._usage === undefined) {
      if (!this._usageLoading) {
        this._usageLoading = true;
        this._loadUsage(this._usageDays || 30);
      }
      return html`<section class="mcp-section usage"><div class="muted">Loading usage…</div></section>`;
    }
    const u = this._usage;
    const days = this._usageDays || u.days;
    const total = u.total || {};
    // Heaviest first by what lands in the agents' context.
    const tools = [...(u.tools || [])].sort((a, b) => b.bytes_out - a.bytes_out);
    const shown = this._usageAllTools ? tools : tools.slice(0, 12);
    const maxOut = Math.max(1, ...tools.map((t) => t.bytes_out));
    return html`
      <section class="mcp-section usage" aria-labelledby="usage-title">
        <div class="section-head">
          <h3 id="usage-title">Usage</h3>
          <div class="spacer"></div>
          <select class="select" aria-label="Window" @change=${(e) => this._loadUsage(Number(e.target.value))}>
            ${[7, 30, 90].map((d) => html`<option value=${d} ?selected=${d === days}>Last ${d} days</option>`)}
          </select>
        </div>
        <p class="helper">
          What agents exchanged with this project over MCP. Everything sent
          to an agent stays in its context, so this is what Nottario costs
          it, at roughly four bytes per LLM token.
        </p>
        ${this._usageError ? html`<p class="err">${this._usageError}</p>` : null}
        ${
          this._usageError
            ? null
            : !total.calls
              ? html`<p class="muted">No MCP calls in the last ${days} days.</p>`
              : html`
          <p class="usage-total">
            <span><strong>${formatCount(total.calls)}</strong>calls</span>
            <span title="≈ ${formatCount(approxTokens(total.bytes_out))} LLM tokens">
              <strong>${formatBytes(total.bytes_out)}</strong>sent to agents
            </span>
            <span><strong>${formatBytes(total.bytes_in)}</strong>received</span>
            ${total.errors ? html`<span><strong>${formatCount(total.errors)}</strong>errors</span>` : null}
          </p>

          <h4>By tool</h4>
          <div class="table-scroll">
          <table class="data-table">
            <thead>
              <tr>
                <th>Tool</th>
                <th class="num">Calls</th>
                <th class="num">Sent to agents</th>
                <th class="num">Per call</th>
                <th class="num">Received</th>
                <th class="num">Errors</th>
              </tr>
            </thead>
            <tbody>
              ${shown.map(
                (t) => html`
                <tr>
                  <td class="mono">${shortToolName(t.tool)}</td>
                  <td class="num">${formatCount(t.calls)}</td>
                  <td class="num" title="≈ ${formatCount(approxTokens(t.bytes_out))} LLM tokens">
                    ${formatBytes(t.bytes_out)}<span class="share" aria-hidden="true"><span style="width:${Math.round((100 * t.bytes_out) / maxOut)}%"></span></span>
                  </td>
                  <td class="num">${formatBytes(perCall(t.bytes_out, t.calls))}</td>
                  <td class="num">${formatBytes(t.bytes_in)}</td>
                  <td class="num">${t.errors ? formatCount(t.errors) : html`<span class="muted">0</span>`}</td>
                </tr>`,
              )}
            </tbody>
          </table>
          </div>
          ${
            tools.length > shown.length || this._usageAllTools
              ? html`<button class="btn secondary more" @click=${() => (this._usageAllTools = !this._usageAllTools)}>
                  ${this._usageAllTools ? 'Show fewer' : `Show all ${tools.length} tools`}
                </button>`
              : null
          }

          <h4>By access token</h4>
          <div class="table-scroll">
          <table class="data-table">
            <thead>
              <tr>
                <th>Access token</th>
                <th class="num">Calls</th>
                <th class="num">Sent to agents</th>
                <th class="num">Received</th>
                <th>Heaviest tool</th>
              </tr>
            </thead>
            <tbody>
              ${(u.tokens || []).map(
                (t) => html`
                <tr>
                  <td>
                    ${t.owned_by_caller ? t.name : html`<span class="muted" title="Token names are personal to their owner.">Another member's token</span>`}
                    ${t.revoked ? html` <span class="muted">(revoked)</span>` : null}
                  </td>
                  <td class="num">${formatCount(t.calls)}</td>
                  <td class="num">${formatBytes(t.bytes_out)}</td>
                  <td class="num">${formatBytes(t.bytes_in)}</td>
                  <td class="mono">${t.tools?.length ? shortToolName(t.tools[0].tool) : ''}</td>
                </tr>`,
              )}
              ${
                u.others
                  ? html`
                <tr>
                  <td class="muted">Other members' tokens</td>
                  <td class="num">${formatCount(u.others.calls)}</td>
                  <td class="num">${formatBytes(u.others.bytes_out)}</td>
                  <td class="num">${formatBytes(u.others.bytes_in)}</td>
                  <td></td>
                </tr>`
                  : null
              }
            </tbody>
          </table>
          </div>`
        }
      </section>
    `;
  }

  async saveGeneral(e) {
    const f = e.target;
    const payload = {
      name: f.name.value.trim(),
      description: f.description.value.trim(),
      primary_language: f.primary_language.value.trim(),
      project_type: f.project_type.value.trim(),
      default_view: f.default_view.value,
      cycle_label: f.cycle_label.value.trim(),
    };
    const idle = Number(f.live_idle_minutes.value);
    if (!Number.isInteger(idle) || idle < 5 || idle > 1440) {
      e.preventDefault();
      this._idleError = IDLE_RANGE_MSG;
      return;
    }
    this._idleError = '';
    payload.live_idle_minutes = idle;
    try {
      await formButton(e, async () => {
        const res = await fetch(`/api/projects/${this.projectId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          const j = await res.json().catch(() => ({}));
          const err = new Error(j.error || 'failed');
          err.code = j.code || '';
          throw err;
        }
        await this.load();
      });
    } catch (err) {
      if (err.code === 'live_idle_minutes') this._idleError = IDLE_RANGE_MSG;
      this.error = err.message;
      toast.error(`Couldn't save: ${err.message}`);
    }
  }

  renderRoles() {
    const sorted = [...this.roles].sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
    const canDrag = this.me?.is_admin;
    return html`
      ${canDrag ? html`<p class="helper" style="margin:0 0 10px">Drag rows to reorder. Order is shared with the Gantt view.</p>` : null}
      <table class="data-table">
        <thead>
          <tr>
            ${canDrag ? html`<th style="width:24px"></th>` : null}
            <th>Key</th><th>Label</th><th>Color</th><th></th>
          </tr>
        </thead>
        <tbody>
          ${sorted.map((r) =>
            this._editingRoleId === r.id
              ? this._renderRoleRowEditing(r)
              : this._renderRoleRowRest(r, canDrag),
          )}
        </tbody>
      </table>
      ${
        canDrag
          ? html`
        <form class="add-row" @submit=${(e) => this.addRole(e)}>
          <nottario-field label="Key">
            <input name="key" placeholder="backend" required>
          </nottario-field>
          <nottario-field label="Label">
            <input name="label" placeholder="Backend" required>
          </nottario-field>
          <nottario-field label="Color" class="auto">
            <input name="color" type="hidden" .value=${this._addRoleColor || this._nextRoleColor()}>
            <nottario-color-swatches
              .value=${this._addRoleColor || this._nextRoleColor()}
              aria-label="Role colour"
              @change=${(e) => (this._addRoleColor = e.detail.value)}>
            </nottario-color-swatches>
          </nottario-field>
          <div class="add-action">
            <button type="submit" class="btn primary">Add role</button>
          </div>
        </form>
      `
          : null
      }
    `;
  }

  _dragStart(e, id) {
    this._dragId = id;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', id);
    e.currentTarget.classList.add('dragging');
  }
  _dragEnd(e) {
    e.currentTarget.classList.remove('dragging');
    this.shadowRoot.querySelectorAll('tr.drag-over').forEach((el) => {
      el.classList.remove('drag-over');
    });
  }
  _dragOver(e) {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    const row = e.currentTarget;
    this.shadowRoot.querySelectorAll('tr.drag-over').forEach((el) => {
      if (el !== row) el.classList.remove('drag-over');
    });
    row.classList.add('drag-over');
  }
  _dragLeave(e) {
    e.currentTarget.classList.remove('drag-over');
  }
  async _drop(e, targetId) {
    e.preventDefault();
    e.currentTarget.classList.remove('drag-over');
    const sourceId = this._dragId;
    if (!sourceId || sourceId === targetId) return;
    const sorted = [...this.roles].sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
    const without = sorted.filter((r) => r.id !== sourceId);
    const targetIdx = without.findIndex((r) => r.id === targetId);
    const sourceRole = sorted.find((r) => r.id === sourceId);
    without.splice(targetIdx, 0, sourceRole);
    const ids = without.map((r) => r.id);
    // Optimistic local update.
    this.roles = without.map((r, i) => ({ ...r, Position: i }));
    try {
      const res = await fetch(`/api/projects/${this.projectId}/roles/reorder`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role_ids: ids }),
      });
      if (!res.ok) throw new Error('reorder failed');
    } catch (err) {
      this.error = err.message;
      await this.load();
    }
  }

  renderPriorities() {
    const sorted = [...this.priorities].sort(
      (a, b) => a.position - b.position || b.value - a.value,
    );
    return html`
      <p class="helper" style="margin:0 0 12px">
        Named priority buckets. Tasks store the numeric value; agents pick by key
        (e.g. <code>high</code>) via the MCP. Higher value = pulled first.
      </p>
      <table class="data-table">
        <thead>
          <tr><th>Key</th><th style="width:140px">Value</th><th style="width:60px"></th></tr>
        </thead>
        <tbody>
          ${sorted.map(
            (p) => html`
            <tr>
              <td class="mono">${p.key}</td>
              <td>
                ${
                  this.me?.is_admin
                    ? html`<input type="number" min="0" max="100" .value=${String(p.value)}
                          @change=${(e) => this.upsertPriority(p.key, e.target.value, p.position)}
                          class="inline-field inline-num">`
                    : p.value
                }
              </td>
              <td class="row-actions">
                ${
                  this.me?.is_admin
                    ? html`<button class="delete" title="Delete priority" aria-label="Delete priority"
                                  @click=${() => this.deletePriority(p.key)}>✕</button>`
                    : null
                }
              </td>
            </tr>
          `,
          )}
        </tbody>
      </table>
      ${
        this.me?.is_admin
          ? html`
        <form class="add-row" @submit=${(e) => this.addPriority(e)}>
          <nottario-field label="Key">
            <input name="key" placeholder="urgent" required>
          </nottario-field>
          <nottario-field label="Value" class="narrow">
            <input name="value" type="number" min="0" max="100" placeholder="0-100" required>
          </nottario-field>
          <div class="add-action">
            <button type="submit" class="btn primary">Add bucket</button>
          </div>
        </form>
      `
          : null
      }
    `;
  }

  async saveMCPPageSize(e) {
    // The input's min/max/required already stop an out-of-range
    // submit; the server re-checks.
    const n = parseInt(e.target.mcp_page_size.value, 10);
    try {
      await formButton(e, async () => {
        const res = await fetch(`/api/projects/${this.projectId}/mcp`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mcp_page_size: n }),
        });
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'failed');
        await this.load();
      });
    } catch (err) {
      this.error = err.message;
      toast.error(`Couldn't save: ${err.message}`);
    }
  }

  _uniqueMembers() {
    return [...new Map((this.members || []).map((m) => [m.user_id, m])).values()];
  }

  _memberByID(uid) {
    if (!uid) return null;
    return this._uniqueMembers().find((m) => m.user_id === uid) || null;
  }

  async _setOwner(userID) {
    if (!userID) return;
    try {
      const r = await fetch(`/api/projects/${this.projectId}/owner`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ owner_user_id: userID }),
      });
      if (!r.ok) {
        const body = await r.json().catch(() => ({}));
        this.error = body.error || 'failed to set owner';
        toast.error(`Couldn't set owner: ${this.error}`);
        return;
      }
      await this.load();
      const newOwner = this._memberByID(userID);
      toast.success(`Owner set to ${newOwner?.display_name || newOwner?.github_login || 'user'}.`);
    } catch (err) {
      this.error = err.message;
      toast.error(`Couldn't set owner: ${err.message}`);
    }
  }

  renderMembers() {
    const admin = this.me?.is_admin;
    const colCount = admin ? 3 : 2;
    const owner = this._memberByID(this.project.owner_user_id);
    return html`
      ${
        admin
          ? html`
        <div class="owner-row">
          <span class="lbl">Owner</span>
          <select class="select" @change=${(e) => this._setOwner(e.target.value)}>
            ${this._uniqueMembers().map(
              (m) => html`
              <option value=${m.user_id} ?selected=${m.user_id === this.project.owner_user_id}>
                ${m.display_name || m.github_login}
              </option>
            `,
            )}
          </select>
        </div>
      `
          : html`
        <div class="owner-row">
          <span class="lbl">Owner</span>
          <span>${owner ? owner.display_name || owner.github_login : html`<span class="muted">—</span>`}</span>
        </div>
      `
      }
      <table class="data-table">
        <thead>
          <tr>
            <th>User</th>
            <th style="width:180px">Role</th>
            ${admin ? html`<th style="width:60px"></th>` : null}
          </tr>
        </thead>
        <tbody>
          ${
            this.members.length === 0
              ? html`<tr><td colspan=${colCount} class="muted" style="text-align:center;padding:16px">No members yet.</td></tr>`
              : this.members.map(
                  (m) => html`
              <tr>
                <td>
                  <div class="user-cell">
                    <nottario-avatar
                      .src=${m.avatar_url || ''}
                      .name=${m.display_name || m.github_login || ''}
                      .size=${28}></nottario-avatar>
                    <div class="user-text">
                      <div>${m.display_name || m.github_login}
                        ${m.is_admin ? html`<span class="badge admin">admin</span>` : ''}
                      </div>
                      <div class="login">@${m.github_login}</div>
                    </div>
                  </div>
                </td>
                <td>
                  ${
                    m.role_id
                      ? html`${m.role_color ? html`<span class="color-dot" style=${`background:${m.role_color}`}></span>` : ''}${m.role_label}`
                      : html`<span class="muted">No roles yet</span>`
                  }
                </td>
                ${
                  admin
                    ? html`
                  <td class="row-actions">
                    ${
                      m.role_id
                        ? html`<button class="delete"
                                       title="Unassign this role from ${m.display_name || m.github_login} (the user stays in the project)"
                                       @click=${() => this.unassignRole(m.user_id, m.role_id)}>×</button>`
                        : html`<button class="delete"
                                       title="Remove ${m.display_name || m.github_login} from the project"
                                       @click=${() => this.removeMemberEntirely(m.user_id, m.display_name || m.github_login)}>×</button>`
                    }
                  </td>
                `
                    : null
                }
              </tr>
            `,
                )
          }
        </tbody>
      </table>
      ${
        admin
          ? html`
        <form class="add-row" @submit=${(e) => this.addMember(e)}>
          <nottario-field label="User">
            <select name="user_id" required>
              <option value="" disabled selected>Pick a user…</option>
              ${this.users.map(
                (u) => html`
                <option value=${u.id}>${u.display_name || u.github_login} (@${u.github_login})</option>
              `,
              )}
            </select>
          </nottario-field>
          <nottario-field label="Role" class="narrow" style="flex:0 0 180px;min-width:180px">
            <select name="role_id" required>
              <option value="" disabled selected>Pick a role…</option>
              ${this.roles.map((r) => html`<option value=${r.id}>${r.label}</option>`)}
            </select>
          </nottario-field>
          <div class="add-action">
            <button type="submit" class="btn primary">Add membership</button>
          </div>
        </form>
        <p class="helper" style="margin-top:12px">
          A user can hold multiple roles in a project — add the same user with a different role to grant both. Unassigning a role leaves the user in the project without any role; use the × on a "No roles yet" row to remove them entirely.
        </p>
      `
          : html`
        <p class="helper" style="margin-top:12px">Only admins can add or remove members.</p>
      `
      }
    `;
  }

  async addMember(e) {
    const form = e.target;
    const user_id = form.user_id.value;
    const role_id = form.role_id.value;
    if (!user_id || !role_id) {
      e.preventDefault();
      return;
    }
    try {
      await formButton(e, async () => {
        const res = await fetch(`/api/projects/${this.projectId}/members`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ user_id, role_id }),
        });
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'failed');
        form.reset();
        await this.load();
      });
    } catch (err) {
      this.error = err.message;
      toast.error(`Couldn't add member: ${err.message}`);
    }
  }

  // ---- Tokens tab ----

  _isMember() {
    if (this.me?.is_admin) return true;
    const ms = this.me?.memberships || [];
    return ms.some((m) => m.project_id === this.projectId);
  }

  // Created column: a compact absolute date (no time, no seconds). The
  // full ISO timestamp sits in the title attribute for power users.

  // Last-used column: relative ("3 days ago", "just now") so the
  // freshness of an active token reads at a glance. Older than 30
  // days falls back to the absolute date so we don't pretend to
  // know "47 days ago".

  _copyBtnClass(which, kind = 'secondary') {
    const a = this._copyAck?.which === which ? this._copyAck : null;
    if (!a) return `btn ${kind}`;
    return a.ok ? `btn ${kind} copy-ok` : 'btn secondary copy-err';
  }

  _copyBtnLabel(which, rest) {
    const a = this._copyAck?.which === which ? this._copyAck : null;
    if (!a) return rest;
    return a.ok ? '✓ Copied' : "Couldn't copy, select the text";
  }

  async _copyAndAck(text, which) {
    const ok = await copyToClipboard(text);
    this._copyAck = { which, ok };
    if (ok && (which === 'token' || which === 'snippet')) this._secretCopied = true;
    // Success clears fast (1.5s); failure lingers longer (3s) so the
    // user has time to read the fallback instruction ("select the
    // text above") before the button reverts.
    const hold = ok ? 1500 : 3000;
    setTimeout(() => {
      if (this._copyAck && this._copyAck.which === which) this._copyAck = null;
    }, hold);
  }

  async _loadTokens() {
    if (this.tokens !== null) return; // load once when tab opens
    try {
      const res = await fetch(`/api/projects/${this.projectId}/tokens`);
      if (!res.ok) throw new Error('failed to load tokens');
      this.tokens = (await res.json()).tokens || [];
    } catch (e) {
      this.tokenError = e.message;
      this.tokens = [];
    }
  }

  _openTokenDialog() {
    this._secretCopied = false;
    this.showIssueToken = true;
    this.issuedToken = null;
    this.tokenError = '';
  }

  // Closing the issued panel loses the secret for good, so ask first
  // when nothing holding it was copied.
  async _requestCloseTokenDialog() {
    if (this.issuedToken && !this._secretCopied) {
      const ok = await confirm({
        title: 'Close without copying the token?',
        body: 'It will not be shown again. You would have to issue a new one.',
        confirmLabel: 'Close anyway',
        danger: true,
      });
      if (!ok) return;
    }
    this._closeTokenDialog();
  }

  _closeTokenDialog() {
    this.showIssueToken = false;
    this.issuedToken = null;
    this.tokenError = '';
  }

  async _issueToken(e) {
    const form = e.target;
    const name = form.name.value.trim();
    const roleVal = form.default_role_id ? form.default_role_id.value : '';
    const body = { name };
    if (roleVal) body.default_role_id = roleVal;
    try {
      await formButton(e, async () => {
        const res = await fetch(`/api/projects/${this.projectId}/tokens`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'failed');
        this.issuedToken = await res.json();
        // refresh list
        this.tokens = null;
        await this._loadTokens();
      });
      // The dialog stays open and swaps into the reveal panel — no
      // toast needed; the visual transition IS the feedback.
    } catch (err) {
      this.tokenError = err.message;
      toast.error(`Couldn't issue token: ${err.message}`);
    }
  }

  async _revokeToken(t) {
    const named = t.owned_by_caller !== false && t.name;
    const ok = await confirm({
      title: named ? `Revoke "${t.name}"?` : "Revoke another member's token?",
      body: 'Agents using it lose access immediately. This cannot be undone.',
      confirmLabel: 'Revoke',
      danger: true,
    });
    if (!ok) return;
    const id = t.id;
    try {
      const res = await fetch(`/api/projects/${this.projectId}/tokens/${id}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error('failed');
      this.tokens = null;
      await this._loadTokens();
      toast.success('Token revoked.');
    } catch (err) {
      this.tokenError = err.message;
      toast.error(`Couldn't revoke token: ${err.message}`);
    }
  }

  renderTokens() {
    const head = (action) => html`
      <div class="section-head">
        <h3 id="tokens-title">Access tokens</h3>
        <div class="spacer"></div>
        ${action}
      </div>`;
    if (!this._isMember()) {
      return html`
        <section class="mcp-section" aria-labelledby="tokens-title">
          ${head(null)}
          <p class="tokens-locked">
            Only project members can issue access tokens. Ask an admin to add
            you to the project.
          </p>
        </section>
      `;
    }
    // Lazy-load on first paint of the tab.
    if (this.tokens === null) {
      this._loadTokens();
      return html`
        <section class="mcp-section" aria-labelledby="tokens-title">
          ${head(null)}
          <div class="muted">Loading access tokens…</div>
        </section>`;
    }
    // Live credentials first; revoked ones stay out of the way.
    const active = this.tokens.filter((t) => !t.revoked_at);
    const revoked = this.tokens.filter((t) => t.revoked_at);
    return html`
      <section class="mcp-section" aria-labelledby="tokens-title">
      ${head(html`<button class="btn primary" @click=${() => this._openTokenDialog()}>New access token</button>`)}
      <p class="helper">
        Tokens are personal. Issue one per agent or machine, so revoking one
        disconnects only that agent.
      </p>
      ${this.tokenError ? html`<div class="error">${this.tokenError}</div>` : null}
      <div class="table-scroll">
      <table class="data-table">
        <thead>
          <tr>
            <th>Name</th>
            <th>Prefix</th>
            <th>Created</th>
            <th>Last used</th>
            <th>Status</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          ${
            active.length === 0
              ? html`<tr><td colspan="6" class="muted" style="text-align:center;padding:24px">${
                  revoked.length
                    ? 'No active access tokens. Issue one to connect an agent.'
                    : 'No access tokens yet. Issue one to connect your first agent.'
                }</td></tr>`
              : active.map((t) => this._renderTokenRow(t))
          }
          ${this._showRevoked ? revoked.map((t) => this._renderTokenRow(t)) : null}
        </tbody>
      </table>
      </div>
      ${
        revoked.length
          ? html`<button class="btn secondary more" aria-expanded=${this._showRevoked ? 'true' : 'false'}
                  @click=${() => (this._showRevoked = !this._showRevoked)}>
              ${this._showRevoked ? 'Hide revoked tokens' : `Show ${revoked.length} revoked`}
            </button>`
          : null
      }
      ${this.showIssueToken ? this._renderTokenDialog() : null}
      </section>
    `;
  }

  _renderTokenRow(t) {
    // Admins see other users' tokens with name + prefix redacted by
    // the backend — those are credentials, not project metadata. We
    // surface "—" for both fields and an "other user" hint so the
    // row reads as deliberately opaque rather than broken.
    const ownedByMe = t.owned_by_caller !== false;
    const nameCell = ownedByMe ? html`${t.name || ''}` : html`<span class="muted">—</span>`;
    const prefixCell = ownedByMe
      ? html`${t.prefix}…`
      : html`<span class="muted" title="Credentials redacted: tokens are personal to their owner.">—</span>`;
    return html`
      <tr>
        <td>${nameCell}</td>
        <td class="mono">${prefixCell}</td>
        <td title=${t.created_at || ''}>${t.created_at ? formatDate(t.created_at) : '—'}</td>
        <td title=${t.last_used_at || ''}>${t.last_used_at ? formatRelativeTime(t.last_used_at) : html`<span class="muted">Never</span>`}</td>
        <td>
          ${
            t.revoked_at
              ? html`<span class="status revoked">revoked</span>`
              : html`<span class="status active">active</span>`
          }
        </td>
        <td class="row-actions">
          ${
            t.revoked_at
              ? null
              : html`
                <button class="delete" title="Revoke token"
                        aria-label=${t.owned_by_caller !== false && t.name ? `Revoke ${t.name}` : 'Revoke token'}
                        @click=${() => this._revokeToken(t)}>✕</button>`
          }
        </td>
      </tr>
    `;
  }

  _renderTokenDialog() {
    if (this.issuedToken) {
      const secret = this.issuedToken.plaintext;
      // The snippet uses the origin this page is viewed on: the same
      // one the agent will reach the MCP on, whether localhost, a VPN
      // address or a public host.
      const url = mcpEndpoint(window.location.origin);
      const client = this._setupClient || MCP_CLIENTS[0].key;
      const snippet = setupSnippet(client, url, secret);
      return html`
        <div class="dialog">
          <div class="panel wide" role="dialog" aria-modal="true" aria-labelledby="issued-title">
            <h3 id="issued-title">Access token issued</h3>
            <div class="secret-banner">
              <strong>Copy this token now.</strong> It will not be shown again.
            </div>
            <div class="secret-row">
              <div class="secret">${secret}</div>
              <button class=${this._copyBtnClass('token')}
                      @click=${() => this._copyAndAck(secret, 'token')}>${this._copyBtnLabel('token', 'Copy')}</button>
            </div>
            <div class="setup-head">
              <label for="setup-client">Set up your agent with</label>
              <select id="setup-client" class="select"
                      @change=${(e) => (this._setupClient = e.target.value)}>
                ${MCP_CLIENTS.map((c) => html`<option value=${c.key} ?selected=${c.key === client}>${c.label}</option>`)}
              </select>
            </div>
            <div class="snippet">${snippet}</div>
            <p class="helper snippet-note">The snippet already includes your token.</p>
            <div class="actions-row" style="margin-top:16px;display:flex;gap:8px;justify-content:flex-end">
              <button class="btn secondary" @click=${() => this._requestCloseTokenDialog()}>Done</button>
              <button class=${this._copyBtnClass('snippet', 'primary')}
                      @click=${() => this._copyAndAck(snippet, 'snippet')}>${this._copyBtnLabel('snippet', 'Copy snippet')}</button>
            </div>
          </div>
        </div>
      `;
    }
    return html`
      <div class="dialog">
        <div class="panel" role="dialog" aria-modal="true" aria-labelledby="new-token-title">
          <h3 id="new-token-title">New access token</h3>
          ${this.tokenError ? html`<div class="error">${this.tokenError}</div>` : null}
          <form @submit=${(e) => this._issueToken(e)}>
            <nottario-field label="Name" hint="the agent or machine that will use it">
              <input name="name" required autofocus placeholder="laptop, ci-runner, …">
            </nottario-field>
            <nottario-field label="Default role" hint="optional, used when the agent does not name one">
              <select name="default_role_id">
                <option value="">(none)</option>
                ${this.roles.map((r) => html`<option value=${r.id}>${r.label}</option>`)}
              </select>
            </nottario-field>
            <div class="actions-row" style="margin-top:16px;display:flex;gap:8px;justify-content:flex-end">
              <button type="button" class="btn secondary"
                      @click=${() => this._closeTokenDialog()}>Cancel</button>
              <button type="submit" class="btn primary">Issue</button>
            </div>
          </form>
        </div>
      </div>
    `;
  }

  async unassignRole(userID, roleID) {
    const ok = await confirm({
      title: 'Unassign this role?',
      body: 'The user keeps any other role assignments and stays in the project even if this was their last role.',
      confirmLabel: 'Unassign',
      danger: true,
    });
    if (!ok) return;
    try {
      const res = await fetch(`/api/projects/${this.projectId}/members/${userID}/${roleID}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'unassign failed');
      await this.load();
      toast.success('Role unassigned.');
    } catch (err) {
      this.error = err.message;
      toast.error(`Couldn't unassign role: ${err.message}`);
    }
  }

  async removeMemberEntirely(userID, displayName) {
    const ok = await confirm({
      title: `Remove ${displayName} from the project?`,
      body: 'They lose access to this project entirely. Any tasks assigned to them keep their assignee — this only touches memberships.',
      confirmLabel: 'Remove from project',
      danger: true,
    });
    if (!ok) return;
    try {
      const res = await fetch(`/api/projects/${this.projectId}/members/${userID}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'remove failed');
      await this.load();
      toast.success('Member removed from project.');
    } catch (err) {
      this.error = err.message;
      toast.error(`Couldn't remove member: ${err.message}`);
    }
  }
}

customElements.define('nottario-project-settings', NottarioProjectSettings);
