# Security policy

## Reporting a vulnerability

Please **do not open a public issue** for a security problem.

Report it privately through GitHub:
[Report a vulnerability](https://github.com/barynt-dev/barynt-web/security/advisories/new).
Only the maintainers can see the report.

Include what you found, how to reproduce it, which version it affects (shown in
the sidebar under your name) and, if you can, what an attacker could do with it.
English or German, whichever is easier for you.

## What happens next

| Step                                                          | When                                                                                              |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| We confirm we got your report                                 | within **5 working days**                                                                         |
| We tell you how serious we think it is and what we plan to do | within **14 working days**                                                                        |
| A fix ships                                                   | critical and high: in the next patch release, as soon as it is ready; lower: in a regular release |

Working days are Monday to Friday. Barynt is a small project. If we need longer for a step, we tell you why instead of
going quiet.

We work on the fix with you in the private advisory. Once a release with the fix
is out, we publish the advisory (with a CVE where it applies) and, if you want
that, credit you there and in the release notes. Please keep the problem to
yourself until then. If we miss the times above by a lot and don't answer, you
may disclose it after 90 days.

## Which versions get fixes

The **latest release** only. Security fixes ship as a new patch release
(`x.y.z`); `barynt upgrade` or a new image tag brings them in. Please update
before you report, and say so if the problem is still there.

## What is in scope

Barynt itself: the app, the REST API, the MCP server, the installer, the Docker
image and the Helm chart. Problems in a dependency are best reported to that
project; if Barynt uses it in a way that makes it exploitable, tell us.

Every Barynt installation also serves this contact as
[`/.well-known/security.txt`](https://www.rfc-editor.org/rfc/rfc9116). Problems
with one particular installation (its server, its configuration) belong to
whoever runs it; an operator can add their own contact there with
`SECURITY_CONTACT`.
