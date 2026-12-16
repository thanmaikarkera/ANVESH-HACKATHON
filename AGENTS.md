# ANVESH collaboration rules
Status: proposed HC-00 handoff; product naming and visual identity not approved.
- Read README.md, shared/api-contract.md and docs/HANDOFF.md before editing.
- ChatGPT owns frontend/; Claude Code owns backend/ and backend tests. Shared contract changes require coordination. Do not edit the other assistant's files without explicit approval.
- Use feat/ui and feat/backend respectively, branched from the same initialized main. Fetch latest main before work; avoid force pushes. Open PRs; do not merge without team approval.
- Never commit secrets, .env, real user data, local databases, build output, dependencies or ZIP archives. Keep API keys server-side only.
- MVP first: profile setup, daily log, transparent calculations, summaries, recommendations and history. Treat name/city onboarding as a local demo profile, not authentication.
- Avoided emissions and removals are distinct; do not subtract hypothetical savings from actual emissions as if verified offsets. Label estimates and factor sources. Do not fabricate metrics or factor citations.
- Verify working behavior, including missing-key/offline fallback, invalid inputs and persistence. Report commit SHA, tests actually run, changed files, blockers and next actions. Keep branch-specific handoff notes in docs/ to avoid concurrent edits.
- No public deployment, purchases or final submission without approval.
