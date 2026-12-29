# Chrome Web Store Limited Use

This extension complies with the Chrome Web Store User Data Policy, including the Limited Use requirements.

- The extension's **single purpose** is to help a job seeker prepare for one specific job posting: gap diagnosis, resume wording suggestions, interview questions, a cram sheet, and a text mock interview.
- It is **not** an auto-applier, job crawler, ATS bypass tool, or general-purpose resume generator.
- User resume text and API keys stay in `chrome.storage.local` on the user's device in BYOK mode and are sent only to the model endpoint the user configured.
- Host permissions are optional and requested per origin, only after the user clicks "extract this page" or tests a model endpoint.
- The "Add as job description" context menu reads the user's selected text (`selectionText`) after they click the item. It does not inject a script or request host access.
- `storage.sync` is not used.
- There is no remote code. Adapter updates, if any, are data (CSS selectors), never executable script.
- Analytics, if enabled by the user via an optional Sentry DSN, transmit only allowlisted error metadata. Resume bodies and secrets are stripped.

Privacy policy: [`docs/PRIVACY.md`](./PRIVACY.md).
