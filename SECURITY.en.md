<p align="right">
  <a href="SECURITY.md">简体中文</a> · <strong>English</strong>
</p>

# Security Policy

Do not disclose unpatched security vulnerabilities, credentials, tokens (such as
`UMEDA_RELAY_SECRET` or OAuth secrets), or directly exploitable details in
public issues, pull requests, or discussions.

## Reporting a vulnerability

Please use GitHub's private vulnerability reporting form:

<https://github.com/Asong6824/umeda-public/security/advisories/new>

## What to include

Please provide as much of the following as possible:

- affected version or commit;
- affected platform (macOS / Windows / Linux / iOS / Android / Cloudflare Worker) and configuration;
- reproduction steps, a minimal PoC, or redacted logs (remove all secrets and personal data);
- potential impact, exploitation requirements, and suggested mitigation.

## Contributor notes

- Do not put real user data, access tokens, private keys, relay secrets, or personal domains in issues, test fixtures, or commits.
- Use public GitHub Issues for ordinary bugs, documentation improvements, and feature requests.
