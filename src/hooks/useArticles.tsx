import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { demoArticles } from "@/data/demoData";
import { calculateRelevance, determineCategory, determineIssueType, getRiskLevel } from "@/lib/relevanceFilter";
import type { ChatLinkCandidate } from "@/lib/chatImport";
import { getDateTime } from "@/lib/utils";
import type { FollowUpStatus, NewsArticle, SourceType, ValidationStatus } from "@/types/news";

const EWS_BACKEND_URL = "https://script.google.com/macros/s/AKfycbyBpLbfBrEjHPZMNjRXvzRNXJdbKkt869Q67XBp0sVxRAEHuGfLwHfBslKziVC5jCipww/exec";
const MANUAL_ARTICLES_KEY = "ews_manual_articles_v1";
const ARTICLE_UPDATES_KEY = "ews_article_updates_v1";
const MAX_CHAT_IMPORT_ARTICLES = 1000;

type BackendRow = Record<string, unknown>;

type BackendResponse = {
  ok?: boolean;
  error?: string;
  data?: BackendRow[];
};

type ArticlesContextValue = {
  articles: NewsArticle[];
  manualArticles: NewsArticle[];
  source: "google-sheet" | "local";
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  updateArticle: (id: string, patch: Partial<NewsArticle>) => void;
  addManualArticle: (input: ManualArticleInput) => { article: NewsArticle; duplicate: boolean };
  importManualLinks: (links: string[], sourceLabel?: string) => { added: number; skipped: number };
  importManualCandidates: (candidates: ChatLinkCandidate[], sourceLabel?: string) => { added: number; skipped: number };
  clearManualArticles: () => void;
};

const ArticlesContext = createContext<ArticlesContextValue | null>(null);

export type ManualArticleInput = {
  link: string;
  title?: string;
  note?: string;
  sourceLabel?: string;
  receivedAt?: string;
  sender?: string;
};

function normalizeTone(value: unknown): NewsArticle["tone"] {
  const tone = String(value || "").trim().toLowerCase();
  if (tone.includes("neg")) return "Negatif";
  if (tone.includes("pos")) return "Positif";
  return tone.includes("net") ? "Netral" : "Belum ditentukan";
}

function normalizeSource(value: unknown): SourceType {
  const source = String(value || "").trim().toLowerCase();
  return source.includes("nasional") ? "media nasional" : "media lokal";
}

function normalizeValidationStatus(value: unknown): ValidationStatus {
  const status = String(value || "").trim().toLowerCase();
  if (status === "selesai") return "Selesai";
  if (status === "tidak relevan") return "Tidak Relevan";
  if (status === "duplikat") return "Duplikat";
  if (status.includes("review")) return "Perlu Review";
  if (status.includes("valid")) return "Valid";
  return "Baru";
}

function normalizeFollowUpStatus(value: unknown): FollowUpStatus {
  const status = String(value || "").trim().toLowerCase();
  if (status === "selesai") return "Selesai";
  if (status === "publikasi balasan") return "Publikasi Balasan";
  if (status.includes("koordinasi")) return "Koordinasi Internal";
  if (status.includes("klarifikasi")) return "Klarifikasi";
  if (status.includes("monitor")) return "Monitoring";
  return "Belum Ditindaklanjuti";
}

function parseIndonesianDate(raw: string) {
  const normalized = raw.trim().toLowerCase();
  const months: Record<string, number> = {
    januari: 0,
    jan: 0,
    februari: 1,
    feb: 1,
    maret: 2,
    mar: 2,
    april: 3,
    apr: 3,
    mei: 4,
    juni: 5,
    jun: 5,
    juli: 6,
    jul: 6,
    agustus: 7,
    agu: 7,
    september: 8,
    sep: 8,
    oktober: 9,
    okt: 9,
    november: 10,
    nov: 10,
    desember: 11,
    des: 11,
  };

  const slash = normalized.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (slash) {
    const day = Number(slash[1]);
    const month = Number(slash[2]) - 1;
    const yearRaw = Number(slash[3]);
    const year = yearRaw < 100 ? (yearRaw < 50 ? 2000 + yearRaw : 1900 + yearRaw) : yearRaw;
    return new Date(year, month, day);
  }

  const words = normalized.match(/^(\d{1,2})\s+([a-z]+)\s+(\d{4})$/);
  if (words && months[words[2]] !== undefined) {
    return new Date(Number(words[3]), months[words[2]], Number(words[1]));
  }

  return null;
}

function toDate(value: unknown, fallbackToToday = true) {
  const raw = String(value || "").trim();
  if (!raw) return fallbackToToday ? new Date() : null;
  const direct = new Date(raw);
  if (!Number.isNaN(direct.getTime())) return direct;
  const local = parseIndonesianDate(raw);
  if (local && !Number.isNaN(local.getTime())) return local;
  return fallbackToToday ? new Date() : null;
}


function monthName(date: Date) {
  return date.toLocaleDateString("id-ID", { month: "long" });
}

function articleTime(article: NewsArticle) {
  return getDateTime(article.tanggalTerbit);
}

function sortNewestFirst(list: NewsArticle[]) {
  return [...list].sort((a, b) => articleTime(b) - articleTime(a) || b.updatedAt.localeCompare(a.updatedAt));
}

function normalizeUrl(url: string) {
  const trimmed = url.trim();
  const parsed = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) throw new Error("URL tidak valid");
  parsed.hash = "";
  for (const key of [...parsed.searchParams.keys()]) {
    if (/^(utm_|fbclid$|gclid$)/i.test(key)) parsed.searchParams.delete(key);
  }
  parsed.searchParams.sort();
  return parsed.toString();
}

function hashText(value: string) {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash << 5) - hash + value.charCodeAt(index);
    hash |= 0;
  }
  return Math.abs(hash).toString(36);
}

function domainFromUrl(link: string) {
  try {
    return new URL(link).hostname.replace(/^www\./, "");
  } catch {
    return "manual";
  }
}

function titleFromUrl(link: string) {
  try {
    const parsed = new URL(link);
    const lastPath = parsed.pathname.split("/").filter(Boolean).pop() || parsed.hostname;
    return decodeURIComponent(lastPath)
      .replace(/[-_]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  } catch {
    return link;
  }
}

function inferTone(text: string): NewsArticle["tone"] {
  const lower = text.toLowerCase();
  if (
    lower.includes("oknum") ||
    lower.includes("diduga") ||
    lower.includes("intimidasi") ||
    lower.includes("pembiaran") ||
    lower.includes("ilegal") ||
    lower.includes("gagal") ||
    lower.includes("demo")
  ) {
    return "Negatif";
  }
  if (lower.includes("gagalkan") || lower.includes("berhasil") || lower.includes("sosialisasi") || lower.includes("fasilitasi")) {
    return "Positif";
  }
  return "Netral";
}

function inferSourceType(domain: string): SourceType {
  const lower = domain.toLowerCase();
  const localHints = ["babel", "bangka", "belitung", "pangkalpinang", "sungailiat", "rri.co.id", "antarababel"];
  return localHints.some((hint) => lower.includes(hint)) ? "media lokal" : "media nasional";
}


function normalizeKey(key: string) {
  return key.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function pick(row: BackendRow, aliases: string[]) {
  const normalizedEntries = Object.entries(row).map(([key, value]) => [normalizeKey(key), value] as const);
  for (const alias of aliases) {
    if (row[alias] !== undefined && row[alias] !== null) return row[alias];
    const normalizedAlias = normalizeKey(alias);
    const match = normalizedEntries.find(([key]) => key === normalizedAlias);
    if (match && match[1] !== undefined && match[1] !== null) return match[1];
  }
  return "";
}

function mapBackendRow(row: BackendRow, index: number): NewsArticle {
  const link = String(pick(row, ["link_berita", "link berita", "link_artikel", "link artikel", "url", "link"])).trim();
  const rawTitle = String(pick(row, ["judul_berita", "judul berita", "judul", "title", "headline"])).trim();
  const rawContent = String(pick(row, ["isi_berita", "isi berita", "isi", "ringkasan", "deskripsi", "content"])).trim();
  const fallbackTitle = link ? titleFromUrl(link) : "";
  const title = rawTitle || rawContent || fallbackTitle || "(Tanpa judul)";
  const content = rawContent || rawTitle || fallbackTitle || link || title;
  const tone = normalizeTone(pick(row, ["tone", "sentimen", "sentiment"]));
  const relevance = calculateRelevance(title, content);
  const riskLevel = getRiskLevel(tone, relevance.score, relevance.sensitiveMatches, `${title} ${content}`);
  const validationStatus = normalizeValidationStatus(pick(row, ["status_validasi", "status validasi", "validation_status", "status"]));
  const publishedDate = toDate(pick(row, ["tanggal_terbit", "tanggal terbit", "tanggal", "date", "published_at"]), false);
  const now = new Date().toISOString();

  return {
    id: String(pick(row, ["id", "id_berita", "id berita"]) || `sheet_${index + 1}`),
    idBerita: Number(pick(row, ["no_sumber", "no sumber", "nomor", "no"]) || index + 1),
    tanggalScraping: String(pick(row, ["tanggal_scraping", "scraped_at"])),
    waktuTerbit: String(pick(row, ["published_at_exact"])),
    tanggalTerbit: publishedDate ? publishedDate.toISOString().slice(0, 10) : "",
    bulan: String(pick(row, ["bulan", "month"]) || (publishedDate ? monthName(publishedDate) : "")).trim(),
    tahun: Number(pick(row, ["tahun", "year"]) || (publishedDate ? publishedDate.getFullYear() : 0)),
    sumberKonten: normalizeSource(pick(row, ["sumber", "source", "sumber_konten", "sumber konten"])),
    kategoriBerita: (String(pick(row, ["kategori", "kategori_berita", "kategori berita", "category"]) || "Lainnya").trim() || "Lainnya") as NewsArticle["kategoriBerita"],
    namaMedia: String(pick(row, ["media", "nama_media", "nama media", "publisher"]) || "").trim(),
    namaWartawan: String(pick(row, ["wartawan", "nama_wartawan", "nama wartawan", "author"])).trim() || "Tidak tersedia",
    judulBerita: title,
    isiBerita: content,
    tone,
    linkArtikel: link,
    linkPdfArsip: String(pick(row, ["link_pdf", "link pdf", "pdf", "arsip_pdf", "arsip pdf"]) || "").trim(),
    skorRelevansi: relevance.score,
    alasanRelevansi: String(pick(row, ["alasan_relevansi"])) || relevance.matchedRules[0],
    statusRelevansi: relevance.status,
    levelRisiko: riskLevel,
    jenisIsu: determineIssueType(title, content),
    wilayahTerkait: relevance.locationMatches.join(", ") || "Pangkalpinang",
    rekomendasiTindakLanjut: String(pick(row, ["rekomendasi_tindak_lanjut", "rekomendasi tindak lanjut", "rekomendasi", "recommendation"]) || "").trim() || (riskLevel === "Kritis"
      ? "Segera lakukan klarifikasi publik dan koordinasi dengan pimpinan"
      : riskLevel === "Tinggi"
      ? "Pantau perkembangan berita dan siapkan keterangan resmi"
      : "Lakukan monitoring dan dokumentasi"),
    statusPenanganan: normalizeFollowUpStatus(pick(row, ["status_penanganan", "status penanganan", "tindak_lanjut", "tindak lanjut", "status"])),
    pic: "Tim Humas",
    catatanVerifikator: "",
    validationStatus,
    createdAt: now,
    updatedAt: now,
  };
}

function createManualArticle(input: ManualArticleInput, index: number): NewsArticle {
  const link = normalizeUrl(input.link);
  const domain = domainFromUrl(link);
  const title = (input.title || titleFromUrl(link)).trim() || link;
  const content = input.note || "";
  const tone = content ? inferTone(content) : "Belum ditentukan";
  const relevance = calculateRelevance(title, content);
  const riskLevel = getRiskLevel(tone, relevance.score, relevance.sensitiveMatches, `${title} ${content}`);
  const now = new Date().toISOString();

  return {
    id: `manual_${hashText(link)}`,
    idBerita: index + 1,
    tanggalScraping: now,
    tanggalTerbit: "",
    bulan: "",
    tahun: 0,
    sumberKonten: inferSourceType(domain),
    kategoriBerita: determineCategory(title, content) as NewsArticle["kategoriBerita"],
    namaMedia: domain,
    namaWartawan: "Tidak tersedia",
    judulBerita: title,
    isiBerita: input.note?.trim() || "Link berita dari input manual / export chat WhatsApp.",
    tone,
    linkArtikel: link,
    linkPdfArsip: "",
    skorRelevansi: relevance.score,
    alasanRelevansi: relevance.matchedRules[0],
    statusRelevansi: relevance.status,
    levelRisiko: riskLevel,
    jenisIsu: determineIssueType(title, content),
    wilayahTerkait: relevance.locationMatches.join(", ") || "Perlu verifikasi",
    rekomendasiTindakLanjut: riskLevel === "Kritis"
      ? "Segera verifikasi link manual dan siapkan respons penanganan"
      : riskLevel === "Tinggi"
      ? "Verifikasi isi berita, arsipkan link, dan koordinasikan tindak lanjut"
      : "Verifikasi link dan masukkan ke monitoring media",
    statusPenanganan: "Belum Ditindaklanjuti",
    pic: "Tim Humas",
    catatanVerifikator: [input.sourceLabel ? `Diimpor dari ${input.sourceLabel}` : "Input manual", input.sender ? `Pengirim: ${input.sender}` : ""].filter(Boolean).join(" | "),
    validationStatus: "Perlu Review",
    createdAt: now,
    updatedAt: now,
  };
}

function loadManualArticles() {
  try {
    const saved = window.localStorage.getItem(MANUAL_ARTICLES_KEY);
    if (!saved) return [];
    const parsed = JSON.parse(saved);
    return Array.isArray(parsed) ? (parsed as NewsArticle[]) : [];
  } catch {
    return [];
  }
}

function saveManualArticles(articles: NewsArticle[]) {
  window.localStorage.setItem(MANUAL_ARTICLES_KEY, JSON.stringify(articles));
}

export function ArticlesProvider({ children }: { children: React.ReactNode }) {
  const [remoteArticles, setRemoteArticles] = useState<NewsArticle[]>(demoArticles);
  const [manualArticles, setManualArticles] = useState<NewsArticle[]>(loadManualArticles);
  const manualRef = useRef(manualArticles);
  const [updates, setUpdates] = useState<Record<string, Partial<NewsArticle>>>(() => {
    try { return JSON.parse(localStorage.getItem(ARTICLE_UPDATES_KEY) || "{}") || {}; }
    catch { return {}; }
  });
  const [source, setSource] = useState<ArticlesContextValue["source"]>("local");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const commitManual = useCallback((next: NewsArticle[]) => {
    saveManualArticles(next);
    manualRef.current = next;
    setManualArticles(next);
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch(EWS_BACKEND_URL, { cache: "no-store" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload = (await response.json()) as BackendResponse;
      if (!payload.ok) throw new Error(payload.error || "Backend Google Sheet belum siap");
      const rows = Array.isArray(payload.data) ? payload.data : [];
      setRemoteArticles(rows.map(mapBackendRow));
      setSource("google-sheet");
      setError(null);
    } catch (err) {
      setRemoteArticles(demoArticles);
      setSource("local");
      setError(err instanceof Error ? err.message : "Gagal memuat Google Sheet");
    } finally {
      setLoading(false);
    }
  }, []);

  const updateArticle = useCallback((id: string, patch: Partial<NewsArticle>) => {
    const current = manualRef.current.find((article) => article.id === id)
      || { ...remoteArticles.find((article) => article.id === id), ...updates[id] };
    const changes = (Object.keys(patch) as (keyof NewsArticle)[]).filter((key) => current[key] !== patch[key]);
    if (!changes.length) return;
    const updatedAt = new Date().toISOString();
    const change = { ...patch, updatedAt, riwayat: [...(current.riwayat || []), { waktu: updatedAt, perubahan: changes }] };
    if (manualRef.current.some((article) => article.id === id)) {
      commitManual(manualRef.current.map((article) => article.id === id ? { ...article, ...change } : article));
      return;
    }
    const next = { ...updates, [id]: { ...updates[id], ...change } };
    localStorage.setItem(ARTICLE_UPDATES_KEY, JSON.stringify(next));
    setUpdates(next);
  }, [commitManual, remoteArticles, updates]);

  const addManualArticle = useCallback((input: ManualArticleInput) => {
    const article = createManualArticle(input, manualRef.current.length);
    const duplicate = [...manualRef.current, ...remoteArticles].some((item) => item.linkArtikel === article.linkArtikel);

    if (!duplicate) {
      commitManual([article, ...manualRef.current]);
    }

    return { article, duplicate };
  }, [commitManual, remoteArticles]);

  const importManualCandidates = useCallback((candidates: ChatLinkCandidate[], sourceLabel?: string) => {
    let added = 0;
    let skipped = 0;

      const current = manualRef.current;
      const seen = new Set([...current, ...remoteArticles].map((article) => article.linkArtikel));
      const imported: NewsArticle[] = [];

      candidates.forEach((candidate, index) => {
        if (imported.length >= MAX_CHAT_IMPORT_ARTICLES) {
          skipped += 1;
          return;
        }

        try {
          const article = createManualArticle(
            {
              link: candidate.url,
              note: candidate.context,
              sourceLabel: candidate.sourceLabel || sourceLabel,
              receivedAt: candidate.receivedAt,
              sender: candidate.sender,
            },
            current.length + index
          );
          const key = article.linkArtikel;
          if (seen.has(key) || article.statusRelevansi === "Tidak Relevan") {
            skipped += 1;
            return;
          }
          seen.add(key);
          imported.push(article);
          added += 1;
        } catch {
          skipped += 1;
        }
      });

      const updated = sortNewestFirst([...imported, ...current]);
      if (added) commitManual(updated);

    return { added, skipped };
  }, [commitManual, remoteArticles]);

  const importManualLinks = useCallback((links: string[], sourceLabel?: string) => {
    const candidates = links.map((link) => ({
      url: link,
      context: "Link berita dari input manual / export chat WhatsApp.",
      rawMessage: link,
      sourceLabel,
    }));
    return importManualCandidates(candidates, sourceLabel);
  }, [importManualCandidates]);

  const clearManualArticles = useCallback(() => {
    commitManual([]);
  }, [commitManual]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const articles = useMemo(() => sortNewestFirst([...manualArticles, ...remoteArticles.map((article) => ({ ...article, ...updates[article.id] }))]), [manualArticles, remoteArticles, updates]);

  const value = useMemo(
    () => ({
      articles,
      manualArticles,
      source,
      loading,
      error,
      refresh,
      updateArticle,
      addManualArticle,
      importManualLinks,
      importManualCandidates,
      clearManualArticles,
    }),
    [
      articles,
      manualArticles,
      source,
      loading,
      error,
      refresh,
      updateArticle,
      addManualArticle,
      importManualLinks,
      importManualCandidates,
      clearManualArticles,
    ]
  );

  return <ArticlesContext.Provider value={value}>{children}</ArticlesContext.Provider>;
}

export function useArticles() {
  const value = useContext(ArticlesContext);
  if (!value) {
    throw new Error("useArticles must be used inside ArticlesProvider");
  }
  return value;
}
