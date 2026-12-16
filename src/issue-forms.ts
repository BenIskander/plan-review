import { allColumns, type Issue, type IssueBook, type IssueRow, type Space } from "./issue-types.js";
type Entry = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
const ui = <T extends keyof HTMLElementTagNameMap>(tag: T, text = "", className = "") => {
  const node = document.createElement(tag);
  node.textContent = text;
  node.className = className;
  return node;
};
function field(
  parent: HTMLElement,
  id: string,
  label: string,
  value: string,
  limit = 200,
  kind = "text",
  options?: string[],
) {
  const group = ui("label", label),
    control: Entry = options ? ui("select") : kind === "textarea" ? ui("textarea") : ui("input");
  control.id = "issue" + id;
  if (control instanceof HTMLSelectElement) {
    for (const option of options ?? []) control.append(new Option(option || "None", option));
  } else {
    control.maxLength = limit;
    control.autocomplete = "off";
    if (control instanceof HTMLInputElement) {
      control.type = kind;
      if (kind === "number") {
        control.step = "any";
        control.min = "0";
        control.required = true;
        control.max = "1000000000000";
      }
    } else control.rows = 3;
  }
  control.value = value;
  group.append(control);
  parent.append(group);
  return control;
}
function flag(parent: HTMLElement, id: string, label: string, checked: boolean) {
  const group = ui("label", "", "issueFlag"),
    control = ui("input");
  control.type = "checkbox";
  control.id = "issue" + id;
  control.checked = checked;
  group.append(control, label);
  parent.append(group);
  return control;
}
function formShell(title: string, sub: string, button: string, rowKey?: string) {
  const d = ui("dialog"),
    form = ui("form"),
    body = ui("div", "", "issueBody"),
    heading = ui("div", "", "issueHeading");
  d.className = "issueModal";
  d.id = "issueDialog";
  d.setAttribute("aria-label", title);
  form.id = "issueForm";
  heading.append(ui("h2", title), ui("span", sub));
  const foot = ui("div", "", "issueFoot"),
    error = ui("span", "", "issueError"),
    cancel = ui("button", "Cancel"),
    save = ui("button", button, "primary");
  cancel.type = "button";
  cancel.id = "issueCancel";
  save.id = "issueSave";
  error.setAttribute("role", "alert");
  foot.append(error, cancel, save);
  form.append(heading, body, foot);
  d.append(form);
  document.body.append(d);
  let dirty = false;
  const leave = (e: BeforeUnloadEvent) => {
    e.preventDefault();
    e.returnValue = true;
  };
  form.oninput = () => {
    if (!dirty) window.addEventListener("beforeunload", leave);
    dirty = true;
    cancel.textContent = "Discard";
  };
  const close = () => {
    window.removeEventListener("beforeunload", leave);
    d.close();
    d.remove();
    if (rowKey) {
      const parent = Array.from(document.querySelectorAll<HTMLElement>("#iTable tr[data-key]")).find(
        (tr) => tr.dataset.key === rowKey,
      );
      const focus = parent?.querySelector<HTMLElement>(".iEdit") ?? document.getElementById("iSearch");
      focus?.focus();
      focus?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  };
  cancel.onclick = close;
  d.oncancel = (e) => {
    e.preventDefault();
    if (dirty) error.textContent = "Unsaved changes. Save or choose Discard.";
    else close();
  };
  function show(apply: () => void) {
    form.onsubmit = (e) => {
      e.preventDefault();
      try {
        apply();
        close();
      } catch (e) {
        error.textContent = e instanceof Error ? e.message : "Check your inputs.";
      }
    };
    d.showModal();
  }
  return { body, show };
}
const grid = (target: HTMLElement, title: string) => {
  const g = ui("div", "", "issueGrid");
  target.append(ui("h3", title), g);
  return g;
};
const extend = (entry: Entry, span: number) => {
  entry.parentElement!.classList.add("issueSpan" + span);
  return entry;
};
export function issueProperties(book: IssueBook, row: IssueRow, apply: (v: Issue) => void) {
  const { issue: v, mark } = row;
  const { body, show } = formShell(
    "Issue #" + v.number,
    "Page " + row.page + " · " + row.cells.sheet + " · " + mark.kind,
    "Save issue",
    row.key,
  );
  const values = new Map<keyof Issue, Entry>();
  const edit = (
    target: HTMLElement,
    key: keyof Issue,
    label: string,
    limit = 200,
    kind = "text",
    choices?: string[],
  ) => {
    const f = field(
      target,
      key[0].toUpperCase() + key.slice(1),
      label,
      String(v[key]),
      limit,
      kind,
      choices,
    );
    values.set(key, f);
    return f;
  };
  const first = grid(body, "Tracking");
  extend(edit(first, "subject", "Subject"), 2).required = true;
  edit(
    first,
    "status",
    "Status",
    60,
    "text",
    book.statuses.map((s) => s.name),
  );
  edit(first, "priority", "Priority", 20, "text", ["Low", "Normal", "High", "Urgent"]);
  const text = extend(
    edit(first, "description", "Description", 5000, "textarea"),
    4,
  ) as HTMLTextAreaElement;
  text.placeholder = mark.text || "Add a field observation";
  edit(first, "author", "Author");
  extend(edit(first, "responsible", "Responsible contractor"), 2);
  edit(first, "due", "Due date", 10, "date");
  const punch = flag(first, "Punch", "Punch list", v.punch);
  const time = ui(
    "div",
    "Created " + row.cells.created + " · Modified " + row.cells.modified,
    "issueDates issueSpan3",
  );
  first.append(time);
  const info = grid(body, "Drawing and scope");
  (edit(info, "sheet", "Sheet number", 300) as HTMLInputElement).placeholder = String(row.cells.sheet);
  (extend(edit(info, "title", "Sheet title", 300), 3) as HTMLInputElement).placeholder = String(
    row.cells.title,
  );
  edit(info, "category", "Bid category");
  edit(info, "spec", "Specification section");
  edit(info, "rfi", "RFI number");
  edit(info, "submittal", "Submittal number");
  extend(edit(info, "location", "Location"), 2);
  info.append(ui("span", "Automatic spaces · " + (row.cells.spaces || "None"), "issueDates issueSpan2"));
  let spaceType: Entry | undefined, spaceName: Entry | undefined;
  if (mark.kind === "rectangle" || mark.kind === "polygon") {
    spaceType = field(info, "Space", "Use outline as", v.space?.kind ?? "", 20, "text", [
      "",
      "Building",
      "Area",
      "Room",
    ]);
    spaceName = extend(field(info, "SpaceName", "Space name", v.space?.name ?? "", 120), 3);
    const toggle = () => {
      spaceName!.disabled = !spaceType!.value;
      spaceName!.required = !!spaceType!.value;
    };
    spaceType.onchange = toggle;
    toggle();
  } else
    body.append(
      ui("p", "Draw a rectangle or polygon and edit its issue to define a building, work area or room."),
    );
  const prices = grid(body, "Cost");
  const quantity = edit(prices, "quantity", "Quantity", 30, "number"),
    price = edit(prices, "price", "Unit cost · USD", 30, "number");
  const total = ui("strong", "", "issueDates issueSpan2");
  prices.append(total);
  const update = () => {
    const n = Number(quantity.value) * Number(price.value);
    total.textContent =
      "Total · " +
      (Number.isFinite(n)
        ? (Math.round(Number((n * 100).toPrecision(15))) / 100).toLocaleString("en-US", {
            style: "currency",
            currency: "USD",
          })
        : "Check values");
  };
  quantity.oninput = price.oninput = update;
  update();
  const inputs = new Map<string, Entry>();
  if (book.fields.length) {
    const extra = grid(body, "Custom fields");
    book.fields.forEach((name, i) => {
      inputs.set(
        name,
        extend(
          field(extra, "Custom" + i, name, Object.hasOwn(v.custom, name) ? v.custom[name] : "", 1000),
          2,
        ),
      );
    });
  }
  body.append(ui("h3", "Discussion · " + v.comments.length));
  const thread = ui("div", "", "issueThread");
  const positions = new Map(v.comments.map((c, i) => [c.id, i + 1]));
  for (const [i, c] of v.comments.entries()) {
    const note = ui("article");
    note.append(
      ui(
        "b",
        "#" +
          (i + 1) +
          " · " +
          (c.author || "Unassigned") +
          (c.parent ? " · Reply to #" + positions.get(c.parent) : ""),
      ),
      ui("small", new Date(c.created).toISOString()),
      ui("p", c.message),
    );
    thread.append(note);
  }
  if (thread.childElementCount) body.append(thread);
  const newNote = ui("div", "", "issueGrid");
  body.append(newNote);
  const author = extend(field(newNote, "By", "Comment author", v.author), 2);
  const reply = extend(field(newNote, "Reply", "Reply to", "", 100, "text", []), 2);
  reply.append(
    new Option("New thread", ""),
    ...v.comments.map((c, i) => new Option("#" + (i + 1) + " · " + c.message.slice(0, 45), c.id)),
  );
  const message = extend(
    field(newNote, "Comment", "Add comment with this save", "", 5000, "textarea"),
    4,
  );
  body.append(
    ui(
      "p",
      "Saved with the browser project. Drawing PDFs omit issue details. Reports include the discussion.",
    ),
  );
  show(() => {
    const entries = Object.fromEntries([...values].map(([k, f]) => [k, f.value.trim()]));
    const next: Issue = {
      ...v,
      ...entries,
      punch: punch.checked,
      modified: Date.now(),
      quantity: Number(quantity.value),
      price: Number(price.value),
      custom: Object.fromEntries([...inputs].map(([name, f]) => [name, f.value.trim()])),
      space: spaceType?.value
        ? { kind: spaceType.value as Space["kind"], name: spaceName!.value.trim() }
        : undefined,
    };
    if (reply.value && !message.value.trim()) throw Error("Enter a reply before saving.");
    if (message.value.trim())
      next.comments = [
        ...v.comments,
        {
          id: crypto.randomUUID(),
          parent: reply.value || undefined,
          author: author.value.trim() || next.author,
          message: message.value.trim(),
          created: Date.now(),
        },
      ];
    apply(next);
  });
}

export function issueSettings(book: IssueBook, apply: (v: IssueBook) => void) {
  const { body, show } = formShell("Register settings", "Applies to this PDF", "Save settings");
  const main = grid(body, "Custom legend");
  const title = extend(field(main, "Legend", "Legend title", book.legend.title, 120), 2);
  title.required = true;
  const by = extend(field(main, "LegendBy", "Group legend by", "", 80, "text", []), 2);
  for (const c of allColumns(book)) by.append(new Option(c.label, c.key));
  by.value = book.legend.by;
  body.append(ui("h3", "Statuses"));
  const list = ui("div", "", "issueStatuses");
  for (const s of book.statuses) {
    const swatch = ui("i");
    swatch.style.background = s.color;
    const label = ui("span");
    label.append(swatch, s.name + " · " + (s.closed ? "Closed" : "Open"));
    list.append(label);
  }
  body.append(list);
  const statusGrid = ui("div", "", "issueGrid");
  body.append(statusGrid);
  const name = extend(field(statusGrid, "NewStatus", "Add a status", "", 60), 2);
  const color = field(statusGrid, "StatusColor", "Color", "#7343a1", 7, "color");
  const closed = flag(statusGrid, "Closed", "Counts as closed", false);
  const custom = grid(body, "Custom fields");
  const extra = extend(field(custom, "NewField", "Add a text column", "", 60), 2);
  custom.append(ui("span", book.fields.join(" · ") || "No custom columns yet.", "issueDates issueSpan2"));
  body.append(
    ui(
      "p",
      "Use the same names throughout the PDF. Statuses and fields are additive to preserve history. To group by a new column, save it first.",
    ),
  );
  show(() => {
    const f = extra.value.trim(),
      s = name.value.trim();
    apply({
      ...book,
      legend: { title: title.value.trim(), by: by.value },
      fields: f ? [...book.fields, f] : book.fields,
      statuses: s
        ? [...book.statuses, { name: s, closed: closed.checked, color: color.value }]
        : book.statuses,
    });
  });
}
