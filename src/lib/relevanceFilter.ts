import type { RelevanceResult, ScoringRule, RiskLevel } from "@/types/news";
import { decideRelevance } from "./relevanceDecision";

// ============ SCORING RULES ============
export const scoringRules: ScoringRule[] = [
  // OFFICE KEYWORDS - High relevance direct mention
  {
    id: "office_direct",
    name: "Menyebut Kantor Langsung",
    keywords: [
      "bea cukai pangkalpinang",
      "bc pangkalpinang",
      "beacukai pangkalpinang",
      "bea cukai papin",
      "beacukaipapin",
      "kppbc pangkalpinang",
      "kantor bea cukai pangkalpinang",
      "bea cukai bangka",
      "bea cukai babel",
      "bea cukai tmp c pangkalpinang",
      "kppbc tmp c pangkalpinang",
    ],
    score: 50,
    category: "office",
  },
  // BANGKA LOCATIONS
  {
    id: "location_bangka",
    name: "Wilayah Pulau Bangka",
    keywords: [
      "pangkalpinang",
      "bangka",
      "sungailiat",
      "belinyu",
      "muntok",
      "bangka barat",
      "bangka tengah",
      "bangka selatan",
      "merawang",
      "puding besar",
      "pemali",
      "tua tunu",
      "air itam",
      "pangkalbalam",
      "pelabuhan pangkalbalam",
      "pelabuhan muntok",
      "pelabuhan belinyu",
      "toboali",
      "koba",
      "lumut",
      "sungai selan",
      "lubuk besar",
    ],
    score: 25,
    category: "location",
  },
  // CUSTOMS ISSUES
  {
    id: "issue_rokok",
    name: "Isu Rokok Ilegal",
    keywords: [
      "rokok ilegal",
      "rokok tanpa pita cukai",
      "rokok polos",
      "cukai ilegal",
      "pita cukai palsu",
      "hasil tembakau ilegal",
      "gudang rokok ilegal",
      "peredaran rokok ilegal",
      "rokok tanpa cukai",
      "rokok illegal",
      "rokok selundupan",
    ],
    score: 30,
    category: "issue",
  },
  {
    id: "issue_ekspor_impor",
    name: "Ekspor/Impor",
    keywords: [
      "ekspor",
      "impor",
      "komoditas ekspor",
      "barang kiriman",
      "kontainer",
      "kepabeanan",
      "penyelundupan",
      "penindakan",
      "pengawasan",
      "timah",
      "pasir timah",
      "balok timah",
      "sawit",
      "cangkang sawit",
      "lidi nipah",
      "lada",
      "umkm ekspor",
      "pelabuhan",
    ],
    score: 20,
    category: "issue",
  },
  // SENSITIVE WORDS - Reputation risk
  {
    id: "sensitive_reputation",
    name: "Isu Reputasi Sensitif",
    keywords: [
      "oknum bea cukai",
      "oknum",
      "pungli",
      "intimidasi",
      "wartawan",
      "demo",
      "demonstrasi",
      "tuntutan",
      "lemah pengawasan",
      "pembiaran",
      "diduga",
      "mafia",
      "backing",
      "koordinasi dengan oknum",
      "aph tidak tegas",
      "penyalahgunaan wewenang",
      "viral",
      "laporan masyarakat",
      "dugaan",
      "kesalahan prosedur",
      "indikasi",
    ],
    score: 30,
    category: "sensitive",
  },
  // PENALTIES
  {
    id: "penalty_national",
    name: "Berita Nasional Tanpa Lokasi",
    keywords: [
      "jakarta",
      "surabaya",
      "bandung",
      "medan",
      "makassar",
      "semarang",
      "yogyakarta",
      "denpasar",
      "palembang",
      "balikpapan",
      "manado",
      "ambon",
      "jayapura",
      "tanjung perak",
      "tanjung priok",
      "belawan",
      "soekarno hatta",
      "batam",
      "tanjung pinang",
      "bintan",
      "riau",
      "sumatera selatan",
      "lampung",
      "jawa barat",
      "jawa timur",
      "jawa tengah",
      "bali",
      "ntt",
      "ntb",
      "kalimantan",
      "sulawesi",
      "papua",
      "maluku",
      "gorontalo",
    ],
    score: -40,
    category: "penalty",
  },
  {
    id: "penalty_other_office",
    name: "Kantor Daerah Lain",
    keywords: [
      "bea cukai tanjung perak",
      "bea cukai tanjung priok",
      "bea cukai soetta",
      "bea cukai belawan",
      "bea cukai batam",
      "bea cukai medan",
      "bea cukai makassar",
      "bea cukai surabaya",
      "bea cukai bandung",
      "bea cukai semarang",
    ],
    score: -60,
    category: "penalty",
  },
];

// ============ MEDIA PRIORITY ============
export const mediaPriority1 = [
  "Bangka Pos",
  "Pos Belitung",
  "Antara Babel",
  "RRI Sungailiat",
  "Babel Pos",
  "Rakyat Pos",
  "bangka.tribunnews.com",
  "belitung.tribunnews.com",
  "babel.antaranews.com",
  "berita.rri.co.id",
];

export const mediaPriority2 = [
  "Babel Aktual",
  "Babel Review",
  "Kabar Bangka",
  "WowBabel",
  "Negeri Laskar Pelangi",
  "Lensabangkabelitung",
  "Bangka Terkini",
  "babelaktual.com",
  "babelreview.com",
  "kabarbangka.com",
];

export const mediaPriority3 = [
  "Forum Keadilan Babel",
  "FKB News",
  "Fakta Berita",
  "Inlens",
  "Trasberita",
  "Linesnews",
  "Jejak Kasus",
  "Langkah Babel",
  "Media Polisi",
  "Beritalain",
  "Unggahan",
  "forumkeadilanbabel.com",
  "fkbnews.com",
  "faktaberita.co.id",
  "inlens.id",
  "trasberita.com",
  "linesnews.co.id",
  "jejakkasuslive.com",
  "langkahbabel.com",
  "mediapolisi.or.id",
  "beritalain.id",
  "unggahan.id",
];

export function getMediaPriority(mediaName: string): number {
  const lower = mediaName.toLowerCase();
  if (mediaPriority1.some((m) => lower.includes(m.toLowerCase()))) return 1;
  if (mediaPriority2.some((m) => lower.includes(m.toLowerCase()))) return 2;
  if (mediaPriority3.some((m) => lower.includes(m.toLowerCase()))) return 3;
  return 0;
}

// ============ RELEVANCE CALCULATION ============
export function calculateRelevance(title: string, content: string = ""): RelevanceResult {
  const decision = decideRelevance(title, content);
  const text = `${title} ${content}`.toLowerCase();
  const matches = (category: ScoringRule["category"]) =>
    scoringRules.filter((rule) => rule.category === category)
      .flatMap((rule) => rule.keywords.filter((keyword) => text.includes(keyword)));
  return {
    score: decision.score,
    status: decision.score >= 80 ? "Prioritas Tinggi" : decision.score ? "Relevan" : "Tidak Relevan",
    matchedRules: [decision.reason],
    locationMatches: decision.place ? [decision.place] : [],
    issueMatches: matches("issue"),
    sensitiveMatches: matches("sensitive"),
  };
}

export function getRiskLevel(_tone: string, relevanceScore: number, _sensitiveMatches: string[], text = ""): RiskLevel {
  if (!relevanceScore) return "Rendah";
  if (/\b(?:dugaan pungli|dugaan suap|penyalahgunaan wewenang|ancaman keselamatan|kebocoran data|penghentian layanan)\b/i.test(text)) return "Tinggi";
  if (/\b(?:rokok (?:ilegal|illegal)|penyelundupan|barang bukti|penindakan)\b/i.test(text)) return "Sedang";
  return "Rendah";
}

// ============ DETERMINE CATEGORY ============
export function determineCategory(title: string, content: string = ""): string {
  const text = `${title} ${content}`.toLowerCase();

  if (text.includes("rokok ilegal") || text.includes("rokok tanpa") || text.includes("cukai ilegal"))
    return "Rokok Ilegal";
  if (text.includes("penyelundupan") || text.includes("penindakan") || text.includes("sita") || text.includes("gagalkan"))
    return "Penindakan";
  if (text.includes("umkm") && text.includes("ekspor")) return "UMKM Ekspor";
  if (text.includes("ekspor") || text.includes("impor")) return "Ekspor Impor";
  if (text.includes("layanan") || text.includes("pelayanan") || text.includes("publik"))
    return "Layanan Publik";
  if (
    text.includes("event") ||
    text.includes("donor darah") ||
    text.includes("virtual run") ||
    text.includes("hari pabean")
  )
    return "Event Kantor";
  if (text.includes("sinergi") || text.includes("instansi") || text.includes("mitra"))
    return "Sinergi Instansi";
  if (
    text.includes("oknum") ||
    text.includes("demo") ||
    text.includes("tuntutan") ||
    text.includes("pungli") ||
    text.includes("intimidasi")
  )
    return "Media Massa Negatif";
  if (text.includes("tuduhan") || text.includes("hoaks") || text.includes("dugaan")) return "Tuduhan/Hoaks";
  if (text.includes("pengawasan")) return "Pengawasan";
  if (text.includes("sosialisasi") && text.includes("sekolah")) return "Sosialisasi tusi BC sekolah dan perguruan tinggi";
  if (text.includes("dukungan umkm") || (text.includes("umkm") && text.includes("bantu")))
    return "Dukungan UMKM";

  return "Lainnya";
}

// ============ DETERMINE ISSUE TYPE ============
export function determineIssueType(title: string, content: string = ""): string {
  const category = determineCategory(title, content);
  const text = `${title} ${content}`.toLowerCase();

  switch (category) {
    case "Rokok Ilegal":
      return "Peredaran rokok ilegal";
    case "Penindakan":
      if (text.includes("timah")) return "Penyelundupan timah";
      if (text.includes("rokok")) return "Penindakan rokok ilegal";
      return "Penindakan umum";
    case "Ekspor Impor":
    case "UMKM Ekspor":
      return "Pemantauan ekspor impor";
    case "Media Massa Negatif":
    case "Tuduhan/Hoaks":
      return "Isu reputasi";
    case "Pengawasan":
      return "Kegagalan pengawasan";
    default:
      return "Lainnya";
  }
}
