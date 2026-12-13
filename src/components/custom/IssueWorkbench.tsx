import { useState } from "react";
import { useArticles } from "@/hooks/useArticles";
import AiAnalysisPanel from "@/components/custom/AiAnalysisPanel";
import { candidate, type Evidence, type Level } from "@/lib/issueAssessment";

const levels = ["Belum diketahui", "Normal", "Potensial", "Berkembang", "Tereskalasi"] as const;
const dimensions = [
  ["Sentimen", "Dominan positif/netral, negatif belum teramplifikasi", "Negatif mulai diperhatikan", "Negatif meningkat", "Negatif meningkat signifikan"],
  ["Media massa", "Pemberitaan berimbang", "Negatif maksimal 2 grup media", "Negatif lebih dari 2 grup media", "Pemberitaan negatif meningkat signifikan"],
  ["Media sosial", "Percakapan minim", "Sensitivitas negatif dan indikator penyebaran terukur", "Keviralan meningkat sesuai indikator pedoman", "Keviralan negatif meningkat signifikan"],
  ["Pemangku kepentingan", "Belum memberi perhatian", "Pemangku kepentingan kunci mulai menanggapi", "Tekanan negatif dan awal gerakan sosial", "Tekanan dan diskusi meningkat"],
  ["Pimpinan", "Belum memberi perhatian", "Pimpinan Kemenkeu mulai memberi perhatian", "Dibahas pada rapat pimpinan unit terkait", "Pimpinan Kemenkeu menangani langsung"],
] as const;
const emptyEvidence = (): Evidence[] => dimensions.map(() => ({level:"Belum diketahui", source:""}));


const signals = ["Dampak pada manusia atau layanan penting", "Persepsi ketidakadilan", "Dugaan pelanggaran integritas", "Kekosongan informasi", "Keluhan berulang", "Amplifikasi lintas kanal"];
const fields = [
  ["substance","Substansi / peristiwa yang dipersoalkan"],
  ["affected","Pihak terdampak dan kebutuhan mereka"],
  ["facts","Fakta yang dilaporkan dan keterbatasan verifikasi"],
  ["complaints","Keluhan atau pengalaman yang dilaporkan"],
  ["opinions","Opini / persepsi yang berkembang"],
  ["claims","Dugaan yang masih perlu diperiksa"],
  ["correction","Informasi keliru yang telah dibuktikan"],
  ["unknown","Informasi belum tersedia / pertanyaan terbuka"],
  ["impact","Dampak aktual dan potensi dampak"],
  ["owner","Unit pemilik fakta dan kewenangan (jabatan/unit, bukan nama)"],
  ["recommendation","Usulan respons dan koordinasi"],
  ["key","Pesan kunci yang berdiri sendiri"],
  ["channel","Audiens, kanal, juru bicara yang diusulkan"],
  ["evaluation","Waktu tinjau ulang dan indikator hasil"],
] as const;
const checks = ["Benar: setiap klaim dapat diverifikasi", "Berwenang: kewenangan dan persetujuan telah diperiksa", "Berguna: menjawab kebutuhan pihak terdampak"];
const inputClass = "w-full rounded-md border border-slate-300 bg-white p-2 text-sm";
export default function IssueWorkbench() {
  const { articles } = useArticles();
  const [selected,setSelected] = useState("");
  const [rows,setRows] = useState<Evidence[]>(emptyEvidence);
  const [values,setValues] = useState<Record<string,string>>({});
  const [flags,setFlags] = useState<string[]>([]);
  const [review,setReview] = useState<boolean[]>([false,false,false]);
  const [referral,setReferral] = useState(false);
  const [phase,setPhase] = useState("Belum ditentukan");
  const [problem,setProblem] = useState("Belum ditentukan");
  const [deadline,setDeadline] = useState("");
  const [feedback,setFeedback] = useState("");
  const article = articles.find(a=>a.id===selected);
  const status = candidate(rows);
  const incomplete = rows.filter(r=>r.level==="Belum diketahui" || !r.source.trim()).length;
  const clear = (id:string) => {
    setSelected(id); setRows(emptyEvidence()); setValues({}); setFlags([]);
    setReview([false,false,false]); setReferral(false); setPhase("Belum ditentukan"); setProblem("Belum ditentukan"); setDeadline(""); setFeedback("");
  };
  const canReview = review.every(Boolean) && Boolean(values.facts?.trim() && values.key?.trim() && values.channel?.trim());
  const brief = () => [
    "DRAF ISSUE BRIEF — untuk pemeriksaan, bukan pernyataan resmi",
    article ? article.judulBerita+" | "+article.namaMedia+" | "+article.tanggalTerbit+" | "+article.linkArtikel : "Isu belum dikaitkan dengan artikel",
    "Usulan status: "+status+"; dimensi belum lengkap: "+incomplete,
    "Sinyal prioritas: "+(flags.join(", ")||"Belum dipilih"),
    "Rujukan penilaian krisis: "+(referral?"Perlu koordinasi pusat":"Belum diminta"),
    "Jenis masalah: "+problem, "Fase berita: "+phase, "Tenggat media: "+(deadline||"Belum dicatat"),
    ...dimensions.map((d,i)=>d[0]+": "+rows[i].level+" | Bukti: "+(rows[i].source||"Belum tersedia")),
    ...fields.map(([k,label])=>label+": "+(values[k]||"Belum tersedia")),
    "Sense check: "+(canReview?"Siap diajukan untuk telaah pejabat berwenang":"Tahan; lengkapi pemeriksaan"),
    "Keputusan resmi belum ditetapkan dalam aplikasi ini."
  ].join("\n");
  return <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
    <div>
      <h2 className="text-lg font-bold text-slate-900">Penilaian isu dan rencana respons</h2>
      <p className="text-sm text-slate-600">Alat bantu penilaian sementara berdasarkan bukti, bukan penetapan status resmi. Gunakan hanya data publik yang sudah disamarkan. Isian draf bersifat sementara. Hanya bahan yang Anda setujui di panel AI dikirim ke backend terproteksi.</p>
    </div>
    <label className="block text-sm font-medium">Pilih artikel rujukan
      <select className={inputClass} value={selected} onChange={e=>{if (window.confirm("Ganti artikel dan kosongkan isian sementara?")) clear(e.target.value);}}>
        <option value="">Tanpa artikel / isu baru</option>
        {articles.map(a=><option key={a.id} value={a.id}>{a.judulBerita} — {a.namaMedia}</option>)}
      </select>
    </label>
    {article && <p className="text-sm text-slate-600">Tone artikel: {article.tone} · Risiko existing: {article.levelRisiko}. Keduanya terpisah dari perkembangan isu.</p>}
    {article && <AiAnalysisPanel key={article.id} article={article} onApply={a=>{setValues(a.fields);setFlags(a.flags);setPhase(a.phase);setProblem(a.problem);setRows(emptyEvidence());setReferral(false);setReview([false,false,false]);setFeedback("Draf AI diisi; periksa sumber dan klaim sebelum diajukan.");}}/>}
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm font-medium">Jenis masalah<select className={inputClass} value={problem} onChange={e=>{setProblem(e.target.value);setReview([false,false,false]);}}>{["Belum ditentukan","Kejadian operasional","Isu perhatian publik","Ancaman strategis","Kesenjangan informasi","Masalah substantif"].map(x=><option key={x}>{x}</option>)}</select></label>
      <label className="text-sm font-medium">Fase pemberitaan<select className={inputClass} value={phase} onChange={e=>{setPhase(e.target.value);setReview([false,false,false]);}}>{["Belum ditentukan","Breaking news","Pencarian penyebab","Dampak dan solusi","Evaluasi"].map(x=><option key={x}>{x}</option>)}</select></label>
    </div>
    <h3 className="font-semibold">Sinyal risiko substantif</h3>
    <div className="grid gap-2 sm:grid-cols-2">{signals.map(s=><label key={s} className="flex items-start gap-2 text-sm"><input type="checkbox" checked={flags.includes(s)} onChange={e=>setFlags(old=>e.target.checked?[...old,s]:old.filter(x=>x!==s))}/>{s}</label>)}</div>
    <p className="text-sm text-slate-600">{flags.length ? "Verifikasi dan koordinasikan sinyal yang dipilih tanpa menunggu viral. Pemilihan sinyal tidak membuktikan dugaan." : "Belum ada sinyal yang dipilih; ini bukan bukti kondisi aman."}</p>
    <h3 className="font-semibold">Lima dimensi perkembangan isu</h3>
    <p className="text-xs text-slate-600">Ringkasan indikator untuk latihan, bukan pengganti pedoman resmi. Hitung hanya dimensi dengan bukti. Ambang usulan: Normal 5, Potensial 3, Berkembang 3, Tereskalasi 2 pada tingkat yang sama. Jangan isi dari asumsi atau tone satu artikel.</p>
    <div className="space-y-3">{dimensions.map((d,i)=><fieldset key={d[0]} className="rounded-lg border p-3">
      <legend className="px-1 text-sm font-medium">{d[0]}</legend>
      <select aria-label={"Status "+d[0]} className={inputClass} value={rows[i].level} onChange={e=>setRows(old=>old.map((r,j)=>j===i?{level:e.target.value as Level,source:""}:r))}>{levels.map((l,j)=><option key={l} value={l}>{l}{j>0?" — "+d[j]:""}</option>)}</select>
      <input aria-label={"Bukti "+d[0]} className={inputClass+" mt-2"} placeholder="Sumber publik, waktu pengamatan, atau alasan" value={rows[i].source} onChange={e=>setRows(old=>old.map((r,j)=>j===i?{...r,source:e.target.value}:r))}/>
    </fieldset>)}</div>
    <div className="rounded-md bg-slate-100 p-3 text-sm"><strong>{status}</strong><p>{incomplete} dari 5 dimensi belum lengkap. Penilaian resmi memerlukan pemeriksaan pedoman dan pejabat berwenang.</p></div>
    <label className="flex gap-2 text-sm"><input type="checkbox" checked={referral} onChange={e=>setReferral(e.target.checked)}/>Perlu koordinasi pusat untuk penilaian krisis (tidak menetapkan krisis otomatis)</label>
    <h3 className="font-semibold">Issue brief dan paket narasi</h3>
    <div className="grid gap-3 sm:grid-cols-2">{fields.map(([k,label])=><label key={k} className="text-sm font-medium">{label}<textarea rows={2} className={inputClass} value={values[k]||""} onChange={e=>{setValues(old=>({...old,[k]:e.target.value}));setReview([false,false,false]);}}/></label>)}</div>
    <label className="block text-sm font-medium">Tenggat konfirmasi media (WIB)<input type="datetime-local" className={inputClass} value={deadline} onChange={e=>{setDeadline(e.target.value);setReview([false,false,false]);}}/></label>
    <div className="rounded-lg border p-3 space-y-2 text-sm">
      <h3 className="font-semibold">Pemeriksaan sebelum pengajuan</h3>
      {checks.map((c,i)=><label key={c} className="flex gap-2"><input type="checkbox" checked={review[i]} onChange={e=>setReview(old=>old.map((v,j)=>i===j?e.target.checked:v))}/>{c}</label>)}
      <p>{canReview?"Siap diajukan untuk telaah; belum merupakan persetujuan resmi.":"Tahan draf; isi fakta, pesan, kanal, dan lakukan pemeriksaan."}</p>
    </div>
    <div className="flex flex-wrap gap-2"><button type="button" className="rounded-md bg-slate-800 px-3 py-2 text-sm text-white" onClick={async()=>{try{await navigator.clipboard.writeText(brief());setFeedback("Draf disalin. Gunakan hanya pada kanal kerja yang berwenang.");}catch{setFeedback("Gagal menyalin. Pilih teks pratinjau secara manual.");}}}>Salin draf issue brief</button><button type="button" className="rounded-md border px-3 py-2 text-sm" onClick={()=>{if(window.confirm("Kosongkan semua isian sementara?"))clear("");}}>Reset</button></div>
    <p role="status" className="text-xs text-slate-600">{feedback}</p>
    <details><summary className="cursor-pointer text-sm font-medium">Pratinjau draf</summary><pre className="mt-2 whitespace-pre-wrap break-words rounded-md bg-slate-50 p-3 text-xs">{brief()}</pre></details>
  </section>;
}
