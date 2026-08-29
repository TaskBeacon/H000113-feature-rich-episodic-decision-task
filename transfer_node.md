# T000113 → H000113 transfer note

## Source of truth

`T000113-feature-rich-episodic-decision-task` is canonical. This browser package was created only after the Python build, QA/simulation gates, and plot review were green.

## Alignment matrix

| Contract | Python canonical | Browser companion | Status |
|---|---|---|---|
| Identity | `feature-rich-episodic-decision-task`, T000113 | same slug/title, H000113 | aligned |
| Round structure | 5 independent rounds | same | aligned |
| Item space | 4 colors × 4 categories, 16 concrete items | same OpenMoji assets and labels | aligned |
| Round sampling | six items; 3/2/1 multiplicities in both dimensions | same constraints | aligned |
| Rewards | three positive, three negative, non-zero −9…+9; no repeated reward per recurring item | same constraints | aligned |
| Encoding | item 1 s → item + reward 6 s → F/J check 3 s | same | aligned |
| Distractor | 90 s 2-back, 1.5 s/letter; F non-match/J match | same 60-letter schedule | aligned |
| Decision | six feature cues, 7.5 s; F accept/J reject; no feedback | same | aligned |
| Decision value | sum rewards for all items matching the cued color/category | same pure helper | aligned |
| Decision score | accepted offer adds true value; rejected/timed-out offer adds zero | same; running round/session score in reduced rows | aligned |
| Free recall | six simultaneous text boxes, self-paced | one self-paced comma-separated field, capped at six parsed items | intentional web UI difference |
| Value recall | item + signed numeric field, 15 s | same | aligned |
| Reduced data | one row per encoding, letter, decision, free recall, or value probe | same 395-row meaning | aligned |
| Raw data | PsychoPy/PsyFlow stage events | shared browser stage events | semantic alignment |

## Intentional browser-only differences

- The shared `psyflow-web` shell owns registration, fullscreen/lifecycle behavior, responsive rendering, key normalization, and result downloads.
- The current shared editable-text stage returns one textbox value. Free recall therefore uses one wide comma-separated input rather than six simultaneous inputs; the task still stores up to six ordered response strings and their non-empty count.
- The shared browser `PythonRandom` implementation and a browser-safe participant seed hash replace Python's BLAKE2-based seed derivation. Plans remain deterministic per participant and enforce the identical balancing/reward constraints, but exact item draws need not match across runtimes.
- Lifecycle and phase-instruction screens are compiled into the first/last logical trials and are excluded from extra reduced rows.

These differences affect delivery mechanics and deterministic draw identity, not the cognitive manipulation, timing, response semantics, scoring, or downstream interpretation.

## Validation record

Validated on 2026-08-29:

- isolated task TypeScript compilation: PASS;
- task-local generator and compile-contract tests: 7/7 PASS;
- TAPS web contract: 5 PASS, 0 WARN, 0 FAIL;
- isolated shared-runner production build with H000113 discovered: PASS (116 HTML tasks);
- production asset audit: all concrete-item images are Vite-hashed assets; the inspected image loaded at its native 618 × 618 resolution;
- visual browser run: Chinese instructions, colored item card, pictogram, and signed reward rendered at the intended scale;
- response browser run: one 2-back non-match hit (`F`) and one deliberate non-match error (`J`) were preserved in an 8-row interrupted reduced export;
- result panel: 8 reduced logical rows, 30 raw stage rows, and raw JSONL/reduced CSV/reduced JSON controls present;
- final browser console audit: no warnings or errors.

The in-app browser backend did not surface its blob download as a capturable download event, but the result panel produced the complete reduced JSON preview and all three standard shared-runner export controls. No task-local export implementation was added; export mechanics remain owned by `psyflow-web`.
