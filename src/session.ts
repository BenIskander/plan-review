import type { PDFDocumentLoadingTask } from "pdfjs-dist";
import { openDocument, type Sheet } from "./pdf.js";
import { compare, readRegister, type Register, type Decision } from "./review.js";
import { assess, type Registration } from "./geometry.js";
export type Source = { incoming: File; original?: File; csv?: File; demo: boolean };
export type Tab = {
  original: Sheet[];
  incoming: Sheet[];
  register?: Register;
  result: ReturnType<typeof compare>;
  tasks: PDFDocumentLoadingTask[];
  demo: boolean;
  source: Source;
  decisions: Map<number, Decision>;
  alignments: Map<number, Registration>;
  lastBase: number;
  lastIncoming: number;
  showingBase: boolean;
  dirty: boolean;
};
export type Book = { tab: Tab; original: boolean; name: string; pages: Sheet[]; file: File };
export function books(tabs: Tab[]): Book[] {
  return tabs.flatMap((tab) => {
    const docs: Book[] = [
      {
        tab,
        original: false,
        name: tab.source.incoming.name,
        pages: tab.incoming,
        file: tab.source.incoming,
      },
    ];
    if (tab.source.original)
      docs.push({
        tab,
        original: true,
        name: tab.source.original.name,
        pages: tab.original,
        file: tab.source.original,
      });
    return docs;
  });
}
export const release = (tasks: PDFDocumentLoadingTask[]) =>
  Promise.allSettled(tasks.map((t) => t.destroy()));
type PageNotes = { bookmark?: boolean; ocr?: string };
function snapshot(t: Tab) {
  const notes = (p: Sheet): PageNotes => ({ bookmark: p.bookmark, ocr: p.ocr });
  return {
    source: t.source,
    decisions: t.decisions,
    alignments: t.alignments,
    lastBase: t.lastBase,
    lastIncoming: t.lastIncoming,
    showingBase: t.showingBase,
    base: t.original.map(notes),
    pages: t.incoming.map(notes),
  };
}
type Snapshot = ReturnType<typeof snapshot>;
export type Project = {
  id: string;
  name: string;
  updated: number;
  version: 1;
  active: number;
  tabs: Snapshot[];
};
export async function readTab(
  source: Source,
  update: (s: string) => void,
  saved?: Snapshot,
): Promise<Tab> {
  const tasks: PDFDocumentLoadingTask[] = [];
  try {
    const { csv, original: base, incoming: file, demo } = source;
    const register = csv ? readRegister(await csv.text()) : undefined;
    const original = base ? await openDocument(await base.arrayBuffer(), tasks, update, "base") : [];
    const incoming = await openDocument(await file.arrayBuffer(), tasks, update, "incoming");
    const result = compare(
      original.map((p) => p.label),
      incoming.map((p) => p.label),
      register,
    );
    const first = result.list.findIndex((r) => r.status === "CANDIDATE_REVISION");
    const tab: Tab = {
      original,
      incoming,
      register,
      result,
      tasks,
      demo,
      source,
      decisions: new Map(),
      alignments: new Map(),
      lastBase: 0,
      lastIncoming: Math.max(0, first),
      showingBase: false,
      dirty: false,
    };
    if (saved) {
      if (
        saved.base.length !== original.length ||
        saved.pages.length !== incoming.length ||
        !incoming[saved.lastIncoming] ||
        (saved.showingBase && !original[saved.lastBase])
      )
        throw Error();
      const restore = (p: Sheet, n: PageNotes) => {
        p.bookmark = !!n.bookmark;
        p.ocr = typeof n.ocr === "string" ? n.ocr : undefined;
      };
      original.forEach((p, i) => {
        restore(p, saved.base[i]);
      });
      incoming.forEach((p, i) => {
        restore(p, saved.pages[i]);
      });
      tab.lastBase = saved.lastBase;
      tab.lastIncoming = saved.lastIncoming;
      tab.showingBase = saved.showingBase;
      for (const [i, d] of saved.decisions) {
        if (!incoming[i] || (d.pair && d.pair !== "none" && !original[Number(d.pair) - 1])) throw Error();
        tab.decisions.set(i, d);
      }
      for (const [i, a] of saved.alignments) {
        const pair = tab.decisions.get(i)?.pair;
        const index = pair ? Number(pair) - 1 : result.list[i].base;
        if (index === null || !original[index]) throw Error();
        const verified = assess(a.points, [original[index], incoming[i]], a.tolerance);
        if (!verified.valid || !verified.fit) throw Error();
        tab.alignments.set(i, verified.fit);
      }
    }
    return tab;
  } catch (err) {
    await release(tasks);
    throw err;
  }
}
type Info = Pick<Project, "id" | "name" | "updated">;
// Small recent-project entries are separate so listing them never loads PDF bytes.
function access<T>(mode: IDBTransactionMode, run: (tx: IDBTransaction) => IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    const request = indexedDB.open("plan-review-projects", 1);
    request.onupgradeneeded = () => {
      for (const key of ["projects", "recent"]) request.result.createObjectStore(key, { keyPath: "id" });
    };
    request.onerror = request.onblocked = () => reject(Error());
    request.onsuccess = () => {
      const db = request.result;
      try {
        const tx = db.transaction(["recent", "projects"], mode);
        tx.onabort = tx.onerror = () => reject(Error());
        const result = run(tx);
        tx.oncomplete = () => resolve(result.result);
      } catch (e) {
        reject(e);
      } finally {
        db.close();
      }
    };
  });
}
export const recent = async () =>
  (await access<Info[]>("readonly", (tx) => tx.objectStore("recent").getAll())).sort(
    (a, b) => b.updated - a.updated,
  );
export const recover = async (id: string) => {
  const project = await access<Project>("readonly", (tx) => tx.objectStore("projects").get(id));
  if (project?.version !== 1 || !project.tabs[project.active]) throw Error();
  return project;
};
export const forget = (id: string) =>
  access("readwrite", (tx) => {
    tx.objectStore("recent").delete(id);
    return tx.objectStore("projects").delete(id);
  });
export function save(id: string, name: string, tabs: Tab[], active: Tab) {
  const updated = Date.now();
  const data: Project = {
    version: 1,
    id,
    name,
    updated,
    active: tabs.indexOf(active),
    tabs: tabs.map(snapshot),
  };
  return access("readwrite", (tx) => {
    tx.objectStore("recent").put({ id, name, updated });
    return tx.objectStore("projects").put(data);
  });
}
