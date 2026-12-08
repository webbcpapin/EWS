import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import test from "node:test";

const read = (path) => readFileSync(new URL("../apps-script/" + path, import.meta.url), "utf8");
const props = { ARCHIVE_ONLY: "true", ARCHIVE_SHEET_ID: "fixture" };
const context = vm.createContext({
  Utilities: {
    DigestAlgorithm: { SHA_256: "sha256" }, Charset: { UTF_8: "utf8" },
    computeDigest: (algorithm, value) => [...createHash(algorithm).update(value).digest()],
    formatDate: (date, zone, pattern) => date.toLocaleDateString("sv-SE", { timeZone: zone }).slice(0, pattern.length),
  },
  PropertiesService: { getScriptProperties: () => ({ getProperty: (key) => props[key] || null }) },
  console,
});
vm.runInContext(["Code.gs", "Relevance.gs", "Ingestion.gs", "Backfill.gs"].map(read).join("\n"), context);
const decide = (article, month = "2026-07") => context.archiveDecision(article, month, "fixture", "2026-12-09");

test("2026 publisher evidence separates publication, event and scrape date", () => {
  const publisher = "https://pangkalpinang.beacukai.go.id/berita/bea-cukai-pangkalpinang-dan-pemkab-bangka-tengah-perkuat-pemberantasan-rokok-ilegal";
  const article = context.archiveReadArticle(
    "<h1>Bea Cukai Pangkalpinang dan Pemkab Bangka Tengah Perkuat Pemberantasan Rokok Ilegal</h1><p>Di publish pada 06-07-2026 11:15:57</p>",
    publisher, "Bea Cukai Pangkalpinang",
  );
  const row = decide({ ...article, eventDate: "2026-07-01" });
  assert.equal(row.published, "2026-07-06T04:15:57.000Z");
  assert.equal(row.eventDate, "2026-07-01");
  assert.notEqual(row.published, row.scraped);
  assert.equal(row.type, "Publikasi pemerintah");
  assert.equal(row.author, "");
  assert.equal(row.status, "review");
  assert.equal(row.analysis, "pending");
});

test("2026 RRI and detik publication and attribution survive normalization", () => {
  const rri = decide({
    judul: "Bea Cukai Pangkalpinang Amankan 8.100 Batang Rokok Ilegal", wartawan: "Deby Nirwandi",
    link: "https://rri.co.id/sungailiat/regional/2156147/bea-cukai-pangkalpinang-amankan-8-100-batang-rokok-ilegal",
    published: "2026-02-03T14:07:00+07:00", media: "RRI",
  }, "2026-02");
  assert.equal(rri.status, "review");
  assert.equal(rri.author, "Deby Nirwandi");
  assert.equal(rri.day, "2026-02-03");
  assert.equal(rri.type, "Media publik");
  const detik = decide({
    judul: "Satgas Halilintar-Bea Cukai Gagalkan Penyelundupan 25 Ton Pasir Timah",
    isi: "Tim Satgas bersama Bea Cukai Pangkalpinang menggagalkan penyelundupan di perairan Kabupaten Bangka.",
    link: "https://www.detik.com/sumbagsel/hukum-dan-kriminal/d-8307957/satgas-halilintar-bea-cukai-gagalkan-penyelundupan-25-ton-pasir-timah",
    published: "2026-01-15T06:40:00+07:00", wartawan: "Deni Wahyono",
  }, "2026-01");
  assert.equal(detik.status, "review");
  assert.equal(detik.day, "2026-01-15");
  assert.equal(detik.eventDate, "");
});

test("missing or invalid dates and unresolved Google links cannot enter verified coverage", () => {
  const base = { judul: "Bea Cukai Pangkalpinang tangani rokok ilegal", link: "https://example.com/berita/a" };
  for (const published of ["", "2026-02-30", "02/03/2026"]) {
    const row = decide({ ...base, published });
    assert.equal(row.status, "unresolved");
    assert.equal(row.published, "");
    assert.equal(row.analysis, "");
  }
  assert.equal(decide({ ...base, published: "2026-07-15", link: "https://news.google.com/rss/articles/test", publisherUrl: base.link }).status, "unresolved");
  assert.equal(decide({ ...base, published: "2026-07-15", judul: "Rokok ilegal di Belitung" }).status, "rejected");
});

test("canonical tracking links are duplicates, syndicated content remains per publisher", () => {
  const base = { judul: "Bea Cukai Pangkalpinang tangani rokok ilegal", link: "https://first.example/a", published: "2026-07-15", isi: "Operasi Bea Cukai Pangkalpinang menemukan rokok ilegal di Sungailiat dan menindaklanjuti temuan tersebut sesuai aturan cukai." };
  const prior = decide(base);
  const tracking = decide({ ...base, link: base.link + "?utm_source=test" });
  assert.equal(context.archiveDedup(tracking, [prior]).status, "duplicate");
  const another = decide({ ...base, link: "https://second.example/a" });
  assert.equal(context.archiveDedup(another, [prior]).status, "review");
  assert.equal(another.cluster, prior.cluster);
});

test("monthly queue is repeatable and does not focus only on known domains", () => {
  const first = context.archiveTasks("2026-07", "2026-12-09", ["example.com"]);
  const second = context.archiveTasks("2026-07", "2026-12-09", ["example.com"]);
  assert.equal(first.length, 6);
  assert.equal(JSON.stringify(first), JSON.stringify(second));
  assert.ok(first.some((job) => job.source === "Google News lintas media"));
  assert.ok(first.some((job) => decodeURIComponent(job.url).includes("site:example.com")));
  assert.throws(() => context.archiveTasks("2027-01", "2026-12-09", []));
});

test("the archive fails closed before accessing the production spreadsheet", () => {
  props.SHEET_ID = "fixture";
  try { assert.throws(() => context.archiveSheet("Arsip Kandidat"), /terpisah/); }
  finally { delete props.SHEET_ID; }
});
