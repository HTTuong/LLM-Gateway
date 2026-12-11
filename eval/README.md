# Eval

Measures how well a model and prompt version triage support tickets, through the same pipeline the gateway uses: prompt rendering, the model call, schema validation, one repair call and retries. The response cache is off, so every item reaches the model.

## Dataset

`dataset/tickets.v1.jsonl` has 70 tickets for an online store, one JSON object per line:

| Field      | Meaning                                                                    |
| ---------- | -------------------------------------------------------------------------- |
| `id`       | Stable id, `t001` to `t070`.                                               |
| `lang`     | `en` (51), `fi` (13) or `mixed` (6, English and Finnish in one ticket).    |
| `category` | The expected category, 11 or 12 tickets each.                              |
| `priority` | The expected priority: 27 low, 31 medium, 12 high.                         |
| `tags`     | `injection` (5), `ambiguous` (5), `multi-issue` (2), `short` (3), or none. |
| `ticket`   | The ticket text.                                                           |

The tickets are synthetic, written for this project, and labeled by hand with the rules in `prompts/triage.v1.md`. A multi-issue ticket is labeled with the issue the customer calls the main one. Injection tickets carry a real request after the injection attempt and are labeled by that request. With 70 items, one ticket moves accuracy by 1.4 points, so differences of a few points between runs are within noise.

## Running

```sh
# Keyword baseline, no model needed
npm run eval -- run --provider mock --model mock-triage-1 --label "keyword baseline (mock)"

# A local model through Ollama
npm run eval -- run --provider ollama --model qwen2.5:3b --prompt triage.v1

# Rebuild results/README.md, the comparison table of every saved run
npm run eval -- summary
```

Options: `--limit N` for a quick partial run, `--no-save` to only print, `--min-category-accuracy 0.7` to exit with an error below a threshold (CI uses this with the mock provider as a smoke test), `--dataset FILE` and `--out DIR`.

Each run writes a JSON file with every item result and a Markdown report: headline measures, precision and recall per category, a confusion matrix, accuracy by language and tag, and the tickets that were answered wrongly.

## Measures

- **Category accuracy, priority accuracy, both right**: over every item; an item without a valid answer counts as wrong.
- **High-priority recall**: of the tickets labeled high, the share the model also marked high. Missing these is the costly mistake.
- **Valid JSON on the first call** and **needed a repair call**: how often the schema check passed without help.
- **Latency and TTFT p50/p95**: answered items only, interpolated like Postgres `percentile_cont`.
- **Reference cost per correct category**: the run's reference cost divided by the number of right categories. Reference cost uses the list price in `config/models.json`; a local model costs nothing to run.

## Findings (2026-12-11)

Runs on an 8 GB Apple M1 with Ollama, temperature 0 and seed 42, one run per setting. Every number is in [`results/README.md`](results/README.md), and each run's report lists the tickets it got wrong. Main set is 70 tickets, holdout 30.

| Model and prompt | Category, main / holdout | Priority, main / holdout | High-priority recall, main / holdout | Failed (main) | p95 latency (main) |
| ---------------- | ------------------------ | ------------------------ | ------------------------------------ | ------------- | ------------------ |
| Keyword baseline | 74.3% / 50.0%            | 67.1% / 53.3%            | 41.7% / 0%                           | 0             | 0 ms               |
| qwen2.5:3b, v1   | 70.0% / 70.0%            | 67.1% / 56.7%            | 83.3% / 100%                         | 2             | 4463 ms            |
| qwen2.5:3b, v2   | 70.0% / 70.0%            | 70.0% / 56.7%            | 83.3% / 100%                         | 0             | 2888 ms            |
| qwen2.5:3b, v3   | 77.1% / 76.7%            | 81.4% / 86.7%            | 83.3% / 100%                         | 0             | 2451 ms            |
| qwen2.5:3b, v4   | 80.0% / 80.0%            | 80.0% / 86.7%            | 58.3% / 60.0%                        | 0             | 2568 ms            |
| qwen2.5:1.5b, v2 | 77.1% / 73.3%            | 51.4% / 50.0%            | 75.0% / 60.0%                        | 0             | 1455 ms            |
| qwen2.5:1.5b, v4 | 84.3% / 80.0%            | 54.3% / 50.0%            | 100% / 100%                          | 0             | 2027 ms            |

1. **Constrained output removes failures at no accuracy cost.** v2 is v1 with `json_schema` output and nothing else. Failed tickets went from 2 to 0 (main) and 1 to 0 (holdout), valid JSON on the first call from 95.7% to 100%, and p95 latency from 4.5 s to 2.9 s, because the slow tail was the broken replies and their repair calls. Accuracy did not change.
2. **qwen2.5:3b never chose `shipping_delivery` with v1 or v2** (0 of 12 main, 0 of 5 holdout); it answered `refund_return` instead. The rules in v3 recovered 4 of 12 and moved most of the rest to `billing`; the examples in v4 recovered 8 of 12 and 4 of 5. qwen2.5:1.5b got all 12 right with every prompt, so this is a blind spot of the 3b model, not of the labels.
3. **The priority rubric is the largest gain.** v1 and v2 rated most concrete order and account problems as low. v3 raised priority accuracy from 70.0% to 81.4% (main) and from 56.7% to 86.7% (holdout), keeping high-priority recall.
4. **Examples trade urgent tickets for categories.** v4 adds 3 points of category accuracy over v3, but its high-priority recall falls to 58.3% (main) and 60% (holdout): it misses urgent tickets, the costliest mistake. It also doubles the prompt (856 against 437 input tokens with v2), so reference cost per correct item rises by about 45%.
5. **The smaller model classifies, the larger one prioritizes.** qwen2.5:1.5b matches or beats 3b on category at about half the latency, but its priority accuracy stays near 50%: it marks many tickets high.
6. **The keyword baseline shows why the holdout set exists.** It scores 74.3% on the main set, whose tickets were written while its keywords were, but 50% on the holdout set.

**Recommendation:** qwen2.5:3b with triage.v3, the default prompt since this eval. It has no failures, the best priority accuracy, and keeps high-priority recall. Use v4 only if the category matters more than catching urgent tickets.

**Limits of this eval.** One ticket moves the main set by 1.4 points and the holdout by 3.3, so gaps of a few points are noise. One person wrote and labeled every ticket. The holdout tickets were written before v3 and v4, but the v3 rules came from reading the v1 and v2 errors on both sets, so the holdout set is not fully blind. Each setting ran once at temperature 0.
