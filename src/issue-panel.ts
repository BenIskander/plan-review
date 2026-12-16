import {
  allColumns,
  defaultColumns,
  type Column,
  type IssueActions,
  type IssueRow,
  type IssueView,
  type Report,
} from "./issue-types.js";

const pageSize = 50;
const order = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const value = (row: IssueRow, key: string) => String(row.cells[key] ?? "");
const name = (columns: Column[], key: string) => columns.find((c) => c.key === key)?.label ?? key;
const pressed = (button: HTMLButtonElement, on: boolean) =>
  button.setAttribute("aria-pressed", String(on));
function element<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  el.textContent = text;
  return el;
}
function button(id: string, text: string, description: string, click: () => void) {
  const b = element("button", "", text);
  if (id) b.id = id;
  b.type = "button";
  b.title = description;
  b.onclick = click;
  return b;
}
function select(id: string, label: string) {
  const el = element("select");
  el.setAttribute("aria-label", label);
  el.title = label;
  if (id) el.id = id;
  return el;
}
function options(s: HTMLSelectElement, items: [string, string][]) {
  const current = s.value;
  if (
    s.length === items.length &&
    items.every(([key, text], i) => s.options[i].value === key && s.options[i].textContent === text)
  )
    return;
  s.replaceChildren(...items.map(([key, text]) => new Option(text, key)));
  if (items.some(([key]) => key === current)) s.value = current;
}
function compare(a: IssueRow, b: IssueRow, key: string) {
  const x = a.cells[key],
    y = b.cells[key];
  if (typeof x === "number" && typeof y === "number") return x - y;
  return order.compare(String(x ?? ""), String(y ?? ""));
}
function dot(color: string) {
  const d = element("span", "iDot");
  d.style.backgroundColor = color;
  return d;
}
function rowText(row: IssueRow, key: string) {
  const v = row.cells[key];
  if (key === "total" && typeof v === "number") return currency.format(v);
  if (key === "price" && typeof v === "number") return "$" + v;
  if (key === "number") return "#" + v;
  return value(row, key);
}

export class IssuePanel {
  private readonly search = element("input");
  private readonly scope = select("iScope", "Pages to include");
  private readonly state = select("iState", "Open or closed");
  private readonly status = select("iStatus", "Filter by status");
  private readonly group = select("iGroup", "Group by");
  private readonly format = select("iFormat", "Issue report format");
  private readonly punch = button("iPunch", "Punch list", "Show only punch items", () => {
    pressed(this.punch, !this.punchOnly);
    this.filter();
  });
  private readonly reset = button("iReset", "Reset", "Clear filters, grouping and sort", () =>
    this.clear(),
  );
  private readonly columns = button("iColumns", "Columns", "Choose visible fields", () =>
    this.chooseColumns(),
  );
  private readonly drawer = element("div", "iDrawer");
  private readonly grid = element("div", "iScroll");
  private readonly table = element("table");
  private readonly legend = element("div", "iLegend");
  private readonly summary = element("span", "iSummary");
  private readonly prev = button("iPrev", "‹", "Previous results", () => this.turn(-1));
  private readonly next = button("iNext", "›", "Next results", () => this.turn(1));
  private readonly report = button(
    "iExport",
    "Export",
    "Export matching rows on all result pages, including all fields and comments",
    () => this.download(),
  );
  private sort = "number";
  private reverse = false;
  private offset = 0;
  private by = "";
  private chip?: string;
  private selection = "";
  private selectedIndex = -1;
  private readonly abort = new AbortController();
  constructor(
    private host: HTMLElement,
    private get: () => IssueView,
    private actions: IssueActions,
  ) {
    const controls = element("div", "iControls"),
      bar = element("div", "iBar"),
      foot = element("div", "iFoot");
    const expand = button("iExpand", "⤢", "Expand issue panel", () => {
      const on = host.classList.toggle("expanded");
      expand.title = on ? "Reduce issue panel" : "Expand issue panel";
      expand.setAttribute("aria-label", expand.title);
      expand.textContent = on ? "⤡" : "⤢";
      pressed(expand, on);
    });
    const close = button("iClose", "×", "Close issue panel", () => actions.close());
    for (const b of [expand, close, this.prev, this.next]) b.setAttribute("aria-label", b.title);
    pressed(expand, false);
    pressed(this.punch, false);
    this.search.type = "search";
    this.search.id = "iSearch";
    this.search.maxLength = 200;
    this.search.placeholder = "Search all fields";
    this.search.setAttribute("aria-label", "Search all issue fields");
    this.search.oninput = () => this.filter();
    options(this.scope, [
      ["all", "All pages"],
      ["page", "Current page"],
    ]);
    options(this.state, [
      ["all", "All issues"],
      ["open", "Open only"],
      ["closed", "Closed only"],
    ]);
    this.format.onchange = () => this.actions.filterChanged();
    options(this.format, [
      ["pdf", "PDF"],
      ["csv", "CSV"],
      ["xml", "Excel XML"],
    ]);
    for (const s of [this.scope, this.state, this.status, this.group]) s.onchange = () => this.filter();
    const settings = button("iSettings", "Settings", "Manage statuses, custom fields and legend", () =>
      actions.settings(),
    );
    this.columns.setAttribute("aria-expanded", "false");
    this.columns.setAttribute("aria-controls", "iColumnPicker");
    this.drawer.id = "iColumnPicker";
    this.drawer.hidden = true;
    this.drawer.setAttribute("role", "group");
    this.drawer.setAttribute("aria-label", "Visible columns");
    controls.append(
      element("strong", "", "Issues"),
      this.search,
      this.scope,
      this.state,
      this.status,
      this.punch,
      this.group,
      this.reset,
      element("span", "iDivider"),
      this.columns,
      settings,
    );
    controls.addEventListener(
      "focusin",
      (e) => {
        if (e.target instanceof HTMLElement)
          e.target.scrollIntoView({ block: "nearest", inline: "nearest" });
      },
      { signal: this.abort.signal },
    );
    bar.append(controls, expand, close);
    this.table.id = "iTable";
    this.table.setAttribute("aria-label", "Markup and issue list");
    this.grid.tabIndex = 0;
    this.grid.setAttribute("role", "region");
    this.grid.setAttribute("aria-label", "Visible markup layers. Scroll for more fields.");
    this.grid.append(this.table);
    this.legend.id = "iLegend";
    this.summary.setAttribute("role", "status");
    const exports = element("div", "iReports");
    const cue = element("span", "iExportNotice", "Matching rows · All fields and comments");
    cue.id = "iExportNotice";
    this.report.setAttribute("aria-describedby", cue.id);
    exports.append(cue, this.format, this.report);
    foot.append(this.prev, this.next, this.summary, exports);
    host.replaceChildren(bar, this.legend, this.grid, foot, this.drawer);
    host.addEventListener(
      "keydown",
      (e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          if (!this.drawer.hidden) this.hideColumns();
          else if (e.target === this.search && this.search.value) {
            this.search.value = "";
            this.filter();
          } else actions.close();
        }
      },
      { signal: this.abort.signal },
    );
    this.refresh();
  }
  private get punchOnly() {
    return this.punch.getAttribute("aria-pressed") === "true";
  }
  private clear() {
    this.search.value = "";
    this.scope.value = this.state.value = "all";
    this.status.value = this.group.value = "";
    pressed(this.punch, false);
    this.sort = "number";
    this.reverse = false;
    this.chip = undefined;
    this.filter();
  }
  private filter() {
    this.actions.filterChanged();
    this.offset = 0;
    this.grid.scrollTop = 0;
    this.render(false);
  }
  private turn(delta: number) {
    this.offset += delta * pageSize;
    this.grid.scrollTop = 0;
    this.render(false);
  }
  private hideColumns() {
    this.drawer.hidden = true;
    this.drawer.replaceChildren();
    this.columns.setAttribute("aria-expanded", "false");
    this.columns.focus();
  }
  private chooseColumns() {
    if (!this.drawer.hidden) {
      this.hideColumns();
      return;
    }
    const { book } = this.get();
    const keys = new Set(book.columns.length ? book.columns : defaultColumns);
    const fields = element("div", "iFields");
    const checks = allColumns(book).map((c) => {
      const label = element("label");
      const input = element("input");
      input.type = "checkbox";
      input.value = c.key;
      input.checked = keys.has(c.key);
      label.append(input, c.label);
      fields.append(label);
      return input;
    });
    const row = element("div", "iColumnBar");
    const apply = button("iApplyColumns", "Apply", "Save visible columns to this project", () => {
      const visible = checks.filter((c) => c.checked).map((c) => c.value);
      if (!visible.length) return;
      this.hideColumns();
      this.actions.columns(visible);
    });
    const update = () => {
      apply.disabled = !checks.some((c) => c.checked);
    };
    fields.onchange = update;
    row.append(
      element("strong", "", "Columns"),
      button("iDefaultColumns", "Default", "Choose the default columns", () => {
        for (const c of checks) c.checked = defaultColumns.includes(c.value);
        update();
      }),
      button("iAllColumns", "All", "Select all columns", () => {
        for (const c of checks) c.checked = true;
        update();
      }),
      button("iBackColumns", "Back", "Discard column changes", () => this.hideColumns()),
      apply,
    );
    this.drawer.replaceChildren(row, fields);
    this.columns.setAttribute("aria-expanded", "true");
    this.drawer.hidden = false;
    checks[0].focus();
  }
  private filtered(view: IssueView, cols: Column[]) {
    const term = this.search.value.trim().toLowerCase(),
      stage = this.state.value;
    const group = this.group.value,
      selectedStatus = this.status.value;
    const matches = view.rows.filter(
      (row) =>
        (this.scope.value === "all" || row.page === view.page) &&
        (stage === "all" || row.closed === (stage === "closed")) &&
        (!this.punchOnly || row.issue.punch) &&
        (!selectedStatus || row.issue.status === selectedStatus) &&
        (!term || cols.some((c) => value(row, c.key).toLowerCase().includes(term))),
    );
    const counts = new Map<string, number>();
    for (const row of matches) {
      const v = value(row, this.by);
      counts.set(v, (counts.get(v) ?? 0) + 1);
    }
    const rows =
      this.chip === undefined ? matches : matches.filter((row) => value(row, this.by) === this.chip);
    rows.sort((a, b) => {
      if (group) {
        const first = value(a, group),
          second = value(b, group);
        if (first !== second) {
          const result =
            compare(a, b, group) || first.localeCompare(second, "en") || (first < second ? -1 : 1);
          return group === this.sort && this.reverse ? -result : result;
        }
      }
      return compare(a, b, this.sort) * (this.reverse ? -1 : 1) || a.issue.number - b.issue.number;
    });
    const filter = [
      "Visible layers",
      this.scope.value === "page" ? "Page " + view.page : "All pages",
      stage !== "all" ? stage + " only" : "",
      selectedStatus ? "Status = " + selectedStatus : "",
      this.punchOnly ? "Punch list" : "",
      term ? "Search = " + this.search.value.trim() : "",
      this.chip !== undefined ? name(cols, this.by) + " = " + (this.chip || "(blank)") : "",
      group ? "Grouped by " + name(cols, group) : "",
      "Sort by " + name(cols, this.sort) + (this.reverse ? " descending" : " ascending"),
    ]
      .filter(Boolean)
      .join(" · ");
    return { rows, counts, filter };
  }
  private download() {
    const view = this.get(),
      columns = allColumns(view.book);
    const { rows, filter } = this.filtered(view, columns);
    if (!rows.length) return;
    const report: Report = { file: view.file, legend: view.book.legend, columns, rows, filter };
    this.actions.export(this.format.value as "csv" | "pdf" | "xml", report);
  }
  private legendOffset = 0;
  private drawLegend(view: IssueView, cols: Column[], counts: Map<string, number>) {
    const { book } = view;
    const title = element("strong", "", book.legend.title);
    title.title = book.legend.title + " · " + name(cols, this.by);
    const list = element("div", "iKeys");
    const before = this.legend.querySelector(".iKeys")?.scrollLeft ?? 0;
    this.legend.replaceChildren(title, list);
    if (this.chip !== undefined && !counts.has(this.chip)) counts.set(this.chip, 0);
    const keys = [...counts.keys()].sort(order.compare);
    if (this.legendOffset >= keys.length) this.legendOffset = 0;
    const subset = keys.slice(this.legendOffset, this.legendOffset + pageSize);
    if (this.chip !== undefined && !subset.includes(this.chip)) subset.unshift(this.chip);
    const page = (delta: number) => {
      this.legendOffset += pageSize * delta;
      this.drawLegend(view, cols, counts);
      const buttons = this.legend.querySelectorAll<HTMLButtonElement>("button[data-value]");
      buttons[0]?.focus();
    };
    if (this.legendOffset > 0)
      list.append(button("", "‹ Previous", "Previous legend entries", () => page(-1)));
    for (const k of subset) {
      const label = k || "(blank)";
      const b = button("", "", name(cols, this.by) + " · " + label, () => {
        this.chip = this.chip === k ? undefined : k;
        this.filter();
      });
      b.dataset.value = k;
      pressed(b, this.chip === k);
      if (this.by === "status")
        b.append(dot(book.statuses.find((s) => s.name === k)?.color ?? "#536b86"));
      b.append(element("span", "iKey", label), element("b", "", String(counts.get(k))));
      list.append(b);
    }
    if (this.legendOffset + pageSize < keys.length)
      list.append(button("", "More ›", "More legend entries", () => page(1)));
    if (!keys.length) list.append(element("span", "", "No matching entries"));
    list.scrollLeft = before;
  }
  private header(cols: Column[]) {
    const tr = this.table.createTHead().insertRow();
    const start = element("th", "iFirst", "Actions");
    start.scope = "col";
    tr.append(start);
    for (const col of cols) {
      const th = element("th");
      th.scope = "col";
      th.dataset.field = col.key;
      const sorted = this.sort === col.key;
      if (sorted) th.setAttribute("aria-sort", this.reverse ? "descending" : "ascending");
      const b = button("", col.label, "Sort by " + col.label, () => {
        this.reverse = this.sort === col.key && !this.reverse;
        this.sort = col.key;
        this.filter();
      });
      b.dataset.sort = col.key;
      if (sorted) {
        const arrow = element("span", "", this.reverse ? "↓" : "↑");
        arrow.setAttribute("aria-hidden", "true");
        b.append(arrow);
      }
      th.append(b);
      tr.append(th);
    }
  }
  private fill(row: IssueRow, tr: HTMLTableRowElement, cols: Column[], view: IssueView) {
    tr.dataset.key = row.key;
    const cell = tr.insertCell();
    cell.className = "iFirst";
    const locate = button("", "Locate", "Go to #" + row.issue.number + " on page " + row.page, () =>
      this.actions.locate(row.key),
    );
    locate.className = "iLocate";
    const edit = button("", "Edit", "Edit issue #" + row.issue.number + " and comments", () =>
      this.actions.edit(row.key),
    );
    edit.className = "iEdit";
    cell.append(locate, edit);
    for (const col of cols) {
      const td = tr.insertCell(),
        key = col.key;
      td.dataset.field = key;
      const v = rowText(row, key);
      td.title = v;
      if (key === "status") {
        const s = select("", "Status for issue #" + row.issue.number);
        s.className = "iStatus";
        options(
          s,
          view.book.statuses.map((item) => [item.name, item.name]),
        );
        s.value = row.issue.status;
        s.onchange = () => this.actions.status(row.key, s.value);
        td.append(dot(row.color), s);
      } else {
        td.textContent = v || "—";
        if (typeof row.cells[key] === "number") td.className = "iNumeric";
        if (key === "priority" && ["High", "Urgent"].includes(v)) td.className = "iPriority";
        if (key === "punch" && row.issue.punch) td.className = "iPunch";
        if (key === "number" && row.issue.punch) td.title = v + " · Punch list";
        td.ondblclick = () => this.actions.edit(row.key);
      }
    }
  }
  private render(reveal: boolean) {
    const view = this.get(),
      book = view.book,
      cols = allColumns(book);
    const focus = this.host.contains(document.activeElement)
      ? (document.activeElement as HTMLElement)
      : null;
    const activeRow = focus?.closest("tr")?.dataset.key;
    const scrollTop = this.grid.scrollTop,
      scrollLeft = this.grid.scrollLeft;
    const keys = new Set(book.columns.length ? book.columns : defaultColumns);
    const shown = cols.filter((c) => keys.has(c.key));
    if (!keys.has(this.sort)) {
      this.sort = shown[0]?.key ?? "number";
      this.reverse = false;
    }
    if (this.by !== book.legend.by) {
      this.by = book.legend.by;
      this.chip = undefined;
      this.legendOffset = 0;
    }
    options(this.status, [
      ["", "Any status"],
      ...book.statuses.map<[string, string]>((s) => [s.name, s.name]),
    ]);
    options(this.group, [
      ["", "No grouping"],
      ...cols.map<[string, string]>((c) => [c.key, "By " + c.label]),
    ]);
    const { rows, counts, filter } = this.filtered(view, cols);
    this.drawLegend(view, cols, counts);
    const selected = new Set(view.selected);
    const pick = rows.findIndex((row) => selected.has(row.key));
    const target = pick === -1 ? "" : rows[pick].key;
    const follow = reveal && target && (this.selection !== target || this.selectedIndex !== pick);
    if (follow) this.offset = Math.floor(pick / pageSize) * pageSize;
    if (this.offset >= rows.length)
      this.offset = Math.max(0, Math.floor((rows.length - 1) / pageSize) * pageSize);
    const end = Math.min(rows.length, this.offset + pageSize);
    this.prev.disabled = this.offset === 0;
    this.next.disabled = end === rows.length;
    this.prev.hidden = this.next.hidden = rows.length <= pageSize;
    const open = rows.reduce((n, row) => n + Number(!row.closed), 0);
    this.summary.textContent =
      (rows.length > pageSize ? this.offset + 1 + "–" + end + " of " : "") +
      rows.length +
      " · " +
      open +
      " open · " +
      (rows.length - open) +
      " closed";
    this.summary.title = filter + " · " + rows.length + " of " + view.rows.length + " visible markups";
    this.report.disabled = rows.length === 0;
    this.table.replaceChildren();
    this.header(shown);
    const body = this.table.createTBody();
    let previous: string | undefined;
    let destination: HTMLTableRowElement | undefined;
    let refocus: HTMLElement | undefined;
    for (let i = this.offset; i < end; i++) {
      const row = rows[i];
      const group = this.group.value;
      if (group) {
        const current = value(row, group);
        if (current !== previous) {
          const heading = element("th", "iGroup", name(cols, group) + " · " + (current || "(blank)"));
          heading.colSpan = shown.length + 1;
          heading.scope = "rowgroup";
          heading.title = heading.textContent ?? "";
          body.insertRow().append(heading);
        }
        previous = current;
      }
      const tr = body.insertRow();
      this.fill(row, tr, shown, view);
      if (selected.has(row.key)) tr.classList.add("iSelected");
      if (row.key === target) destination = tr;
      if (row.key === activeRow)
        refocus = Array.from(tr.querySelectorAll<HTMLElement>("button,select")).find(
          (b) => b.className === focus?.className,
        );
    }
    if (!rows.length) {
      const empty = body.insertRow().insertCell();
      empty.colSpan = shown.length + 1;
      empty.className = "iEmpty";
      empty.textContent = view.rows.length
        ? "No matches. Clear a filter or use Reset."
        : "Draw a markup on a visible layer to start tracking issues.";
    }
    this.grid.scrollLeft = scrollLeft;
    this.grid.scrollTop = scrollTop;
    if (focus && !focus.isConnected) {
      const { sort, value } = focus.dataset;
      if (sort !== undefined)
        refocus = Array.from(this.host.querySelectorAll<HTMLElement>("[data-sort]")).find(
          (b) => b.dataset.sort === sort,
        );
      if (value !== undefined)
        refocus = Array.from(this.legend.querySelectorAll<HTMLElement>("[data-value]")).find(
          (b) => b.dataset.value === value,
        );
      (refocus ?? this.grid).focus({ preventScroll: true });
    }
    if (follow && destination) {
      const bounds = this.grid.getBoundingClientRect(),
        row = destination.getBoundingClientRect();
      const top = bounds.top + (this.table.tHead?.offsetHeight ?? 0);
      if (row.top < top || row.bottom > bounds.bottom) this.grid.scrollTop += row.top - top;
    }
    this.selection = target;
    this.selectedIndex = pick;
  }
  refresh() {
    this.render(true);
  }
  destroy() {
    this.abort.abort();
    this.host.replaceChildren();
    this.host.classList.remove("expanded");
  }
}
