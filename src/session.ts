import { detach, pack, unpack, type Packed } from "./session-files.js";
import { validateVersions, type SetVersion } from "./control-history.js";
import type { IssueBook, IssuePage } from "./issue-types.js";
import { liveIssues, validateIssues } from "./issue-model.js";
import type { PDFDocumentLoadingTask } from "pdfjs-dist";
import { validateTakeoff } from "./takeoff-model.js";
import type { TakePage } from "./takeoff-types.js";
import type { PageMarks, Preset } from "./mark-types.js";
import { validateLibrary, validatePage } from "./mark-model.js";
import { importMarked } from "./mark-pdf.js";
import { openDocument, type Sheet } from "./pdf.js";
import { compare, readRegister, type Register, type Decision } from "./review.js";
import { assess, type Registration } from "./geometry.js";
export type IssuedIndex = { name: string; labels: { id: string; rev: string }[] };
export type Source = { incoming: File; original?: File; csv?: File; demo: boolean; issued?: IssuedIndex };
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
  library: Preset[];
  incomingIssues?: IssueBook;
  originalIssues?: IssueBook;
  versions?: SetVersion[];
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
type PageNotes = { bookmark?: boolean; ocr?: string; marks?: PageMarks; takeoff?: TakePage };
export const issuePages = (tab: Tab, original: boolean): IssuePage[] =>
  (original ? tab.original : tab.incoming).map((p, i) => ({
    page: p.page,
    sheet: (!original && tab.decisions.get(i)?.id) || p.label.id,
    title: p.title,
    marks: p.marks?.marks ?? [],
    visible: new Set(p.marks?.layers.filter((l) => l.visible).map((l) => l.id)),
  }));
function snapshot(t: Tab) {
  const notes = (p: Sheet): PageNotes => ({
    bookmark: p.bookmark,
    ocr: p.ocr,
    marks: p.marks,
    takeoff: p.takeoff,
  });
  return {
    source: t.source,
    versions: t.versions,
    library: t.library,
    incomingIssues: t.incomingIssues ? liveIssues(t.incomingIssues, issuePages(t, false)) : undefined,
    originalIssues: t.originalIssues ? liveIssues(t.originalIssues, issuePages(t, true)) : undefined,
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
  revision?: string;
  version: 1 | 2 | 3 | 4 | 5;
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
    async function open(file: File, role: string) {
      const { data, pages } = await importMarked(await file.arrayBuffer());
      const sheets = await openDocument(data, tasks, update, role);
      for (const sheet of sheets) sheet.marks = pages.get(sheet.page);
      return sheets;
    }
    const original = base ? await open(base, "base") : [];
    const incoming = await open(file, "incoming");
    // The printed title block does not change with a manual control label.
    // Retain that decision, and require review where the two sources conflict.
    if (source.issued !== undefined) {
      const { name, labels } = source.issued;
      const controlled = base ? original : incoming;
      if (
        typeof name !== "string" ||
        !name.trim() ||
        name.length > 80 ||
        !Array.isArray(labels) ||
        labels.length !== controlled.length
      )
        throw Error();
      for (const [i, { id, rev }] of labels.entries()) {
        if (
          typeof id !== "string" ||
          typeof rev !== "string" ||
          id.length > 64 ||
          rev.length > 32 ||
          /\p{Cc}/u.test(id + rev)
        )
          throw Error();
        const sheet = controlled[i],
          read = sheet.label;
        if (id !== read.id || rev !== read.rev) {
          sheet.label = {
            id,
            rev,
            status: "AMBIGUOUS",
            reason: "Recorded index differs from printed ID or revision. Verify manually.",
          };
        }
      }
    }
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
      library: validateLibrary(saved?.library ?? []),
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
        if (n.takeoff !== undefined) {
          validateTakeoff(n.takeoff, p);
          p.takeoff = n.takeoff;
        }
        if (n.marks !== undefined) p.marks = validatePage(n.marks);
        p.ocr = typeof n.ocr === "string" ? n.ocr : undefined;
      };
      original.forEach((p, i) => {
        restore(p, saved.base[i]);
      });
      incoming.forEach((p, i) => {
        restore(p, saved.pages[i]);
      });
      if (saved.versions !== undefined) tab.versions = validateVersions(saved.versions, tab);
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
      for (const key of ["incomingIssues", "originalIssues"] as const) {
        const issues = saved[key];
        if (issues !== undefined) {
          const pageData = issuePages(tab, key === "originalIssues");
          if (!pageData.length) throw Error();
          validateIssues(issues, pageData);
          // Undo can retain detached records only in a live session.
          if (issues.entries.size !== pageData.reduce((count, p) => count + p.marks.length, 0))
            throw Error();
          tab[key] = issues;
        }
      }
    }
    return tab;
  } catch (err) {
    await release(tasks);
    throw err;
  }
}
type Info = Pick<Project, "id" | "name" | "updated" | "revision"> & { job?: string };
export class ProjectConflict extends Error {}
// Pre-token schema 1 records use their timestamp until the first successful edit.
export const revisionOf = (info: Info) => info.revision ?? info.updated;
export type Revision = ReturnType<typeof revisionOf> | null;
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
  const stored = await access<Project | Packed>("readonly", (tx) => tx.objectStore("projects").get(id));
  const project = stored?.version === 6 ? unpack(stored) : stored;
  if (
    (project?.version !== 1 &&
      project?.version !== 2 &&
      project?.version !== 3 &&
      project?.version !== 4 &&
      project?.version !== 5) ||
    !project.tabs[project.active]
  )
    throw Error();
  return stored.version === 6 ? project : detach(project);
};
// IndexedDB serializes overlapping read/write transactions across browser tabs.
// Compare inside the same transaction as the write. Only a new ID expects null.
async function writeCurrent(
  id: string,
  expected: Revision,
  write: (tx: IDBTransaction, current?: Info) => void,
  expectedJob?: string,
) {
  let conflict = false;
  await access("readwrite", (tx) => {
    const check: IDBRequest<Info | undefined> = tx.objectStore("recent").get(id);
    check.onsuccess = () => {
      const actual = check.result ? revisionOf(check.result) : null;
      if (
        actual !== expected ||
        (expectedJob !== undefined && (check.result?.job ?? "") !== expectedJob)
      ) {
        conflict = true;
        return;
      }
      try {
        write(tx, check.result);
      } catch {
        // A synchronous cloning error must roll back both stores as well.
        tx.abort();
      }
    };
    return check;
  });
  if (conflict) throw new ProjectConflict();
}
// Organization belongs to the small index. A queued content save must retain the
// latest job even if it was changed in another tab since the project was opened.
export async function groupProject(item: Info, job: string) {
  if (job.length > 80 || /[\p{Cc}\p{Cf}]/u.test(job)) throw Error("Invalid job");
  await writeCurrent(
    item.id,
    revisionOf(item),
    (tx, current) => {
      tx.objectStore("recent").put({ ...current, job: job.trim() });
    },
    item.job ?? "",
  );
}
export const forget = (item: Info) =>
  writeCurrent(
    item.id,
    revisionOf(item),
    (tx) => {
      tx.objectStore("recent").delete(item.id);
      tx.objectStore("projects").delete(item.id);
    },
    item.job ?? "",
  );
let requiresBytes = false;
// Firefox sometimes reports a generic UnknownError when resaving a File
// retrieved from IndexedDB. Retry only the document write, only once.
// Keep quota, transaction, index and revision failures visible.
function unsupportedFile(error: unknown, resaving: boolean) {
  return (
    error instanceof DOMException &&
    (error.name === "DataCloneError" ||
      (error.name === "UnknownError" && (resaving || /blob|file data/i.test(error.message))))
  );
}
export async function save(id: string, name: string, tabs: Tab[], active: Tab, expected: Revision) {
  const updated = Date.now();
  const revision = crypto.randomUUID();
  const data: Project = {
    // Earlier viewers must refuse projects whose edits they would discard.
    version: tabs.some((t) => t.versions?.length || t.source.issued)
      ? 5
      : tabs.some((t) => t.incomingIssues || t.originalIssues)
        ? 4
        : tabs.some((t) => [...t.incoming, ...t.original].some((p) => p.takeoff))
          ? 3
          : tabs.some((t) => t.library.length || [...t.incoming, ...t.original].some((p) => p.marks))
            ? 2
            : 1,
    id,
    name,
    updated,
    revision,
    active: tabs.indexOf(active),
    tabs: tabs.map(snapshot),
  };
  let refusedFile = false;
  function commit(record: Project | Packed) {
    return writeCurrent(id, expected, (tx, current) => {
      const store = tx.objectStore("projects");
      try {
        const request = expected === null ? store.add(record) : store.put(record);
        // Only queue the index entry after the document write succeeds.
        // A refused blob with another pending write can stall WebKit's abort.
        request.onsuccess = () => {
          try {
            tx.objectStore("recent").put({ id, name, updated, revision, job: current?.job });
          } catch {
            // A synchronous index error must also roll back the document.
            tx.abort();
          }
        };
        request.onerror = () => {
          refusedFile = unsupportedFile(request.error, expected !== null);
        };
      } catch (error) {
        refusedFile = unsupportedFile(error, expected !== null);
        throw error;
      }
    });
  }
  // A Control output may be both a history attachment and a working source.
  // In Firefox a failed File rewrite can leave its bytes unreadable. Pack
  // these projects before the first write, while the source is still intact.
  const binary = requiresBytes || data.tabs.some((tab) => tab.source.issued);
  try {
    await commit(binary ? await pack(data) : data);
  } catch (error) {
    if (!refusedFile || binary) throw error;
    // No conversion inside the IDB transaction. Another tab may change
    // the revision while reading the files, so repeat the ownership check.
    await commit(await pack(data));
    requiresBytes = true;
  }
  return revision;
}
