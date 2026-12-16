const office = /\b(?:(?:bea\s*cukai|bc|kppbc(?: tmp c)?) (?:pangkal ?pinang|papin|bangka|babel)|beacukaipapin)\b/i;
const location = /\b(?:pangkal ?pinang|pulau bangka|kabupaten bangka|bangka (?:barat|tengah|selatan)|bangka(?!\s+belitung)|sungai ?liat|sungai ?selan|belinyu|muntok|mentok|merawang|pemali|pangkalbalam|toboali|koba|lubuk besar|puding besar)\b/i;
const customs = /\b(?:bea\s*cukai|kepabeanan|pabean|cukai|rokok (?:ilegal|illegal|polos)|barang kiriman|penyelundupan (?:barang|rokok|timah)|ekspor|impor)\b/i;
const policy = /\b(?:kebijakan|peraturan|ketentuan|tarif|regulasi)\b/i;
const impact = /\b(?:berlaku|berdampak|berpengaruh|memengaruhi|mempengaruhi|mewajibkan)\b/i;

export function decideRelevance(title: string, content = "") {
  const clean = (value: string) => value.replace(/https?:\/\/\S+|<[^>]*>/gi, " ");
  const headline = clean(title);
  const sentences = clean(content).split(/[.!?\n]+/).map((part) => part.trim()).filter(Boolean);
  const namedOffice = headline.match(office)?.[0] || sentences.find((part) => office.test(part) && customs.test(part))?.match(office)?.[0];
  if (namedOffice) return { score: 85, reason: `A: Penyebutan kantor (${namedOffice}) dalam judul atau konteks kepabeanan/cukai.`, place: headline.match(location)?.[0] || "" };
  const contexts = [headline, ...sentences.map((part, index) => `${part} ${sentences[index + 1] || ""}`)];
  const local = contexts.find((part) => location.test(part) && customs.test(part));
  if (!local) return { score: 0, reason: "Tidak ditemukan hubungan substantif antara kantor atau tugas kepabeanan/cukai dan Pulau Bangka.", place: "" };
  const place = local.match(location)?.[0] || "";
  if (policy.test(local) && impact.test(local)) return { score: 70, reason: `C: Kebijakan kepabeanan/cukai dengan indikasi dampak di ${place}.`, place };
  return { score: 65, reason: `B: Tugas kepabeanan/cukai dalam konteks peristiwa di ${place}.`, place };
}
