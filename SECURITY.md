# Security Policy

## Supported versions

| Version | Supported |
| ------- | --------- |
| 3.1.x   | Yes       |

## Reporting a vulnerability

Please use GitHub's private vulnerability reporting: open the **Security** tab and choose **Report a
vulnerability**. Do not open a public issue for a security problem. If private reporting is not
available, contact the maintainer through the contact details on their GitHub profile.

Include:

- browser and Tampermonkey version,
- the Site Downloader version (Tampermonkey dashboard),
- the page that triggers the problem (or a public page that behaves the same),
- steps to reproduce and any console output starting with `[Site Downloader]`.

## Scope

Site Downloader runs locally in your browser. It has no telemetry, no analytics and no remote
service of its own. It only requests files referenced by the page you are on.

Things worth reporting:

- a way to make the script request a host the page does not reference,
- path traversal or unsafe filenames inside the generated ZIP or TXT,
- a way for page content to escape the shadow root or inject markup into the panel,
- an extension filter bypass that puts extension internals into the archive.

## Not in scope

- files that fail to download because the site blocks non-browser requests,
- DRM, paywalled or token-protected media that cannot be saved,
- using the script against a site's terms of service; see the disclaimer in the README.

## Handling downloaded content

Offline copies contain the page's own scripts and HTML. Treat them like any downloaded file: open
them in a separate browser profile or with JavaScript disabled if you do not trust the source.
