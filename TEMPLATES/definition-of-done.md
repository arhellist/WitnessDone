# Definition of Done (прогон)

| Версия фабрики | Дополнительно к VerificationTax |
|----------------|----------------------------------|
| 1.31.1 | Реестр гейтов `verify-gates/` ≡ help; акты `schema_version: 1` без assurance |
| 1.32.0 | `assurance.enabled`, mutation в `pre_ci`, `sp session start` builder, `sp status` assurance |
| 1.33.0 | VC, challenge, independence, `sp oracles seal` / `sp challenge seal` |
| 1.34.0 | `PROPERTIES` + гейт properties |
| 1.35.0 | `Dxx.monitor-trace.json` + runtime-monitors |
| 1.36.0 | `sp-verify --gate assurance` → `OUTPUT/assurance/ASSURANCE-release.json` |
| 1.37.0 | опциональный `--gate semantic-judge` |