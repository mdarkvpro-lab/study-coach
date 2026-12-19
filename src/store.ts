// Results per topic, kept in data/progress.json so weak topics survive between runs.
import fs from "node:fs";
import path from "node:path";

export type TopicStats = { correct: number; total: number };
export type Progress = { topics: Record<string, TopicStats> };

// Read on every call, so the eval runner can give each case its own progress file.
const file = () => process.env.STUDY_COACH_DATA ?? path.join(import.meta.dirname, "..", "data", "progress.json");

export function load(): Progress {
  if (!fs.existsSync(file())) return { topics: {} };
  return JSON.parse(fs.readFileSync(file(), "utf8")) as Progress;
}

function save(p: Progress): void {
  const FILE = file();
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  const tmp = `${FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(p, null, 2) + "\n");
  fs.renameSync(tmp, FILE); // atomic: a crash never leaves half a file
}

export function saveResult(topic: string, correct: boolean): TopicStats {
  const p = load();
  const key = topic.trim().toLowerCase();
  const s = (p.topics[key] ??= { correct: 0, total: 0 });
  s.total += 1;
  if (correct) s.correct += 1;
  save(p);
  return s;
}

/** Topics under 70 % right, worst first. */
export function getWeakTopics(threshold = 0.7): { topic: string; correct: number; total: number; accuracy: number }[] {
  return Object.entries(load().topics)
    .map(([topic, s]) => ({ topic, ...s, accuracy: s.correct / s.total }))
    .filter((t) => t.accuracy < threshold)
    .sort((a, b) => a.accuracy - b.accuracy || b.total - a.total);
}
