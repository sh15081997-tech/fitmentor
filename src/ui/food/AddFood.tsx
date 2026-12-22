// «Добавить еду» (ui/food/AddFoodScreen.kt): search the database, history, favourites, recipes,
// describe or photograph a meal for the AI, manual entry, and the AI result check with a correction chat.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import {
  MEALS, MEAL_LABEL, MEAL_TO, boostOf, fmt1, fmtInput, freshPortion, gramsOf, history, itemTotals, mySpec, num, portionLabel, scaleToGrams, totals,
  type DraftItem, type PortionState,
} from "../../food/library";
import { epochDay } from "../../dates";
import { plural } from "../../format";
import { clearFoodQueries, foodQueries, useAppState } from "../../store";
import { Icons } from "../icons";
import { listen, speechSupported } from "../../food/scan";
import { BarcodeView } from "./Barcode";
import { Busy, Chip, ErrorCard, FoodLine, NumField, Page, Spinner, TextField, Toggle, pickFile } from "./parts";
import { LIST_TABS, type FoodVm } from "./vm";

export function AddFood({ vm }: { vm: FoodVm }) {
  const meal = vm.addingMeal ?? "LUNCH";
  const picking = vm.pickingIngredient;
  const title = vm.barcode ? "Штрихкод" : picking ? "Ингредиент"
    : vm.mode === "TEXT" ? "Описать еду" : vm.mode === "PHOTO" ? "Еда по фото" : vm.mode === "MANUAL" ? "Вручную" : "Добавить еду";
  const showBar = vm.added.length > 0 && !picking;
  const ai = vm.ai;

  let body;
  if (vm.barcode) body = <BarcodeView vm={vm} state={vm.barcode} />;
  else if (ai.kind === "review") body = <ReviewView vm={vm} />;
  else {
    body = (
      <>
        {ai.kind === "error" && <ErrorCard message={ai.message} onDismiss={() => vm.backToInput()} />}
        {vm.mode === "SEARCH" && <SearchView vm={vm} picking={picking} />}
        {vm.mode === "TEXT" && <TextInput vm={vm} running={ai.kind === "running"} />}
        {vm.mode === "PHOTO" && <PhotoInput vm={vm} running={ai.kind === "running"} />}
        {vm.mode === "MANUAL" && <ManualInput vm={vm} />}
      </>
    );
  }

  return (
    <>
      <Page title={title} onBack={() => vm.back()} trailing={picking ? null : <MealPicker vm={vm} />}>
        {body}
        {showBar && <div style={{ height: 90 }} />}
      </Page>
      {showBar && (
        <div class="added-bar">
          <div class="grow">
            <b>В {MEAL_TO[meal]} добавлено: {vm.added.length} {plural(vm.added.length, "блюдо", "блюда", "блюд")}, {vm.added.reduce((a, x) => a + x[1], 0)} ккал</b>
            <small>{vm.added.slice(-2).map((x) => x[0]).join(", ")}</small>
          </div>
          <button class="btn" onClick={() => vm.closeAdd()}><Icons.Check /> Готово</button>
        </div>
      )}
    </>
  );
}

function MealPicker({ vm }: { vm: FoodVm }) {
  const meal = vm.addingMeal ?? "LUNCH";
  return (
    <label class="chip meal-pick">
      {MEAL_LABEL[meal]} <Icons.ChevronDown />
      <select aria-label="Приём пищи" value={meal} onChange={(e) => vm.set("addingMeal", (e.target as HTMLSelectElement).value as any)}>
        {MEALS.map((m) => <option value={m}>{MEAL_LABEL[m]}</option>)}
      </select>
    </label>
  );
}

function AiButton({ running, enabled, onClick }: { running: boolean; enabled: boolean; onClick: () => void }) {
  return (
    <button class="btn wide" disabled={!enabled || running} onClick={onClick}>
      {running ? <><Spinner /> ИИ считает…</> : <><Icons.Sparkle /> Посчитать с ИИ</>}
    </button>
  );
}

function TextInput({ vm, running }: { vm: FoodVm; running: boolean }) {
  const box = useRef<HTMLTextAreaElement>(null);
  // Layout effect: still inside the tap on «Голосом», so the iPhone may open the keyboard by itself.
  useLayoutEffect(() => { if (vm.dictate) box.current?.focus(); }, []);
  return (
    <>
      {vm.dictate && (
        <div class="card soft dictate">
          <Icons.Mic />
          <p class="body">Нажмите на микрофон <b>на клавиатуре</b> внизу экрана и скажите, что съели. Если клавиатуры нет — коснитесь поля. Потом нажмите «Посчитать с ИИ».</p>
        </div>
      )}
      <label class="field">
        <span class="lbl">Что вы съели?</span>
        <textarea
          ref={box}
          rows={4}
          value={vm.description}
          placeholder="Например: тарелка борща со сметаной, 2 куска чёрного хлеба, чай с ложкой сахара"
          onInput={(e) => vm.set("description", (e.target as HTMLTextAreaElement).value)}
        />
      </label>
      <p class="note">Чем точнее вес и способ приготовления, тем точнее расчёт. Обычно стоит меньше цента. Можно надиктовать: кнопка микрофона на клавиатуре айфона.</p>
      <AiButton running={running} enabled={!!vm.description.trim()} onClick={() => vm.estimateText()} />
    </>
  );
}

function PhotoInput({ vm, running }: { vm: FoodVm; running: boolean }) {
  return (
    <>
      <div class="row two">
        <button class="btn secondary" onClick={() => pickFile(true, (f) => vm.setPhoto(f))}><Icons.Camera /> Снять</button>
        <button class="btn secondary" onClick={() => pickFile(false, (f) => vm.setPhoto(f))}><Icons.Image /> Из галереи</button>
      </div>
      {vm.photo ? (
        <>
          <img class="meal-photo" src={vm.photo.url} alt="Фото еды" />
          <TextField label="Уточнение (необязательно)" value={vm.caption} placeholder="Например: порция 300 г, жарено на масле" onInput={(v) => vm.set("caption", v)} />
          <AiButton running={running} enabled onClick={() => vm.estimatePhoto()} />
        </>
      ) : (
        <p class="note">Сфотографируйте тарелку сверху, чтобы было видно всю порцию. ИИ оценит блюда и их вес.</p>
      )}
    </>
  );
}

function ManualInput({ vm }: { vm: FoodVm }) {
  const [name, setName] = useState("");
  const [grams, setGrams] = useState("");
  const [kcal, setKcal] = useState("");
  const [p, setP] = useState("");
  const [f, setF] = useState("");
  const [c, setC] = useState("");
  const [fav, setFav] = useState(false);
  const k = num(kcal);
  return (
    <>
      <TextField label="Название" value={name} onInput={setName} />
      <div class="nf-row">
        <NumField label="Ккал *" value={kcal} onInput={setKcal} decimal={false} />
        <NumField label="Граммы" value={grams} onInput={setGrams} />
      </div>
      <div class="nf-row">
        <NumField label="Белки" value={p} onInput={setP} />
        <NumField label="Жиры" value={f} onInput={setF} />
        <NumField label="Углев." value={c} onInput={setC} />
      </div>
      <Toggle label="Сохранить в избранное" on={fav} onChange={setFav} />
      <button class="btn wide" disabled={k == null} onClick={() => vm.saveManual({
        name: name.trim() || "Еда", grams: num(grams) ?? 0, kcal: Math.round(k ?? 0), proteinG: num(p) ?? 0, fatG: num(f) ?? 0, carbsG: num(c) ?? 0,
      }, fav)}><Icons.Plus /> Добавить</button>
    </>
  );
}

// ---------------------------------------------------------------- search, history, favourites, recipes

function SearchView({ vm, picking }: { vm: FoodVm; picking: boolean }) {
  const s = useAppState();
  const q = vm.query;
  const [debounced, setDebounced] = useState(q);
  useEffect(() => { const t = setTimeout(() => setDebounced(q), 120); return () => clearTimeout(t); }, [q]);
  const mySpecs = vm.mySpecs();
  const results = useMemo(
    () => (debounced.trim() && vm.library ? vm.library.search(debounced, [...mySpecs.values()], boostOf(s.data.food)) : []),
    [debounced, vm.library, s.data.myFoods, s.data.food],
  );
  const hist = useMemo(() => history(s.data.food, vm.library, mySpecs, epochDay()), [s.data.food, s.data.myFoods, vm.library]);
  const queries = foodQueries(s);
  const myFoods = vm.myFoods();

  const search = (
    <label class="search">
      <Icons.Search />
      <input type="search" value={q} placeholder="Блюдо или продукт" aria-label="Поиск еды" enterKeyHint="search"
        onInput={(e) => vm.set("query", (e.target as HTMLInputElement).value)} />
      {q && <button class="round tiny" aria-label="Очистить поиск" onClick={() => vm.set("query", "")}><Icons.Close /></button>}
    </label>
  );

  if (q.trim()) {
    return (
      <>
        {search}
        {!vm.library && !vm.libraryFailed ? <Busy hint="Загружаем базу продуктов…" /> : results.length === 0 ? (
          debounced === q && (
            <div class="panel">
              <b>Ничего не нашлось</b>
              <p class="note">{picking ? "Попробуйте другое название." : "Попробуйте другое название — или опишите блюдо ИИ, или добавьте вручную."}</p>
              {vm.libraryFailed && <p class="note warn">База продуктов не загрузилась — нужен интернет при первом открытии.</p>}
              {!picking && (
                <div class="row two" style={{ marginTop: 10 }}>
                  <button class="btn secondary" onClick={() => { vm.description = q; vm.setMode("TEXT"); }}><Icons.Sparkle /> Описать ИИ</button>
                  <button class="btn secondary" onClick={() => vm.setMode("MANUAL")}><Icons.Edit /> Вручную</button>
                </div>
              )}
            </div>
          )
        ) : (
          <FoodList items={results.map(freshPortion)} onPick={(p) => vm.pick(p.spec)} />
        )}
      </>
    );
  }

  return (
    <>
      {search}
      {!picking && <ActionTiles vm={vm} />}
      {queries.length > 0 && (
        <>
          <div class="row between"><span class="muted">Вы искали</span><button class="btn text small" onClick={() => clearFoodQueries()}>Очистить</button></div>
          <div class="scroller">{queries.map((x) => <Chip label={x} onClick={() => vm.set("query", x)} icon={<Icons.History />} />)}</div>
        </>
      )}
      <div class="scroller">
        {LIST_TABS.map(([t, label]) => <Chip label={label} on={vm.listTab === t} onClick={() => vm.set("listTab", t)} icon={t === "FAVORITES" ? <Icons.Star /> : undefined} />)}
      </div>
      {vm.listTab === "RECENT" && (hist.recent.length ? <FoodList items={hist.recent} onPick={(p) => vm.pickRecent(p)} />
        : <Hint text="Здесь появится то, что вы добавляли недавно — чтобы повторить в одно касание." />)}
      {vm.listTab === "FREQUENT" && (hist.frequent.length ? <FoodList items={hist.frequent} onPick={(p) => vm.pickRecent(p)} />
        : <Hint text="Здесь будут блюда, которые вы едите чаще всего (за последние 3 месяца)." />)}
      {vm.listTab === "FAVORITES" && (() => {
        const favs = myFoods.filter((f) => f.favorite && f.recipe == null).map(mySpec);
        return favs.length ? <FoodList items={favs.map(freshPortion)} onPick={(p) => vm.pick(p.spec)} />
          : <Hint text="Нажмите звёздочку на любом продукте — он появится здесь. Избранное хранится «на 100 г»: при добавлении просто укажите, сколько съели." />;
      })()}
      {vm.listTab === "RECIPES" && (
        <>
          {!picking && <button class="btn secondary wide" onClick={() => vm.newRecipe()}><Icons.Plus /> Новый рецепт</button>}
          {(() => {
            const recipes = myFoods.filter((f) => f.recipe != null);
            if (!recipes.length) return <Hint text="Соберите блюдо из ингредиентов (например, суп на всю кастрюлю) — потом добавляйте, сколько съели, а калории посчитаются сами." />;
            return (
              <div class="card list-card">
                {recipes.map((r) => {
                  const sp = mySpec(r);
                  return (
                    <div class="row recipe-row">
                      <div class="grow">
                        <FoodLine name={r.name} sub={`100 г · ${Math.round(sp.kcal100)} ккал`} kcal={totals(sp, sp.units[0]?.grams ?? 100).kcal} onClick={() => vm.pick(sp)} />
                      </div>
                      {!picking && <button class="round tiny" aria-label="Изменить рецепт" onClick={() => vm.editRecipe(r)}><Icons.Edit /></button>}
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </>
      )}
    </>
  );
}

function ActionTiles({ vm }: { vm: FoodVm }) {
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);
  const voice = () => {
    setVoiceError(null);
    if (!speechSupported()) {
      // iPhone, or no speech recognition in this browser: the keyboard's own dictation works in the text box.
      vm.setMode("TEXT", true);
      return;
    }
    if (listening) { stop.current?.(); return; }
    setListening(true);
    stop.current = listen(
      (text) => { vm.description = text; vm.setMode("TEXT"); vm.estimateText(); },
      (err) => { setListening(false); stop.current = null; if (err) setVoiceError(err); },
    );
  };
  return (
    <>
      <div class="tiles5">
        <button class="atile" onClick={() => vm.openScanner()}><Icons.Barcode /><span>Штрихкод</span></button>
        <button class={`atile${listening ? " live" : ""}`} onClick={voice} style={{ color: "var(--success)" }}>
          <Icons.Mic /><span>{listening ? "Слушаю…" : "Голосом"}</span>
        </button>
        <button class="atile" onClick={() => vm.setMode("TEXT")} style={{ color: "var(--protein)" }}><Icons.Text /><span>Описать</span></button>
        <button class="atile" onClick={() => vm.setMode("PHOTO")} style={{ color: "var(--accent)" }}><Icons.Camera /><span>Фото</span></button>
        <button class="atile" onClick={() => vm.setMode("MANUAL")} style={{ color: "var(--kcal)" }}><Icons.Edit /><span>Вручную</span></button>
      </div>
      {listening && <p class="note">Скажите, что вы съели и сколько. Нажмите «Голосом» ещё раз, чтобы закончить.</p>}
      {voiceError && <ErrorCard message={voiceError} onDismiss={() => setVoiceError(null)} />}
    </>
  );
}

const Hint = ({ text }: { text: string }) => <div class="panel"><p class="note">{text}</p></div>;

function FoodList({ items, onPick }: { items: PortionState[]; onPick: (p: PortionState) => void }) {
  return (
    <div class="card list-card">
      {items.map((p) => {
        const g = gramsOf(p.unit, p.amount);
        return (
          <FoodLine
            name={p.spec.name}
            sub={portionLabel(p.unit?.name, p.unit ? p.amount : null, g, p.spec.liquid)}
            kcal={totals(p.spec, g).kcal}
            onClick={() => onPick(p)}
            onAdd={() => onPick(p)}
          />
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- AI result check

function ReviewView({ vm }: { vm: FoodVm }) {
  const r = vm.ai;
  const [saveFav, setSaveFav] = useState(false);
  const [favName, setFavName] = useState(() => (r.kind === "review" ? r.items.map((d) => d.item.name).join(", ").slice(0, 40) : ""));
  if (r.kind !== "review") return null;
  const t = itemTotals(r.items.filter((d) => d.selected).map((d) => d.item));
  return (
    <>
      <h3 class="sub-title">Проверьте и при необходимости поправьте</h3>
      {r.comment.trim() && <div class="panel soft row top"><Icons.Sparkle class="ai-ico" /><div>{r.comment}</div></div>}
      {r.items.map((d, i) => <DraftRow key={`${i}-${d.base.name}-${d.base.grams}-${d.base.kcal}`} vm={vm} index={i} d={d} />)}
      <div class="panel">
        <div class="muted">Итого</div>
        <div class="big">{t.kcal} <span class="of">ккал</span></div>
        <div class="muted">Б {fmt1(t.protein)} г · Ж {fmt1(t.fat)} г · У {fmt1(t.carbs)} г</div>
      </div>
      <CorrectionChat vm={vm} />
      <Toggle label="Сохранить в избранное как одно блюдо" on={saveFav} onChange={setSaveFav} />
      {saveFav && <TextField label="Название блюда" value={favName} onInput={setFavName} />}
      <div class="row two">
        <button class="btn secondary" onClick={() => vm.backToInput()}>Назад</button>
        <button class="btn" disabled={!r.items.some((d) => d.selected)} onClick={() => vm.saveReview(saveFav ? favName : null)}>Сохранить</button>
      </div>
    </>
  );
}

function DraftRow({ vm, index, d }: { vm: FoodVm; index: number; d: DraftItem }) {
  const [gramsText, setGramsText] = useState(fmtInput(d.item.grams));
  const [kcal, setKcal] = useState(String(d.item.kcal));
  const [p, setP] = useState(fmtInput(d.item.proteinG));
  const [f, setF] = useState(fmtInput(d.item.fatG));
  const [c, setC] = useState(fmtInput(d.item.carbsG));
  const sync = (item: DraftItem["item"]) => { setKcal(String(item.kcal)); setP(fmtInput(item.proteinG)); setF(fmtInput(item.fatG)); setC(fmtInput(item.carbsG)); };
  return (
    <div class="panel draft">
      <div class="row">
        <input type="checkbox" class="check-box" aria-label={`Сохранить: ${d.item.name}`} checked={d.selected}
          onChange={(e) => vm.updateDraft(index, (x) => ({ ...x, selected: (e.target as HTMLInputElement).checked }))} />
        <input class="draft-name" value={d.item.name} aria-label="Название"
          onInput={(e) => { const v = (e.target as HTMLInputElement).value; vm.updateDraft(index, (x) => ({ ...x, item: { ...x.item, name: v } })); }} />
      </div>
      {d.libRef && <div class="muted small">Калорийность из справочника приложения</div>}
      <div class="nf-row">
        <NumField label="Граммы" value={gramsText} onInput={(v) => {
          setGramsText(v);
          const g = num(v);
          if (g != null) {
            const item = { ...scaleToGrams(d.base, g), name: d.item.name };
            sync(item);
            vm.updateDraft(index, (x) => ({ ...x, item }));
          }
        }} />
        <NumField label="Ккал" value={kcal} decimal={false} onInput={(v) => { setKcal(v); const k = num(v); if (k != null) vm.updateDraft(index, (x) => ({ ...x, item: { ...x.item, kcal: Math.round(k) } })); }} />
      </div>
      <div class="nf-row">
        <NumField label="Б" value={p} onInput={(v) => { setP(v); const x = num(v); if (x != null) vm.updateDraft(index, (y) => ({ ...y, item: { ...y.item, proteinG: x } })); }} />
        <NumField label="Ж" value={f} onInput={(v) => { setF(v); const x = num(v); if (x != null) vm.updateDraft(index, (y) => ({ ...y, item: { ...y.item, fatG: x } })); }} />
        <NumField label="У" value={c} onInput={(v) => { setC(v); const x = num(v); if (x != null) vm.updateDraft(index, (y) => ({ ...y, item: { ...y.item, carbsG: x } })); }} />
      </div>
    </div>
  );
}

function CorrectionChat({ vm }: { vm: FoodVm }) {
  const r = vm.ai;
  const [text, setText] = useState("");
  if (r.kind !== "review") return null;
  const can = !!text.trim() && !r.refining;
  const send = () => { if (can) { vm.sendCorrection(text); setText(""); } };
  return (
    <div class="panel chat">
      <div class="row"><Icons.Sparkle class="ai-ico" /><b>Исправить с ИИ</b></div>
      <p class="note">Напишите, что не так — ИИ поправит список. Фото повторно не отправляется.</p>
      {r.chat.map((l) => <div class={`bubble${l.fromUser ? " me" : ""}`}>{l.text}</div>)}
      {r.refining && <div class="row muted"><Spinner /> ИИ исправляет…</div>}
      <div class="row chat-input">
        <textarea rows={1} value={text} placeholder="Например: каши было 150 г, без сахара" aria-label="Что исправить"
          onInput={(e) => setText((e.target as HTMLTextAreaElement).value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} />
        <button class={`round${can ? " accent-solid" : ""}`} aria-label="Отправить" disabled={!can} onClick={send}><Icons.ChevronRight /></button>
      </div>
    </div>
  );
}
