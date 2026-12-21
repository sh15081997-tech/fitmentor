// Food database and portion maths: the same cases as FoodLibraryTest / FoodTest on Android.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseEstimate } from "../src/ai/food";
import {
  FoodLibrary, combine, decodeUnits, describeChanges, encodeUnits, entryFor, gramsOf, libRef, mealByHour, mySpec, parseLibrary, readRecipe,
  recipePer100, rawGrams, scaleToGrams, spec, specOfEntry, totals, writeRecipe,
} from "../src/food/library";
import { parseOff, parseQuantity } from "../src/food/off";
import type { FoodRow } from "../src/model";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "food", "data");
const text = readdirSync(dir).filter((f) => f.endsWith(".tsv")).sort().map((f) => readFileSync(join(dir, f), "utf8")).join("\n");
const lib = new FoodLibrary(parseLibrary(text));

describe("база продуктов", () => {
  it("все строки читаются, значения разумные", () => {
    const raw = text.split(/\r?\n/).filter((l) => l.trim() && !l.trim().startsWith("#"));
    expect(lib.items.length).toBe(raw.length);
    expect(lib.items.length).toBeGreaterThanOrEqual(650);
    for (const s of lib.items) {
      expect(s.kcal100).toBeGreaterThanOrEqual(0);
      expect(s.kcal100).toBeLessThanOrEqual(900);
      s.units.forEach((u) => expect(u.grams).toBeGreaterThan(0));
    }
  });

  it("поиск как на Android: опечатки, арабский, английский", () => {
    expect(lib.search("кабса")[0].name).toBe("Кабса с курицей");
    expect(lib.search("гречка")[0].name).toBe("Гречка варёная");
    expect(lib.search("гречкв").some((s) => s.name.startsWith("Гречка"))).toBe(true);
    expect(lib.search("كبسة").some((s) => s.name.startsWith("Кабса"))).toBe(true);
    expect(lib.search("сукари").some((s) => s.name === "Финики Сукари")).toBe(true);
    expect(lib.search("shawarma").some((s) => s.name.startsWith("Шаурма"))).toBe(true);
    expect(lib.search("творог 5")[0].name.startsWith("Творог 5")).toBe(true);
    expect(lib.search("zzzqqq")).toEqual([]);
  });

  it("свои продукты выше", () => {
    const mine = spec("my:1", "Гречка мамина", "Моё", 120, 4, 2, 21);
    expect(lib.search("гречка", [mine])[0].ref).toBe("my:1");
  });

  it("штуки, граммы и напитки", () => {
    const egg = lib.byRef(libRef("Яйцо куриное"))!;
    expect(egg.units[0].name).toBe("шт");
    const g = gramsOf(egg.units[0], 2);
    expect(g).toBeCloseTo(110, 2);
    const t = totals(egg, g);
    expect(t.kcal).toBe(173);
    expect(t.protein).toBeCloseTo(14, 1);
    const milk = lib.byRef(libRef("Молоко 2.5%"))!;
    expect(milk.liquid).toBe(true);
    expect(totals(milk, gramsOf(milk.units.find((u) => u.name === "стакан")!, 1)).kcal).toBe(130);
  });

  it("правка записи сохраняет её и пересчитывает", () => {
    const rice = lib.byRef(libRef("Рис белый варёный"))!;
    const e = { ...entryFor(100, "LUNCH", rice, null, 200, "LIBRARY", 5), id: 7 };
    expect(e.kcal).toBe(260);
    const edited = { ...entryFor(e.epochDay, "DINNER", rice, null, 150, e.source, e.createdAt), id: e.id };
    expect(edited.kcal).toBe(195);
    expect(edited.meal).toBe("DINNER");
    expect(edited.createdAt).toBe(5);
  });

  it("старые записи можно перевзвесить", () => {
    const base: FoodRow = { id: 1, epochDay: 1, createdAt: 1, meal: "LUNCH", name: "Гречка", grams: 200, kcal: 220, protein: 8, fat: 2, carbs: 42, source: "AI_TEXT", kcal100: 110, p100: 4, f100: 1, c100: 21, amount: 200 };
    expect(totals(specOfEntry(base, null, new Map()), 300).kcal).toBe(330);
    const old: FoodRow = { id: 2, epochDay: 1, createdAt: 1, meal: "LUNCH", name: "Суп", grams: null, kcal: 300, protein: 10, fat: 10, carbs: 40, source: "MANUAL" };
    const s2 = specOfEntry(old, null, new Map());
    expect(totals(s2, gramsOf(s2.units[0], 1)).kcal).toBe(300);
    expect(totals(s2, gramsOf(s2.units[0], 0.5)).kcal).toBe(150);
  });

  it("рецепт считает на 100 г готового блюда", () => {
    const r = { ingredients: [
      { name: "Гречка сухая", grams: 200, kcal100: 313, p100: 12.6, f100: 3.3, c100: 62.1, ref: "" },
      { name: "Масло", grams: 20, kcal100: 748, p100: 0.5, f100: 82.5, c100: 0.8, ref: "" },
    ], cookedGrams: 600, portionGrams: null };
    expect(recipePer100(r)[0]).toBeCloseTo(129.3, 1);
    expect(rawGrams(r)).toBe(220);
    expect(recipePer100({ ...r, cookedGrams: null })[0]).toBeCloseTo(775.6 / 2.2, 1);
    // The stored JSON reads back (and matches what Android writes: no empty fields).
    const json = writeRecipe(r);
    expect(JSON.parse(json)).toEqual({ ingredients: r.ingredients.map(({ ref, ...x }) => x), cookedGrams: 600 });
    expect(readRecipe(json)).toEqual(r);
  });

  it("единицы туда и обратно, как в Android", () => {
    const enc = encodeUnits([{ name: "шт", grams: 55 }, { name: "ст.л.", grams: 25 }], true);
    expect(enc).toBe("шт=55.0,ст.л.=25.0,мл");
    expect(decodeUnits(enc)).toEqual({ units: [{ name: "шт", grams: 55 }, { name: "ст.л.", grams: 25 }], liquid: true });
    const recipe = mySpec({ id: 3, name: "Суп", kcal100: 50, p100: 2, f100: 1, c100: 7, units: "", favorite: false, recipe: '{"ingredients":[],"portionGrams":350.0}', createdAt: 0, lastUsed: 0, uses: 0 });
    expect(recipe.units).toEqual([{ name: "порция", grams: 350 }]);
    expect(recipe.category).toBe("Рецепт");
  });
});

describe("ответы ИИ и подсчёты", () => {
  it("разбор ответа: пустые названия убраны, числа ограничены", () => {
    const est = parseEstimate('```json\n{"isFood":true,"items":[{"name":"Борщ со сметаной","grams":320,"kcal":218,"proteinG":7,"fatG":12.5,"carbsG":18},{"name":"Хлеб","grams":-5,"kcal":-3,"proteinG":1,"fatG":0,"carbsG":10},{"name":" ","grams":1,"kcal":1,"proteinG":0,"fatG":0,"carbsG":0}],"comment":"ok"}\n```');
    expect(est.isFood).toBe(true);
    expect(est.items).toHaveLength(2);
    expect(est.items[0].name).toBe("Борщ со сметаной");
    expect(est.items[1].kcal).toBe(0);
    expect(est.items[1].grams).toBe(0);
    expect(parseEstimate('{"isFood":false,"items":[],"comment":"нет еды"}').isFood).toBe(false);
  });

  it("пересчёт по весу и объединение", () => {
    const half = scaleToGrams({ name: "Каша", grams: 300, kcal: 150, proteinG: 6, fatG: 7.5, carbsG: 24 }, 150);
    expect(half.kcal).toBe(75);
    expect(half.fatG).toBe(3.8);
    const c = combine("Обед", [{ name: "a", grams: 200, kcal: 200, proteinG: 5, fatG: 5, carbsG: 30 }, { name: "b", grams: 150, kcal: 60, proteinG: 4.3, fatG: 1, carbsG: 9 }]);
    expect(c.kcal).toBe(260);
    expect(c.grams).toBe(350);
    expect(c.name).toBe("Обед");
  });

  it("что изменилось после исправления", () => {
    const old = [{ name: "Гречка", grams: 200, kcal: 220, proteinG: 8, fatG: 2, carbsG: 42 }, { name: "Сахар", grams: 10, kcal: 40, proteinG: 0, fatG: 0, carbsG: 10 }];
    const now = [{ name: "Гречка", grams: 150, kcal: 165, proteinG: 6, fatG: 1.5, carbsG: 32 }, { name: "Сметана", grams: 20, kcal: 40, proteinG: 1, fatG: 4, carbsG: 1 }];
    expect(describeChanges(old, now)).toBe("Изменено: Гречка 200 → 150 г. Добавлено: Сметана. Убрано: Сахар. Итого: 260 → 205 ккал");
  });

  it("приём пищи по часу", () => {
    expect(mealByHour(8)).toBe("BREAKFAST");
    expect(mealByHour(13)).toBe("LUNCH");
    expect(mealByHour(16)).toBe("SNACK");
    expect(mealByHour(19)).toBe("DINNER");
    expect(mealByHour(23)).toBe("SNACK");
  });
});

describe("Open Food Facts", () => {
  it("товар с порцией и упаковкой", () => {
    const p = parseOff("4600000000000", JSON.stringify({
      status: 1,
      product: { product_name: "Кефир 1%", brands: "Простоквашино, X", quantity: "930 мл", serving_quantity: 200, nutriments: { "energy-kcal_100g": 40, proteins_100g: 3, fat_100g: 1, carbohydrates_100g: 4 } },
    }))!;
    expect(p.name).toBe("Кефир 1%, Простоквашино");
    expect(p.liquid).toBe(true);
    expect(p.units).toEqual([{ name: "порция", grams: 200 }, { name: "упаковка", grams: 930 }]);
    expect(p.kcal100).toBe(40);
  });

  it("энергия только в кДж, неизвестный товар", () => {
    const p = parseOff("1", JSON.stringify({ status: 1, product: { product_name_en: "Dates", nutriments: { energy_100g: "1171,5" } } }))!;
    expect(Math.round(p.kcal100)).toBe(280);
    expect(p.liquid).toBe(false);
    expect(parseOff("1", '{"status":0}')).toBeNull();
    expect(parseQuantity("0,5 л")).toBe(500);
    expect(parseQuantity("33 cl")).toBe(330);
    expect(parseQuantity("200 g")).toBe(200);
  });
});
