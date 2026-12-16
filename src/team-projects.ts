import { groupProject, ProjectConflict, type recent } from "./session.js";
type Info = Awaited<ReturnType<typeof recent>>[number];

export function jobControls(items: Info[], active: () => boolean, reload: () => Promise<void>) {
  const list = document.getElementById("recent")!;
  const query = document.getElementById("jobFind") as HTMLInputElement;
  const jobs = document.getElementById("jobFilter") as HTMLSelectElement;
  const status = document.getElementById("storageStatus")!;
  const rows = new Map<Info, HTMLElement>();
  const previous = jobs.value;
  const names = Array.from(new Set(items.map((i) => i.job).filter((s): s is string => !!s))).sort(
    (a, b) => a.localeCompare(b),
  );
  jobs.replaceChildren(
    new Option("All jobs", ""),
    new Option("Unassigned", "-"),
    ...names.map((n) => new Option(n, "+" + n)),
  );
  jobs.value = Array.from(jobs.options).some((o) => o.value === previous) ? previous : "";
  const empty = document.createElement("p");
  function filter() {
    const term = query.value.trim().toLowerCase();
    let shown = 0;
    for (const [item, row] of rows) {
      const group = item.job ?? "";
      row.hidden =
        !!(jobs.value && jobs.value !== (group ? "+" + group : "-")) ||
        !(item.name + " " + group).toLowerCase().includes(term);
      if (!row.hidden) shown++;
    }
    empty.textContent = items.length
      ? "No matches. Clear the search or choose All jobs."
      : "No saved projects in this browser.";
    if (shown) empty.remove();
    else list.append(empty);
  }
  jobs.onchange = query.oninput = filter;
  function move(item: Info, row: HTMLElement) {
    rows.set(item, row);
    const tag = document.createElement("small");
    tag.textContent = item.job || "Unassigned";
    const button = document.createElement("button");
    button.textContent = "Move";
    button.title = "Change job for " + item.name;
    button.onclick = () => {
      if (!active()) return;
      const form = document.createElement("dialog");
      form.className = "moveJob";
      form.setAttribute("aria-label", "Move to job");
      const title = document.createElement("h2");
      title.textContent = "Move " + item.name;
      const label = document.createElement("label"),
        field = document.createElement("input");
      label.textContent = "Existing or new job";
      field.value = item.job || "";
      field.maxLength = 80;
      field.autocomplete = "off";
      const options = document.createElement("datalist");
      options.id = "jobOptions";
      options.append(...names.map((n) => new Option(n, n)));
      field.setAttribute("list", options.id);
      label.append(field);
      const text = document.createElement("p");
      text.textContent = "Leave blank to unassign. The PDF and review stay on this device.";
      const apply = document.createElement("button"),
        cancel = document.createElement("button");
      apply.textContent = "Apply";
      apply.className = "primary";
      cancel.textContent = "Cancel";
      cancel.onclick = () => form.close();
      form.onclose = () => form.remove();
      apply.onclick = async () => {
        if (!active() || apply.disabled) return;
        if (/[\p{Cc}\p{Cf}]/u.test(field.value)) {
          text.textContent = "Remove control and formatting characters.";
          return;
        }
        apply.disabled = true;
        form.close();
        try {
          await groupProject(item, field.value);
          if (!active()) return;
          jobs.value = query.value = "";
          status.textContent = "Updated the job for " + item.name + ".";
        } catch (e) {
          if (!active()) return;
          status.textContent =
            e instanceof ProjectConflict
              ? "The saved copy changed. Check the job and try again."
              : "Could not update this job.";
        }
        await reload();
      };
      field.onkeydown = (e) => {
        if (e.key === "Enter" && !e.isComposing) apply.click();
      };
      form.append(title, label, options, text, apply, cancel);
      document.body.append(form);
      form.showModal();
      field.select();
    };
    row.querySelector("button")?.append(tag);
    return button;
  }
  return { move, filter };
}
