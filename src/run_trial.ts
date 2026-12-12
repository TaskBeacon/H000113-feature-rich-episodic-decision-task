import {
  set_trial_context,
  type StimBank,
  type TrialBuilder,
  type TrialSnapshot
} from "psyflow-web";

import {
  parseFreeRecall,
  parseRecalledValue,
  type PhasePlan,
  type SettingsView
} from "./utils";

function unitState(snapshot: TrialSnapshot, label: string): Record<string, unknown> {
  return snapshot.units[label] ?? {};
}

function responseKey(state: Record<string, unknown>, submitKey?: string): string {
  const raw = typeof state.response === "string" ? state.response : "";
  return submitKey === "return" && raw === "enter" ? "return" : raw;
}

function addContext(
  trial: TrialBuilder,
  unit: ReturnType<TrialBuilder["unit"]>,
  plan: PhasePlan,
  phase: string,
  deadline: number | null,
  validKeys: string[],
  stimId: string
): void {
  set_trial_context(unit, {
    trial_id: trial.trial_id,
    phase,
    deadline_s: deadline,
    valid_keys: validKeys,
    block_id: trial.block_id,
    condition_id: plan.condition_id,
    task_factors: { ...plan },
    stim_id: stimId
  });
}

function baseRow(trial: TrialBuilder, plan: PhasePlan, blockIdx: number): Record<string, unknown> {
  return {
    trial_id: trial.trial_id,
    block_id: trial.block_id,
    block_idx: blockIdx,
    condition: plan.condition_id,
    ...plan,
    response_key: "",
    response_rt: null,
    response_correct: null,
    timed_out: false
  };
}

export function runTrial(
  trial: TrialBuilder,
  plan: PhasePlan,
  options: { settings: SettingsView; stimBank: StimBank; block_idx: number }
) {
  const { settings, stimBank, block_idx: blockIdx } = options;
  const triggers = settings.triggers as Record<string, number>;

  if (plan.stage === "encoding") {
    const itemFrame = () => stimBank.rebuild("item_frame", {
      fillColor: plan.color_hex,
      lineColor: plan.color_hex
    });
    const preview = trial.unit("encoding_item").addStim(itemFrame(), stimBank.get(plan.item_id));
    addContext(trial, preview, plan, "encoding_item", Number(settings.item_preview_s), [], `item_frame+${plan.item_id}`);
    preview.show({
      duration: Number(settings.item_preview_s),
      onset_trigger: triggers.encoding_item_onset
    });

    const value = trial.unit("encoding_value").addStim(
      itemFrame(),
      stimBank.get(plan.item_id),
      stimBank.get_and_format("reward_text", { reward: plan.reward >= 0 ? `+${plan.reward}` : plan.reward })
    );
    addContext(trial, value, plan, "encoding_value", Number(settings.item_value_s), [], `item_frame+${plan.item_id}+reward_text`);
    value.show({
      duration: Number(settings.item_value_s),
      onset_trigger: triggers.encoding_value_onset
    });

    const keys = [String(settings.left_key), String(settings.right_key)];
    const attention = trial.unit("attention_check").addStim(
      itemFrame(),
      stimBank.get(plan.item_id),
      stimBank.get("attention_prompt"),
      stimBank.get_and_format("left_reward", { value: plan.left_value >= 0 ? `+${plan.left_value}` : plan.left_value }),
      stimBank.get_and_format("right_reward", { value: plan.right_value >= 0 ? `+${plan.right_value}` : plan.right_value })
    );
    addContext(trial, attention, plan, "attention_check", Number(settings.attention_window_s), keys, `attention_check:${plan.item_id}`);
    attention.captureResponse({
      keys,
      correct_keys: [plan.correct_key],
      duration: Number(settings.attention_window_s),
      onset_trigger: triggers.attention_check_onset,
      response_trigger: {
        [plan.correct_key]: triggers.attention_correct_response,
        [keys.find((key) => key !== plan.correct_key) ?? keys[0]]: triggers.attention_incorrect_response
      },
      timeout_trigger: triggers.attention_timeout
    }).to_dict();

    trial.finalize((snapshot, _runtime, helpers) => {
      const state = unitState(snapshot, "attention_check");
      const response = responseKey(state);
      const row = {
        ...baseRow(trial, plan, blockIdx),
        response_key: response,
        response_rt: typeof state.rt === "number" ? state.rt : null,
        response_correct: response === plan.correct_key,
        timed_out: !response,
        outcome: !response ? "timeout" : response === plan.correct_key ? "correct" : "incorrect"
      };
      Object.entries(row).forEach(([key, value]) => helpers.setTrialState(key, value));
    });
    return trial;
  }

  if (plan.stage === "distractor") {
    const keys = [String(settings.nback_nonmatch_key), String(settings.nback_match_key)];
    const unit = trial.unit("distractor_letter").addStim(
      stimBank.get_and_format("distractor_letter", { letter: plan.letter }),
      stimBank.get("distractor_prompt")
    );
    addContext(trial, unit, plan, "distractor_letter", Number(settings.distractor_trial_s), keys, `distractor_letter:${plan.letter}`);
    unit.captureResponse({
      keys,
      correct_keys: [plan.correct_key],
      duration: Number(settings.distractor_trial_s),
      onset_trigger: triggers.distractor_letter_onset,
      response_trigger: {
        [String(settings.nback_match_key)]: triggers.distractor_match_response,
        [String(settings.nback_nonmatch_key)]: triggers.distractor_nonmatch_response
      },
      timeout_trigger: triggers.distractor_timeout,
      terminate_on_response: false
    }).to_dict();
    trial.finalize((snapshot, _runtime, helpers) => {
      const state = unitState(snapshot, "distractor_letter");
      const response = responseKey(state);
      const row = {
        ...baseRow(trial, plan, blockIdx),
        response_key: response,
        response_rt: typeof state.rt === "number" ? state.rt : null,
        response_correct: response === plan.correct_key,
        timed_out: !response,
        outcome: !response ? "timeout" : response === plan.correct_key ? "correct" : "incorrect"
      };
      Object.entries(row).forEach(([key, value]) => helpers.setTrialState(key, value));
    });
    return trial;
  }

  if (plan.stage === "decision") {
    const keys = [String(settings.accept_key), String(settings.reject_key)];
    const unit = trial.unit("decision_offer").addStim(
      stimBank.get_and_format("offer_feature", { feature_label: plan.feature_label }),
      stimBank.get("accept_option"),
      stimBank.get("reject_option")
    );
    addContext(trial, unit, plan, "decision_offer", Number(settings.decision_window_s), keys, `decision_offer:${plan.feature_dimension}:${plan.feature}`);
    unit.captureResponse({
      keys,
      correct_keys: [plan.correct_key],
      duration: Number(settings.decision_window_s),
      onset_trigger: triggers.decision_offer_onset,
      response_trigger: {
        [String(settings.accept_key)]: triggers.decision_accept_response,
        [String(settings.reject_key)]: triggers.decision_reject_response
      },
      timeout_trigger: triggers.decision_timeout
    }).to_dict();
    trial.finalize((snapshot, runtime, helpers) => {
      const state = unitState(snapshot, "decision_offer");
      const response = responseKey(state);
      const accepted = response === String(settings.accept_key);
      const earned = accepted ? plan.offer_value : 0;
      const priorDecisions = runtime.getReducedRows().filter((row) => row.stage === "decision");
      const sessionScore = priorDecisions.reduce((sum, row) => sum + Number(row.earned_points ?? 0), 0) + earned;
      const roundScore = priorDecisions
        .filter((row) => Number(row.round_index) === plan.round_index)
        .reduce((sum, row) => sum + Number(row.earned_points ?? 0), 0) + earned;
      const row = {
        ...baseRow(trial, plan, blockIdx),
        response_key: response,
        response_rt: typeof state.rt === "number" ? state.rt : null,
        response_correct: response === plan.correct_key,
        timed_out: !response,
        accepted: response ? accepted : null,
        earned_points: earned,
        round_score: roundScore,
        session_score: sessionScore,
        outcome: !response ? "timeout" : response === plan.correct_key ? "correct" : "incorrect"
      };
      Object.entries(row).forEach(([key, value]) => helpers.setTrialState(key, value));
    });
    return trial;
  }

  if (plan.stage === "free_recall") {
    const submitKey = String(settings.submit_key);
    const unit = trial.unit("free_recall").addStim(
      stimBank.get("free_recall_title"),
      stimBank.rebuild("free_recall_entry", { text: "", editable: true }),
      stimBank.get("free_recall_hint")
    );
    addContext(trial, unit, plan, "free_recall", null, [submitKey], "free_recall_title+free_recall_entry+free_recall_hint");
    unit.waitAndContinue({ keys: [submitKey], onset_trigger: triggers.free_recall_onset }).to_dict();
    trial.finalize((snapshot, _runtime, helpers) => {
      const state = unitState(snapshot, "free_recall");
      const response = responseKey(state, submitKey);
      const responseText = typeof state.response_text === "string" ? state.response_text : "";
      const recalled = parseFreeRecall(responseText);
      const row = {
        ...baseRow(trial, plan, blockIdx),
        response_key: response,
        response_rt: typeof state.rt === "number" ? state.rt : null,
        response_trigger: triggers.free_recall_submit,
        response_text: responseText,
        response_texts: recalled,
        recalled_nonempty_count: recalled.length,
        timed_out: false,
        outcome: "submitted"
      };
      Object.entries(row).forEach(([key, value]) => helpers.setTrialState(key, value));
    });
    return trial;
  }

  const submitKey = String(settings.submit_key);
  const unit = trial.unit("value_recall").addStim(
    stimBank.rebuild("item_frame", { fillColor: plan.color_hex, lineColor: plan.color_hex }),
    stimBank.get(plan.item_id),
    stimBank.get("value_recall_prompt"),
    stimBank.rebuild("value_recall_entry", { text: "", editable: true }),
    stimBank.get("value_recall_hint")
  );
  addContext(trial, unit, plan, "value_recall", Number(settings.value_recall_window_s), [submitKey], `value_recall:${plan.item_id}`);
  unit.captureResponse({
    keys: [submitKey],
    duration: Number(settings.value_recall_window_s),
    onset_trigger: triggers.value_recall_onset,
    response_trigger: { [submitKey]: triggers.value_recall_submit },
    timeout_trigger: triggers.value_recall_timeout
  }).to_dict();
  trial.finalize((snapshot, _runtime, helpers) => {
    const state = unitState(snapshot, "value_recall");
    const response = responseKey(state, submitKey);
    const text = response === submitKey && typeof state.response_text === "string" ? state.response_text : "";
    const recalledValue = parseRecalledValue(text);
    const row = {
      ...baseRow(trial, plan, blockIdx),
      response_key: response,
      response_text: text,
      response_rt: typeof state.rt === "number" ? state.rt : null,
      recalled_value: recalledValue,
      response_correct: recalledValue === plan.reward,
      absolute_error: recalledValue == null ? null : Math.abs(recalledValue - plan.reward),
      timed_out: !response,
      outcome: !response ? "timeout" : recalledValue == null ? "invalid" : recalledValue === plan.reward ? "correct" : "incorrect"
    };
    Object.entries(row).forEach(([key, value]) => helpers.setTrialState(key, value));
  });
  return trial;
}

export { runTrial as run_trial };
export default runTrial;
