const INGESTION_HANDLER = "collectNews";
const LOOKBACK_MS = 48 * 60 * 60 * 1000;
const DEFAULT_FEEDS = [{
  name: "Google News",
  url: "https://news.google.com/rss/search?q=Bea+Cukai+Pangkalpinang+OR+%28Bangka+%22rokok+ilegal%22%29+when%3A2d&hl=id&gl=ID&ceid=ID:id",
}];

function installNewsScheduler() {
  const props = PropertiesService.getScriptProperties();
  const interval = Number(props.getProperty("NEWS_INTERVAL_HOURS") || 1);
  if (![1, 2, 4, 6, 8, 12].includes(interval)) throw new Error("NEWS_INTERVAL_HOURS: pilih 1, 2, 4, 6, 8, atau 12.");
  const previous = ScriptApp.getProjectTriggers().filter((trigger) => trigger.getHandlerFunction() === INGESTION_HANDLER);
  ScriptApp.newTrigger(INGESTION_HANDLER).timeBased().everyHours(interval).create();
  previous.forEach((trigger) => ScriptApp.deleteTrigger(trigger));
}

function fetchNewsFeed(url) {
  if (!/^https:\/\/[^\s/?#@]+\//i.test(url)) throw new Error("RSS harus memakai URL HTTPS.");
  for (let attempt = 0; attempt < 2; attempt++) {
    let response;
    try {
      response = UrlFetchApp.fetch(url, { followRedirects: false, muteHttpExceptions: true });
    } catch (error) {
      if (attempt === 1) throw error;
      Utilities.sleep(1000);
      continue;
    }
    const status = response.getResponseCode();
    if (status === 200) return response.getContentText();
    if (status < 500 || attempt === 1) throw new Error("RSS HTTP " + status);
    Utilities.sleep(1000);
  }
}

function readNewsFeed(xml, source) {
  const root = XmlService.parse(xml).getRootElement();
  const namespace = root.getNamespace();
  const atom = root.getName() === "feed";
  const entries = atom ? root.getChildren("entry", namespace) : root.getChild("channel", namespace)?.getChildren("item", namespace);
  if (!entries) throw new Error("Format feed tidak didukung.");
  return entries.slice(0, 100).map((entry) => {
    const field = (name) => entry.getChildText(name, namespace) || "";
    const publisher = field("source") || source.name;
    const title = stripTags(field("title")).trim();
    const suffix = " - " + publisher;
    return {
      judul: title.endsWith(suffix) ? title.slice(0, -suffix.length) : title,
      isi: stripTags(decodeHtml(field(atom ? "summary" : "description"))).slice(0, 4000),
      link: atom ? entry.getChildren("link", namespace).find((node) => ["", "alternate"].includes(node.getAttribute("rel")?.getValue() || ""))?.getAttribute("href")?.getValue() : field("link"),
      published: field(atom ? "published" : "pubDate"),
      media: publisher,
      publisherUrl: entry.getChild("source", namespace)?.getAttribute("url")?.getValue() || "",
      wartawan: atom ? entry.getChild("author", namespace)?.getChildText("name", namespace)
        : entry.getChildText("creator", XmlService.getNamespace("http://purl.org/dc/elements/1.1/")) || field("author"),
    };
  });
}

function newsUrlKey(value) {
  const match = String(value || "").trim().match(/^https?:\/\/([a-z0-9.-]+)(\/[^?#\s]*)?(?:\?([^#\s]*))?(?:#[^\s]*)?$/i);
  if (!match) return "";
  const query = (match[3] || "").split("&").filter((part) => part && !/^(?:utm_[^=]*|fbclid|gclid|oc|ved)=/i.test(part)).sort().join("&");
  return match[1].toLowerCase().replace(/^www\./, "") + (match[2] || "").replace(/\/$/, "") + (query ? "?" + query : "");
}

function newsTextKey(value) {
  return String(value || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function collectNews() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    const props = PropertiesService.getScriptProperties();
    if (!props.getProperty("SHEET_ID")) throw new Error("SHEET_ID diperlukan untuk trigger.");
    const sources = JSON.parse(props.getProperty("NEWS_FEEDS") || JSON.stringify(DEFAULT_FEEDS));
    if (!Array.isArray(sources) || sources.length > 10) throw new Error("NEWS_FEEDS harus berupa daftar maksimal 10 feed.");
    const existing = getArticles({});
    const urls = new Set(existing.map((row) => newsUrlKey(row.link_artikel)));
    const titles = new Set(existing.map((row) => newsTextKey(row.nama_media) + ":" + newsTextKey(row.judul_berita)));
    const cutoff = Date.now() - LOOKBACK_MS;
    const started = Date.now();
    let added = 0;
    for (const source of sources) {
      if (Date.now() - started > 240000 || added >= 100) break;
      try {
        const entries = readNewsFeed(fetchNewsFeed(source.url), source);
        for (const entry of entries) {
          if (added >= 100 || Date.now() - started > 240000) break;
          const published = new Date(entry.published);
          const urlKey = newsUrlKey(entry.link);
          const titleKey = newsTextKey(entry.media) + ":" + newsTextKey(entry.judul);
          if (!urlKey || !entry.judul || urls.has(urlKey) || titles.has(titleKey)) continue;
          if (Number.isFinite(published.getTime()) && published.getTime() < cutoff) continue;
          const decision = decideRelevance(entry.judul, entry.isi);
          if (!decision.score) {
            console.info(JSON.stringify({ source: source.name, decision: "rejected", url: entry.link, reason: decision.reason }));
            continue;
          }
          try {
            const publishedAt = Number.isFinite(published.getTime()) ? published.toISOString() : "";
            appendArticle({ ...entry, tanggal_iso: publishedAt, published_at_exact: publishedAt, tanggal_scraping: new Date().toISOString(), source_upload: "RSS", tone: "Belum ditentukan" });
            urls.add(urlKey);
            titles.add(titleKey);
            added++;
          } catch (error) {
            console.error(JSON.stringify({ source: source.name, stage: "append", url: entry.link, error: errorMessage(error) }));
          }
        }
      } catch (error) {
        console.error(JSON.stringify({ source: source.name, stage: "feed", error: errorMessage(error) }));
      }
      Utilities.sleep(750);
    }
    console.info(JSON.stringify({ event: "news_collection", added }));
  } finally {
    lock.releaseLock();
  }
}
