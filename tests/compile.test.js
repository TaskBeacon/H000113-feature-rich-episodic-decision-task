import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";
import { StimBank, TaskSettings, parsePsyflowConfig } from "psyflow-web";

import { buildTrials } from "../main.ts";

const parsed = parsePsyflowConfig(readFileSync(join(process.cwd(), "config", "config.yaml"), "utf8"));
const settings = TaskSettings.from_dict(parsed.task_config);
settings.triggers = parsed.trigger_config;
const stimBank = new StimBank(parsed.stim_config);

describe("H000113 compiled web contract", () => {
  it("compiles one reduced logical trial per canonical phase item", () => {
    const trials = buildTrials({ subject_id: 113 }, settings, stimBank);
    expect(trials).toHaveLength(395);
    const counts = Object.groupBy(trials, (trial) => trial.condition);
    expect(counts.encoding).toHaveLength(30);
    expect(counts.distractor_match.length + counts.distractor_nonmatch.length).toBe(300);
    expect(counts.decision_color.length + counts.decision_category.length).toBe(30);
    expect(counts.free_recall).toHaveLength(5);
    expect(counts.value_recall).toHaveLength(30);
  });

  it("preserves stage order, response windows, keys, and no-feedback decisions", () => {
    const trials = buildTrials({ subject_id: 113 }, settings, stimBank);
    const encoding = trials.find((trial) => trial.condition === "encoding");
    expect(encoding.units.map((unit) => unit.unit_label)).toEqual([
      "experiment_start",
      "instruction_general",
      "round_start",
      "round_intro",
      "instruction_encoding",
      "encoding_block_start",
      "encoding_item",
      "encoding_value",
      "attention_check"
    ]);
    expect(encoding.units.at(-3).duration).toBe(1);
    expect(encoding.units.at(-2).duration).toBe(6);
    expect(encoding.units.at(-1).duration).toBe(3);
    expect(encoding.units.at(-1).response_cfg.keys).toEqual(["f", "j"]);

    const distractor = trials.find((trial) => trial.condition.startsWith("distractor_"));
    const distractorStage = distractor.units.find((unit) => unit.unit_label === "distractor_letter");
    expect(distractorStage.duration).toBe(1.5);
    expect(distractorStage.response_cfg.terminate_on_response).toBe(false);

    const decision = trials.find((trial) => trial.condition.startsWith("decision_"));
    expect(decision.units.map((unit) => unit.unit_label)).not.toContain("feedback");
    const offer = decision.units.find((unit) => unit.unit_label === "decision_offer");
    expect(offer.duration).toBe(7.5);
    expect(offer.response_cfg.keys).toEqual(["f", "j"]);

    const valueRecall = trials.find((trial) => trial.condition === "value_recall");
    const valueStage = valueRecall.units.find((unit) => unit.unit_label === "value_recall");
    expect(valueStage.duration).toBe(15);
    expect(valueStage.response_cfg.keys).toEqual(["return"]);
  });
});
