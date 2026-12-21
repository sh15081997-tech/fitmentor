// «Питание»: picks the screen to show (diary, add food, recipe, review) and the portion sheet over it.
import { useMemo, useReducer } from "preact/hooks";
import { MEAL_LABEL } from "../../food/library";
import { baseAnalysis } from "../../calc/nutrition";
import { analysisOf, profileOf, useAppState } from "../../store";
import { AddFood } from "./AddFood";
import { Diary } from "./Diary";
import { PortionSheet } from "./PortionSheet";
import { RecipeEditor } from "./Recipe";
import { NutritionReview } from "./Review";
import { FoodVm } from "./vm";
import "./food.css";

export function FoodTab() {
  const [, rerender] = useReducer((n: number, _: void) => n + 1, 0);
  const vm = useMemo(() => new FoodVm(() => rerender()), []);
  const s = useAppState();
  const p = profileOf(s);
  const norms = analysisOf(s) ?? (p ? baseAnalysis(p) : null);

  let screen;
  if (vm.reviewOpen) screen = <NutritionReview vm={vm} />;
  else if (vm.recipe && !vm.pickingIngredient) screen = <RecipeEditor vm={vm} />;
  else if (vm.addingMeal || vm.pickingIngredient) screen = <AddFood vm={vm} />;
  else screen = <Diary vm={vm} />;

  const pt = vm.portion;
  return (
    <>
      {screen}
      {pt && (
        <PortionSheet
          state={pt}
          meal={pt.meal}
          onMeal={pt.editing ? (m) => vm.set("portion", { ...pt, meal: m }) : null}
          favorite={pt.forRecipe ? null : vm.isFavorite(pt.spec)}
          norms={norms}
          confirmLabel={pt.forRecipe ? "Добавить в рецепт" : pt.editing ? "Сохранить" : `Добавить: ${MEAL_LABEL[vm.addingMeal ?? pt.meal].toLowerCase()}`}
          onFavorite={() => vm.toggleFavorite(pt.spec)}
          onDelete={pt.editing ? () => vm.deleteEditing() : null}
          onConfirm={(spec, unit, amount) => vm.confirmPortion(spec, unit, amount, pt.editing ? pt.meal : vm.addingMeal ?? pt.meal)}
          onDismiss={() => vm.set("portion", null)}
        />
      )}
    </>
  );
}
