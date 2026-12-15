# Challenge artifact (D{{NN}})

Контрпример от verifier. Публикуется в `counterexample_ref`; sidecar — `sp challenge seal`.

| Поле | Значение |
|------|----------|
| outcome | `axx_too_weak` \| `defect_open` \| `pass` |
| counterexample_ref | путь к артефакту |
| challenge_score | 0…1 |

`defect_open` → `tax_pass: false`. `axx_too_weak` при pass spec усиливает challenge component.