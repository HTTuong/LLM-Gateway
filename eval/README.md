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
