# Policies

This directory holds the current rules that future work must continue to enforce.

Name each file `<NNNN>-<slug>.md`, using the next four-digit number and a kebab-case slug. Required frontmatter is `id: policy.<NNNN>`, `title`, and `status`; optional `established-by` names the proposal that introduced the policy. The lifecycle is `draft` → `active`. When an agreed rule changes, revise its file and keep its ID. When it no longer applies, delete the file after repairing links to it, and never reuse its number.

A policy set by a pull request without a proposal names that pull request in a prose line under its title instead of in `established-by`.
