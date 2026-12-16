import type { Category, Line, Suggestion } from "./insight-types.js";

type Topic = Exclude<Category, "search" | "link" | "discrepancy">;

// Questions request a decision. A phrase in a drawing is not proof of a
// conflict, a change order, an agreed assignment or a critical-path delay.
const checks: Record<Topic, [string, string]> = {
  scope: [
    "Scope assignment",
    "Who carries this work and the adjoining connections, and where is that assignment documented?",
  ],
  constructability: [
    "Field check",
    "What site dimensions, access and installation clearances must be verified before proceeding?",
  ],
  coordination: [
    "Trade interface",
    "Which trades must coordinate this interface and which drawing or detail governs the final location?",
  ],
  submittal: [
    "Submittal",
    "Which materials and supporting documents need review, who approves them and when are they required?",
  ],
  owner: [
    "Owner supply",
    "What will the owner furnish and who will receive, install, connect and test it?",
  ],
  responsibility: [
    "Assigned work",
    "Please confirm the responsible party and the limits of its scope, including work at trade interfaces.",
  ],
  lead: [
    "Long-lead check",
    "What lead time has the supplier confirmed and when must approval and release occur to meet the required date?",
  ],
  procurement: [
    "Procurement",
    "Who will place the order, what approvals are needed first and when must the item arrive?",
  ],
  cost: [
    "Cost review",
    "Does this affect the contract price or an existing allowance, and what breakdown and approval are required?",
  ],
  schedule: [
    "Schedule review",
    "Which activity or milestone is affected and what sequence, duration or revised date should the team allow?",
  ],
  note: ["Drawing note", "Where does this note apply and what detail or specification governs the work?"],
};

// Preserve the source verbatim in evidence. Fold typography for matching only.
const normalized = (text: string) =>
  text
    .trim()
    .replace(/\s+/g, " ")
    .replace(/[‐‑‒–—]/g, "-");
const notePrefix =
  /^(?:(?:general |drawing |plan )?(?:key ?note|note) *#? *[a-z]?-?\d{1,4}[a-z]?|(?:kn|n)-?\d{1,3}[a-z]?|\[[a-z]?\d{1,3}[a-z]?\])(?:[.):\- ]+)(?=[a-z0-9])/i;
const numbered = /^(?:\d{1,3}[a-z]?[.)] |[a-z]?\d{1,3} - )(?=[a-z])/i;
const keyNumber = /^\d{1,3}[a-z]? (?=[a-z])/i;
const isKey = (s: string, keyList: boolean) =>
  notePrefix.test(s) || numbered.test(s) || (keyList && keyNumber.test(s));

function sameSource(a: Line, b: Line) {
  return a.doc === b.doc && a.page === b.page && a.ocr === b.ocr && a.section === b.section;
}

// A text run can break halfway through a note or just before a qualifier.
// Never continue onto the next sheet, into OCR or across a different note.
function statement(lines: Line[], index: number, text: string, note: boolean, keys: boolean) {
  const evidence = [lines[index]];
  while (evidence.length < 3) {
    const prev = evidence[evidence.length - 1],
      next = lines[index + evidence.length];
    if (
      !next ||
      next.line !== prev.line + 1 ||
      !sameSource(prev, next) ||
      next.detail ||
      /[.!?]$/.test(text)
    )
      break;
    const tail = normalized(next.text);
    if (
      !tail ||
      isKey(tail, keys) ||
      /^(?:section |part |[A-Z]\. |(?:plan |general )?(?:key ?notes|notes)$|sheet id |revision )/i.test(
        tail,
      )
    )
      break;
    if (
      !/\b(?:a|an|the|is|are|to|by|of|for|with|and|or|unless|between|at|from|before|after|shall|must|submit|provide|allow|maintain|not)$|[,/]$/i.test(
        text,
      ) &&
      !/^(?:is |are |not |and |or |by |unless |except |prior to |before |after |with |for )/i.test(
        tail,
      ) &&
      !(note && text.length >= 30 && /^[a-z]/.test(tail))
    )
      break;
    text += ` ${tail}`;
    evidence.push(next);
  }
  return { evidence, text };
}

// Keep separate approval and submission checks. A delivery scheduled after
// shop drawing approval is not a second instruction to submit shop drawings.
const submits =
  /\bsubmittals? *: *\S|\b(?:(?:re)?submit(?:s|ted)?|submittals? (?:required|include|for)|required submittals?)\b/i;
const deliverable =
  /\b(?:shop drawings?|product data|samples?|mock-?ups?|test reports?|certificates?|data sheets?|warrant(?:y|ies)|manufacturer['’]s instructions|record drawings?|maintenance manuals?)\b/i;
const requests = /\b(?:provide|furnish|supply|send|deliver|must be reviewed|(?:is|are) required)\b/i;
const noSubmit =
  /\b(?:no (?:\w+ ){0,3}(?:submittals?|samples?|shop drawings?|product data)|(?:do not|never|not to|shall not) (?:re)?submit|(?:not|no longer) (?:be )?(?:required|necessary|needed|submitted)|waived|for reference only|none|n\/a)\b/i;

const ownerFurnishes =
  /\b(?:ofci|ofoi|owner[- ](?:furnished|provided|supplied)|owner (?:shall |will |must |to )?(?:furnish(?:es)?|provides?|suppl(?:y|ies))|(?:furnished|provided|supplied) by (?:the )?owner)\b/i;
const administrative =
  /\bowner (?:shall |must |will |to )?(?:provide|furnish|supply)s?[: ]+(?:site |the )?(?:access|authorization|funds|approval|notice|information|permission|directions?)\b/i;
const byTrade =
  /\b(?:work|installation|permits?|power|wiring|connections?|testing|labor|inspection|inspections|provided|supplied|installed|furnished|performed|connected|furnish|install) by (?:the )?(?:\w+ ){0,3}(?:contractor|subcontractor|installer|owner|vendor|electrician|plumber|gc|ec|mc|division \d\d)\b/i;
const trade =
  /\b(?:contractor|subcontractor|installer|vendor|supplier|owner|manufacturer|architect|engineer|electrician|plumber|gc|ec|mc|division \d\d) (?:shall |must |will |to |is to )?(?:provide|supply|furnish|install|perform|relocate|connect|coordinate|remove|verify|submit|test|deliver|procure|order|maintain|inspect|approve|repair|seal|is responsible for)\b/i;
const splitWork = /\b(?:cfoi|(?:contractor|owner)[- ]installed)\b/i;
const noAssignment =
  /\b(?:not|never|no) (?:be |to be )?(?:owner[- ]|supplied|furnished|provided|installed|assigned|responsible|ofci|ofoi)/i;

// No duration alone makes an item "long lead". Capture explicit wording
// separately from normal orders, delivery periods and sequencing constraints.
const lead = /\b(?:long[- ]lead|extended lead[- ]times?)\b/i;
const release =
  /\b(?:procure(?:ment)?|purchase orders?|lead[- ]times?|release (?:[\w-]+ ){0,4}for (?:fabrication|production|manufacture)|(?:place|issue) (?:an? |the )?(?:purchase )?order|for delivery|delivery date)\b/i;
const order = /(?:^|\b(?:shall|must|will|and|to|please|immediately) )order (?!of |to )(?=[a-z0-9])/i;
const delivery =
  /\b(?:deliver(?:y)? (?:within|before|after)|delivery (?:is )?by \d|(?:deliver|order) (?:[\w-]+ ){1,4}by \d)\b/i;
const noOrder =
  /\b(?:no (?:new |additional |extended )?(?:long[- ]lead|lead[- ]time|delivery|procurement|order)|not (?:an? )?(?:long[- ]lead|to be ordered)|(?:do not|shall not) (?:order|purchase|procure))\b/i;

const delay =
  /\b(?:delay(?:ed|s)?|postpone(?:d)?|schedule (?:impact|delay|change|risk)|impact (?:on |to )?(?:the )?schedule|(?:completion|delivery|milestone|start|due) date|substantial completion|no later than)\b/i;
const sequence =
  /\b(?:prior to|(?:before|after) (?:[\w-]+ ){0,4}(?:installation|installing|inspection|approval|acceptance|release|fabrication|closure|close[- ]in|pour|pouring|delivery|ordering|construction|start|completion))\b/i;
const dueDate =
  /\b(?:due|(?:deliver(?:y|ed)?|complete|install(?:ed)?|submit)(?: by| on)?)[: ]+(?:\d{1,4}[/-]\d|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* +\d)/i;
const due =
  /\b(?:(?:due|completed?|finish(?:ed)?|deliver(?:ed)?|install(?:ed)?|submit(?:ted)?) (?:by|within)|(?:within|allow|require[sd]?) \d{1,4} (?:calendar |working |business )?(?:days?|weeks?|months?))\b/i;
const noDelay =
  /\b(?:no (?:\w+ ){0,3}(?:delays?|schedule impact|impact on (?:the )?schedule)|not delay|without delay|schedule impact[: ]+(?:is )?(?:none|zero|nil))\b/i;

const impact =
  /\bcosts? *: *\S|[$€£] *\d|\b(?:allowances?|extra charge|credit|unit (?:price|rate)|added costs?|additional costs?|cost (?:impact|change|increase|premium|reduction)|deduct(?:ive)? alternate|additive alternate|lump sum|price (?:increase|adjustment)|contingency)\b/i;
const noCost =
  /\bcosts? *: *(?:none|zero|nil|n\/?a)\b|\b(?:(?:no|without) (?:\w+ ){0,3}(?:costs?|allowances?|charge|price|credit|impact)|cost impact[: ]+(?:is )?(?:none|zero|nil))\b/i;

const exclusion =
  /\b(?:by others|excluded|exclusions?|not (?:included|in (?:the )?contract|assigned|in scope)|unassigned|n\.?i\.?c|scope gap|separate contract|(?:responsibilit(?:y|ies)|scope|installer) (?:is )?(?:unclear|unknown|tbd|to be determined))\b/i;
const access =
  /\b(?:clearances?|clear access|access (?:for|to|panels?|opening|space|hatch)|headroom|maintenance access|installation space|(?:insufficient|restricted|maintain|provide) access|fit through|fit within)\b/i;
const field =
  /\b(?:field[- ]verify|verify (?:\w+ ){0,4}(?:in (?:the )?field|dimensions?|existing conditions?))\b/i;
const coordinate =
  /\b(?:coordinate|coordination (?:of|with|between|required|to|meeting)|clash(?:es)?|interferences?|interface with|conflict(?:s)? (?:with|between)|verify (?:\w+ ){0,5}with (?:the )?(?:\w+ ){0,3}(?:trade|contractor|engineer|architect))\b/i;

function classify(text: string, submittals: boolean, emit: (category: Topic, excerpt: string) => void) {
  // Check separate clauses so a waived submittal does not suppress a different
  // requirement later in the same line. Do not split decimal prices or dates.
  for (const clause of text.split(/[.;] +/)) {
    if (!clause) continue;
    if (
      exclusion.test(clause) &&
      !/\b(?:not (?:excluded|by others)|no exclusions?|no scope gap)\b/i.test(clause)
    )
      emit("scope", clause);

    if (access.test(clause) || field.test(clause)) emit("constructability", clause);
    if (
      coordinate.test(clause) &&
      !/\b(?:coordinate (?:system|grid|axes)|no (?:clash(?:es)?|coordination|conflict(?:s)?|interference))\b/i.test(
        clause,
      )
    )
      emit("coordination", clause);

    const listed = submittals && !/\b(?:approval|approved|after|prior to)\b/i.test(clause);
    if (
      (submits.test(clause) || (deliverable.test(clause) && (listed || requests.test(clause)))) &&
      !noSubmit.test(clause)
    )
      emit("submittal", clause);

    if (!noAssignment.test(clause)) {
      const owner = ownerFurnishes.test(clause) && !administrative.test(clause);
      if (owner) emit("owner", clause);
      if (owner || trade.test(clause) || byTrade.test(clause) || splitWork.test(clause))
        emit("responsibility", clause);
    }
    if (!noOrder.test(clause)) {
      if (lead.test(clause)) emit("lead", text);
      if (release.test(clause) || order.test(clause) || delivery.test(clause))
        emit("procurement", clause);
    }
    if (impact.test(clause) && !noCost.test(clause)) emit("cost", clause);
    if (
      (delay.test(clause) || sequence.test(clause) || due.test(clause) || dueDate.test(clause)) &&
      !noDelay.test(clause)
    )
      emit("schedule", clause);
  }
}

const clip = (text: string, limit: number) =>
  text.length <= limit ? text : `${text.slice(0, limit - 1).trimEnd()}…`;

export function extract(lines: Line[], limit: number): Suggestion[] {
  if (!Number.isSafeInteger(limit) || limit <= 0) return [];
  const buckets = new Map<Topic, Suggestion[]>();
  let keys = false,
    submittals = false;
  const seen = new Set<string>();
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!i || !sameSource(lines[i - 1], line)) keys = submittals = false;
    if (!i || lines[i - 1].doc !== line.doc || lines[i - 1].page !== line.page) seen.clear();
    const source = normalized(line.text);
    if (!source || source.length > 4096) continue;
    if (/^(?:[a-z]+ )*key ?notes:?$/i.test(source)) {
      keys = true;
      continue;
    }
    if (/^(?:\d+(?:\.\d+)* )?(?:action |informational |closeout )?submittals?:?$/i.test(source)) {
      submittals = true;
      continue;
    }
    if (/^(?:\d+\.\d+ |section |part |end of section|general notes)/i.test(source)) submittals = false;
    if (
      /^(?:\d+(?:\.\d+)* )?(?:allowances?|cost impacts?|schedule impacts?|procurement|lead[- ]times?|long[- ]lead (?:items|materials|equipment)|clearances?|access panels?|owner[- ]furnished (?:items|equipment|materials))[:.]?$/i.test(
        source,
      )
    )
      continue;
    const note = isKey(source, keys);
    if (!note) keys = false;
    if (!/[a-z]/i.test(source)) continue;
    const { text, evidence } = statement(lines, i, source, note, keys);
    i += evidence.length - 1;
    const signature = [line.section ?? "", line.detail ?? "", text].join("\n");
    if (seen.has(signature)) continue;
    const found = new Set<Topic>();
    const emit = (category: Topic, excerpt: string) => {
      if (found.has(category)) return;
      found.add(category);
      const group = buckets.get(category) ?? [];
      if (group.length >= limit) return;
      const [label, question] = checks[category];
      const title = clip(`${label} · ${excerpt}`, 65);
      const result: Suggestion = { category, title, question, evidence };
      if (category !== "note") result.value = clip(excerpt, 140);
      group.push(result);
      buckets.set(category, group);
    };
    classify(text, submittals, emit);
    if (note) emit("note", text);
    if (found.size) seen.add(signature);
  }

  // Interleave cues so a page of keynotes cannot hide a later lead-time warning.
  const results: Suggestion[] = [];
  for (let row = 0; results.length < limit; row++) {
    const start = results.length;
    for (const group of buckets.values()) {
      if (group[row]) results.push(group[row]);
      if (results.length === limit) return results;
    }
    if (start === results.length) break;
  }
  return results;
}
