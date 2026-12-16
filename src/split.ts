import { makePane } from "./alignment.js";
import { btn, el } from "./viewer.js";
import type { Book } from "./session.js";
import type { Sheet } from "./pdf.js";

export function split(books: Book[], left: Sheet, right?: Sheet) {
  const dialog = el("splitDialog") as HTMLDialogElement;
  const choices = books.flatMap((book) => book.pages.map((page) => ({ book, page })));
  const panes: ReturnType<typeof makePane>[] = [];
  let linked = true;
  const link = btn("sync");
  link.setAttribute("aria-pressed", "true");
  link.onclick = () => {
    linked = !linked;
    link.setAttribute("aria-pressed", String(linked));
    if (linked) panes[1].follow(panes[0].view());
  };
  btn("splitFit").onclick = () => {
    for (const pane of panes) pane.fit(false);
  };
  dialog.showModal();
  for (const side of [0, 1] as const) {
    const host = document.createElement("section");
    el("splitPanels").append(host);
    const select = document.createElement("select");
    select.setAttribute("aria-label", side ? "Second page" : "First page");
    select.replaceChildren(
      ...choices.map(
        ({ book, page }) =>
          new Option(book.name + " · p. " + page.page + " " + page.label.id + " " + page.title),
      ),
    );
    const first = choices.findIndex((c) => c.page === left);
    const other = choices.findIndex((c) => c.book !== choices[first].book);
    select.selectedIndex = side
      ? right
        ? choices.findIndex((c) => c.page === right)
        : other >= 0
          ? other
          : (first + 1) % choices.length
      : first;
    host.append(select);
    const show = () => {
      panes[side]?.dispose();
      panes[side] = makePane(
        choices[select.selectedIndex].page,
        side,
        () => {},
        () => {},
        {
          host,
          sync: (state) => {
            if (linked) panes[1 - side]?.follow(state);
          },
        },
      );
      for (const p of panes) if (linked || p === panes[side]) p.fit(false);
    };
    select.onchange = show;
    show();
  }
  dialog.onclose = () => {
    for (const p of panes) p.dispose();
    el("splitPanels").replaceChildren();
    link.onclick = btn("splitFit").onclick = dialog.onclose = null;
  };
}
