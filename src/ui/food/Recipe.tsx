// Recipe editor (ui/food/RecipeEditor.kt): ingredients + weight of the cooked dish, saved per 100 g.
import { useState } from "preact/hooks";
import { fmt1, rawGrams, recipePer100, totalGrams } from "../../food/library";
import { Icons } from "../icons";
import { Window } from "../kit";
import { MacroStat, NumField, Page, TextField } from "./parts";
import { recipeData, type FoodVm } from "./vm";

export function RecipeEditor({ vm }: { vm: FoodVm }) {
  const d = vm.recipe;
  const [confirm, setConfirm] = useState(false);
  if (!d) return null;
  const data = recipeData(d);
  const per = recipePer100(data);
  const upd = (x: Partial<typeof d>) => vm.set("recipe", { ...d, ...x });

  return (
    <Page title={d.id === 0 ? "Новый рецепт" : "Рецепт"} onBack={() => vm.set("recipe", null)}>
      <TextField label="Название блюда" value={d.name} placeholder="Например: борщ мамин" onInput={(v) => upd({ name: v })} />

      <section class="card">
        <h2>Ингредиенты</h2>
        {d.ingredients.length === 0 && <p class="note" style={{ margin: "6px 0" }}>Добавьте всё, что кладёте в блюдо, с весом в сыром виде.</p>}
        {d.ingredients.map((ing, i) => (
          <div class="row ing">
            <div class="grow">{ing.name}<div class="muted small">{fmt1(ing.grams)} г · {Math.round((ing.kcal100 * ing.grams) / 100)} ккал</div></div>
            <button class="round tiny" aria-label="Убрать ингредиент" onClick={() => upd({ ingredients: d.ingredients.filter((_, j) => j !== i) })}><Icons.Close /></button>
          </div>
        ))}
        <button class="btn secondary wide" style={{ marginTop: 10 }} onClick={() => { vm.pickingIngredient = true; vm.mode = "SEARCH"; vm.set("query", ""); }}>
          <Icons.Plus /> Добавить ингредиент
        </button>
      </section>

      <div class="nf-row">
        <NumField label="Вес готового, г" value={d.cookedGrams} onInput={(v) => upd({ cookedGrams: v })} />
        <NumField label="Порция, г" value={d.portionGrams} onInput={(v) => upd({ portionGrams: v })} />
      </div>
      <p class="note">
        Сырые ингредиенты: {fmt1(rawGrams(data))} г. Взвесьте готовое блюдо целиком (без кастрюли) — при варке и жарке вес меняется. Если оставить пустым, считаем по сумме ингредиентов.
      </p>

      {d.ingredients.length > 0 && (
        <div class="panel">
          <div class="muted">На 100 г готового блюда</div>
          <div class="big">{Math.round(per[0])} <span class="of">ккал</span></div>
          <div class="macros" style={{ marginTop: 10 }}>
            <MacroStat name="Белки" value={`${fmt1(per[1])} г`} ratio={0} color="var(--protein)" />
            <MacroStat name="Жиры" value={`${fmt1(per[2])} г`} ratio={0} color="var(--fat)" />
            <MacroStat name="Углеводы" value={`${fmt1(per[3])} г`} ratio={0} color="var(--carbs)" />
          </div>
          {data.portionGrams != null && <div class="muted small" style={{ marginTop: 10 }}>Порция {fmt1(data.portionGrams)} г = {Math.round((per[0] * data.portionGrams) / 100)} ккал</div>}
          <div class="muted small">Всё блюдо: {fmt1(totalGrams(data))} г = {Math.round((per[0] * totalGrams(data)) / 100)} ккал</div>
        </div>
      )}

      <button class="btn wide" disabled={!d.name.trim() || !d.ingredients.length} onClick={() => vm.saveRecipe()}><Icons.Check /> Сохранить рецепт</button>
      {d.id !== 0 && <button class="btn secondary danger wide" onClick={() => setConfirm(true)}><Icons.Trash /> Удалить рецепт</button>}

      {confirm && (
        <Window title="Удалить рецепт?" onClose={() => setConfirm(false)} actions={
          <>
            <button class="btn secondary" onClick={() => setConfirm(false)}>Отмена</button>
            <button class="btn danger-solid" onClick={() => { setConfirm(false); vm.deleteRecipe(); }}>Удалить</button>
          </>
        }>
          <p>«{d.name}» исчезнет из рецептов. Записи в дневнике останутся.</p>
        </Window>
      )}
    </Page>
  );
}
