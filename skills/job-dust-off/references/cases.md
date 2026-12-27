# Real cases

What we found when we looked, from `example-ml` (ml) and `example-legacy` (legacy), October to
December 2026. Read the group your job belongs to before you read its code. Numbers are copied from
each repo's notes; "expected" means nobody measured it.

**How much is usually there.** Doubling is common. Five times or more turned up where a job used one
process on a machine with many cores, or repeated work it did not need. Ten to twenty percent is
nearly always there.

## Preparing the work

| Job | What was wrong | Fix | Before, after |
| --- | -------------- | --- | ------------- |
| fs document splitter on the L4 | Its smoke was the whole job in 15 minutes, and it spent them copying 2,430 loose files, about one a second | Inputs packed; the smoke given the time the whole job needs | The last 3 GB in 96 s |
| The same job, preparing pages | Each half used one of 12 cores | Its sources shared over the cores | About 40 minutes expected, then 4; all 342 files identical |
| The same job, training | Every pass read the same files from disk again; the GPU about 25% busy | Files stay in memory after the first read | Gain not measured yet |
| legacy identity fill, scoring | One process over 303 independent sources: one core at 99%, GPU about 50% | Six workers, one source each | 288 to 1,630 documents a minute; GPU about 90% |
| fs crop vectors, November | Pictures prepared in the main process, GPU at about 60% | Six threads preparing ahead of the GPU | About 2.3x |
| fs picture crops | A slow image filter, cutting crops one at a time | The same pixels by a faster route | 13.0 s to 1.2 s for 1,078 crops |
| fs Drive check before OCR | Opened 963 guides one at a time, more than once | Open each once, 16 at a time | 20 minutes to about 2 |
| legacy edition select | Read every table for players already matched | Read them only for the rest | About 130 s to 7.6 s |
| fs swap judge | One rounding step sat a level too deep in a loop, so every group redid the whole source (found with `py-spy dump` when one worker ran on for minutes) | Move it out of the loop | 8.1 s to 0.08 s for 3,000 groups, same arrays; the gap grows with the source |
| legacy question scoring | The same names compared 1.86 million times | Remember answers within a document | 108 s to 38.5 s, same output |
| fs region training, preparing | Four processes with 6 math threads each on 12 cores fought over them, and a 768 x 768 sum was redone for every page of 70 rows | Threads times processes within the job's cores; sum 64 pages at a time | 330-450 s to 10 s a model, with the GPU idle; one small matrix step went from 18 ms to 0.09 ms |

## Batching

| Job | What was wrong | Fix | Before, after |
| --- | -------------- | --- | ------------- |
| fs PaddleOCR on the 5090 | The server read one picture at a time (found with `py-spy`) | A newer vLLM that batches them | 396 to 635 pages in 9 minutes |
| The same change on an L4 | That GPU was already 81% busy | | 0.57 to 0.60 pages a second |
| fs pair scorer | Five models each tokenized 913,319 rows on one thread, in batches of 64; 22% of rows were repeats | Tokenize once, score repeats once, fill batches by tokens | About 8 s to 6 s a model on 11,897 rows; no score moved by 0.01. Less than reading the code suggested: tokenizing was a second, and most of the gain is the repeats |

## Parallel

| Job | What was tried | What happened |
| --- | -------------- | ------------- |
| fs PaddleOCR on the 5090 | 4, 6, then 10 workers | 0.90, 1.02, then 0.35 pages a second: ten filled the host's memory |
| legacy model comparison | Five runs at once at 17 GiB each on 48 GB, planned as 6-8 GiB each | Nothing finished in an hour; two at a time was the fix |
| legacy corpus build | Several workers on a loaded archive drive | 190 s alone, 293 s and 498 s with workers |
| legacy route, scoring | Two workers | 205 s to 172 s on two sources, same output; start-up was most of it |

## Precision

| Job | What was wrong | Fix | Before, after |
| --- | -------------- | --- | ------------- |
| fs crop vectors, December | fp32, with two thirds of the memory free | bf16, averages in fp32 | About 76 to 146-194 blocks a second for the whole job; vectors match at 0.9998 on average |

## What did not help

- **Batching when the CPU is the limit.** legacy identity fill gained 12% from batching and nothing
  from batches of 128 over 32, which used nearly three times the memory. Workers gave 5x.
- **A busier GPU.** Two servers for PaddleOCR raised GPU use from 44% to 73% and finished no more
  pages. Judge by items a second.
- **Bigger picture batches.** The crop vectors ran the same at 32, 128 and 256.

## Resuming

- fs continuation scoring hit its time limit with 13 times more pairs than it was sized for, and had
  no way to resume. It now keeps finished parts and stops cleanly.
- fs region annotation resumed over 36 old parts after its code had changed, because the key covered
  the weights and not the code. Key finished parts on inputs, weights and code.
