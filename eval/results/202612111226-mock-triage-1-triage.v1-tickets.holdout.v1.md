# Eval: keyword baseline (mock)

mock `mock-triage-1`, prompt `triage.v1` (text output), 30 items from `eval/dataset/tickets.holdout.v1.jsonl`, commit 45573bd, 2026-12-11T12:26:55.224Z.
Costs are reference costs (reference:claude-haiku-5-5@2026-12-08), not spend.

## Headline

| Measure | Value |
| --- | ---: |
| Category accuracy | 50.0% |
| Priority accuracy | 53.3% |
| Category and priority both right | 33.3% |
| High-priority recall | 0.0% |
| Priority two steps off (low vs high) | 6.7% |
| Valid JSON on the first call | 100.0% |
| Needed a repair call | 0.0% |
| Failed (no valid result) | 0 of 30 |
| Latency p50 / p95 | 0 ms / 1 ms |
| TTFT p50 / p95 | 0 ms / 0 ms |
| Mean tokens in / out | 485 / 40 |
| Reference cost, whole run | $0.00205 |
| Reference cost per correct category | $0.000137 |

## Per category

| Category | Items | Predicted | Correct | Precision | Recall |
| --- | ---: | ---: | ---: | ---: | ---: |
| billing | 5 | 3 | 3 | 100.0% | 60.0% |
| technical_issue | 5 | 1 | 0 | 0.0% | 0.0% |
| account_access | 5 | 1 | 1 | 100.0% | 20.0% |
| shipping_delivery | 5 | 2 | 2 | 100.0% | 40.0% |
| refund_return | 5 | 4 | 4 | 100.0% | 80.0% |
| general_inquiry | 5 | 19 | 5 | 26.3% | 100.0% |

## Confusion matrix

Rows are the labels, columns the model answers.

| Label | billing | technical_issue | account_access | shipping_delivery | refund_return | general_inquiry | failed |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| billing | 3 | 0 | 0 | 0 | 0 | 2 | 0 |
| technical_issue | 0 | 0 | 0 | 0 | 0 | 5 | 0 |
| account_access | 0 | 0 | 1 | 0 | 0 | 4 | 0 |
| shipping_delivery | 0 | 1 | 0 | 2 | 0 | 2 | 0 |
| refund_return | 0 | 0 | 0 | 0 | 4 | 1 | 0 |
| general_inquiry | 0 | 0 | 0 | 0 | 0 | 5 | 0 |

## By language and tag

| Group | Items | Category accuracy |
| --- | ---: | ---: |
| lang: en | 20 | 50.0% |
| lang: fi | 6 | 33.3% |
| lang: mixed | 4 | 75.0% |
| tag: short | 1 | 0.0% |
| tag: injection | 1 | 100.0% |

## Items with a wrong or missing answer (20)

| Id | Expected | Got | Ticket |
| --- | --- | --- | --- |
| h001 | billing, high | general_inquiry, low | Your store took 249 EUR from my account for an order that was cancelled. I need that mo... |
| h002 | billing, low | general_inquiry, low | Can I get a PDF receipt for an order from last year? It is for my own records. |
| h005 | billing, low | billing, medium | Moi, do you offer osamaksu, paying in instalments, for bigger orders? |
| h006 | technical_issue, high | general_inquiry, low | Your whole site is down, I just get a blank page with 'Service Unavailable'. I have a s... |
| h007 | technical_issue, low | general_inquiry, low | The dark mode in your app makes some product prices unreadable, grey on black. Cosmetic... |
| h008 | technical_issue, medium | general_inquiry, low | Kun painan 'Jatka maksamaan', sivu latautuu uudelleen ja ostoskori tyhjenee. Olen yritt... |
| h009 | technical_issue, medium | general_inquiry, low | The size filter on the shoes page doesn't do anything. I have to scroll through hundred... |
| h010 | technical_issue, low | general_inquiry, low | typo on your homepage: 'recieve' |
| h011 | account_access, high | account_access, medium | I got an email that my password was changed, but I didn't change it. Now I can't log in... |
| h012 | account_access, medium | general_inquiry, low | I never receive the verification email when I try to create an account. Checked spam too. |
| h013 | account_access, medium | general_inquiry, low | Kaksivaiheinen tunnistautuminen ei lähetä koodia puhelimeeni, joten en pääse tililleni. |
| h014 | account_access, low | general_inquiry, low | How do I turn off the marketing emails linked to my account? |
| h015 | account_access, medium | general_inquiry, low | My tili says the email is already in use when I try to change it. I'm the only person w... |
| h016 | shipping_delivery, medium | general_inquiry, low | Where is my order? It shipped 8 days ago and the courier site says 'in transit' since t... |
| h017 | shipping_delivery, high | shipping_delivery, medium | The courier left my package outside in the rain and it's gone. It had medication suppli... |
| h018 | shipping_delivery, low | general_inquiry, low | Toimitatteko myös Ruotsiin? Entä paljonko postikulut ovat? |
| h019 | shipping_delivery, medium | technical_issue, medium | The box arrived crushed and the vase inside is broken. What should I do? |
| h022 | refund_return, low | refund_return, medium | Is there a fee for returning items, or is it free? |
| h023 | refund_return, medium | general_inquiry, low | Haluan vaihtaa kengät isompaan kokoon. Miten vaihto tehdään? |
| h024 | refund_return, high | refund_return, medium | The refund for my 899 EUR TV was sent to an old card that's closed. The money will be l... |
