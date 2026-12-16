import { useState } from "react";
import { Download, Play, RefreshCw, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Candidate = {
  id: string; month: string; status: string; reason: string; title: string; summary: string;
  url: string; domain: string; media: string; author: string; published: string;
  eventDate: string; scraped: string; type: string; cluster: string; analysis: string;
};
type Job = { id: string; month: string; source: string; group: string; state: string; message?: string; examined?: number; attempts: number };
type Archive = { rows: Candidate[]; jobs: Job[] };
const labels: Record<string, string> = {
  review: "Belum diverifikasi", rejected: "Ditolak", unresolved: "Metadata belum lengkap",
  duplicate: "Duplikat", pending: "Antre", retry: "Menunggu percobaan ulang",
  failed: "Gagal", partial: "Sebagian", processed: "Indeks diperiksa",
};
const columns = [
  ["Judul", "title"], ["URL", "url"], ["Media", "media"], ["Domain", "domain"],
  ["Wartawan", "author"], ["Tanggal publikasi", "published"], ["Tanggal kejadian", "eventDate"],
  ["Tanggal scraping", "scraped"], ["Ringkasan", "summary"], ["Jenis sumber", "type"],
  ["Status", "status"], ["Alasan", "reason"], ["Klaster indikatif", "cluster"],
] as const;

export default function ArsipMedia() {
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Jakarta" });
  const [month, setMonth] = useState(today.slice(0, 7));
  const [endpoint, setEndpoint] = useState(import.meta.env.VITE_ARCHIVE_URL || "");
  const [token, setToken] = useState("");
  const [data, setData] = useState<Archive>({ rows: [], jobs: [] });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failure, setFailure] = useState(false);
  const [filter, setFilter] = useState("review");

  const send = async (action: string, fields: Record<string, unknown> = {}): Promise<Archive> => {
    const url = new URL(endpoint);
    if (url.origin !== "https://script.google.com" || !/^\/macros\/s\/[\w-]+\/exec$/.test(url.pathname) || url.search || url.hash) {
      throw new Error("Gunakan URL deployment Apps Script arsip yang berakhiran /exec.");
    }
    const response = await fetch(url, {
      method: "POST", headers: { "Content-Type": "text/plain;charset=UTF-8" },
      body: JSON.stringify({ action, apiKey: token, ...fields }), signal: AbortSignal.timeout(60000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const result = await response.json();
    if (!result.ok) throw new Error(result.error || "Permintaan arsip gagal.");
    return result.data;
  };

  const perform = async (operation: () => Promise<void>) => {
    setBusy(true);
    setMessage("");
    setFailure(false);
    try { await operation(); }
    catch (error) { setFailure(true); setMessage(error instanceof Error ? error.message : "Operasi gagal."); }
    finally { setBusy(false); }
  };

  const queue = (all: boolean) => perform(async () => {
    setData(await send("archiveQueue", all ? { all: true } : { month }));
    setMessage("Antrean tersimpan.");
  });

  const importFile = (file: File) => perform(async () => {
    if (file.size > 5 * 1024 * 1024) throw new Error("Ukuran maksimum file Excel 5 MB.");
    const { Workbook } = await import("exceljs");
    const book = new Workbook();
    await book.xlsx.load(await file.arrayBuffer());
    const sheet = book.getWorksheet("Artikel") || book.worksheets[0];
    if (!sheet || sheet.rowCount > 1001) throw new Error("Workbook harus berisi 1 sampai 1.000 baris data.");
    const header = new Map<string, number>();
    sheet.getRow(1).eachCell((cell, col) => header.set(cell.text.trim().toLowerCase(), col));
    const rows = [];
    const usedMonths = new Set<string>();
    for (let i = 2; i <= sheet.rowCount; i++) {
      const row = sheet.getRow(i);
      const cell = (...names: string[]) => {
        const col = names.map((name) => header.get(name)).find(Boolean);
        return col ? row.getCell(col) : undefined;
      };
      const value = (...names: string[]) => cell(...names)?.text.trim() || "";
      const date = (...names: string[]) => {
        const field = cell(...names);
        return field?.value instanceof Date ? field.value.toISOString().slice(0, 10) : field?.text.trim() || "";
      };
      const judul = value("judul", "judul berita", "judul_berita");
      const urlCell = cell("url", "link", "link berita", "link_artikel");
      const link = urlCell?.hyperlink || urlCell?.text.trim() || "";
      if (!judul && !link) continue;
      const published = date("tanggal publikasi", "tanggal terbit", "tanggal_iso", "tanggal");
      const parsed = published.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
      const normalized = parsed ? `${parsed[3]}-${parsed[2].padStart(2, "0")}-${parsed[1].padStart(2, "0")}` : published;
      const target = /^\d{4}-\d{2}/.test(normalized) ? normalized.slice(0, 7) : month;
      usedMonths.add(target);
      rows.push({ judul, link, published: normalized, month: target, eventDate: date("tanggal kejadian"), media: value("media", "nama media"), wartawan: value("wartawan", "nama wartawan"), isi: value("ringkasan", "isi", "isi berita") });
    }
    if (!rows.length) throw new Error("Tidak ada baris berisi judul atau URL.");
    for (let i = 0; i < rows.length; i += 100) {
      try { setData(await send("archiveImport", { month, rows: rows.slice(i, i + 100) })); }
      catch (error) { throw new Error(`Impor berhenti pada baris data ${i + 1}. ${String(error)}`); }
    }
    setMessage(`${rows.length} baris diperiksa untuk ${usedMonths.size} bulan.`);
  });

  const jobs = data.jobs.filter((job) => job.month === month);
  const rows = data.rows.filter((row) => row.month === month);
  const sourceSummary = new Map<string, { count: number; reviewed: number }>();
  for (const row of rows) {
    const name = row.domain || "Domain tidak tersedia";
    const item = sourceSummary.get(name) || { count: 0, reviewed: 0 };
    item.count++;
    if (row.status === "review") item.reviewed++;
    sourceSummary.set(name, item);
  }
  const months = [...new Set(data.jobs.map((job) => job.month))].sort();
  const coverage = months.map((period) => {
    const batch = data.jobs.filter((job) => job.month === period);
    return [period, batch.length, batch.filter((job) => job.state === "processed").length,
      batch.filter((job) => ["failed", "partial"].includes(job.state)).length];
  });
  const clusters = new Map<string, Set<string>>();
  for (const row of rows) {
    if (row.status !== "review" || !row.cluster) continue;
    if (!clusters.has(row.cluster)) clusters.set(row.cluster, new Set());
    clusters.get(row.cluster)?.add(row.domain);
  }

  const exportFile = () => perform(async () => {
    const { Workbook } = await import("exceljs");
    const book = new Workbook();
    const articles = book.addWorksheet("Artikel");
    articles.addRow(columns.map(([label]) => label));
    for (const row of rows) articles.addRow(columns.map(([, key]) => row[key]));
    const monthly = book.addWorksheet("Cakupan Bulanan");
    monthly.addRow(["Bulan", "Tugas", "Indeks diperiksa", "Gagal atau sebagian"]);
    monthly.addRows(coverage);
    const sources = book.addWorksheet("Sumber");
    sources.addRow(["Domain", "Kandidat", "Belum diverifikasi"]);
    for (const [domain, item] of sourceSummary) sources.addRow([domain, item.count, item.reviewed]);
    const log = book.addWorksheet("Log");
    log.addRow(["Sumber", "Kelompok", "Status", "Diperiksa", "Pesan"]);
    for (const job of jobs) log.addRow([job.source, job.group, job.state, job.examined, job.message]);
    const buffer = await book.xlsx.writeBuffer();
    const url = URL.createObjectURL(new Blob([new Uint8Array(buffer)], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `ews-arsip-${month}.xlsx`;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  const connected = !!(endpoint && token);
  const visible = rows.filter((row) => filter === "all" || row.status === filter);
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">Arsip Media</h1>
      <section className="space-y-3 border-y py-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="text-sm">URL Apps Script arsip<Input type="url" value={endpoint} onChange={(e) => setEndpoint(e.target.value)} /></label>
          <label className="text-sm">Token arsip<Input type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} /></label>
          <label className="text-sm">Tahun dan bulan<Input type="month" min="2026-01" max={today.slice(0, 7)} value={month} onChange={(e) => setMonth(e.target.value)} /></label>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={busy || !connected} onClick={() => void queue(false)}><Play /> Antrekan bulan</Button>
          <Button size="sm" variant="outline" disabled={busy || !connected} onClick={() => void queue(true)}>Antrekan sejak Jan 2026</Button>
          <Button size="sm" variant="outline" disabled={busy || !connected} onClick={() => void perform(async () => setData(await send("archiveStatus", { month })))}><RefreshCw /> Muat status</Button>
          <Button size="sm" variant="outline" disabled={busy || !connected || !jobs.some((job) => ["failed", "partial"].includes(job.state))} onClick={() => void perform(async () => setData(await send("archiveRetry", { month })))}>Antrekan ulang kegagalan</Button>
          <Button size="sm" variant="outline" disabled={busy || !rows.length} onClick={() => void exportFile()}><Download /> Ekspor Excel</Button>
          <label className="inline-flex items-center gap-2 text-sm"><Upload className="size-4" /> Impor Excel<Input type="file" accept=".xlsx" disabled={busy || !connected} onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void importFile(file); }} /></label>
        </div>
        <p role={failure ? "alert" : "status"} className="text-sm text-slate-600">{busy ? "Memproses..." : message || (!connected ? "Koneksi arsip belum diisi." : "")}</p>
      </section>
      <section className="space-y-2">
        <h2 className="font-semibold">Cakupan Bulanan</h2>
        {coverage.length ? <ul className="divide-y">{coverage.map(([period, count, done, failed]) => <li key={period} className="py-2 text-sm">{period} · {done}/{count} indeks diperiksa · {failed} gagal atau sebagian</li>)}</ul> : <p className="text-sm text-slate-500">Belum ada data pengumpulan.</p>}
      </section>
      <section className="space-y-2">
        <h2 className="font-semibold">Sumber Media · {month}</h2>
        {sourceSummary.size ? <ul className="divide-y">{[...sourceSummary].map(([domain, item]) => <li key={domain} className="py-2 text-sm">{domain} · {item.count} kandidat · {item.reviewed} belum diverifikasi</li>)}</ul> : <p className="text-sm text-slate-500">Belum ada sumber ditemukan.</p>}
      </section>
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Kandidat Artikel · {month}</h2>
          <select aria-label="Status kandidat" className="rounded border bg-white p-2 text-sm" value={filter} onChange={(e) => setFilter(e.target.value)}>
            {["review", "rejected", "unresolved", "duplicate", "all"].map((key) => <option key={key} value={key}>{labels[key] || "Semua status"}</option>)}
          </select>
        </div>
        {visible.length ? <ul className="divide-y border-y">{visible.map((row) => <li key={row.id} className="space-y-1 py-3 text-sm">
          <p className="font-medium break-words">{row.title || "Judul tidak tersedia"}</p>
          <p className="text-slate-600">{row.media || row.domain || "Media tidak tersedia"} · {row.type} · {row.published || "Tanggal terbit tidak tersedia"}</p>
          <p>{labels[row.status]} · {row.reason}</p>
          {row.summary && <p className="text-slate-600 break-words">{row.summary}</p>}
          {/^https?:\/\//i.test(row.url) && <a className="text-blue-700 underline break-all" href={row.url} target="_blank" rel="noreferrer">{row.url}</a>}
        </li>)}</ul> : <p className="text-sm text-slate-500">Tidak ada kandidat dengan status ini.</p>}
      </section>
      <section className="space-y-2">
        <h2 className="font-semibold">Klaster Isu Indikatif</h2>
        <ul className="divide-y">{[...clusters].filter(([, domains]) => domains.size > 1).map(([cluster, domains]) => <li key={cluster} className="py-2 text-sm">{cluster.split("|").join(" · ")} · {domains.size} domain</li>)}</ul>
      </section>
      <section className="space-y-2">
        <h2 className="font-semibold">Log Pengumpulan</h2>
        <ul className="divide-y">{jobs.map((job) => <li key={job.id} className="py-2 text-sm">{job.source} · {job.group} · {labels[job.state]} · {job.attempts} percobaan {job.message && <p className="text-slate-600">{job.message}</p>}</li>)}</ul>
      </section>
    </div>
  );
}
