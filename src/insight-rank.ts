import type { Suggestion } from "./insight-types.js";
import { keyOf } from "./insight-source.js";
import type { Journal } from "./insight-review.js";

// A small, opt-in Rocchio classifier. Learn one unit-length document vector
// per labeled finding. Contrast the two class centroids on this device only.
// Never generate a verdict, modify wording or suppress a low scoring item.
function terms(f: Suggestion) {
  const tokens =
    ("topic_" + f.category + " " + f.evidence.map((l) => l.text).join(" "))
      .toLowerCase()
      .match(/[\p{L}\p{N}_]+(?:-\d+)?/gu) ?? [];
  return new Set(
    tokens
      .filter(
        (t) =>
          t.length >= 3 && !/^(the|for|with|and|shall|from|this|that|are|not|will|has|must|all)$/.test(t),
      )
      .slice(0, 160),
  );
}
export function train(items: Suggestion[], journal: Journal) {
  const examples = items.map((f) => ({ id: keyOf(f), features: terms(f) }));
  const positive = examples.filter((e) => journal.get(e.id)?.status === "Follow up");
  const negative = examples.filter((e) => journal.get(e.id)?.status === "Dismissed");
  if (positive.length < 2 || negative.length < 2) return null;
  const counts = new Map<string, number>();
  for (const e of examples) for (const t of e.features) counts.set(t, (counts.get(t) ?? 0) + 1);
  const weight = (t: string) => 1 + Math.log((examples.length + 1) / ((counts.get(t) ?? 0) + 1));
  const length = (features: Set<string>) =>
    Math.sqrt([...features].reduce((sum, t) => sum + weight(t) ** 2, 0)) || 1;
  const model = new Map<string, number>();
  for (const group of [positive, negative])
    for (const e of group) {
      const scale = (group === positive ? 1 : -1) / group.length / length(e.features);
      for (const t of e.features) model.set(t, (model.get(t) ?? 0) + scale * weight(t));
    }
  const scores = new Map<string, number>();
  for (const e of examples) {
    let score = 0;
    for (const t of e.features) score += (model.get(t) ?? 0) * weight(t);
    scores.set(e.id, score / length(e.features));
  }
  return scores;
}
