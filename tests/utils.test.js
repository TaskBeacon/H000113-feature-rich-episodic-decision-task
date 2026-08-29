import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";
import { parsePsyflowConfig } from "psyflow-web";

import {
  featureCounts,
  generateSessionPlan,
  parseFreeRecall,
  parseRecalledValue,
  validItemSubsets
} from "../src/utils.ts";

const configPath = join(process.cwd(), "config", "config.yaml");
const settings = parsePsyflowConfig(readFileSync(configPath, "utf8")).task_config;

describe("H000113 constrained session planning", () => {
  it("enumerates only 3/2/1 color and category subsets", () => {
    const subsets = validItemSubsets(settings.item_bank, 6, [3, 2, 1]);
    expect(subsets.length).toBeGreaterThan(0);
    for (const indices of subsets.slice(0, 50)) {
      const items = indices.map((index) => settings.item_bank[index]);
      expect(featureCounts(items, "color")).toEqual([1, 2, 3]);
      expect(featureCounts(items, "category")).toEqual([1, 2, 3]);
    }
  });

  it("builds five complete rounds with canonical phase counts", () => {
    const plan = generateSessionPlan(settings, "113");
    expect(plan).toHaveLength(5);
    expect(plan.flatMap((round) => [...round.encoding, ...round.distractor, ...round.decision, ...round.free_recall, ...round.value_recall])).toHaveLength(395);
    for (const round of plan) {
      expect(round.encoding).toHaveLength(6);
      expect(round.distractor).toHaveLength(60);
      expect(round.decision).toHaveLength(6);
      expect(round.free_recall).toHaveLength(1);
      expect(round.value_recall).toHaveLength(6);
    }
  });

  it("enforces signed reward and non-zero feature-offer constraints", () => {
    const plan = generateSessionPlan(settings, "114");
    const history = new Map();
    for (const round of plan) {
      const rewards = round.encoding.map((item) => item.reward);
      expect(rewards.filter((value) => value > 0)).toHaveLength(3);
      expect(rewards.filter((value) => value < 0)).toHaveLength(3);
      expect(round.decision.every((offer) => offer.offer_value !== 0)).toBe(true);
      expect(round.decision.some((offer) => offer.offer_value > 0)).toBe(true);
      expect(round.decision.some((offer) => offer.offer_value < 0)).toBe(true);
      for (const item of round.encoding) {
        const seen = history.get(item.item_id) ?? new Set();
        expect(seen.has(item.reward)).toBe(false);
        seen.add(item.reward);
        history.set(item.item_id, seen);
      }
    }
  });

  it("keeps declared n-back match labels consistent with the generated sequence", () => {
    const trials = generateSessionPlan(settings, "115")[0].distractor;
    trials.forEach((trial, index) => {
      if (index < 2) expect(trial.is_match).toBe(false);
      else expect(trial.is_match).toBe(trial.letter === trials[index - 2].letter);
      expect(trial.correct_key).toBe(trial.is_match ? "j" : "f");
    });
  });

  it("parses signed value and comma-separated free recall safely", () => {
    expect(parseRecalledValue("−7")).toBe(-7);
    expect(parseRecalledValue("0")).toBeNull();
    expect(parseRecalledValue("4.5")).toBeNull();
    expect(parseFreeRecall("青蛙，背包, 香蕉；森林")).toEqual(["青蛙", "背包", "香蕉", "森林"]);
  });
});
