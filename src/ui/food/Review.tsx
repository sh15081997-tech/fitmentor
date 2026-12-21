// «Разбор питания» (ui/food/NutritionReviewScreen.kt): the AI looks at the diary, workouts and goal.
import type { ComponentChildren } from "preact";
import { Icons } from "../icons";
import { Busy, Chip, ErrorCard, Page, Spinner } from "./parts";
import type { FoodVm } from "./vm";

const PERIODS: [number, string][] = [[1, "Сегодня"], [3, "3 дня"], [7, "Неделя"], [30, "Месяц"]];

export function NutritionReview({ vm }: { vm: FoodVm }) {
  const s = vm.review;
  return (
    <Page title="Разбор питания" onBack={() => vm.set("reviewOpen", false)}>
      <p class="note">ИИ посмотрит рацион за выбранный период, тренировки и цель — и подскажет, чего не хватает и что съесть.</p>
      <div class="scroller">{PERIODS.map(([d, label]) => <Chip label={label} on={vm.reviewDays === d} onClick={() => vm.set("reviewDays", d)} />)}</div>
      <button class="btn wide" disabled={s.kind === "running"} onClick={() => vm.runReview()}>
        {s.kind === "running" ? <><Spinner /> ИИ разбирает…</> : <><Icons.Sparkle /> {s.kind === "done" ? "Разобрать заново" : "Разобрать с ИИ"}</>}
      </button>
      <p class="fine">Модель выбирается в разделе «Профиль → ИИ» (по умолчанию самая дешёвая: доли цента за разбор).</p>

      {s.kind === "error" && <ErrorCard message={s.message} />}
      {s.kind === "running" && <Busy hint="Обычно 5–15 секунд" />}
      {s.kind === "done" && (
        <>
          <section class="card">
            <div class="label" style={{ color: "var(--accent)" }}><Icons.Sparkle /> {PERIODS.find((p) => p[0] === s.days)?.[1] ?? "Итог"}</div>
            <p class="body">{s.review.summary}</p>
          </section>
          {s.review.nextMeal.trim() && (
            <section class="card soft">
              <div class="label" style={{ color: "var(--accent)" }}><Icons.Food /> {s.days <= 7 ? "Что съесть дальше" : "Идея на завтра"}</div>
              <p class="body">{s.review.nextMeal}</p>
            </section>
          )}
          <Bullets title="Получается хорошо" icon={<Icons.Check />} color="var(--success)" items={s.review.good} />
          <Bullets title="Что поправить" icon={<Icons.Info />} color="var(--warning)" items={s.review.issues} />
          <Bullets title="Советы" icon={<Icons.Sparkle />} color="var(--protein)" items={s.review.tips} />
        </>
      )}
    </Page>
  );
}

function Bullets({ title, icon, color, items }: { title: string; icon: ComponentChildren; color: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <section class="card">
      <h2>{title}</h2>
      {items.map((t) => <div class="bullet"><span style={{ color }}>{icon}</span><div>{t}</div></div>)}
    </section>
  );
}
