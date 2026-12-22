# What usually slows a job, and the usual fix

Most common first. The signs are what you see in the telemetry and timers; the code tells you
which one it is.

## The GPU waits

| Sign | Usual cause | Usual fix |
| ---- | ----------- | --------- |
| GPU use is choppy, one CPU core near 100% | One thread reads, prepares, sends and collects | Prepare batches in threads or processes, a few ahead, in a bounded queue |
| GPU idle for minutes, then busy, once per fold or model | The same tokenizing or loading repeated for each | Prepare once, reuse for every fold; check that they really share the tokenizer and settings |
| GPU busy but low, many short items | Fixed small batches (32 or 64 rows whatever their length) | Sort by length and fill batches to a token budget, so short rows go in larger groups |
| A pause after every batch | Each answer is copied back before the next batch starts (`.cpu()`, `.item()`) | Keep answers on the GPU and copy them at the end or in chunks; pin memory and send without blocking |
| Many idle cores while preparation is the slow part | Parallel tokenizing switched off, or a fixed worker count | `TOKENIZERS_PARALLELISM=true` when nothing forks after it; size pools with `host_core.pool_size` |
| Reads show up in every batch | Small files or whole tables read one at a time | Read in larger pieces, only the columns needed, from the local disk |
| Gaps between jobs | Each waits for a person to start the next | Queue it behind the current one |

## The GPU is busy, but slowly

| Sign | Usual cause | Usual fix |
| ---- | ----------- | --------- |
| High GPU use, much memory free, fp32 | Precision never revisited | bf16 for scoring and encoding; take means and softmax in fp32 |
| Same input scored again and again | Exact repeats in the rows | Score each distinct input once and hand the answer back to every row |
| Long padding | Batches in file order | Group by length |
| Folds or sources one after another with memory to spare | Written as a loop | Two at a time if memory and the GPU allow; measure, since two can be slower than one |
| Work whose inputs did not change | No reuse key | Key finished parts by content and skip them |

## CPU jobs

One core busy on a many-core machine is the common case. Split by source or file, keep each worker's
memory flat, and give the library threads and the workers separate shares of the cores so that they
don't multiply.

## An example

Two jobs in football-scans, 2026-12-22, both green and both reused from the month before:

- **Crop vectors.** The GPU was 87% busy, which looked fine. It ran in fp32 with a third of the
  memory. A two-minute test on 2,034 crops: 105 a second in fp32, 263 in bf16, vectors matching at
  0.9998 on average; batches of 32, 128 and 256 made no difference. Restarted part way, the whole job went from 76
  to about 196 blocks a second in its first minutes. GPU use then fell to about 50%, because the CPU
  side had become the slow part: the next thing to fix.
- **Pair scores.** Five models scored the same 913,319 rows. Each one tokenized every row again, on
  one thread, while the GPU waited; batches held 64 rows although half the rows were under 160
  characters; and 22% of the rows were exact repeats. Reading the code found all of it before the
  job ran.
