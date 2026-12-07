# Example APIWatch GitOps Repository

This directory demonstrates a complete GitOps monitoring repository:

- `apiwatch.yml`: Declarative monitoring configuration with JSON Schema header for VS Code / JetBrains autocomplete.
- `.github/workflows/apiwatch-sync.yml`: Runs `validate` + `plan` on PRs (posting the diff as a PR comment) and `apply` + `deploy-marker` on merge to `main`.
