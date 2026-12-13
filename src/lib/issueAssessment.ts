export type Level = "Belum diketahui" | "Normal" | "Potensial" | "Berkembang" | "Tereskalasi";
export type Evidence = { level: Level; source: string };
export function candidate(rows: Evidence[]): string {
  const count = (level: Level) => rows.filter(r => r.level === level && r.source.trim()).length;
  if (count("Tereskalasi") >= 2) return "Usulan Tereskalasi";
  if (count("Berkembang") >= 3) return "Usulan Berkembang";
  if (count("Potensial") >= 3) return "Usulan Potensial";
  if (count("Normal") === 5) return "Usulan Normal";
  return "Bukti belum cukup";
}
