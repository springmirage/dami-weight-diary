export const cats = [
  { id: "dami", name: "大咪", color: "apricot" },
  { id: "nuomi", name: "糯米", color: "mint" },
  { id: "buding", name: "布丁", color: "honey" },
  { id: "tangyuan", name: "汤圆（小咪）", color: "lilac" },
  { id: "rousong", name: "肉松", color: "sky" },
] as const;

export type CatId = typeof cats[number]["id"];
export type WeighIn = { id: string; cat: CatId; day: string; weightMg: number; note: string };
export type Draft = Omit<WeighIn, "id">;

export const dayMs = 86_400_000;
export const dayTime = (day: string) => Date.parse(`${day}T00:00:00Z`);
export const todayInShanghai = () => new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
}).format(new Date());

export function validDay(day: string): boolean {
  const time = dayTime(day);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(time) &&
    new Date(time).toISOString().slice(0, 10) === day && day <= todayInShanghai();
}

export function parseWeight(input: string, defaultUnit: "g" | "kg" = "g"): number | null {
  const normalized = input.normalize("NFKC").trim().toLowerCase();
  const value = /^(\d+(?:\.\d+)?|\.\d+)\s*(kg|g|千克|公斤|克)?$/.exec(normalized);
  if (!value) return null;
  const kilo = ["kg", "千克", "公斤"].includes(value[2] ?? defaultUnit);
  const decimals = value[1].split(".")[1]?.replace(/0+$/, "").length ?? 0;
  const mg = Math.round(Number(value[1]) * (kilo ? 1_000_000 : 1000));
  return decimals <= (kilo ? 6 : 3) && mg > 0 && mg <= 50_000_000 ? mg : null;
}

export const grams = (mg: number) => String(mg / 1000);
export const kilos = (mg: number) => String(mg / 1_000_000);
export const shortDay = (day: string) => `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;
export const signedGrams = (mg: number) => `${mg > 0 ? "+" : mg < 0 ? "−" : ""}${grams(Math.abs(mg))} g`;

