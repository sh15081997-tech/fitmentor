// Open Food Facts — open database of packaged food (data/food/OpenFoodFacts.kt). Only the barcode is sent.
import type { FoodUnit } from "./library";

export interface OffProduct { code: string; name: string; kcal100: number; p100: number; f100: number; c100: number; units: FoodUnit[]; liquid: boolean }

export class OfflineError extends Error {}

/** null = product unknown or has no calories; throws OfflineError when there is no connection. */
export async function lookupBarcode(code: string): Promise<OffProduct | null> {
  const clean = code.replace(/\D/g, "");
  if (clean.length < 6) return null;
  const url = `https://world.openfoodfacts.org/api/v2/product/${clean}.json` +
    "?fields=product_name,product_name_ru,product_name_ar,product_name_en,brands,nutriments,serving_quantity,product_quantity,quantity";
  let r: Response;
  try {
    r = await fetch(url, { headers: { Accept: "application/json" } });
  } catch {
    throw new OfflineError("offline");
  }
  if (r.status === 404) return null;
  if (!r.ok) throw new OfflineError(`HTTP ${r.status}`);
  return parseOff(clean, await r.text());
}

export function parseOff(code: string, body: string): OffProduct | null {
  let root: any;
  try {
    root = JSON.parse(body);
  } catch {
    return null;
  }
  if (String(root?.status) === "0") return null;
  const p = root?.product;
  if (!p || typeof p !== "object") return null;
  const str = (k: string) => (p[k] == null ? "" : String(p[k]).trim());
  const n = p.nutriments;
  if (!n || typeof n !== "object") return null;
  const numOf = (v: unknown): number | null => {
    if (typeof v === "number") return Number.isFinite(v) ? v : null;
    if (typeof v === "string" && v.trim()) {
      const x = Number(v.replace(",", "."));
      return Number.isFinite(x) ? x : null;
    }
    return null;
  };
  const kj = numOf(n["energy_100g"]);
  const kcal = numOf(n["energy-kcal_100g"]) ?? (kj != null ? kj / 4.184 : null);
  if (kcal == null) return null;
  const name = [str("product_name"), str("product_name_ru"), str("product_name_ar"), str("product_name_en")].find((s) => s) ?? null;
  if (!name) return null;
  const brand = (str("brands").split(",")[0] ?? "").trim();
  const title = brand && !name.toLowerCase().includes(brand.toLowerCase()) ? `${name}, ${brand}` : name;
  const quantity = str("quantity").toLowerCase();
  // No look-behind: Safari before 16.4 can't parse it.
  const liquid = /(^|[^\p{L}])(ml|мл|l|л|cl|مل)(?!\p{L})/u.test(quantity);
  const units: FoodUnit[] = [];
  const serving = numOf(p.serving_quantity);
  if (serving != null && serving >= 1 && serving <= 3000) units.push({ name: "порция", grams: serving });
  const pack = numOf(p.product_quantity) ?? parseQuantity(quantity);
  if (pack != null && pack >= 1 && pack <= 5000 && !units.some((u) => u.grams === pack)) units.push({ name: "упаковка", grams: pack });
  return {
    code, name: title, kcal100: kcal, p100: numOf(n["proteins_100g"]) ?? 0, f100: numOf(n["fat_100g"]) ?? 0, c100: numOf(n["carbohydrates_100g"]) ?? 0, units, liquid,
  };
}

/** «330 ml», «1 l», «200 g», «0,5 л» → grams / ml. */
export function parseQuantity(q: string): number | null {
  const m = /(\d+(?:[.,]\d+)?)\s*(kg|кг|g|г|ml|мл|cl|l|л)(?!\p{L})/u.exec(q);
  if (!m) return null;
  const v = Number(m[1].replace(",", "."));
  if (!Number.isFinite(v)) return null;
  if (["kg", "кг", "l", "л"].includes(m[2])) return v * 1000;
  if (m[2] === "cl") return v * 10;
  return v;
}
