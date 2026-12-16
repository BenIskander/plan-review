export type MenuContext = { kind: "drawing" | "sheet" | "tab"; index: number };
export type MenuAction = { label: string; shortcut?: string; disabled?: boolean; run: () => void };
type Target = { element: HTMLElement; context: MenuContext };
type Point = { x: number; y: number };

function targetOf(node: EventTarget | null): Target | undefined {
  if (!(node instanceof Element)) return;
  const element = node.closest<HTMLElement>("#sheets button.row, #tabList button, #stage");
  if (!element || element.closest("[inert], [hidden]")) return;
  if (element.id === "stage") return { element, context: { kind: "drawing", index: -1 } };
  // The filtered sheet list retains its original page indexes.
  const index = Number(element.dataset.index ?? element.dataset.i);
  if (Number.isSafeInteger(index) && index >= 0)
    return { element, context: { kind: element.closest("#tabList") ? "tab" : "sheet", index } };
}

function caption({ context, element }: Target) {
  if (context.kind === "tab") return "Document · " + element.textContent;
  const label =
    context.kind === "sheet" ? element.querySelector("strong") : document.getElementById("sheet");
  const page = context.kind === "sheet" ? "Page " + (context.index + 1) : "Drawing";
  return page + (label?.textContent ? " · " + label.textContent : "");
}

function position(host: HTMLDialogElement, origin: HTMLElement, point?: Point) {
  const viewport = window.visualViewport;
  const left = (viewport?.offsetLeft ?? 0) + 6;
  const top = (viewport?.offsetTop ?? 0) + 6;
  const width = (viewport?.width ?? innerWidth) - 12;
  const height = (viewport?.height ?? innerHeight) - 12;
  host.style.maxWidth = width + "px";
  host.style.maxHeight = height + "px";
  const anchor = origin.getBoundingClientRect();
  const x = point?.x ?? anchor.left + anchor.width / 2;
  const y = point?.y ?? anchor.top + anchor.height / 2;
  const fit = (value: number, min: number, span: number, size: number) =>
    Math.max(min, Math.min(min + span - size, value + size > min + span ? value - size : value));
  host.style.left = fit(x, left, width, host.offsetWidth) + "px";
  host.style.top = fit(y, top, height, host.offsetHeight) + "px";
}

function show(target: Target, actions: MenuAction[], point?: Point) {
  if (!actions.length || !target.element.isConnected || document.querySelector("dialog[open]")) return;
  // A native modal keeps the drawing and the sheet beneath the menu inert
  // until the dismissal click finishes, even when it lands on a tool.
  const host = document.createElement("dialog");
  host.id = "workspaceMenuHost";
  const title = document.createElement("div");
  title.id = "workspaceMenuTitle";
  title.textContent = title.title = caption(target);
  host.setAttribute("aria-labelledby", title.id);
  const menu = document.createElement("div");
  menu.id = "workspaceMenu";
  menu.setAttribute("role", "menu");
  menu.setAttribute("aria-labelledby", title.id);
  menu.tabIndex = -1;
  const lifetime = new AbortController();
  const dismiss = () => {
    lifetime.abort();
    host.close();
    host.remove();
    target.element.focus({ preventScroll: true });
  };
  const enabled: HTMLButtonElement[] = [];
  for (const action of actions) {
    const item = document.createElement("button");
    item.type = "button";
    item.setAttribute("role", "menuitem");
    item.tabIndex = -1;
    item.textContent = action.label;
    if (action.shortcut) {
      const key = document.createElement("kbd");
      key.textContent = action.shortcut;
      key.setAttribute("aria-hidden", "true");
      item.append(key);
    }
    item.disabled = !!action.disabled;
    if (!item.disabled) enabled.push(item);
    item.onclick = () => {
      dismiss();
      if (!item.disabled && target.element.isConnected) action.run();
    };
    menu.append(item);
  }
  host.append(title, menu);
  host.onclick = (e) => {
    if (e.target === host) dismiss();
  };
  host.oncontextmenu = (e) => {
    e.preventDefault();
    if (e.target === host) dismiss();
  };
  host.oncancel = (e) => {
    e.preventDefault();
    dismiss();
  };
  host.onkeydown = (e) => {
    e.stopPropagation();
    if (e.key === "Tab" || e.key === "Escape") {
      if (e.key === "Escape") e.preventDefault();
      dismiss();
      return;
    }
    if (!enabled.length || e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return;
    const index = enabled.findIndex((item) => item === document.activeElement);
    const count = enabled.length;
    let next: HTMLButtonElement | undefined;
    if (e.key === "Home") next = enabled[0];
    else if (e.key === "End") next = enabled[count - 1];
    else if (e.key === "ArrowUp") next = enabled[(index - 1 + count) % count];
    else if (e.key === "ArrowDown") next = enabled[(index + 1) % count];
    else if (e.key.length === 1 && e.key !== " ")
      next = [...enabled.slice(index + 1), ...enabled.slice(0, index + 1)].find((item) =>
        item.textContent.toLowerCase().startsWith(e.key.toLowerCase()),
      );
    if (next) {
      e.preventDefault();
      next.focus();
    }
  };
  const options = { signal: lifetime.signal };
  window.addEventListener("blur", dismiss, options);
  window.addEventListener("resize", dismiss, options);
  window.visualViewport?.addEventListener("resize", dismiss, options);
  document.body.append(host);
  host.showModal();
  position(host, target.element, point);
  (enabled[0] ?? menu).focus({ preventScroll: true });
}

export function installMenus(actions: (context: MenuContext) => MenuAction[]) {
  document.addEventListener("keydown", (e) => {
    if (e.defaultPrevented || e.isComposing || e.repeat) return;
    if (e.key !== "ContextMenu" && !(e.shiftKey && e.key === "F10")) return;
    const target = targetOf(e.target);
    if (!target) return;
    e.preventDefault();
    show(target, actions(target.context));
  });

  // Let the viewer keep pointer capture and receive the eventual pointerup
  // or cancel. Suppress only the synthetic tap generated by a completed hold.
  let hold: { id: number; point: Point; timer: number } | undefined;
  let held = false;
  const cancel = () => {
    if (hold) clearTimeout(hold.timer);
    hold = undefined;
  };
  document.addEventListener(
    "pointerdown",
    (e) => {
      cancel();
      held = false;
      if (e.pointerType !== "touch" || !e.isPrimary || e.button !== 0) return;
      const target = targetOf(e.target);
      if (!target || (e.target instanceof Element && e.target.closest("#divider, #stage.selecting")))
        return;
      const point = { x: e.clientX, y: e.clientY };
      const timer = window.setTimeout(() => {
        hold = undefined;
        if (!target.element.isConnected || document.querySelector("dialog[open]")) return;
        held = true;
        show(target, actions(target.context), point);
      }, 550);
      hold = { id: e.pointerId, point, timer };
    },
    true,
  );
  document.addEventListener(
    "pointermove",
    (e) => {
      if (
        hold &&
        e.pointerId === hold.id &&
        Math.hypot(e.clientX - hold.point.x, e.clientY - hold.point.y) > 8
      )
        cancel();
      if (held && e.pointerType === "touch") e.stopPropagation();
    },
    true,
  );
  document.addEventListener(
    "click",
    (e) => {
      if (held && e.detail) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    true,
  );
  for (const type of ["pointerup", "pointercancel", "keydown", "scroll"])
    document.addEventListener(type, cancel, true);
  window.addEventListener("blur", cancel);
  window.addEventListener("resize", cancel);
  document.addEventListener("contextmenu", (e) => {
    const target = targetOf(e.target);
    if (!target) return;
    e.preventDefault();
    if (hold || held || (e instanceof PointerEvent && e.pointerType === "touch")) return;
    show(target, actions(target.context), { x: e.clientX, y: e.clientY });
  });
}
