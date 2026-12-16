const ARCHIVE_GROUPS = {
  kantor: '("Bea Cukai Pangkalpinang" OR "Bea Cukai Pangkal Pinang" OR "Bea Cukai Papin" OR beacukaipapin)',
  cukai: '(Bangka OR Pangkalpinang) ("rokok ilegal" OR "pita cukai")',
  kepabeanan: '(Bangka OR Pangkalpinang) (kepabeanan OR penyelundupan OR ekspor OR impor)',
};
const ARCHIVE_JOB = "Arsip Antrean";
const ARCHIVE_ROWS = "Arsip Kandidat";

function archiveToday() {
  return Utilities.formatDate(new Date(), TIMEZONE, "yyyy-MM-dd");
}

function archiveSheet(name) {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty("ARCHIVE_SHEET_ID");
  if (props.getProperty("ARCHIVE_ONLY") !== "true" || !id || id === props.getProperty("SHEET_ID")) {
    throw new Error("Gunakan deployment ARCHIVE_ONLY dan ARCHIVE_SHEET_ID terpisah.");
  }
  const book = SpreadsheetApp.openById(id);
  const sheet = book.getSheetByName(name) || book.insertSheet(name);
  if (!sheet.getLastRow()) sheet.appendRow(["ID", "Data JSON"]);
  return sheet;
}

function archiveRecords(sheet) {
  if (sheet.getLastRow() < 2) return [];
  return sheet.getRange(2, 2, sheet.getLastRow() - 1, 1).getValues().map(([value]) => JSON.parse(value));
}

function archiveAppend(sheet, rows) {
  if (rows.length) sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, 2)
    .setValues(rows.map((row) => [row.id, JSON.stringify(row)]));
}

function archiveDomain(url) {
  const key = newsUrlKey(url);
  const domain = key.split(/[/?]/)[0];
  return /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i.test(domain) ? domain : "";
}

function archiveTasks(month, today, domains) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month < "2026-01" || month > today.slice(0, 7)) {
    throw new Error("Bulan di luar periode arsip.");
  }
  const next = new Date(month + "-01T00:00:00Z");
  next.setUTCMonth(next.getUTCMonth() + 1);
  const before = next.toISOString().slice(0, 10);
  const configured = JSON.parse(PropertiesService.getScriptProperties().getProperty("ARCHIVE_SOURCES") || "[]");
  if (!Array.isArray(configured) || configured.length > 25) throw new Error("ARCHIVE_SOURCES maksimal 25 sumber.");
  const tasks = [];
  for (const domain of ["", ...new Set([...domains.slice(0, 20), ...configured.map((source) => archiveDomain(source.url))].filter(Boolean))]) {
    for (const [group, query] of Object.entries(ARCHIVE_GROUPS)) {
      const q = [query, "after:" + month + "-01", "before:" + before, domain ? "site:" + domain : ""].join(" ");
      tasks.push({ source: domain || "Google News lintas media", group, kind: "rss", url: "https://news.google.com/rss/search?hl=id&gl=ID&ceid=ID:id&q=" + encodeURIComponent(q) });
    }
  }
  for (const source of configured) {
    if (!["rss", "sitemap", "archive", "api"].includes(source.kind) || !archiveDomain(source.url)) throw new Error("Sumber arsip tidak valid.");
    tasks.push({ ...source, source: archiveDomain(source.url), group: "kanal penerbit" });
  }
  return tasks.map((task) => ({ ...task, month, id: archiveHash([month, task.group, task.url].join("|")), state: "pending", attempts: 0 }));
}

function archiveHash(value) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, value, Utilities.Charset.UTF_8)
    .map((byte) => ((byte + 256) % 256).toString(16).padStart(2, "0")).join("");
}

function archiveDecision(entry, month, taskId, today) {
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/;
  const publication = String(entry.published || "").trim();
  const parsed = /^(?:\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2}))?|\w{3}, \d{1,2} \w{3} \d{4} .+)$/.test(publication)
    ? new Date(publication) : new Date(NaN);
  const published = Number.isFinite(parsed.getTime()) && (!dateOnly.test(publication) || parsed.toISOString().slice(0, 10) === publication)
    ? (dateOnly.test(publication) ? publication : parsed.toISOString()) : "";
  const day = published && (dateOnly.test(published) ? published : Utilities.formatDate(parsed, TIMEZONE, "yyyy-MM-dd"));
  const url = String(entry.link || "").slice(0, 2000);
  const source = archiveDomain(entry.publisherUrl) || archiveDomain(url);
  const title = String(entry.judul || "").slice(0, 400);
  const summary = String(entry.isi || "").slice(0, 1800);
  const relevance = decideRelevance(title, summary);
  const government = /(?:^|\.)go\.id$/.test(source);
  let reason = relevance.reason;
  let status = relevance.score ? "review" : "rejected";
  if (!source || !title) { status = "rejected"; reason = "URL atau judul penerbit tidak tersedia."; }
  else if (status === "review" && (!day || archiveDomain(url) === "news.google.com")) {
    status = "unresolved";
    reason = !day ? "Tanggal publikasi asli belum ditemukan." : "URL asli penerbit belum tersedia.";
  } else if (status === "review" && (day.slice(0, 7) !== month || day > today)) {
    status = "rejected"; reason = "Tanggal publikasi di luar periode.";
  } else if (status === "rejected" && /\b(?:pulau belitung|kabupaten belitung|belitung timur|tanjungpandan|manggar)\b/i.test(title + " " + summary)) {
    reason = "Pulau Belitung tanpa hubungan substantif dengan Bea Cukai Pangkalpinang.";
  }
  const fingerprint = newsTextKey(summary);
  const topic = archiveTopic(title + " " + summary);
  return {
    id: archiveHash([taskId, url, title, publication].join("|")), month, taskId, status, reason,
    title, summary, url, canonical: String(entry.canonical || "").slice(0, 2000), domain: source,
    media: String(entry.media || "").slice(0, 160),
    author: String(entry.wartawan || "").slice(0, 160), published, day,
    eventDate: dateOnly.test(entry.eventDate || "") ? entry.eventDate : "", scraped: new Date().toISOString(),
    type: government ? "Publikasi pemerintah" : source === "rri.co.id" ? "Media publik" : "Media / penerbit lain",
    contentKey: fingerprint.length >= 100 ? archiveHash(fingerprint) : "",
    cluster: day && relevance.place && topic ? [day, newsTextKey(relevance.place), topic].join("|") : "",
    analysis: status === "review" ? "pending" : "",
  };
}

function archiveTopic(text) {
  if (/rokok ilegal|pita cukai/i.test(text)) return "Rokok ilegal";
  if (/penyelundupan timah/i.test(text)) return "Penyelundupan timah";
  if (/ekspor|impor/i.test(text)) return "Ekspor/impor";
  return "";
}

function archiveDedup(row, prior) {
  const keys = [newsUrlKey(row.url), newsUrlKey(row.canonical)].filter(Boolean);
  const match = prior.find((other) => other.status === "review" && (
    [newsUrlKey(other.url), newsUrlKey(other.canonical)].some((key) => keys.includes(key)) ||
    (row.domain === other.domain && row.contentKey && row.contentKey === other.contentKey)
  ));
  if (match && row.status === "review") return { ...row, status: "duplicate", analysis: "", reason: "Duplikat kandidat " + match.id };
  return row;
}

function archiveCollect(task) {
  if (task.kind === "rss") {
    return readNewsFeed(fetchNewsFeed(task.url), { name: task.source });
  }
  if (task.kind === "api") {
    const data = JSON.parse(fetchNewsFeed(task.url));
    if (!Array.isArray(data.articles)) throw new Error("API sumber harus memberi array articles.");
    return data.articles.slice(0, 100);
  }
  if (!task.allowPageFetch) throw new Error("Sumber belum mengizinkan pengambilan halaman.");
  const list = fetchNewsFeed(task.url);
  const urls = task.kind === "sitemap"
    ? archiveSitemapUrls(list, task)
    : [...list.matchAll(/href=["'](https:\/\/[^"']+)["']/gi)].map((match) => decodeHtml(match[1]));
  const pattern = new RegExp(task.articlePattern || "/berita/");
  const candidates = [...new Set(urls)].filter((url) => archiveDomain(url) === task.source && pattern.test(url)).sort();
  if (!candidates.length) throw new Error("Tidak ditemukan URL artikel pada indeks; periksa aturan sumber.");
  const offset = Number(task.offset || 0);
  const entries = candidates.slice(offset, offset + 8).map((url) => {
    Utilities.sleep(750);
    try { return archiveReadArticle(fetchNewsFeed(url), url, task.name); }
    catch (error) { return { link: url, fetchError: errorMessage(error) }; }
  });
  return { entries, nextOffset: offset + 8 < candidates.length ? offset + 8 : null };
}

function archiveSitemapUrls(xml, task) {
  const root = XmlService.parse(xml).getRootElement();
  const namespace = root.getNamespace();
  if (root.getName() !== "urlset") throw new Error("Gunakan URL sitemap artikel, bukan sitemap index.");
  const news = XmlService.getNamespace("http://www.google.com/schemas/sitemap-news/0.9");
  return root.getChildren("url", namespace).filter((entry) => {
    const published = entry.getChild("news", news)?.getChildText("publication_date", news);
    return !published || published.startsWith(task.month);
  }).map((entry) => entry.getChildText("loc", namespace) || "");
}

function archiveReadArticle(html, url, media) {
  const nodes = [];
  for (const match of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const data = JSON.parse(match[1]);
      nodes.push(...(Array.isArray(data) ? data : data["@graph"] || [data]));
    } catch (error) { console.info("JSON-LD tidak valid: " + url); }
  }
  const article = nodes.find((node) => node && [].concat(node["@type"]).some((type) => /Article$|BlogPosting$/.test(type))) || {};
  const explicitDate = html.match(/Di\s+publish\s+pada\s+(\d{2})-(\d{2})-(\d{4})\s+(\d{2}:\d{2}:\d{2})/i);
  const officialDate = explicitDate && /(?:^|\.)beacukai\.go\.id$/.test(archiveDomain(url))
    ? explicitDate[3] + "-" + explicitDate[2] + "-" + explicitDate[1] + "T" + explicitDate[4] + "+07:00" : "";
  return {
    link: url, judul: article.headline || decodeHtml(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || "").replace(/<[^>]+>/g, "").trim(),
    isi: stripTags(article.description || article.articleBody || ""),
    published: article.datePublished || officialDate,
    media: article.publisher?.name || media || "",
    wartawan: [].concat(article.author || []).map((author) => typeof author === "string" ? author : author?.name).filter(Boolean).join(", "),
    canonical: html.match(/<link\b[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)/i)?.[1] || "",
  };
}

function runHistoricalBackfill() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    const queue = archiveSheet(ARCHIVE_JOB);
    const tasks = archiveRecords(queue);
    const index = tasks.findIndex((task) => task.state === "pending" || (task.state === "retry" && task.attempts < 2));
    if (index < 0) return;
    const task = tasks[index];
    const sheet = archiveSheet(ARCHIVE_ROWS);
    const prior = archiveRecords(sheet);
    const rows = [];
    task.attempts++;
    task.finished = new Date().toISOString();
    try {
      const seen = new Set(prior.map((row) => row.id));
      const collected = archiveCollect(task);
      const entries = Array.isArray(collected) ? collected : collected.entries;
      let errors = 0;
      for (const entry of entries) {
        let row = archiveDecision(entry, task.month, task.id, archiveToday());
        if (task.cutoff && row.published && new Date(row.published).getTime() < task.cutoff && !/^\d{4}-\d{2}-\d{2}$/.test(row.published)) continue;
        if (entry.fetchError) {
          errors++;
          row = { ...row, id: archiveHash(row.id + "|" + task.attempts), status: "unresolved", reason: entry.fetchError };
        }
        if (seen.has(row.id)) continue;
        row = archiveDedup(row, [...prior, ...rows]);
        rows.push(row);
        seen.add(row.id);
      }
      archiveAppend(sheet, rows);
      if (!task.incremental && task.source === "Google News lintas media") {
        const known = new Set(tasks.map((job) => job.id));
        const discovered = [...new Set(rows.map((row) => row.domain))].filter((domain) => domain && domain !== "news.google.com");
        const planned = archiveTasks(task.month, archiveToday(), discovered)
          .filter((job) => discovered.includes(job.source) && job.kind === "rss" && !known.has(job.id));
        archiveAppend(queue, planned);
      }
      task.examined = (task.examined || 0) + rows.length;
      task.state = errors ? (task.attempts < 2 ? "retry" : "partial") : "processed";
      if (!errors && !Array.isArray(collected) && collected.nextOffset !== null) {
        task.offset = collected.nextOffset;
        task.attempts = 0;
        task.state = "pending";
      }
      task.message = errors ? errors + " halaman gagal dibaca." : "Indeks diperiksa; cakupan historis bergantung pada sumber.";
    } catch (error) {
      task.state = task.attempts < 2 ? "retry" : "failed";
      task.message = errorMessage(error);
    }
    queue.getRange(index + 2, 2).setValue(JSON.stringify(task));
  } finally { lock.releaseLock(); }
}

function installHistoricalBackfillScheduler() {
  archiveSheet(ARCHIVE_JOB);
  const old = ScriptApp.getProjectTriggers().filter((trigger) => trigger.getHandlerFunction() === "runHistoricalBackfill");
  ScriptApp.newTrigger("runHistoricalBackfill").timeBased().everyMinutes(5).create();
  old.forEach((trigger) => ScriptApp.deleteTrigger(trigger));
}

function archiveApi(body) {
  const lock = LockService.getScriptLock();
  lock.waitLock(3000);
  try {
    const tasks = archiveSheet(ARCHIVE_JOB);
    const candidates = archiveSheet(ARCHIVE_ROWS);
    const jobs = archiveRecords(tasks);
    const rows = archiveRecords(candidates);
    if (body.action === "archiveQueue") {
      const domains = rows.map((row) => row.domain).filter((domain) => domain && domain !== "news.google.com");
      const today = archiveToday();
      const months = [];
      if (body.all === true) {
        const start = new Date("2026-01-01T00:00:00Z");
        while (start.toISOString().slice(0, 7) <= today.slice(0, 7)) {
          months.push(start.toISOString().slice(0, 7));
          start.setUTCMonth(start.getUTCMonth() + 1);
        }
      } else months.push(String(body.month));
      const planned = months.flatMap((month) => archiveTasks(month, today, [...new Set(domains)]));
      const existing = new Set(jobs.map((job) => job.id));
      const added = planned.filter((job) => !existing.has(job.id));
      archiveAppend(tasks, added);
      jobs.push(...added);
    } else if (body.action === "archiveRetry") {
      for (const [index, job] of jobs.entries()) {
        if (job.month !== body.month || !["failed", "partial"].includes(job.state)) continue;
        Object.assign(job, { state: "retry", attempts: 0, message: "Dijadwalkan ulang oleh operator." });
        tasks.getRange(index + 2, 2).setValue(JSON.stringify(job));
      }
    } else if (body.action === "archiveImport") {
      if (!Array.isArray(body.rows) || body.rows.length > 100) throw new Error("Impor maksimal 100 baris per permintaan.");
      const seen = new Set(rows.map((row) => row.id));
      const added = [];
      for (const entry of body.rows) {
        if (!entry || typeof entry !== "object") throw new Error("Baris Excel tidak valid.");
        const month = String(entry.month || body.month || archiveToday().slice(0, 7));
        if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month < "2026-01" || month > archiveToday().slice(0, 7)) throw new Error("Bulan Excel di luar periode arsip: " + month);
        const row = archiveDecision(entry, month, "Excel:" + month, archiveToday());
        if (seen.has(row.id)) continue;
        added.push(archiveDedup(row, [...rows, ...added]));
        seen.add(row.id);
      }
      archiveAppend(candidates, added);
      rows.push(...added);
    } else if (body.action !== "archiveStatus") {
      throw new Error("Operasi arsip tidak dikenal.");
    }
    return { jobs, rows: rows.filter((row) => !body.month || row.month === body.month) };
  } finally { lock.releaseLock(); }
}

function queueIncrementalArchive() {
  const lock = LockService.getScriptLock();
  lock.waitLock(3000);
  try {
    const queue = archiveSheet(ARCHIVE_JOB);
    const jobs = archiveRecords(queue);
    const today = archiveToday();
    const historical = jobs.filter((job) => !job.incremental);
    if (!historical.length || historical.some((job) => ["pending", "retry"].includes(job.state))) return;
    if (jobs.some((job) => job.incremental && ["pending", "retry"].includes(job.state))) return;
    const months = [...new Set([today.slice(0, 7), Utilities.formatDate(new Date(Date.now() - LOOKBACK_MS), TIMEZONE, "yyyy-MM")])].filter((month) => month >= "2026-01");
    const cycle = new Date().toISOString().slice(0, 13);
    const ids = new Set(jobs.map((job) => job.id));
    const planned = months.flatMap((month) => archiveTasks(month, today, []))
      .filter((job) => job.source === "Google News lintas media" || job.group === "kanal penerbit")
      .map((job) => ({
        ...job, id: archiveHash(job.id + "|" + cycle), incremental: true, cutoff: Date.now() - LOOKBACK_MS,
        url: job.source === "Google News lintas media" ? job.url + encodeURIComponent(" when:2d") : job.url,
      }))
      .filter((job) => !ids.has(job.id));
    archiveAppend(queue, planned);
  } finally { lock.releaseLock(); }
}

function installArchiveIncrementalScheduler() {
  archiveSheet(ARCHIVE_JOB);
  const old = ScriptApp.getProjectTriggers().filter((trigger) => trigger.getHandlerFunction() === "queueIncrementalArchive");
  ScriptApp.newTrigger("queueIncrementalArchive").timeBased().everyHours(1).create();
  old.forEach((trigger) => ScriptApp.deleteTrigger(trigger));
}
