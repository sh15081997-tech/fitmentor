// The backup file is shared with the Android app. These checks also write a web-made file that the
// Android test WebBackupTest opens, and read the file that test saves (android-backup.json).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { backupFileName, BackupError, readBackup } from "../src/backup";
import { demoBackup } from "../src/demo";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "fixtures");

describe("резервная копия", () => {
  it("веб-копия читается обратно без потерь", () => {
    const text = demoBackup(new Date(2026, 11, 17, 12, 0), {}, false);
    const r = readBackup(text);
    expect(r.data.profiles).toHaveLength(1);
    expect(r.data.food).toHaveLength(2);
    expect(r.data.water).toHaveLength(5);
    expect(r.summary).toBe("тренировок 0, записей еды 2, взвешиваний 6");
    const raw = JSON.parse(text);
    expect(raw.format).toBe(1);
    expect(Object.keys(raw)).toEqual(expect.arrayContaining([
      "profiles", "plans", "workoutLogs", "food", "myFoods", "water", "weights", "reviews", "healthDays", "achievements", "advisorFavorites", "prefs",
    ]));
    mkdirSync(fixtures, { recursive: true });
    writeFileSync(join(fixtures, "web-backup.json"), text);
  });

  it("старое «Избранное» превращается в «Мои продукты»", () => {
    const raw = JSON.parse(demoBackup());
    raw.myFoods = [];
    raw.favorites = [{ id: 3, name: "Сырники", grams: 200, kcal: 440, protein: 30, fat: 18, carbs: 40, uses: 4, lastUsed: 5 }];
    const r = readBackup(JSON.stringify(raw));
    expect(r.data.myFoods[0]).toMatchObject({ name: "Сырники", kcal100: 220, p100: 15, units: "порция=200", favorite: true, uses: 4 });
  });

  it("старые записи еды получают значения на 100 г", () => {
    const raw = JSON.parse(demoBackup());
    const r = readBackup(JSON.stringify(raw));
    expect(r.data.food[0].kcal100).toBeCloseTo((412 * 100) / 300);
    expect(r.data.food[0].amount).toBe(300);
  });

  it("понятные ошибки", () => {
    expect(() => readBackup("<html>")).toThrow(BackupError);
    expect(() => readBackup("<html>")).toThrow("это не файл резервной копии ФитМентора");
    expect(() => readBackup(JSON.stringify({ format: 2, exportedAt: 1, profiles: [{}] }))).toThrow("неизвестный формат файла");
    expect(() => readBackup(JSON.stringify({ format: 1, exportedAt: 1, profiles: [] }))).toThrow("в файле нет анкеты");
  });

  it("имя файла как в Android", () => {
    expect(backupFileName(new Date(2026, 11, 21, 9, 5))).toBe("fitmentor_2026-12-21_09-05.json");
  });

  it.runIf(existsSync(join(fixtures, "android-backup.json")))("копия из Android-версии открывается", () => {
    const r = readBackup(readFileSync(join(fixtures, "android-backup.json"), "utf8"));
    expect(r.data.profiles.length).toBe(1);
    expect(JSON.parse(r.data.profiles[0].json).name).toBe("Алекс");
    expect(r.data.water.length).toBe(5);
    expect(r.data.weights.length).toBe(6);
  });
});
