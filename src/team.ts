import { createBoard, localMark } from "./team-board.js";
import { hosted, requestRoom } from "./team-transport.js";
import { connection } from "./team-live.js";
import type { Book } from "./session.js";
import type { Item, Drawing, Entry, Role, RoomView, Shape, Tool } from "./team-types.js";
import { newPage } from "./mark-types.js";
import { commitMarks, reserveIssues } from "./markup-handoff.js";
import { validatePage } from "./mark-model.js";

function node<T extends keyof HTMLElementTagNameMap>(tag: T, text = "", cls = "") {
  const n = document.createElement(tag);
  n.className = cls;
  n.textContent = text;
  return n;
}
function button(label: string, run: () => void, cls = "") {
  const b = node("button", label, cls);
  b.onclick = run;
  return b;
}
function input(label: string, max: number, id: string) {
  const wrapper = node("label", label);
  const field = node("input");
  field.maxLength = max;
  field.autocomplete = "off";
  field.spellcheck = false;
  field.id = id;
  wrapper.append(field);
  return { wrapper, field };
}
const scope = hosted ? "Private host" : "This browser";
const byline = (entry: Entry) =>
  "#" +
  entry.seq +
  " · " +
  entry.name +
  " (" +
  entry.role +
  ") · " +
  new Date(entry.time).toLocaleString();
function outline({ a, b, page, tool }: Shape): Shape {
  return { a, b, page, tool };
}
function copyToBook(book: Book, item: Item) {
  const page = book.pages[item.page - 1];
  const prior = page.marks ?? newPage();
  const mark = localMark(item, page);
  const layers = prior.layers.slice();
  let layer = layers.find((l) => l.name.trim().toLowerCase() === "review room");
  if (layer && (!layer.visible || layer.locked)) throw Error("locked");
  if (!layer) {
    layer = { id: crypto.randomUUID(), name: "Review room", visible: true, locked: false };
    layers.push(layer);
  }
  mark.layer = layer.id;
  const updated = validatePage({ marks: [...prior.marks, mark], layers });
  const commit = reserveIssues(book, (sheet) => (sheet === page ? updated : undefined));
  commitMarks(page, updated);
  commit();
}
export function openRoom(book: Book, start: number, changed: () => void) {
  const dialog = node("dialog", "", "teamDialog");
  dialog.id = "teamRoom";
  dialog.setAttribute("aria-labelledby", "teamTitle");
  const header = node("div", "", "teamHead");
  const identity = node("div");
  const heading = node("h2", "Review room");
  heading.id = "teamTitle";
  const who = node("div", scope, "teamWho");
  const exit = button("Close", leave);
  const state = node("strong", "", "teamState");
  identity.append(heading, who);
  header.append(identity, state, exit);
  const lobby = node("div", "", "teamLobby");
  const waiting = node("p", "");
  waiting.setAttribute("role", "status");
  const file = node(
    "div",
    (book.original ? "Original" : "Incoming") + " · " + book.name + " · " + book.pages.length + " pages",
    "teamFile",
  );
  const person = input("Your display name", 60, "teamName");
  const title = input("New room name", 100, "teamNameNew");
  const invite = input("Private room code", 97, "teamCode");
  invite.field.type = "password";
  const create = button("Create room", () => void enter(true), "primary");
  const join = button("Join room", () => void enter(false), "primary");
  const choices = node("div", "", "teamChoices");
  for (const [label, field, action] of [
    ["Start a review", title, create],
    ["Join a review", invite, join],
  ] as const) {
    const block = node("div");
    block.append(node("h3", label), field.wrapper, action);
    choices.append(block);
    field.field.onkeydown = (e) => {
      if (e.key === "Enter" && !e.isComposing) action.click();
    };
  }
  const privacy = hosted
    ? "This host receives the PDF fingerprint, room title, names and shared review content. Anyone with the right code and a matching PDF can join. Use a trusted private host. Rooms are erased when its process stops."
    : "Rooms stay in this browser profile on this site. Open another window here with the same PDF. Other users and sites on this origin can access stored codes and room data. Use only on a trusted device.";
  lobby.append(
    file,
    node(
      "p",
      "Each participant opens an identical PDF. Your document, file name and personal markups stay out of the room.",
    ),
    node("p", privacy),
    person.wrapper,
    choices,
    waiting,
    node(
      "p",
      "Display names are self-reported. Keep access codes private. A room is independent of saved projects.",
    ),
  );
  dialog.append(header, lobby);
  document.body.append(dialog);
  let joining = false,
    disposed = false,
    closeGuard = () => true,
    dispose = () => {};
  function leave() {
    if (!closeGuard()) return;
    if (joining && !confirm("Cancel opening the review? A pending request may still complete.")) return;
    cleanup();
    dialog.close();
  }
  function cleanup() {
    if (disposed) return;
    disposed = true;
    dispose();
  }
  dialog.oncancel = (e) => {
    e.preventDefault();
    leave();
  };
  dialog.onclose = () => {
    cleanup();
    dialog.remove();
  };
  dialog.showModal();
  person.field.focus();
  async function enter(creating: boolean) {
    if (joining || disposed) return;
    const name = person.field.value.trim();
    const text = title.field.value.trim();
    const code = invite.field.value.trim();
    if (!name || /[a-f0-9]{32}\.[a-f0-9]{64}/i.test(name)) {
      waiting.textContent = "Enter a display name.";
      person.field.focus();
      return;
    }
    if (creating && !text) {
      waiting.textContent = "Enter a new room name.";
      title.field.focus();
      return;
    }
    if (!creating && !/^[0-9a-f]{32}\.[0-9a-f]{64}$/.test(code)) {
      waiting.textContent = "Enter the full private code from the room owner.";
      invite.field.focus();
      return;
    }
    joining = true;
    choices.inert = person.field.disabled = true;
    waiting.textContent = "Checking this PDF locally…";
    try {
      const bytes = await crypto.subtle.digest("SHA-256", await book.file.arrayBuffer());
      if (disposed || !dialog.open) return;
      const hash = Array.from(new Uint8Array(bytes), (n) => n.toString(16).padStart(2, "0")).join("");
      waiting.textContent = "Opening review…";
      const result = await requestRoom({
        hash,
        op: creating
          ? { kind: "create", title: text, pages: book.pages.length, name }
          : { kind: "read", code },
      });
      if (disposed || !dialog.open) {
        // Cancellation may have raced a successful create. Retire that unshared room.
        if (result.kind === "view" && result.ownerCode)
          await requestRoom({ hash, op: { kind: "end", code: result.ownerCode } });
        return;
      }
      if (result.kind === "error") {
        waiting.textContent = result.message;
        return;
      }
      if (
        result.kind !== "view" ||
        result.view.pages !== book.pages.length ||
        (creating && !result.ownerCode)
      )
        throw Error();
      invite.field.value = "";
      startReview(result.view, name, hash, result.ownerCode ?? code, creating);
    } catch {
      waiting.textContent = hosted
        ? "Unable to verify this PDF or contact the private host. Check the file and connection."
        : "Unable to open the room. Check the PDF and local browser storage.";
    } finally {
      joining = false;
      choices.inert = person.field.disabled = false;
    }
  }
  function startReview(initial: RoomView, name: string, hash: string, code: string, created: boolean) {
    let view = initial;
    const canEdit = view.role === "owner" || view.role === "editor";
    let page = start,
      selected: number | null = null,
      tool: Tool | null = null;
    let draft: Shape | null = null,
      edit: { id: number; base: number } | undefined;
    let sending = false,
      retrying = false,
      lost = false;
    let info: "review" | "history" | "access" = "review",
      savedOwnerCode = !created;
    let activityLimit = 40,
      filter: "all" | "open" | "page" = "all";
    lobby.remove();
    heading.textContent = view.title;
    who.textContent = scope + " · " + name + " · " + view.role;
    state.textContent = "Live";
    exit.textContent = "Leave";
    dialog.classList.add("inRoom");
    const canvas = node("div", "", "teamLeft"),
      host = node("div", "", "teamBoard");
    const drawBar = node("div", "", "teamTools");
    const drawingName = node("span", "", "teamLabel");
    drawBar.append(drawingName);
    canvas.append(drawBar, host);
    const side = node("div", "", "teamSide"),
      nav = node("div", "", "teamNav");
    const details = node("div", "", "teamDetail");
    const panel = node("div", "", "teamPanel");
    const feedback = node("div", "", "teamFeedback");
    const notice = node("span");
    notice.setAttribute("role", "status");
    const retry = button("Retry delivery", () => link.retry());
    retry.hidden = true;
    feedback.append(notice, retry);
    side.append(nav, feedback, panel);
    const content = node("div", "", "teamContent");
    content.append(canvas, side);
    dialog.append(content);
    const composer = node("div", "", "teamCompose");
    const message = node("textarea");
    message.id = "teamText";
    message.rows = 3;
    message.maxLength = 1000;
    message.autocomplete = "off";
    const reply = node("textarea");
    reply.rows = 2;
    reply.id = "teamReply";
    reply.maxLength = 1000;
    reply.setAttribute("aria-label", "Reply");
    reply.placeholder = "Reply to this thread";
    const replyBtn = button(
      "Send reply",
      () => {
        if (!reply.value.trim()) {
          hint("Write a reply first.");
          return;
        }
        if (selected !== null) link.post({ kind: "reply", id: selected, text: reply.value.trim() });
      },
      "primary",
    );
    const thread = node("div", "", "teamReply");
    thread.append(reply, replyBtn);
    const resolved = node("input");
    resolved.type = "checkbox";
    const resolveLabel = node("label", "Resolved");
    resolveLabel.prepend(resolved);
    const post = button("Share markup", () => submit(false), "primary");
    const back = button("Cancel draft", () => {
      if (discard()) showReview();
    });
    const conflict = node("div", "", "teamConflict");
    const caption = node("label", "Markup description");
    caption.append(message);
    const composeActions = node("div", "", "teamRow");
    composeActions.append(post, back);
    composer.append(caption, resolveLabel, conflict, composeActions);
    const list = node("div", "", "teamList");
    const filterSelect = node("select");
    filterSelect.setAttribute("aria-label", "Filter room markups");
    filterSelect.append(
      new Option("All pages", "all"),
      new Option("Open items", "open"),
      new Option("This page", "page"),
    );
    filterSelect.onchange = () => {
      filter = filterSelect.value as typeof filter;
      renderList();
    };
    const picks = node("div", "", "teamRow");
    const count = node("strong");
    picks.append(count, filterSelect);
    const work = node("div", "", "teamWork"),
      discussion = node("div");
    discussion.append(details, thread);
    work.append(composer, discussion, picks, list);
    const log = node("div"),
      access = node("div");
    panel.append(work, log, access);
    const viewButtons = [
      button("Markups", () => switchTo("review")),
      button("Activity", () => switchTo("history")),
      button("Access", () => switchTo("access")),
    ];
    nav.append(...viewButtons);
    const tools = new Map<Tool | null, HTMLButtonElement>();
    if (canEdit)
      for (const t of [null, "cloud", "arrow", "rectangle"] as const) {
        const b = button(t ? t[0].toUpperCase() + t.slice(1) : "Select", () => {
          if (blocked()) return;
          if (t === null) {
            if (!discard()) return;
          } else if (tool === null && !discard()) return;
          if (t && tool && t !== tool && draft) {
            hint("Draw the new shape to replace the preview.");
          }
          tool = t;
          showReview();
        });
        tools.set(t, b);
        drawBar.append(b);
      }
    const board = createBoard(host, book.pages, page, {
      select(id) {
        choose(id);
      },
      draw(shape) {
        if (!canEdit || !tool || blocked()) return;
        if (edit && shape.page !== draft?.page) {
          hint("Redraw on the original page.");
          return;
        }
        draft = outline(shape);
        showReview();
        message.focus();
      },
      page(n) {
        page = n;
        labelPage();
        if (filter === "page") renderList();
      },
    });
    function labelPage() {
      const sheet = book.pages[page - 1];
      drawingName.textContent =
        (book.original ? "Original" : "Incoming") +
        " · " +
        (sheet.label.id || "Page " + page) +
        " · Rev " +
        (sheet.label.rev || "?");
      drawingName.title = book.name + " · Page " + page;
    }
    function hint(text: string) {
      notice.textContent = text;
    }
    function blocked() {
      return sending || retrying || lost;
    }
    function current() {
      return view.items.find((item) => item.id === selected);
    }
    function reset() {
      tool = null;
      draft = null;
      edit = undefined;
      message.value = reply.value = "";
      resolved.checked = false;
      if (!blocked()) hint("");
    }
    function hasDraft() {
      return !!(draft || message.value || reply.value);
    }
    function discard() {
      if (blocked() || (hasDraft() && !confirm("Discard your unsent draft?"))) return false;
      reset();
      return true;
    }
    function choose(id: number) {
      if (!discard()) return;
      selected = id;
      const target = current();
      if (target) board.go(target.page);
      showReview();
    }
    function revise(item: Item, source: Drawing) {
      if (!discard()) return;
      selected = item.id;
      draft = outline(source);
      edit = { id: item.id, base: item.rev };
      tool = source.tool;
      message.value = source.text;
      resolved.checked = source.resolved;
      board.go(source.page);
      showReview();
      message.focus();
    }
    function submit(asNew: boolean) {
      if (!draft) {
        hint("Draw on the sheet first.");
        return;
      }
      if (!message.value.trim()) {
        hint("Add a description for the team.");
        message.focus();
        return;
      }
      const drawing = { ...draft, text: message.value.trim(), resolved: resolved.checked };
      if (edit && !asNew) link.post({ kind: "edit", ...edit, drawing });
      else link.post({ kind: "add", drawing });
    }
    function renderDraft() {
      const chosen = current();
      caption.firstChild!.textContent =
        (edit ? "Edit #" + edit.id : "New markup") +
        (draft ? " · Page " + draft.page : " · Draw on the sheet");
      post.textContent = edit ? "Save revision" : "Share markup";
      conflict.replaceChildren();
      conflict.hidden = true;
      post.hidden = false;
      if (chosen && edit && chosen.rev !== edit.base) {
        conflict.hidden = false;
        post.hidden = true;
        const latest = node(
          "div",
          "Latest #" +
            chosen.rev +
            " · " +
            chosen.tool +
            " · " +
            (chosen.resolved ? "Resolved" : "Open") +
            "\n" +
            chosen.text,
        );
        conflict.append(
          node("strong", "Another reviewer changed this markup."),
          latest,
          node(
            "p",
            "Your draft is above. Keep the current revision or share your version as a separate item.",
          ),
          button("Keep latest", () => {
            reset();
            showReview();
          }),
          button("Share separately", () => submit(true), "primary"),
        );
      }
    }
    function renderList() {
      const pos = list.scrollTop;
      const shown = view.items.filter(
        (item) => filter === "all" || (filter === "page" ? item.page === page : !item.resolved),
      );
      count.textContent = shown.length + " of " + view.items.length;
      list.replaceChildren();
      for (const item of shown.slice().reverse()) {
        const row = button("", () => choose(item.id), "teamItem");
        const status = item.resolved ? "Resolved" : "Open";
        row.append(
          node("strong", "#" + item.id + " · P" + item.page + " · " + status + " · " + item.tool),
          node("span", item.text),
        );
        row.setAttribute("aria-pressed", String(selected === item.id));
        list.append(row);
      }
      if (!shown.length)
        list.append(
          node(
            "p",
            view.items.length
              ? "No matching markups."
              : canEdit
                ? "Choose Cloud, Arrow or Rectangle and drag on the drawing. Add a description and share it with the room."
                : "Waiting for a reviewer to share a markup.",
          ),
        );
      list.scrollTop = pos;
    }
    function renderDetails() {
      const item = current();
      discussion.hidden = tool !== null || !item;
      thread.hidden = view.role === "viewer";
      if (!item || tool) return;
      const old = details.scrollTop;
      const historyOpen = details.querySelector("details")?.open ?? false;
      details.replaceChildren();
      const group = node("div", "", "teamRow");
      group.append(
        node(
          "strong",
          "#" + item.id + " · P" + item.page + " · " + (item.resolved ? "Resolved" : "Open"),
        ),
        button("Show", () => board.reveal(item)),
      );
      details.append(
        group,
        node("div", item.text, "teamBody"),
        node("p", byline(view.entries[item.rev - 1])),
      );
      const actions = node("div", "", "teamRow");
      if (canEdit) actions.append(button("Edit", () => revise(item, item)));
      const local = button("Copy to my markups", () => {
        if (
          !confirm(
            "Copy this shape and description to your own drawing? The copy is independent. Replies and future changes stay in the room.",
          )
        )
          return;
        try {
          copyToBook(book, item);
          changed();
          hint("Copied #" + item.id + " to page " + item.page + ". Save your project to keep it.");
        } catch (e) {
          hint(
            e instanceof Error && e.message === "locked"
              ? "Show and unlock the Review room layer before copying."
              : "Could not add a private markup. Check the markup and layer limits.",
          );
        }
      });
      actions.append(local);
      const revisions = node("details");
      revisions.open = historyOpen;
      const replies = node("div", "", "teamReplies");
      let total = 0,
        answers = 0;
      for (const e of view.entries) {
        const change = e.change;
        if (change.kind === "rotate" || (change.kind === "add" ? e.seq : change.id) !== item.id) continue;
        const line = node("div", "", "teamLine");
        line.append(node("p", byline(e)));
        if (change.kind === "reply") {
          answers++;
          line.append(node("div", change.text, "teamBody"));
          replies.append(line);
        } else {
          const d = change.drawing;
          total++;
          const fraction = (x: number) => (100 * x).toFixed(2) + "%";
          line.append(
            node("strong", d.tool + " · " + (d.resolved ? "Resolved" : "Open")),
            node("div", d.text, "teamBody"),
            node("p", [d.a, d.b].map((p) => fraction(p.x) + ", " + fraction(p.y)).join(" → ")),
          );
          if (canEdit && item.rev !== e.seq)
            line.append(button("Restore #" + e.seq, () => revise(item, d)));
          revisions.prepend(line);
        }
      }
      revisions.prepend(node("summary", "Revision history · " + total));
      details.append(actions, revisions, node("h3", "Discussion · " + answers), replies);
      details.scrollTop = old;
    }
    function activity() {
      log.replaceChildren(
        node("h3", "Activity · " + view.entries.length),
        node("p", "Newest first. Display names are self-reported."),
      );
      for (const entry of view.entries.slice(-activityLimit).reverse()) {
        const change = entry.change;
        const block = node("div", "", "teamLine");
        block.append(node("p", byline(entry)));
        if (change.kind === "rotate") block.append(node("strong", "Replaced " + change.role + " codes"));
        else {
          const id = change.kind === "add" ? entry.seq : change.id;
          const item = view.items.find((i) => i.id === id)!;
          const desc =
            change.kind === "add" ? "Added" : change.kind === "edit" ? "Revised" : "Replied to";
          block.append(
            button(desc + " #" + id + " · Page " + item.page, () => choose(id)),
            node("div", change.kind === "reply" ? change.text : change.drawing.text, "teamBody"),
          );
        }
        log.append(block);
      }
      if (view.entries.length > activityLimit)
        log.append(
          button("Show earlier changes", () => {
            activityLimit += 40;
            activity();
          }),
        );
    }
    function keys() {
      access.replaceChildren(
        node("h3", "Room access"),
        node(
          "p",
          "You are " +
            view.role +
            ". Names are self-reported. Share codes privately. Anyone with a code can use that role with a matching PDF.",
        ),
      );
      if (!view.invites) {
        access.append(node("p", "Ask the owner for a different role. Leave to disconnect."));
        return;
      }
      access.append(
        node("strong", "Keep your owner code"),
        node(
          "p",
          "Store it privately before leaving. Use it to return and manage access. Only the owner can end the room.",
        ),
      );
      const roles: Role[] = ["owner", "editor", "commenter", "viewer"];
      for (const role of roles) {
        const row = node("div", "", "teamLine");
        const key = role === "owner" ? code : view.invites[role];
        const { wrapper, field } = input(
          role[0].toUpperCase() + role.slice(1) + " code",
          97,
          "team-" + role,
        );
        field.type = "password";
        field.value = key;
        field.readOnly = true;
        const reveal = button("Show", () => {
          const show = field.type === "password";
          field.type = show ? "text" : "password";
          reveal.textContent = show ? "Hide" : "Show";
          if (show) {
            field.select();
            if (role === "owner") savedOwnerCode = true;
          }
        });
        const copy = button("Copy", async () => {
          try {
            await navigator.clipboard.writeText(key);
            if (role === "owner") savedOwnerCode = true;
            hint("Copied " + role + " code. Keep it private.");
          } catch {
            hint("Clipboard unavailable. Choose Show and copy the code manually.");
          }
        });
        row.append(wrapper, reveal, copy);
        if (role !== "owner")
          row.append(
            button("Replace", () => {
              if (confirm("Replace the code and disconnect everyone using the " + role + " role?"))
                link.post({ kind: "rotate", role });
            }),
          );
        access.append(row);
      }
      access.append(
        node(
          "p",
          "Editors draw and comment. Commenters can reply. Viewers can inspect. Replacing a code ends that role’s access on the next connection. Previously seen material cannot be recalled.",
        ),
        node(
          "p",
          hosted
            ? "This room lasts until ended or the private host shuts down."
            : "This room stays on this site in this browser until ended or site data is cleared.",
        ),
        button(
          "End room for everyone",
          () => {
            if (hasDraft()) {
              hint("Send or cancel your draft before ending this room.");
              return;
            }
            if (
              confirm(
                "Permanently remove this room, including markups, replies and history? Personal copies will remain.",
              )
            )
              link.end();
          },
          "teamEnd",
        ),
      );
    }
    function switchTo(target: typeof info) {
      info = target;
      for (const [index, b] of viewButtons.entries())
        b.setAttribute("aria-pressed", String(["review", "history", "access"][index] === target));
      work.hidden = target !== "review";
      log.hidden = target !== "history";
      access.hidden = target !== "access";
      if (!access.hidden) keys();
      else access.replaceChildren();
      if (!log.hidden) activity();
      else log.replaceChildren();
      panel.scrollTop = 0;
    }
    function refresh() {
      labelPage();
      board.update(view.items, selected, tool, draft);
      for (const [key, b] of tools) b.setAttribute("aria-pressed", String(tool === key));
      composer.hidden = !tool;
      if (tool) renderDraft();
      renderDetails();
      renderList();
    }
    function showReview() {
      refresh();
      switchTo("review");
    }
    const link = connection(hash, code, name, initial, {
      ended() {
        savedOwnerCode = true;
        sending = retrying = false;
        reset();
        cleanup();
        dialog.close();
      },
      state(status, text) {
        sending = status === "sending";
        retrying = status === "retry";
        lost = status === "lost";
        const statusText = {
          live: "Live",
          sending: "Sending",
          retry: "Unconfirmed",
          offline: "Offline",
          lost: "Disconnected",
        }[status];
        if (state.textContent !== statusText) state.textContent = statusText;
        state.dataset.status = status;
        if (text || notice.textContent.startsWith("Connection interrupted")) hint(text);
        retry.hidden = !retrying;
        panel.inert = drawBar.inert = sending || retrying;
        if (lost) {
          savedOwnerCode = true;
          canvas.hidden = nav.hidden = panel.hidden = true;
          content.classList.add("teamLost");
          access.replaceChildren();
          const unsent = message.value || reply.value;
          if (unsent)
            feedback.append(
              node("p", "Unsent text · Copy before leaving"),
              node("div", unsent, "teamBody"),
            );
          board.destroy();
        }
      },
      update(next, action, conflict) {
        const newKeys = JSON.stringify(next.invites) !== JSON.stringify(view.invites);
        view = next;
        if (action && !conflict) {
          if (action.change.kind === "add")
            selected = view.entries.find((e) => e.nonce === action.nonce)!.seq;
          if (action.change.kind !== "rotate") reset();
          hint(action.change.kind === "rotate" ? "Previous code revoked." : "Shared with the room.");
        }
        if (conflict) hint("The latest edit was kept. Review the conflict before continuing.");
        refresh();
        if (info === "history") activity();
        if (info === "access" && newKeys) keys();
        // The submit control disappears or becomes inert while awaiting a receipt.
        // Keep keyboard users on the confirmed item unless they switched panels.
        if (action && info === "review" && !panel.inert && action.change.kind !== "rotate") {
          if (conflict) message.focus();
          else if (action.change.kind === "reply") reply.focus();
          else details.querySelector("button")?.focus();
        }
      },
    });
    function guard(e: BeforeUnloadEvent) {
      if (hasDraft() || sending || retrying || !savedOwnerCode) {
        e.preventDefault();
        e.returnValue = true;
      }
    }
    window.addEventListener("beforeunload", guard);
    dispose = () => {
      window.removeEventListener("beforeunload", guard);
      link.stop();
      if (!lost) board.destroy();
      dialog.replaceChildren();
    };
    closeGuard = () => {
      if (
        (hasDraft() || sending || retrying) &&
        !confirm("Leave with unsent or unconfirmed work? A pending request may still complete.")
      )
        return false;
      return (
        savedOwnerCode ||
        confirm(
          "Leave without saving your owner code? You will need the code to return or end this room.",
        )
      );
    };
    refresh();
    switchTo(created ? "access" : "review");
    viewButtons[created ? 2 : 0].focus();
  }
}
