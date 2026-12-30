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

Run `Tools/benchmark.sh` separately from correctness tests. Compare like
measurements and record the platform, compiler, fixture and build configuration.
