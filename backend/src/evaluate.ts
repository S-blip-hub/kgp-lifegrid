// Scores triage on 62 invented reports in English and Hinglish: npm run eval
// Without LLM_BASE_URL and LLM_MODEL it scores the keyword rules alone.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import type { ChatModel } from "./llm.js";
import { modelFromEnv } from "./llm.js";
import { RULES } from "./routing.js";
import { ruleMatches, suggest, triage } from "./triage.js";
import type { Category } from "./types.js";

interface Row { text: string; category: Category }

export function loadReports(): Row[] {
  return JSON.parse(readFileSync(new URL("../../eval/reports.json", import.meta.url), "utf8")) as Row[];
}

export async function score(rows: Row[], model?: ChatModel) {
  let category = 0, urgencyKept = 0, modelAlone = 0, people = 0, silentMiss = 0, crisisSeen = 0, crisis = 0;
  const details = [];
  for (const r of rows) {
    const t = await triage(r.text, model);
    const s = model ? await suggest(r.text, model) : undefined;
    const kept = t.priority <= RULES[r.category].priority;
    category += +(t.category === r.category);
    modelAlone += +(s?.category === r.category);
    urgencyKept += +kept;
    people += +t.needsPerson;
    silentMiss += +(!kept && !t.needsPerson);
    if (r.category === "CRS") { crisis++; crisisSeen += +t.needsPerson; }
    details.push({ text: r.text, expected: r.category, got: t.category, priority: t.priority, needsPerson: t.needsPerson, model: s?.category ?? null });
  }
  const pct = (n: number, d = rows.length) => Math.round((1000 * n) / d) / 10;
  return {
    model: model?.name ?? "keyword rules only", reports: rows.length, category_accuracy_pct: pct(category),
    model_alone_accuracy_pct: model ? pct(modelAlone) : null, urgency_not_understated_pct: pct(urgencyKept),
    sent_to_a_person_pct: pct(people), crisis_reports_seen_by_a_person_pct: pct(crisisSeen, crisis),
    understated_and_not_reviewed: silentMiss, no_keyword_match_pct: pct(rows.filter((r) => !ruleMatches(r.text).length).length), details,
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const model = modelFromEnv();
  const out = await score(loadReports(), model);
  const dir = new URL("../../eval/results/", import.meta.url);
  mkdirSync(dir, { recursive: true });
  writeFileSync(new URL(`${(model?.name ?? "rules").replace(/[/:]/g, "_")}.json`, dir), JSON.stringify(out, null, 1));
  const { details, ...head } = out;
  console.log(head, `${details.length} rows written`);
}
