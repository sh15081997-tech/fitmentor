// «Полезно знать» (ui/learn/Facts.kt): short facts with drawn illustrations (no people), shown in the
// questionnaire and as a row of cards in «Прогресс».
import { Window } from "./kit";
import "./progress/progress.css";

export const FACTS = {
  INFO_YOYO: {
    short: "Эффект йо-йо",
    title: "Почему жёсткие диеты не работают",
    text: "Когда калорий слишком мало, организм начинает экономить энергию, а голод растёт. Вес уходит быстро, но почти всегда возвращается — нередко с запасом. Это и есть «эффект йо-йо».",
    points: ["Плавный дефицит — около 0,5–1 % веса в неделю — даёт результат, который остаётся.", "Поэтому ФитМентор не даст поставить опасно быстрый темп."],
  },
  INFO_MUSCLE: {
    short: "Жир и мышцы",
    title: "Вес — это ещё не всё",
    text: "Мышцы плотнее жира: килограмм жира занимает примерно на 18 % больше места, чем килограмм мышц.",
    points: ["На тренировках талия может уменьшаться, даже когда вес стоит на месте.", "Поэтому кроме весов полезно следить за обхватом талии и тем, как сидит одежда."],
  },
  INFO_SATIETY: {
    short: "Сытость",
    title: "Одинаковые калории — разная сытость",
    text: "Бургер с газировкой и тарелка с курицей, рисом и салатом могут быть одинаковыми по калориям, но насыщают совсем по-разному.",
    points: ["Белок, клетчатка и объём еды дольше держат сытость.", "Сладкие напитки почти не насыщают: калории есть, а сытости нет."],
  },
  INFO_PROTEIN: {
    short: "Белок",
    title: "Белок сохраняет мышцы",
    text: "При похудении организм может терять не только жир, но и мышцы. Достаточно белка и силовые тренировки помогают их сохранить.",
    points: ["Обычно нужно около 1,6–2,2 г белка на килограмм веса в день.", "Хорошие источники: яйца, курица, рыба, творог, бобовые.", "Точную норму для вас рассчитает ИИ."],
  },
} as const;
export type FactPage = keyof typeof FACTS;
export const FACT_PAGES = Object.keys(FACTS) as FactPage[];

const TINT: Record<FactPage, string> = { INFO_YOYO: "var(--accent)", INFO_MUSCLE: "var(--fat)", INFO_SATIETY: "var(--steps)", INFO_PROTEIN: "var(--protein)" };
export const factTint = (page: FactPage) => TINT[page];

/** Drawn illustrations for the «Полезно знать» pages (no people). */
export function FactArt({ page }: { page: FactPage }) {
  if (page === "INFO_YOYO") {
    return (
      <svg viewBox="0 0 340 170" role="img" aria-label="Вес при жёсткой диете возвращается, при плавном дефиците — уходит и остаётся">
        <line x1="20" y1="140" x2="320" y2="140" stroke="var(--separator)" />
        <path d="M20,40 C60,40 70,110 110,112 C150,114 160,30 200,34 C240,38 250,104 280,104 C300,104 310,40 320,30" fill="none" stroke="var(--danger)" stroke-width="3" stroke-dasharray="7 6" stroke-linecap="round" />
        <path d="M20,40 C110,48 200,92 320,110" fill="none" stroke="var(--accent)" stroke-width="5" stroke-linecap="round" />
        <text x="200" y="22" font-size="13" fill="var(--danger)" font-weight="600">жёсткая диета</text>
        <text x="200" y="132" font-size="13" fill="var(--accent)" font-weight="600">плавный дефицит</text>
        <text x="20" y="160" font-size="11" fill="var(--text3)">старт</text>
        <text x="320" y="160" font-size="11" fill="var(--text3)" text-anchor="end">через полгода</text>
      </svg>
    );
  }
  if (page === "INFO_MUSCLE") {
    return (
      <svg viewBox="0 0 340 170" role="img" aria-label="Килограмм жира занимает больше места, чем килограмм мышц">
        <rect x="46" y="30" width="104" height="104" rx="22" fill="#F2C46B" opacity="0.85" />
        <rect x="206" y="48" width="86" height="86" rx="18" fill="#D9705F" opacity="0.85" />
        <text x="98" y="88" text-anchor="middle" font-size="16" font-weight="700" fill="#3A2A10">1 кг</text>
        <text x="249" y="97" text-anchor="middle" font-size="16" font-weight="700" fill="#FFFFFF">1 кг</text>
        <text x="98" y="158" text-anchor="middle" font-size="14" fill="var(--text)" font-weight="600">жир</text>
        <text x="249" y="158" text-anchor="middle" font-size="14" fill="var(--text)" font-weight="600">мышцы</text>
      </svg>
    );
  }
  if (page === "INFO_SATIETY") {
    const bar = (x: number, h: number, c: string) => <rect x={x} y={140 - h} width="34" height={h} rx="8" fill={c} />;
    return (
      <svg viewBox="0 0 340 170" role="img" aria-label="Одинаковые калории, но тарелка с белком и овощами насыщает дольше">
        <text x="85" y="22" text-anchor="middle" font-size="28">🍔🥤</text>
        <text x="255" y="22" text-anchor="middle" font-size="28">🍗🥗</text>
        {bar(48, 80, "var(--kcal)")}{bar(88, 26, "var(--accent)")}
        {bar(218, 80, "var(--kcal)")}{bar(258, 86, "var(--accent)")}
        <line x1="20" y1="140" x2="320" y2="140" stroke="var(--separator)" />
        <text x="85" y="160" text-anchor="middle" font-size="12" fill="var(--text2)">калории · сытость</text>
        <text x="255" y="160" text-anchor="middle" font-size="12" fill="var(--text2)">калории · сытость</text>
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 340 150" role="img" aria-label="Источники белка: яйца, курица, рыба, творог, бобовые">
      {["🥚", "🍗", "🐟", "🧀", "🫘"].map((e, i) => <text x={38 + i * 66} y="80" text-anchor="middle" font-size="40">{e}</text>)}
      <text x="170" y="130" text-anchor="middle" font-size="15" font-weight="650" fill="var(--text)">1,6–2,2 г белка на кг веса</text>
    </svg>
  );
}

/** Horizontal row of fact cards («Прогресс»). */
export function FactsRow({ onOpen }: { onOpen: (p: FactPage) => void }) {
  return (
    <div class="facts-row">
      {FACT_PAGES.map((p) => (
        <button class="fact-card" onClick={() => onOpen(p)}>
          <div class="fact-art" style={{ "--tint": factTint(p) }}><FactArt page={p} /></div>
          <b>{FACTS[p].short}</b>
          <span>{FACTS[p].title}</span>
        </button>
      ))}
    </div>
  );
}

export function FactWindow({ page, onClose }: { page: FactPage; onClose: () => void }) {
  const f = FACTS[page];
  return (
    <Window title="Полезно знать" onClose={onClose}>
      <div class="fact-art big" style={{ "--tint": factTint(page) }}><FactArt page={page} /></div>
      <h3 class="sub-title">{f.title}</h3>
      <p>{f.text}</p>
      <ul class="dots">{f.points.map((x) => <li>{x}</li>)}</ul>
    </Window>
  );
}
