# What usually slows a job, and the usual fix

Most common first. The signs are what you see in the telemetry and timers; the code tells you
which one it is.

## Nothing has started yet

| Sign | Usual cause | Usual fix |
| ---- | ----------- | --------- |
| Minutes of `fetched ...` lines before the first step | Every input is fetched whole, whoever reads it first | `later` for what the first step does not read, `only` for the part that is read |
| Files copy at about one a second | Thousands of loose small files; each costs a round trip | Pack them where they are written: Parquet, tar shards, or `"pack": true` |
| The smoke is cut off before its real work | The smoke is the whole job with a shorter clock | A sample: `modes.smoke.env`, one shard through `only`, or `$JOB_MODE` |
| A whole corpus unpacked to read a few sources | The job copies a folder because it can | Read the shard, row group or source it needs |

## The GPU waits

| Sign | Usual cause | Usual fix |
| ---- | ----------- | --------- |
| GPU use is choppy, one CPU core near 100% | One thread reads, prepares, sends and collects | Prepare batches in threads or processes, a few ahead, in a bounded queue |
| GPU idle for minutes, then busy, once per fold or model | The same tokenizing or loading repeated for each | Prepare once, reuse for every fold; check that they really share the tokenizer and settings |
| GPU busy but low, many short items | Fixed small batches (32 or 64 rows whatever their length) | Sort by length and fill batches to a token budget, so short rows go in larger groups |
| A pause after every batch | Each answer is copied back before the next batch starts (`.cpu()`, `.item()`) | Keep answers on the GPU and copy them at the end or in chunks; pin memory and send without blocking |
| Many idle cores while preparation is the slow part | Parallel tokenizing switched off, or a fixed worker count | `TOKENIZERS_PARALLELISM=true` when nothing forks after it; size pools with `host_core.pool_size` |
| All cores near 100%, GPU idle, a small step hundreds of times too slow | Several processes, each with its own math threads (`OMP_NUM_THREADS`), more than the cores | Threads times processes within the job's cores |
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

One core busy on a many-core machine is the common case. When one worker runs on long after
the rest, look at what it is doing (`py-spy dump --pid`): work inside a loop that belongs outside it grows
with the square of the input, and a small smoke hides it. Split by source or file, keep each worker's
memory flat, and give the library threads and the workers separate shares of the cores so that they
don't multiply.

Real jobs with their numbers: [cases.md](cases.md).
