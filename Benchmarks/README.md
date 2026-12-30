# Markdown benchmark history

## 30 December 2026 — initial baseline

MacBook Air M1, Darwin arm64, Swift 6.4.4, optimized native build. Synthetic
fixture v1, repeating two paragraphs with bold, Unicode and a hard break.
No concurrent builds or tests; system CPU was 71% idle before the run.
No thermal or performance warnings. Replaces the earlier concurrent-build
measurements.

| Input bytes | Iterations | Parse median / p95 | HTML median / p95 |
| ---: | ---: | ---: | ---: |
| 926 | 100 | 0.128 / 0.178 ms | 0.073 / 0.093 ms |
| 11,598 | 60 | 0.681 / 0.935 ms | 0.388 / 0.538 ms |
| 115,998 | 25 | 6.798 / 7.120 ms | 3.785 / 4.273 ms |

Peak process RSS: 8,290,304 bytes (7.91 MiB), including the benchmark harness.

## 30 December 2026 — streaming parser

Same host, compiler, fixture and optimized build; 82% CPU idle before the
run, no concurrent builds or tests, no thermal or performance warnings.
Direct HTML consumes the stream without constructing a document.

| Input bytes | Iterations | Parse median / p95 | HTML median / p95 | Direct HTML median / p95 |
| ---: | ---: | ---: | ---: | ---: |
| 926 | 100 | 0.102 / 0.144 ms | 0.061 / 0.086 ms | 0.146 / 0.207 ms |
| 11,598 | 60 | 0.608 / 0.790 ms | 0.360 / 0.473 ms | 0.869 / 1.131 ms |
| 115,998 | 25 | 6.058 / 6.243 ms | 3.576 / 3.752 ms | 8.656 / 8.846 ms |

Peak process RSS: 7,536,640 bytes (7.19 MiB), including the benchmark
harness, which now also measures direct rendering.

## 30 December 2026 — headings

Same host, compiler, fixture and optimized build; 78% CPU idle before the
run, no concurrent builds or tests, no thermal or performance warnings.
The original benchmark input is unchanged; the parser now also recognizes
heading boundaries, and the renderer finalizes the block's tag.

| Input bytes | Iterations | Parse median / p95 | HTML median / p95 | Direct HTML median / p95 |
| ---: | ---: | ---: | ---: | ---: |
| 926 | 100 | 0.105 / 0.148 ms | 0.073 / 0.104 ms | 0.162 / 0.229 ms |
| 11,598 | 60 | 0.647 / 0.817 ms | 0.443 / 0.566 ms | 1.001 / 1.271 ms |
| 115,998 | 25 | 6.362 / 7.124 ms | 4.409 / 4.810 ms | 10.004 / 10.723 ms |

Peak process RSS: 7,864,320 bytes (7.5 MiB), including the benchmark harness.

## 30 December 2026 — combined emphasis and strikethrough

Same host, compiler, fixture and optimized build; 66% CPU idle before the
run, no concurrent builds or tests, no thermal or performance warnings.
The parser now resolves nested inline delimiters within the current block.

| Input bytes | Iterations | Parse median / p95 | HTML median / p95 | Direct HTML median / p95 |
| ---: | ---: | ---: | ---: | ---: |
| 926 | 100 | 0.172 / 0.259 ms | 0.069 / 0.094 ms | 0.226 / 0.329 ms |
| 11,598 | 60 | 1.188 / 1.413 ms | 0.476 / 0.525 ms | 1.577 / 1.839 ms |
| 115,998 | 25 | 12.190 / 13.604 ms | 4.769 / 17.335 ms | 16.171 / 22.243 ms |

Peak process RSS: 8,028,160 bytes (7.66 MiB), including the benchmark harness.

## 30 December 2026 — nested lists

Same host, compiler, fixture and optimized build; 65% CPU idle before the
run, no concurrent builds or tests, no thermal or performance warnings.
The original fixture is unchanged and contains no lists, measuring the
cost of recognizing list boundaries in ordinary Markdown.

| Input bytes | Iterations | Parse median / p95 | HTML median / p95 | Direct HTML median / p95 |
| ---: | ---: | ---: | ---: | ---: |
| 926 | 100 | 0.103 / 0.124 ms | 0.037 / 0.043 ms | 0.133 / 0.172 ms |
| 11,598 | 60 | 1.280 / 1.741 ms | 0.455 / 0.525 ms | 1.659 / 2.241 ms |
| 115,998 | 25 | 13.584 / 14.581 ms | 4.701 / 5.242 ms | 17.075 / 20.716 ms |

Peak process RSS: 7,897,088 bytes (7.53 MiB), including the benchmark harness.

## 30 December 2026 — unified quote/list containers and rules

Same host, compiler, fixture and optimized build; 56% CPU idle before the
run, no concurrent builds or tests, no thermal or performance warnings.
The original fixture is unchanged, measuring general parser overhead.

| Input bytes | Iterations | Parse median / p95 | HTML median / p95 | Direct HTML median / p95 |
| ---: | ---: | ---: | ---: | ---: |
| 926 | 100 | 0.140 / 0.181 ms | 0.048 / 0.065 ms | 0.170 / 0.233 ms |
| 11,598 | 60 | 1.264 / 1.283 ms | 0.443 / 0.454 ms | 1.620 / 1.633 ms |
| 115,998 | 25 | 12.448 / 12.696 ms | 4.343 / 4.439 ms | 15.911 / 16.210 ms |

Peak process RSS: 7,815,168 bytes (7.45 MiB), including the benchmark harness.

## 30 December 2026 — inline links and automatic URLs

Same host, compiler, fixture and optimized build; 57% CPU idle before the
run, no concurrent builds or tests, no thermal or performance warnings.
The original fixture is unchanged. This run had more background context
switches than the preceding measurement, so timings are indicative.

| Input bytes | Iterations | Parse median / p95 | HTML median / p95 | Direct HTML median / p95 |
| ---: | ---: | ---: | ---: | ---: |
| 926 | 100 | 0.210 / 0.349 ms | 0.064 / 0.123 ms | 0.264 / 0.435 ms |
| 11,598 | 60 | 1.455 / 1.614 ms | 0.439 / 0.462 ms | 1.830 / 1.981 ms |
| 115,998 | 25 | 14.739 / 16.020 ms | 4.464 / 4.937 ms | 18.582 / 19.925 ms |

Peak process RSS: 8,011,776 bytes (7.64 MiB), including the benchmark harness.

## 30 December 2026 — inline and fenced code

Same host, compiler, fixture and optimized build; 81% CPU idle before the
run, no concurrent builds or tests, no thermal or performance warnings.
The unchanged fixture measures ordinary Markdown overhead, not highlighting.

| Input bytes | Iterations | Parse median / p95 | HTML median / p95 | Direct HTML median / p95 |
| ---: | ---: | ---: | ---: | ---: |
| 926 | 100 | 0.218 / 0.302 ms | 0.064 / 0.087 ms | 0.268 / 0.365 ms |
| 11,598 | 60 | 1.495 / 1.571 ms | 0.432 / 0.456 ms | 1.840 / 1.922 ms |
| 115,998 | 25 | 15.011 / 15.768 ms | 4.328 / 4.561 ms | 18.462 / 19.375 ms |

Peak process RSS: 8,388,608 bytes (8 MiB), including the benchmark harness.

## 30 December 2026 — optional-header tables

Same host, compiler, fixture and optimized build; 90% CPU idle before the
run, no concurrent builds or tests, no thermal or performance warnings.
The unchanged fixture measures ordinary Markdown overhead, not table rendering.

| Input bytes | Iterations | Parse median / p95 | HTML median / p95 | Direct HTML median / p95 |
| ---: | ---: | ---: | ---: | ---: |
| 926 | 100 | 0.219 / 0.331 ms | 0.064 / 0.087 ms | 0.254 / 0.368 ms |
| 11,598 | 60 | 1.511 / 1.561 ms | 0.434 / 0.446 ms | 1.859 / 1.890 ms |
| 115,998 | 25 | 15.109 / 15.908 ms | 4.336 / 4.543 ms | 18.630 / 19.273 ms |

Peak process RSS: 8,470,528 bytes (8.08 MiB), including the benchmark harness.

## 30 December 2026 — footnotes

Same host, compiler, fixture and optimized build; 87% CPU idle before the
run, no concurrent builds or tests, no thermal or performance warnings.
The unchanged fixture measures ordinary Markdown overhead, not resolving footnotes.

| Input bytes | Iterations | Parse median / p95 | HTML median / p95 | Direct HTML median / p95 |
| ---: | ---: | ---: | ---: | ---: |
| 926 | 100 | 0.127 / 0.131 ms | 0.036 / 0.037 ms | 0.156 / 0.160 ms |
| 11,598 | 60 | 1.575 / 1.587 ms | 0.443 / 0.449 ms | 1.939 / 1.974 ms |
| 115,998 | 25 | 15.607 / 16.370 ms | 4.381 / 4.594 ms | 19.115 / 20.493 ms |

Peak process RSS: 8,421,376 bytes (8.03 MiB), including the benchmark harness.

## 30 December 2026 — reference links

Same host, compiler, fixture and optimized build; 87% CPU idle before the
run, no concurrent builds or tests, no thermal or performance warnings.
The unchanged fixture measures ordinary Markdown overhead, not resolving references.

| Input bytes | Iterations | Parse median / p95 | HTML median / p95 | Direct HTML median / p95 |
| ---: | ---: | ---: | ---: | ---: |
| 926 | 100 | 0.232 / 0.384 ms | 0.065 / 0.107 ms | 0.283 / 0.466 ms |
| 11,598 | 60 | 1.671 / 1.700 ms | 0.459 / 0.469 ms | 2.036 / 2.059 ms |
| 115,998 | 25 | 15.926 / 16.280 ms | 4.367 / 4.447 ms | 19.431 / 19.829 ms |

Peak process RSS: 8,732,672 bytes (8.33 MiB), including the benchmark harness.

Run `Tools/benchmark.sh` separately from correctness tests. Compare like
measurements and record the platform, compiler, fixture and build configuration.

## 30 December 2026 — PackdownJS baseline and simplification

Node v23.7.0 on Darwin arm64, using the minified deployable module. Build with
`Tools/build-js.sh`, then run `node Benchmarks/javascript.mjs` separately from
builds and tests. `PACKDOWN_JS_BUNDLE` selects a candidate module for comparison.
The first three fixtures match the Swift benchmark; the fourth includes
references, footnotes, tables, lists and code. RSS includes the Node runtime.

Baseline (89% CPU idle, no concurrent builds):

| Input bytes | Iterations | Median / p95 |
| ---: | ---: | ---: |
| 926 | 200 | 0.115 / 0.316 ms |
| 11,598 | 100 | 1.264 / 1.557 ms |
| 115,998 | 40 | 12.907 / 13.862 ms |
| 32,248 mixed | 60 | 5.438 / 6.087 ms |

Paired measurement (87% CPU idle, no concurrent builds):

| Input bytes | Before median / p95 | Simplified median / p95 |
| ---: | ---: | ---: |
| 926 | 0.120 / 0.346 ms | 0.107 / 0.238 ms |
| 11,598 | 1.149 / 1.459 ms | 1.146 / 1.471 ms |
| 115,998 | 12.395 / 13.069 ms | 12.865 / 14.115 ms |
| 32,248 mixed | 5.419 / 5.821 ms | 5.549 / 6.355 ms |

Minified bundle: 15,933 → 14,884 bytes; gzip: 6,609 → 6,491 bytes. Kept the
shared link scanner, one container-prefix scan per line and simpler inline
value events. More aggressive minification and compression produced only
modest additional savings; no extra tooling or obscure tokenization retained.
