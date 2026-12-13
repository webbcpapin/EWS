import { useState } from "react";
import type { NewsArticle } from "@/types/news";

const endpoint = "https://script.google.com/macros/s/AKfycbyBpLbfBrEjHPZMNjRXvzRNXJdbKkt869Q67XBp0sVxRAEHuGfLwHfBslKziVC5jCipww/exec";
export type AiAnalysis = {
  fields: Record<string,string>;
  tone: string; risk: string; relevance: string; reason: string; framing: string;
  holdingStatement: string; flags: string[]; phase: string; problem: string;
};
type Job = { jobId: string; articleId: string; state: string; error?: string; result?: { analysis: AiAnalysis; model: string; version: string; generatedAt: string } | null };
const input = "w-full rounded-md border border-slate-300 bg-white p-2 text-sm";
export default function AiAnalysisPanel({ article, onApply }: { article: NewsArticle; onApply: (a: AiAnalysis) => void }) {
  const [token,setToken]=useState("");
  const [excerpt,setExcerpt]=useState("");
  const [approved,setApproved]=useState(false);
  const [busy,setBusy]=useState(false);
  const [job,setJob]=useState<Job|null>(null);
  const [error,setError]=useState("");
  const [lookup,setLookup]=useState("");
  const [applied,setApplied]=useState(false);
  async function request(action:"aiAnalyze"|"aiEnqueue"|"aiGet") {
    if(busy) return;
    setBusy(true); setError(""); setApplied(false);
    const controller=new AbortController();
    const timeout=window.setTimeout(()=>controller.abort(),90000);
    try {
      const body=action==="aiGet"?{action,aiToken:token,jobId:lookup.trim()}:{action,aiToken:token,articleId:article.id,publicExcerpt:excerpt,approvedPublic:approved};
      const response=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"text/plain;charset=utf-8"},body:JSON.stringify(body),signal:controller.signal});
      if(!response.ok) throw Error("Backend tidak dapat diakses.");
      const data=await response.json();
      if(!data.ok||!data.data?.jobId) throw Error(data.error||"Backend AI belum tersedia.");
      const next:Job=data.data; if(next.articleId!==article.id)throw Error("Job milik artikel lain."); setJob(next);setLookup(next.jobId);
      if(next.state==="failed")setError(next.error||"Analisis gagal.");
    } catch(e) {
      setError(e instanceof Error && e.name==="AbortError"?"Permintaan melewati batas waktu. Job mungkin masih diproses; periksa kembali.":e instanceof Error?e.message:"Gagal menghubungi AI.");
    } finally {window.clearTimeout(timeout);setBusy(false);}
  }
  const result=job?.result;
  const eligible=token.length>=32&&approved&&excerpt.trim().length>=40&&excerpt.length<=8000&&!busy;
  return <section className="rounded-lg border border-blue-200 bg-blue-50/50 p-4 space-y-3">
    <h3 className="font-bold text-slate-900">EWS 4.0 · AI Strategic Analysis</h3>
    <p className="text-sm text-slate-600">AI mengisi draf analisis berbasis bahan publik yang disamarkan. Hasil bersifat usulan, bukan verifikasi independen atau keputusan resmi. Akses membutuhkan token operator terpisah, bukan API key OpenAI.</p>
    <label className="block text-sm font-medium">Token operator AI<input type="password" autoComplete="off" className={input} value={token} disabled={busy} onChange={e=>{setToken(e.target.value);setJob(null);setLookup("");}}/></label>
    <button type="button" className="rounded-md border bg-white px-3 py-2 text-sm" disabled={busy} onClick={()=>{setExcerpt((article.judulBerita+"\n"+article.isiBerita).slice(0,8000));setApproved(false);setJob(null);setLookup("");}}>Siapkan bahan dari berita</button>
    <label className="block text-sm font-medium">Bahan publik yang sudah disamarkan<textarea className={input} rows={5} maxLength={8000} value={excerpt} disabled={busy} onChange={e=>{setExcerpt(e.target.value);setApproved(false);setJob(null);setLookup("");}}/></label>
    <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={approved} disabled={busy} onChange={e=>setApproved(e.target.checked)}/>Saya memastikan bahan hanya berisi informasi publik, tanpa nama pribadi, data identitas, dokumen internal atau informasi terbatas, serta mengizinkan pemrosesan melalui layanan AI.</label>
    <div className="flex flex-wrap gap-2">
      <button type="button" disabled={!eligible} className="rounded-md bg-blue-800 px-3 py-2 text-sm text-white disabled:opacity-50" onClick={()=>void request("aiAnalyze")}>{busy?"Memproses…":"Analisis AI sekarang"}</button>
      <button type="button" disabled={!eligible} className="rounded-md border bg-white px-3 py-2 text-sm disabled:opacity-50" onClick={()=>void request("aiEnqueue")}>Masukkan antrean otomatis</button>
    </div>
    <div className="flex flex-wrap gap-2 items-end"><label className="flex-1 text-sm">ID antrean untuk mengambil hasil<input className={input} value={lookup} disabled={busy} onChange={e=>{setLookup(e.target.value);setJob(null);}}/></label><button type="button" disabled={busy||token.length<32||!(/^[a-f0-9]{64}$/.test(lookup.trim()))} className="rounded-md border bg-white px-3 py-2 text-sm disabled:opacity-50" onClick={()=>void request("aiGet")}>Cek hasil</button></div>
    {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
    {job&&<p role="status" className="text-sm">Status antrean: {job.state} {job.state==="queued"?"— menunggu trigger/kuota administrator.":""}</p>}
    {result&&<div className="space-y-2 rounded-md border bg-white p-3 text-sm">
      <p className="text-xs text-slate-500">{result.model} · {result.generatedAt} · {result.version}</p>
      <p><strong>Relevansi:</strong> {result.analysis.relevance} — {result.analysis.reason}</p>
      <p><strong>Tone:</strong> {result.analysis.tone} · <strong>Risiko awal:</strong> {result.analysis.risk}</p>
      <p><strong>Framing:</strong> {result.analysis.framing}</p>
      <p><strong>Usulan status isu:</strong> Bukti belum cukup untuk penetapan otomatis. Lengkapi lima dimensi dengan bukti lintas sumber.</p>
      <p><strong>Draf pernyataan awal:</strong> {result.analysis.holdingStatement}</p>
      <button type="button" disabled={applied||busy} className="rounded-md bg-slate-800 px-3 py-2 text-white disabled:opacity-50" onClick={()=>{if(window.confirm("Isi draf dari AI? Isian analisis manual saat ini akan diganti; pemeriksaan tetap diperlukan.")){onApply(result.analysis);setApplied(true);}}}>{applied?"Draf terisi — periksa kembali":"Isi draf analisis dengan AI"}</button>
    </div>}
  </section>;
}
