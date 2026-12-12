import { PythonRandom, type TaskSettings } from "psyflow-web";

export type SettingsView = TaskSettings & Record<string, unknown>;

export interface ItemSpec {
  item_id: string;
  display_name: string;
  color: string;
  color_label: string;
  color_hex: string;
  category: string;
  category_label: string;
  reward?: number;
}

interface PlanBase {
  condition_id: string;
  stage: "encoding" | "distractor" | "decision" | "free_recall" | "value_recall";
  round_index: number;
  position?: number;
}

export interface EncodingPlan extends PlanBase, ItemSpec {
  condition_id: "encoding";
  stage: "encoding";
  position: number;
  reward: number;
  attention_foil: number;
  left_value: number;
  right_value: number;
  correct_key: string;
  plan_seed: number;
}

export interface DistractorPlan extends PlanBase {
  condition_id: "distractor_match" | "distractor_nonmatch";
  stage: "distractor";
  sequence_index: number;
  letter: string;
  is_match: boolean;
  correct_key: string;
}

export interface DecisionPlan extends PlanBase {
  condition_id: "decision_color" | "decision_category";
  stage: "decision";
  position: number;
  feature_dimension: "color" | "category";
  feature: string;
  feature_label: string;
  offer_value: number;
  relevant_item_ids: string[];
  correct_key: string;
}

export interface FreeRecallPlan extends PlanBase {
  condition_id: "free_recall";
  stage: "free_recall";
  items: Array<{ item_id: string; display_name: string }>;
}

export interface ValueRecallPlan extends PlanBase, ItemSpec {
  condition_id: "value_recall";
  stage: "value_recall";
  position: number;
  reward: number;
}

export type PhasePlan = EncodingPlan | DistractorPlan | DecisionPlan | FreeRecallPlan | ValueRecallPlan;

export interface RoundPlan {
  round_index: number;
  encoding: EncodingPlan[];
  distractor: DistractorPlan[];
  decision: DecisionPlan[];
  free_recall: FreeRecallPlan[];
  value_recall: ValueRecallPlan[];
}

function asRecord(value: unknown, name: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${name} must be a mapping`);
  }
  return value as Record<string, unknown>;
}

function asItems(value: unknown): ItemSpec[] {
  if (!Array.isArray(value)) throw new Error("item_bank must be a list");
  const required = [
    "item_id",
    "display_name",
    "color",
    "color_label",
    "color_hex",
    "category",
    "category_label"
  ];
  return value.map((entry, index) => {
    const raw = asRecord(entry, `item_bank[${index}]`);
    for (const key of required) {
      if (String(raw[key] ?? "").trim() === "") throw new Error(`item_bank[${index}].${key} is required`);
    }
    return Object.fromEntries(required.map((key) => [key, String(raw[key])])) as unknown as ItemSpec;
  });
}

export function stableSeed(...parts: unknown[]): number {
  let hash = 2166136261;
  const text = parts.map(String).join("|");
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function choose<T>(rng: PythonRandom, values: readonly T[]): T {
  if (values.length === 0) throw new Error("Cannot choose from an empty list");
  return values[rng.randBelow(values.length)];
}

function sample<T>(rng: PythonRandom, values: readonly T[], count: number): T[] {
  if (count > values.length) throw new Error("Sample exceeds population");
  return rng.shuffle([...values]).slice(0, count);
}

function combinations(n: number, k: number): number[][] {
  const output: number[][] = [];
  const current: number[] = [];
  function visit(start: number): void {
    if (current.length === k) {
      output.push([...current]);
      return;
    }
    for (let index = start; index <= n - (k - current.length); index += 1) {
      current.push(index);
      visit(index + 1);
      current.pop();
    }
  }
  visit(0);
  return output;
}

export function featureCounts(items: readonly ItemSpec[], field: "color" | "category"): number[] {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(item[field], (counts.get(item[field]) ?? 0) + 1);
  return [...counts.values()].sort((left, right) => left - right);
}

export function validItemSubsets(
  itemBank: readonly ItemSpec[],
  itemsPerRound: number,
  multiplicities: readonly number[]
): number[][] {
  const target = [...multiplicities].sort((left, right) => left - right).join(",");
  return combinations(itemBank.length, itemsPerRound).filter((indices) => {
    const items = indices.map((index) => itemBank[index]);
    return featureCounts(items, "color").join(",") === target && featureCounts(items, "category").join(",") === target;
  });
}

export function offerValue(
  items: ReadonlyArray<ItemSpec & { reward: number }>,
  dimension: "color" | "category",
  feature: string
): number {
  return items.filter((item) => item[dimension] === feature).reduce((sum, item) => sum + item.reward, 0);
}

function assignRewards(
  items: readonly ItemSpec[],
  rewardMin: number,
  rewardMax: number,
  history: Map<string, Set<number>>,
  rng: PythonRandom
): Array<ItemSpec & { reward: number }> {
  const positive = Array.from({ length: Math.max(0, rewardMax) }, (_, index) => index + 1).filter((value) => value >= rewardMin);
  const negative = Array.from({ length: Math.max(0, -rewardMin) }, (_, index) => rewardMin + index).filter((value) => value <= rewardMax && value < 0);
  if (positive.length < 3 || negative.length < 3) throw new Error("Reward range needs three positive and three negative values");

  for (let attempt = 0; attempt < 5000; attempt += 1) {
    const rewards = rng.shuffle([...sample(rng, positive, 3), ...sample(rng, negative, 3)]);
    if (items.some((item, index) => history.get(item.item_id)?.has(rewards[index]))) continue;
    const assigned = items.map((item, index) => ({ ...item, reward: rewards[index] }));
    const values = (["color", "category"] as const).flatMap((dimension) =>
      [...new Set(assigned.map((item) => item[dimension]))].map((feature) => offerValue(assigned, dimension, feature))
    );
    if (values.every((value) => value !== 0) && values.some((value) => value > 0) && values.some((value) => value < 0)) {
      return assigned;
    }
  }
  throw new Error("Unable to assign rewards under canonical constraints");
}

export function generateNbackPlan(options: {
  letters: readonly string[];
  nTrials: number;
  matchRate: number;
  matchKey: string;
  nonmatchKey: string;
  rng: PythonRandom;
  roundIndex: number;
}): DistractorPlan[] {
  const alphabet = [...new Set(options.letters.map((letter) => String(letter).toUpperCase()))];
  if (alphabet.length < 3) throw new Error("At least three distractor letters are required");
  const sequence: string[] = [];
  return Array.from({ length: options.nTrials }, (_, index) => {
    const isMatch = index >= 2 && options.rng.random() < options.matchRate;
    const forbidden = index >= 2 ? sequence[index - 2] : null;
    const letter = isMatch ? String(forbidden) : choose(options.rng, alphabet.filter((candidate) => candidate !== forbidden));
    sequence.push(letter);
    return {
      condition_id: isMatch ? "distractor_match" : "distractor_nonmatch",
      stage: "distractor",
      round_index: options.roundIndex,
      sequence_index: index + 1,
      letter,
      is_match: isMatch,
      correct_key: isMatch ? options.matchKey : options.nonmatchKey
    };
  });
}

export function generateSessionPlan(settings: SettingsView, participantId: unknown): RoundPlan[] {
  const itemBank = asItems(settings.item_bank);
  const itemsPerRound = Number(settings.items_per_round);
  const multiplicities = (settings.feature_multiplicities as unknown[]).map(Number);
  const subsets = validItemSubsets(itemBank, itemsPerRound, multiplicities);
  if (subsets.length === 0) throw new Error("No item subset satisfies the color and category multiplicities");

  const seed = stableSeed(settings.plan_seed, participantId, "feature-rich-episodic");
  const rng = new PythonRandom(seed);
  const itemUses = new Map(itemBank.map((item) => [item.item_id, 0]));
  const rewardHistory = new Map(itemBank.map((item) => [item.item_id, new Set<number>()]));
  const labels = asRecord(settings.feature_labels, "feature_labels");
  const totalRounds = Number(settings.total_rounds);
  const rounds: RoundPlan[] = [];

  for (let roundIndex = 1; roundIndex <= totalRounds; roundIndex += 1) {
    const scored = subsets.map((indices) => {
      const counts = indices.map((index) => itemUses.get(itemBank[index].item_id) ?? 0);
      return {
        max: Math.max(...counts),
        squareSum: counts.reduce((sum, count) => sum + count * count, 0),
        tie: rng.random(),
        indices
      };
    });
    scored.sort((left, right) => left.max - right.max || left.squareSum - right.squareSum || left.tie - right.tie);
    const selected = rng.shuffle(scored[0].indices.map((index) => ({ ...itemBank[index] })));
    const assigned = assignRewards(selected, Number(settings.reward_min), Number(settings.reward_max), rewardHistory, rng);
    for (const item of assigned) {
      itemUses.set(item.item_id, (itemUses.get(item.item_id) ?? 0) + 1);
      rewardHistory.get(item.item_id)?.add(item.reward);
    }

    const encoding: EncodingPlan[] = assigned.map((item, index) => {
      const foilPool = Array.from(
        { length: Number(settings.reward_max) - Number(settings.reward_min) + 1 },
        (_, offset) => Number(settings.reward_min) + offset
      ).filter((value) => value !== 0 && value !== item.reward);
      const foil = choose(rng, foilPool);
      const trueOnLeft = rng.randBelow(2) === 0;
      return {
        ...item,
        condition_id: "encoding",
        stage: "encoding",
        round_index: roundIndex,
        position: index + 1,
        attention_foil: foil,
        left_value: trueOnLeft ? item.reward : foil,
        right_value: trueOnLeft ? foil : item.reward,
        correct_key: String(trueOnLeft ? settings.left_key : settings.right_key),
        plan_seed: seed
      };
    });

    const featureOffers = (["color", "category"] as const).flatMap((dimension) =>
      [...new Set(assigned.map((item) => item[dimension]))].sort().map((feature) => ({ dimension, feature }))
    );
    rng.shuffle(featureOffers);
    const decision: DecisionPlan[] = featureOffers.slice(0, Number(settings.decisions_per_round)).map(({ dimension, feature }, index) => {
      const value = offerValue(assigned, dimension, feature);
      const dimensionLabels = asRecord(labels[dimension], `feature_labels.${dimension}`);
      return {
        condition_id: dimension === "color" ? "decision_color" : "decision_category",
        stage: "decision",
        round_index: roundIndex,
        position: index + 1,
        feature_dimension: dimension,
        feature,
        feature_label: String(dimensionLabels[feature]),
        offer_value: value,
        relevant_item_ids: assigned.filter((item) => item[dimension] === feature).map((item) => item.item_id),
        correct_key: String(value > 0 ? settings.accept_key : settings.reject_key)
      };
    });

    const distractorTrials = Math.max(3, Math.round(Number(settings.distractor_total_s) / Number(settings.distractor_trial_s)));
    const distractor = generateNbackPlan({
      letters: settings.distractor_letters as string[],
      nTrials: distractorTrials,
      matchRate: Number(settings.distractor_match_rate),
      matchKey: String(settings.nback_match_key),
      nonmatchKey: String(settings.nback_nonmatch_key),
      rng: new PythonRandom(stableSeed(seed, roundIndex, "distractor")),
      roundIndex
    });

    const freeRecall: FreeRecallPlan[] = [{
      condition_id: "free_recall",
      stage: "free_recall",
      round_index: roundIndex,
      items: assigned.map((item) => ({ item_id: item.item_id, display_name: item.display_name }))
    }];
    const valueRecall: ValueRecallPlan[] = rng.shuffle([...assigned]).map((item, index) => ({
      ...item,
      condition_id: "value_recall",
      stage: "value_recall",
      round_index: roundIndex,
      position: index + 1
    }));
    rounds.push({ round_index: roundIndex, encoding, distractor, decision, free_recall: freeRecall, value_recall: valueRecall });
  }
  return rounds;
}

export function parseRecalledValue(value: unknown): number | null {
  const text = String(value ?? "").trim().replace(/−/gu, "-");
  if (!/^[+-]?[1-9]$/u.test(text)) return null;
  const parsed = Number.parseInt(text, 10);
  return parsed >= -9 && parsed <= 9 && parsed !== 0 ? parsed : null;
}

export function parseFreeRecall(value: unknown): string[] {
  return String(value ?? "")
    .split(/[,，;；、]+/u)
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 6);
}
