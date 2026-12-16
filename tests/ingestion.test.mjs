import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const run = (sources, name) => vm.runInNewContext(sources.join("\n") + "\n" + name);
const frontend = ts.transpileModule(read("src/lib/relevanceDecision.ts"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const decideFrontend = run(["const exports = {};", frontend], "exports.decideRelevance");
const decideBackend = run([read("apps-script/Relevance.gs")], "decideRelevance");

test("frontend and backend agree on contextual relevance and reasons", () => {
  const cases = [
    ["Bea Cukai Pangkal Pinang membuka layanan", "", 85],
    ["Penindakan rokok ilegal di Sungailiat", "Pejabat dari Jakarta hadir.", 65],
    ["Tarif cukai baru berdampak pada produsen Pulau Bangka", "", 70],
    ["Rokok ilegal di Belitung", "Berita dari Provinsi Bangka Belitung.", 0],
    ["Wartawan meliput demo timah di Bangka", "", 0],
    ["Rokok ilegal di Jakarta", "https://media-bangka.example/berita", 0],
    ["Operasi pasar diumumkan", "Tim menindak peredaran rokok ilegal. Peristiwa ini terjadi di Toboali.", 65],
  ];
  for (const [title, content, score] of cases) {
    const front = decideFrontend(title, content);
    const back = decideBackend(title, content);
    assert.equal(front.score, score, title);
    assert.equal(JSON.stringify(front), JSON.stringify(back), title);
  }
});

test("tracking parameters do not create a duplicate and path case is preserved", () => {
  const key = run([read("apps-script/Ingestion.gs")], "newsUrlKey");
  assert.equal(key("https://www.example.com/News/?utm_source=test&id=4#intro"), key("http://example.com/News?id=4"));
  assert.notEqual(key("https://example.com/News"), key("https://example.com/news"));
  assert.equal(key("javascript:alert(1)"), "");
});

test("collector covers the overlap window, preserves distinct publishers, and releases its lock", () => {
  const title = "Rokok ilegal ditemukan di Sungailiat";
  const fresh = new Date(Date.now() - 47 * 3600000).toISOString();
  const stale = new Date(Date.now() - 49 * 3600000).toISOString();
  const entries = [
    { judul: title, media: "Media A", link: "https://a.example/1?utm_source=test", published: fresh },
    { judul: title, media: "Media B", link: "https://b.example/2", published: fresh },
    { judul: title, media: "Media C", link: "https://c.example/3", published: stale },
    { judul: "Demo wartawan di Bangka", media: "Media D", link: "https://d.example/4", published: fresh },
  ];
  const writes = [];
  const logs = [];
  let released = false;
  const context = {
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => { released = true; } }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (key) => key === "SHEET_ID" ? "fixture" : null }) },
    getArticles: () => [{ nama_media: "Media A", judul_berita: title, link_artikel: "https://a.example/1" }],
    appendArticle: (entry) => writes.push(entry),
    Utilities: { sleep: () => {} },
    console: { info: (entry) => logs.push(JSON.parse(entry)), error: (entry) => assert.fail(entry) },
    entries,
  };
  vm.runInNewContext(read("apps-script/Relevance.gs") + "\n" + read("apps-script/Ingestion.gs") + `
    fetchNewsFeed = () => "";
    readNewsFeed = () => entries;
    collectNews();
  `, context);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].media, "Media B");
  assert.equal(writes[0].published_at_exact, fresh);
  assert.ok(logs.some((entry) => entry.decision === "rejected" && entry.reason));
  assert.equal(released, true);
});
