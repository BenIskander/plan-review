import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

// Exercise the actual room UI with separate participants. Use the same origin,
// browser profile and PDF, without sharing filenames or calling the room API.
const room = (p) => p.locator("#teamRoom");
const action = (p, name) => room(p).getByRole("button", { name, exact: true });
const item = (p, text) => room(p).locator(".teamItem").filter({ hasText: text });
const ready = (p) => expect(p.locator("#stage")).toHaveAttribute("data-ready", "true");
const drawing = (p) => expect(room(p).locator(".teamSurface")).toHaveAttribute("data-ready", "true");
const details = (p) => room(p).locator(".teamDetail");
const replies = (p) => room(p).locator(".teamReplies");
const sheet = (p) => room(p).getByLabel("Review page", { exact: true });
const tool = (p, name) => room(p).locator(".teamTools").getByRole("button", { name, exact: true });
const title = "Alder Court · Door coordination";
const question = "Verify clearance between Commons 102 and Storage 103";
async function open(p) {
  await p.goto("./");
  await ready(p);
}
async function lobby(p, name) {
  await p.keyboard.press("j");
  await expect(room(p).locator("#teamTitle")).toHaveText("Review room");
  await room(p).locator("#teamName").fill(name);
}
async function create(p) {
  await lobby(p, "Taylor");
  await room(p).locator("#teamNameNew").fill(title);
  await action(p, "Create room").click();
  await drawing(p);
  await expect(room(p).locator(".teamWho")).toHaveText("This browser · Taylor · owner");
}
async function readInvite(p, role) {
  // Keep synthetic bearer codes out of logs, screenshots and assertion diffs.
  const code = room(p).locator(`#team-${role}`);
  await expect(code).toHaveAttribute("type", "password");
  return code.inputValue();
}
async function join(p, code, role) {
  const name = `Sam · ${role}`;
  await lobby(p, name);
  await room(p)
    .locator("#teamCode")
    .evaluate((el, value) => {
      el.value = value;
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }, code);
  await action(p, "Join room").click();
  if (role === "denied") {
    await expect(room(p).locator(".teamLobby [role=status]")).toContainText(/code and PDF/i);
    await expect(room(p).locator(".teamSurface")).toHaveCount(0);
    await expect(room(p)).not.toContainText(title);
    await action(p, "Close").click();
    await expect(room(p)).toHaveCount(0);
    return;
  }
  await drawing(p);
  await expect(room(p).locator("#teamTitle")).toHaveText(title);
  await expect(room(p).locator(".teamWho")).toHaveText(`This browser · ${name} · ${role}`);
}
async function end(p) {
  await action(p, "Access").click();
  // A successful close must dismiss the owner panel after this single confirmation.
  p.once("dialog", (d) => d.accept());
  await action(p, "End room for everyone").click();
  await expect(room(p)).toHaveCount(0);
}
async function draw(p, shape, text) {
  await tool(p, shape).click();
  await drawing(p);
  const board = room(p).locator(".teamSurface");
  await board.focus();
  for (const key of ["Enter", "Shift+ArrowRight", "Shift+ArrowRight", "Shift+ArrowDown", "Enter"])
    await board.press(key);
  await expect(room(p).locator('[data-id="draft"]')).toHaveCount(1);
  await room(p).locator("#teamText").fill(text);
  await action(p, "Share markup").click();
  await expect(item(p, text)).toHaveCount(1);
}
async function importCopy(p, name, buffer) {
  await p.click("#open");
  await p.locator("#newFile").setInputFiles({ name, mimeType: "application/pdf", buffer });
  await p.click("#load");
  await expect(p.locator("#importer")).toBeHidden();
  await ready(p);
}
test("Rooms · verify PDF bytes before showing room content and rejoin privately with a renamed file", async ({
  page: p,
  context,
}) => {
  const guest = await context.newPage();
  const requests = [];
  context.on("request", (r) => {
    if (r.method() !== "GET" || r.url().includes("team-room") || r.url().includes("field-ticket"))
      requests.push(r.method());
  });
  await Promise.all([open(p), open(guest)]);
  const exists = () =>
    p.evaluate(async () => (await indexedDB.databases()).some((d) => d.name === "plan-review-rooms"));
  expect(await exists()).toBe(false);
  await p.click("#projects");
  await p.click("#teamOpen");
  await expect(room(p).locator(".teamFile")).toContainText("addendum.pdf");
  expect(await exists()).toBe(false);
  await action(p, "Close").click();
  await expect(room(p)).toHaveCount(0);
  await create(p);
  const viewer = await readInvite(p, "viewer");
  const owner = await readInvite(p, "owner");
  const access = room(p)
    .locator(".teamLine")
    .filter({ has: p.locator("#team-owner") });
  await access.getByRole("button", { name: "Show" }).click();
  await access.getByRole("button", { name: "Hide" }).click();
  await action(p, "Markups").click();
  await draw(p, "Rectangle", question);
  const bytes = await readFile("samples/addendum.pdf");
  // Same filename, same raster, same page count. A changed file is not this issue.
  await importCopy(guest, "addendum.pdf", Buffer.concat([bytes, Buffer.from("\n")]));
  await join(guest, viewer, "denied");
  await importCopy(guest, "field-ticket.pdf", bytes);
  await join(guest, viewer, "viewer");
  await item(guest, question).click();
  await expect(sheet(guest)).toHaveValue("2");
  await expect(room(guest).locator('[data-id="open-1"]')).toBeVisible();
  await action(p, "Leave").click();
  await expect(room(p)).toHaveCount(0);
  await join(p, owner, "owner");
  await expect(item(p, question)).toHaveCount(1);
  for (const tab of [p, guest]) {
    const leaked = await tab.evaluate(() => {
      const data = location.href + JSON.stringify(localStorage) + JSON.stringify(sessionStorage);
      return /[a-f0-9]{32}\.[a-f0-9]{64}|field-ticket|Verify clearance/.test(data);
    });
    expect(leaked).toBe(false);
  }
  expect(requests).toEqual([]);
  await end(p);
  await expect(room(guest).locator(".teamState")).toHaveText("Disconnected");
  await action(guest, "Leave").click();
  await expect(room(guest)).toHaveCount(0);
  await join(guest, viewer, "denied");
});
test("Rooms · editors reconcile one conflict, keep both versions of another and restore a revision with its thread intact", async ({
  page: p,
  context,
}) => {
  const q = await context.newPage();
  await Promise.all([open(p), open(q)]);
  await create(p);
  await join(q, await readInvite(p, "editor"), "editor");
  await action(p, "Markups").click();
  await draw(p, "Cloud", question);
  await expect(room(q).locator('[data-id="open-1"]')).toBeVisible();
  await item(q, question).click();
  const latest = "RFI 014 · check hardware swing";
  const draft = "Submittal 08 71 00 · alternate closer";
  await Promise.all([action(p, "Edit").click(), action(q, "Edit").click()]);
  await p.fill("#teamText", latest);
  await q.fill("#teamText", draft);
  await room(p).getByLabel("Resolved").check();
  await action(p, "Save revision").click();
  await expect(room(q).locator(".teamConflict")).toContainText(latest);
  await expect(q.locator("#teamText")).toHaveValue(draft);
  await expect(action(q, "Save revision")).toBeHidden();
  await action(q, "Share separately").click();
  await expect(item(p, draft)).toHaveCount(1);
  await expect(item(p, latest)).toContainText("Resolved");
  await expect(room(q).locator('[data-id="closed-1"]')).toBeVisible();
  await room(p).getByLabel("Filter room markups").selectOption("open");
  await expect(item(p, latest)).toHaveCount(0);
  await expect(item(p, draft)).toBeVisible();
  await room(p).getByLabel("Filter room markups").selectOption("all");
  await item(q, latest).click();
  const first = "Framer confirmed 42 in";
  const second = "Check wall finish";
  await Promise.all([p.fill("#teamReply", first), q.fill("#teamReply", second)]);
  await Promise.all([action(p, "Send reply").click(), action(q, "Send reply").click()]);
  for (const tab of [p, q]) {
    await expect(replies(tab).locator(".teamLine")).toHaveCount(2);
    await expect(replies(tab)).toContainText(first);
    await expect(replies(tab)).toContainText(second);
  }
  await item(p, draft).click();
  await expect(replies(p).locator(".teamLine")).toHaveCount(0);
  await item(p, latest).click();
  await action(q, "Edit").click();
  await q.fill("#teamText", "Local alternate");
  await details(p).locator("summary").click();
  await action(p, "Restore #1").click();
  await expect(p.locator("#teamText")).toHaveValue(question);
  await expect(room(p).getByLabel("Resolved")).not.toBeChecked();
  await action(p, "Save revision").click();
  await expect(room(q).locator(".teamConflict")).toContainText(question);
  await action(q, "Keep latest").click();
  await expect(item(q, question)).toContainText("Open");
  await expect(replies(q).locator(".teamLine")).toHaveCount(2);
  await expect(details(q).locator("summary")).toContainText("Revision history · 3");
  await details(q).locator("summary").click();
  await expect(details(q).locator("details")).toContainText(latest);
  // An unrelated page change arriving mid-edit must not disturb a draft.
  await action(p, "Edit").click();
  await p.fill("#teamText", "Reopen for final inspection");
  await sheet(q).selectOption("3");
  await drawing(q);
  const electrical = "E-201 · Check switch relocation";
  await draw(q, "Arrow", electrical);
  await expect(item(p, electrical)).toContainText("P3");
  await expect(p.locator("#teamText")).toHaveValue("Reopen for final inspection");
  await expect(room(p).locator(".teamConflict")).toBeHidden();
  await expect(sheet(p)).toHaveValue("2");
  await action(p, "Save revision").click();
  await expect(item(q, "Reopen for final inspection")).toHaveCount(1);
  await action(p, "Activity").click();
  const entries = room(p).locator(".teamPanel .teamLine:visible");
  await expect(entries).toHaveCount(8);
  await expect(entries.first()).toContainText(/#8 · Taylor \(owner\) · .*\d/);
  await expect(entries.last()).toContainText("Added #1 · Page 2");
  await expect(entries.nth(1)).toContainText("Sam · editor (editor)");
  await entries.nth(1).getByRole("button").click();
  await expect(sheet(p)).toHaveValue("3");
  await expect(details(p)).toContainText(electrical);
  await expect(room(p).locator('[data-id="open-7"]')).toBeVisible();
  await expect(room(p).locator('[data-id="open-1"]')).toHaveCount(0);
  await p.fill("#teamReply", "Waiting for superintendent");
  await action(p, "Access").click();
  await action(p, "End room for everyone").click();
  await expect(room(p).locator(".teamFeedback")).toContainText(/draft before ending/);
  await action(p, "Markups").click();
  await expect(p.locator("#teamReply")).toHaveValue("Waiting for superintendent");
  await p.fill("#teamReply", "");
  await end(p);
  await expect(room(q).locator(".teamState")).toHaveText("Disconnected");
});
test("Rooms · viewers read, commenters reply, owners replace one role’s access without losing an unsent comment", async ({
  page: p,
  context,
}) => {
  const [q, r] = await Promise.all([context.newPage(), context.newPage()]);
  await Promise.all([open(p), open(q), open(r)]);
  await create(p);
  const old = await readInvite(p, "commenter");
  const viewer = await readInvite(p, "viewer");
  await Promise.all([join(q, old, "commenter"), join(r, viewer, "viewer")]);
  await action(p, "Markups").click();
  await draw(p, "Arrow", question);
  for (const guest of [q, r]) {
    await item(guest, question).click();
    await expect(tool(guest, "Cloud")).toHaveCount(0);
    await expect(action(guest, "Edit")).toHaveCount(0);
    await action(guest, "Access").click();
    await expect(action(guest, "End room for everyone")).toHaveCount(0);
    await expect(room(guest).locator("input[type=password]")).toHaveCount(0);
    await action(guest, "Markups").click();
  }
  await expect(action(r, "Send reply")).toBeHidden();
  const message = "Awaiting field verification";
  await q.fill("#teamReply", message);
  await action(q, "Send reply").click();
  await expect(replies(r)).toContainText(message);
  await expect(replies(r)).toContainText("Sam · commenter (commenter)");
  await expect(q.locator("#teamReply")).toHaveValue("");
  const unsent = "Draft · waiting on architect";
  await q.fill("#teamReply", unsent);
  await action(p, "Access").click();
  p.once("dialog", (d) => d.accept());
  await room(p)
    .locator(".teamLine")
    .filter({ has: p.locator("#team-commenter") })
    .getByRole("button", { name: "Replace" })
    .click();
  await expect(room(q).locator(".teamState")).toHaveText("Disconnected");
  await expect(room(q).locator(".teamSurface")).toHaveCount(0);
  await expect(room(q).locator(".teamFeedback")).toContainText(unsent);
  await expect(room(r).locator(".teamState")).toHaveText("Live");
  q.once("dialog", (d) => d.accept());
  await action(q, "Leave").click();
  await expect(room(q)).toHaveCount(0);
  await join(q, old, "denied");
  const replacement = await readInvite(p, "commenter");
  expect(replacement !== old).toBe(true);
  await join(q, replacement, "commenter");
  await item(q, question).click();
  await expect(replies(q)).not.toContainText(unsent);
  await expect(replies(q).locator(".teamLine")).toHaveCount(1);
  await end(p);
  for (const tab of [q, r]) await expect(room(tab).locator(".teamState")).toHaveText("Disconnected");
});
