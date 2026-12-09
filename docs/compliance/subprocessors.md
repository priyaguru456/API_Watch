# Subprocessor List (Template)

> **Template Notice:** Replace bracketed placeholders (`[ ... ]`) with your production vendor details, regions, and legal entity information prior to publishing to customers.

**Last Updated:** `[YYYY-MM-DD]`

APIWatch engages the following subprocessors to deliver, host, and support the platform.

| Subprocessor Name                                            | Purpose / Service                                                 | Data Processed                                   | Hosting Region(s)              | Status                |
| ------------------------------------------------------------ | ----------------------------------------------------------------- | ------------------------------------------------ | ------------------------------ | --------------------- |
| `[Cloud Infrastructure Provider, e.g. AWS / GCP]`            | Core compute, PostgreSQL, Redis, object storage                   | All customer-configured data, telemetry, backups | `[e.g. us-east-1 / eu-west-1]` | `[Active / Template]` |
| `[Transactional Email Provider, e.g. Postmark / SES]`        | Account verification, password resets, deletion & security alerts | User email addresses, notification metadata      | `[e.g. US / EU]`               | `[Active / Template]` |
| `[Error & Infrastructure Monitoring, e.g. Sentry / Datadog]` | Application reliability and error diagnostics                     | Scrubbed error traces (no customer secrets)      | `[e.g. US / EU]`               | `[Active / Template]` |
| `[Payment Processor, e.g. Stripe]`                           | Billing, invoicing, subscription management                       | Billing contact name, email, payment tokens      | `[Global]`                     | `[Active / Template]` |
| `[Optional AI Provider, e.g. Google Gemini / OpenAI]`        | AI Copilot & postmortem drafting (only when `aiOptIn = true`)     | Redacted incident & telemetry summaries          | `[e.g. US]`                    | `[Opt-in Only]`       |

## Compliance & Certifications Status

- **SOC 2 Type II:** Planned
- **ISO 27001:** Planned
- **SAML / Enterprise SSO:** Planned
