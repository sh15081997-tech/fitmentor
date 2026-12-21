// «Итоги недели» (ui/workouts/WeeklyScreen.kt): weight + a word about the week → the AI reviews it and proposes
// next week's phase and norms; nothing changes until «Применить».
import { useEffect, useState } from "preact/hooks";
import type { CorrectionResult } from "../../ai/correction";
import { plannedLast7 } from "../../ai/correction";
import { parseProvider } from "../../ai/providers";
import { epochDay } from "../../dates";
import type { WorkoutPlan } from "../../model";
import { analysisOf, currentWeight, planOf, profileOf, useAppState } from "../../store";
import { keepScreenOn } from "../../workouts/feedback";
import { DAY_SHORT, target } from "../../workouts/schedule";
import { ErrorCard, Page } from "../food/parts";
import { Icons } from "../icons";
import { useWvm } from "./vm";

const dayMonth = (ms: number) => new Date(ms).toLocaleDateString("ru-RU", { day: "numeric", month: "long" });
const fmt1 = (n: number) => (Math.round(n * 10) / 10).toFixed(1).replace(".", ",");

export function WeeklyScreen() {
  const vm = useWvm();
  const s = useAppState();
  const plan = planOf(s);
  const c = vm.corr;
  return (
    <Page title="Итоги недели" onBack={() => vm.go({ name: "overview" })}>
      {c.kind === "running" ? <Running chars={c.chars} />
        : c.kind === "review" ? <Review r={c.result} plan={plan} />
        : (
          <>
            {c.kind === "error" && <ErrorCard message={c.message} onDismiss={() => vm.clearCorrectionError()} />}
            <CorrectionForm plan={plan} />
          </>
        )}
    </Page>
  );
}

function Running({ chars }: { chars: number }) {
  useEffect(() => { keepScreenOn(true); return () => keepScreenOn(false); }, []);
  return (
    <div class="gen-view wk-running">
      <span class="spinner big" aria-hidden="true" />
      <h2>ИИ разбирает вашу неделю…</h2>
      <p>{chars === 0 ? "Изучает тренировки, питание и шаги" : `Пишет корректировку: ${chars} знаков`}</p>
      <p class="muted small">Обычно 1–3 минуты. Можно переключать вкладки, но не закрывайте приложение и не блокируйте экран — иначе запрос может прерваться.</p>
    </div>
  );
}

function CorrectionForm({ plan }: { plan: WorkoutPlan | null }) {
  const s = useAppState();
  const vm = useWvm();
  const p = profileOf(s);
  const [weight, setWeight] = useState(() => (p ? fmt1(currentWeight(s, p)) : ""));
  const [comment, setComment] = useState("");
  if (!plan) return <section class="card"><p class="body">Сначала создайте план тренировок.</p></section>;

  const today = epochDay();
  const done = s.data.workoutLogs.filter((l) => l.epochDay >= today - 6).length;
  const planned = plannedLast7(plan, today);
  const provider = s.prefs.ai_provider ? parseProvider(s.prefs.ai_provider) : null;
  const kg = Number(weight.replace(",", "."));
  const valid = weight.trim() !== "" && kg >= 30 && kg <= 300;
  const reviews = [...s.data.reviews].sort((a, b) => b.createdAt - a.createdAt).slice(0, 6);

  return (
    <>
      <section class="card">
        <h2>ИИ учтёт за последние 7 дней</h2>
        <ul class="wk-list">
          <li>Тренировки: {done} из {planned} запланированных — веса, повторы, оценки и комментарии</li>
          <li>Питание и воду по дням</li>
          <li>Историю веса и шаги</li>
        </ul>
        <p class="small">Изменения не применятся сами — сначала вы их посмотрите. Примерная стоимость: $0,1–0,3.</p>
      </section>
      <label class="field">
        <span class="lbl">Ваш вес сегодня, кг</span>
        <input inputMode="decimal" value={weight} onInput={(e) => setWeight((e.target as HTMLInputElement).value.replace(/[^\d.,]/g, ""))} />
      </label>
      <label class="field">
        <span class="lbl">Как прошла неделя? (необязательно)</span>
        <textarea value={comment} placeholder="Например: болело колено, мало спал, хочу больше кардио" onInput={(e) => setComment((e.target as HTMLTextAreaElement).value)} />
      </label>
      {!provider && <p class="note">Чтобы ИИ разобрал неделю, подключите его в разделе «Профиль → ИИ» — вставьте свой ключ.</p>}
      <button class="btn wide" disabled={!provider} onClick={() => void vm.startCorrection(valid ? kg : null, comment)}>
        <Icons.Sparkle /> Скорректировать план
      </button>

      {reviews.length > 0 && (
        <>
          <h2 class="section-title">Прошлые корректировки</h2>
          {reviews.map((r) => {
            let res: Partial<CorrectionResult> | null = null;
            try { res = JSON.parse(r.json); } catch { res = null; }
            return (
              <section class="card">
                <b>{dayMonth(r.createdAt)} · неделя {r.week} · {res?.applied ? "применено" : "отклонено"}</b>
                {res?.summary && <p class="small">{res.summary}</p>}
              </section>
            );
          })}
        </>
      )}
    </>
  );
}

function Review({ r, plan }: { r: CorrectionResult; plan: WorkoutPlan | null }) {
  const s = useAppState();
  const vm = useWvm();
  const a = analysisOf(s);
  const old = plan?.phases[r.targetPhaseIndex];
  return (
    <>
      <section class="card soft">
        <h2>Как прошла неделя</h2>
        <p class="body">{r.summary}</p>
      </section>
      {r.achievements.length > 0 && <section class="card"><h2>Успехи</h2><ul class="wk-list">{r.achievements.map((x) => <li>{x}</li>)}</ul></section>}
      {r.changes.length > 0 && <section class="card"><h2>Что меняется</h2><ul class="wk-list">{r.changes.map((x) => <li>{x}</li>)}</ul></section>}
      <section class="card">
        <h2>Нормы питания</h2>
        <div class="kv"><span>Калории</span><b>{r.oldCalories} → {r.dailyCalories} ккал</b></div>
        <div class="kv"><span>Белки</span><b>{a?.proteinG ?? "—"} → {r.proteinG} г</b></div>
        <div class="kv"><span>Жиры</span><b>{a?.fatG ?? "—"} → {r.fatG} г</b></div>
        <div class="kv"><span>Углеводы</span><b>{a?.carbsG ?? "—"} → {r.carbsG} г</b></div>
        {r.nutritionAdvice.trim() && <p class="small">{r.nutritionAdvice}</p>}
      </section>
      <section class="card">
        <h2>Новая неделя: фаза «{r.phase.name}»</h2>
        <p class="small">Прогрессия: {r.phase.progression}</p>
        {[...r.phase.workouts].sort((x, y) => x.dayOfWeek - y.dayOfWeek).map((w) => {
          const before = old?.workouts.find((o) => o.dayOfWeek === w.dayOfWeek);
          return (
            <div class="wk-day">
              <b>{DAY_SHORT[w.dayOfWeek - 1]} — {w.title} ({w.durationMin} мин, ~{w.kcal} ккал)</b>
              {w.exercises.map((e) => {
                const prev = before?.exercises.find((x) => x.name === e.name);
                const mark = !prev ? "новое" : target(prev) !== target(e) ? "изменено" : "";
                return <p class="small">{e.name}: {target(e)}{mark && <span class={`wk-mark ${mark === "новое" ? "new" : ""}`}> · {mark}</span>}</p>;
              })}
            </div>
          );
        })}
      </section>
      <div class="wk-actions">
        <button class="btn secondary" onClick={() => void vm.finishCorrection(false)}>Отклонить</button>
        <button class="btn" onClick={() => { void vm.finishCorrection(true).then(() => vm.go({ name: "overview" })); }}><Icons.Check /> Применить</button>
      </div>
    </>
  );
}
