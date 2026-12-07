// Continuum Live — money (V2, lane M): F18 "Aplicar este escenario" on the scenario module and
// F19 dragging a Watchman threshold line on a timeseries. Mount <MoneyModuleBody module /> where
// LiveModuleFrame draws <ArchetypeBody module />: it draws those two views where they apply and
// the plain archetype body everywhere else. Read-only surfaces keep ArchetypeBody, so a shared
// snapshot never offers a write. F17 (the money Sankey) needs nothing here: the sankey archetype
// draws it.

export {
  LIVE_SCENARIO_APPLY_PATH,
  liveThresholdDragPath,
  liveThresholdDragResponseSchema,
  moneyApi,
  useApplyScenario,
  useDragThreshold,
} from './api';
export { MoneyModuleBody, moneyViewOf } from './MoneyModuleBody';
export {
  readSliderValues,
  ScenarioWithApply,
  scenarioEconomics,
  scenarioSettings,
} from './ScenarioWithApply';
export {
  draggableThresholds,
  readChartGeometry,
  rowOfValue,
  snapThreshold,
  ThresholdTimeseries,
  thresholdStep,
  valueAtRow,
} from './ThresholdTimeseries';
