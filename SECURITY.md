# Security policy

## Supported versions

Only the latest release of the Kwikset integration receives security fixes. Update
the integration from Gladys before reporting a problem.

## Reporting a vulnerability

Please do **not** report a security problem in a public issue, pull request or
forum post.

Report it privately through GitHub: open the [Security tab](https://github.com/prohand/gladys-kwikset/security)
of this repository, then **Report a vulnerability**.

Include, when you can:

- the version of the integration and of Gladys;
- what an attacker can do, and the steps to reproduce it;
- the log lines that help (remove tokens, passwords, verification codes and addresses first).

The fix ships as a new version of the integration, and the advisory is published
once users can update.

## Scope

In scope: the code of this repository and the Docker image it publishes.

The integration stores your Kwikset session (refresh tokens) in the Gladys
configuration of the integration, never in its logs; your password stays in
the configuration you typed it in and is only sent to the Kwikset cloud.

Out of scope: Gladys Assistant itself (report to
[GladysAssistant/Gladys](https://github.com/GladysAssistant/Gladys/security)) and
the third-party services and APIs this integration talks to (the Kwikset cloud:
report to Kwikset).
