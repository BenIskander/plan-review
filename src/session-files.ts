import type { Project, Source } from "./session.js";
import type { SetVersion } from "./control-history.js";

// Some IndexedDB implementations support ArrayBuffer but reject File records.
// Working copies of issued sets also need this layout. Older readers refuse this
// version instead of silently dropping the source PDFs or revision history.
type Binary = { bytes: ArrayBuffer; name: string; type: string; lastModified: number };
type SourceBytes = Omit<Source, "incoming" | "original" | "csv"> & {
  incoming: Binary;
  original?: Binary;
  csv?: Binary;
};
type IssueBytes = Omit<SetVersion, "current" | "superseded"> & {
  current: Binary;
  superseded?: Binary;
};
type TabBytes = Omit<Project["tabs"][number], "source" | "versions"> & {
  source: SourceBytes;
  versions?: IssueBytes[];
};
export type Packed = Omit<Project, "version" | "tabs"> & {
  version: 6;
  schema: Project["version"];
  tabs: TabBytes[];
};

export async function pack(project: Project): Promise<Packed> {
  const bytes = new Map<File, Binary>();
  async function encode(file: File) {
    const prior = bytes.get(file);
    if (prior) return prior;
    const { name, type, lastModified } = file;
    const record = { name, type, lastModified, bytes: await file.arrayBuffer() };
    bytes.set(file, record);
    return record;
  }
  const tabs: TabBytes[] = [];
  for (const tab of project.tabs) {
    const { source, versions } = tab;
    const history: IssueBytes[] = [];
    for (const version of versions ?? []) {
      history.push({
        ...version,
        current: await encode(version.current),
        superseded: version.superseded && (await encode(version.superseded)),
      });
    }
    tabs.push({
      ...tab,
      source: {
        ...source,
        incoming: await encode(source.incoming),
        original: source.original && (await encode(source.original)),
        csv: source.csv && (await encode(source.csv)),
      },
      versions: versions && history,
    });
  }
  return { ...project, version: 6, schema: project.version, tabs };
}

export function unpack(project: Packed): Project {
  function decode({ bytes, name, type, lastModified }: Binary) {
    if (
      !(bytes instanceof ArrayBuffer) ||
      typeof name !== "string" ||
      typeof type !== "string" ||
      !Number.isFinite(lastModified)
    )
      throw Error("Incomplete project file");
    return new File([bytes], name, { type, lastModified });
  }
  const { schema, tabs, ...rest } = project;
  return {
    ...rest,
    version: schema,
    tabs: tabs.map((tab) => {
      const { source, versions } = tab;
      return {
        ...tab,
        source: {
          ...source,
          incoming: decode(source.incoming),
          original: source.original && decode(source.original),
          csv: source.csv && decode(source.csv),
        },
        versions: versions?.map((v) => ({
          ...v,
          current: decode(v.current),
          superseded: v.superseded && decode(v.superseded),
        })),
      };
    }),
  };
}

// A File obtained from IndexedDB can lose its backing store after a later
// transaction replaces the record. Give the open workspace independent files
// before an autosave can retire the original. Read one file at a time.
export async function detach(project: Project) {
  const copies = new Map<File, File>();
  async function copy(file: File) {
    if (!(file instanceof File)) throw Error("Invalid saved file");
    const previous = copies.get(file);
    if (previous) return previous;
    const { name, type, lastModified } = file;
    const value = new File([await file.arrayBuffer()], name, { type, lastModified });
    copies.set(file, value);
    return value;
  }
  for (const { source, versions } of project.tabs) {
    source.incoming = await copy(source.incoming);
    if (source.original) source.original = await copy(source.original);
    if (source.csv) source.csv = await copy(source.csv);
    for (const issue of versions ?? []) {
      issue.current = await copy(issue.current);
      if (issue.superseded) issue.superseded = await copy(issue.superseded);
    }
  }
  return project;
}
