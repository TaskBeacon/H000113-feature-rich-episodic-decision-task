import {
  StimBank,
  SubInfo,
  TaskSettings,
  TrialBuilder,
  mountTaskApp,
  next_trial_id,
  parsePsyflowConfig,
  reset_trial_counter,
  set_trial_context,
  type CompiledTrial
} from "psyflow-web";

import { runTrial } from "./src/run_trial";
import { stableSeed, generateSessionPlan, type PhasePlan, type SettingsView } from "./src/utils";

const TASK_ID = "H000113-feature-rich-episodic-decision-task";

const ITEM_ASSET_URLS: Record<string, string> = {
  green_animal_frog: new URL("./assets/items/green_animal_frog.png", import.meta.url).href,
  green_object_drum: new URL("./assets/items/green_object_drum.png", import.meta.url).href,
  green_food_broccoli: new URL("./assets/items/green_food_broccoli.png", import.meta.url).href,
  green_scene_forest: new URL("./assets/items/green_scene_forest.png", import.meta.url).href,
  blue_animal_butterfly: new URL("./assets/items/blue_animal_butterfly.png", import.meta.url).href,
  blue_object_backpack: new URL("./assets/items/blue_object_backpack.png", import.meta.url).href,
  blue_food_blueberries: new URL("./assets/items/blue_food_blueberries.png", import.meta.url).href,
  blue_scene_ocean: new URL("./assets/items/blue_scene_ocean.png", import.meta.url).href,
  yellow_animal_fish: new URL("./assets/items/yellow_animal_fish.png", import.meta.url).href,
  yellow_object_bicycle: new URL("./assets/items/yellow_object_bicycle.png", import.meta.url).href,
  yellow_food_banana: new URL("./assets/items/yellow_food_banana.png", import.meta.url).href,
  yellow_scene_desert: new URL("./assets/items/yellow_scene_desert.png", import.meta.url).href,
  red_animal_bird: new URL("./assets/items/red_animal_bird.png", import.meta.url).href,
  red_object_umbrella: new URL("./assets/items/red_object_umbrella.png", import.meta.url).href,
  red_food_apple: new URL("./assets/items/red_food_apple.png", import.meta.url).href,
  red_scene_sunset: new URL("./assets/items/red_scene_sunset.png", import.meta.url).href
};

async function loadConfig() {
  const response = await fetch(new URL("./config/config.yaml", import.meta.url));
  if (!response.ok) throw new Error(`Failed to load config: ${response.status} ${response.statusText}`);
  return parsePsyflowConfig(await response.text(), import.meta.url);
}

function signalUnit(trial: TrialBuilder, id: string, trigger: number | null): void {
  const unit = trial.unit(id);
  set_trial_context(unit, {
    trial_id: trial.trial_id,
    phase: id,
    deadline_s: 0.001,
    valid_keys: [],
    block_id: trial.block_id,
    condition_id: trial.condition,
    task_factors: { stage: id },
    stim_id: null
  });
  unit.show({ duration: 0.001, onset_trigger: trigger });
}

function waitScreenUnit(
  trial: TrialBuilder,
  stimBank: StimBank,
  id: string,
  stimId: string,
  continueKey: string,
  vars?: Record<string, unknown>,
  onsetTrigger?: number
): void {
  const stimulus = vars ? stimBank.get_and_format(stimId, vars) : stimBank.get(stimId);
  const unit = trial.unit(id).addStim(stimulus);
  set_trial_context(unit, {
    trial_id: trial.trial_id,
    phase: id,
    deadline_s: null,
    valid_keys: [continueKey],
    block_id: trial.block_id,
    condition_id: trial.condition,
    task_factors: { stage: id, ...(vars ?? {}) },
    stim_id: stimId
  });
  unit.waitAndContinue({ keys: [continueKey], onset_trigger: onsetTrigger });
}

function compilePlan(
  plan: PhasePlan,
  trialIndex: number,
  blockIdx: number,
  stageIndex: number,
  stageLength: number,
  roundIndex: number,
  totalRounds: number,
  settings: SettingsView,
  stimBank: StimBank,
  provenance: Record<string, unknown>
): CompiledTrial {
  const blockId = `round_${String(roundIndex).padStart(2, "0")}_${plan.stage}`;
  const trial = new TrialBuilder({
    trial_id: next_trial_id(),
    block_id: blockId,
    trial_index: trialIndex,
    condition: plan.condition_id
  });
  for (const [key, value] of Object.entries(provenance)) trial.setTrialState(key, value);
  const triggers = settings.triggers as Record<string, number>;
  const continueKey = String(settings.continue_key);
  const isFirstInStage = stageIndex === 0;
  const isLastInStage = stageIndex === stageLength - 1;

  if (roundIndex === 1 && plan.stage === "encoding" && isFirstInStage) {
    signalUnit(trial, "experiment_start", triggers.experiment_start);
    waitScreenUnit(trial, stimBank, "instruction_general", "instruction_general", continueKey, undefined, triggers.instruction_general);
  }
  if (plan.stage === "encoding" && isFirstInStage) {
    signalUnit(trial, "round_start", triggers.round_start);
    waitScreenUnit(trial, stimBank, "round_intro", "round_intro", continueKey, {
      round_index: roundIndex,
      total_rounds: totalRounds
    }, triggers.round_intro);
  }
  if (isFirstInStage) {
    const instructionByStage: Partial<Record<PhasePlan["stage"], string>> = {
      encoding: "instruction_encoding",
      distractor: "instruction_distractor",
      decision: "instruction_decision",
      free_recall: "instruction_memory"
    };
    const instructionId = instructionByStage[plan.stage];
    if (instructionId) {
      waitScreenUnit(trial, stimBank, instructionId, instructionId, continueKey, undefined, triggers[instructionId]);
    }
    signalUnit(trial, `${plan.stage}_block_start`, triggers.block_start);
  }

  runTrial(trial, plan, { settings, stimBank, block_idx: blockIdx });

  if (isLastInStage) signalUnit(trial, `${plan.stage}_block_end`, triggers.block_end);
  if (plan.stage === "value_recall" && isLastInStage) {
    signalUnit(trial, "round_end", triggers.round_end);
    if (roundIndex < totalRounds) {
      waitScreenUnit(trial, stimBank, "round_break", "round_break", continueKey, undefined, triggers.round_break);
    } else {
      waitScreenUnit(trial, stimBank, "good_bye", "good_bye", continueKey, undefined, triggers.good_bye);
      signalUnit(trial, "experiment_end", triggers.experiment_end);
    }
  }
  return trial.build();
}

export function buildTrials(
  subjectData: Record<string, string | number>,
  base: SettingsView,
  stimBank: StimBank
): CompiledTrial[] {
  reset_trial_counter();
  const demo = subjectData.preview_mode === "demo";
  const settings = demo ? Object.assign(new TaskSettings(), base, base.demo_settings) : base;
  const subjectId = subjectData.subject_id ?? (demo ? "demo" : "");
  if (!String(subjectId).trim()) throw new Error("Missing subject_id");
  const plan = generateSessionPlan(settings, subjectId);
  const scheduleSeed = plan[0].encoding[0].plan_seed;
  const provenance = {
    subject_id: subjectId,
    run_mode: demo ? "demo" : "human",
    synthetic_fixture: demo,
    schedule_seed: scheduleSeed
  };
  const trials: CompiledTrial[] = [];
  let trialIndex = 0;
  let blockIdx = 0;
  for (const round of plan) {
    for (const stage of ["encoding", "distractor", "decision", "free_recall", "value_recall"] as const) {
      blockIdx += 1;
      const stagePlans = round[stage];
      stagePlans.forEach((phasePlan, stageIndex) => {
        trials.push(
          compilePlan(
            phasePlan,
            trialIndex,
            blockIdx,
            stageIndex,
            stagePlans.length,
            round.round_index,
            plan.length,
            settings,
            stimBank,
            {
              ...provenance,
              block_seed: stage === "distractor"
                ? stableSeed(scheduleSeed, round.round_index, "distractor")
                : scheduleSeed
            }
          )
        );
        trialIndex += 1;
      });
    }
  }
  if (trials.length !== Number(settings.total_trials)) {
    throw new Error(`Compiled ${trials.length} trials; config declares ${String(settings.total_trials)}`);
  }
  return trials;
}

export async function main(root: HTMLElement) {
  const parsed = await loadConfig();
  for (const [stimId, assetUrl] of Object.entries(ITEM_ASSET_URLS)) {
    parsed.stim_config[stimId] = {
      type: "image",
      image: assetUrl,
      size: [290, 290],
      pos: [0, -10]
    };
  }
  const settings = TaskSettings.from_dict(parsed.task_config) as SettingsView;
  settings.triggers = parsed.trigger_config as Record<string, number>;
  const stimBank = new StimBank(parsed.stim_config);
  return mountTaskApp({
    root,
    task_id: TASK_ID,
    task_name: "Feature-Rich Episodic Decision Task",
    task_description: "Browser companion for canonical T000113: encode item–reward episodes, integrate temporarily relevant features, decide, and recall episodic details.",
    settings,
    subInfo: new SubInfo(parsed.subform_config),
    stimBank,
    buildTrials: (subjectData) => buildTrials(subjectData, settings, stimBank)
  });
}

export default main;
