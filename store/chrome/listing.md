# Chrome Web Store listing (draft)

Public name: **RoleReady**  
Repository codename JobCopilot is not used in the listing. "Copilot" is a trademark.

## Single purpose (required)

RoleReady helps a job seeker sort a batch of postings they collected, then prepare for the one they pick: diagnose resume gaps, suggest wording grounded in their own experience, predict interview questions, and run a text mock interview.

## Summary (short)

Sort the postings you collected, then prepare for one. Rules rank without a match score; the model reviews only the top few. Grounded resume edits, interview questions, and a follow-up mock. Your resume and API key stay on your machine.

## Description (long)

RoleReady sorts a batch of postings you paste, extract, or select yourself, then prepares you for the one you choose. It does not crawl job boards.

- Paste a job description, extract it from the current tab after you click (Greenhouse, Lever, Indeed, Ashby, and a generic fallback), or right-click selected text and choose "Add as job description". LinkedIn is not read via the DOM; paste and the selection menu are allowed because they are the user submitting text.
- See what already matches, what does not, and which terms you used differently from the posting.
- Get resume wording suggestions that must quote your own text. Missing facts become questions, not invented bullets.
- Predict interview questions, including the ones you are least ready for.
- Drill with a text mock interview that follows up instead of changing the subject.

Bring your own OpenAI-compatible API key (DeepSeek, Qwen, Kimi, OpenRouter, Ollama, …). Demo mode walks the UI without calling a model.

This extension does not auto-apply, scrape job boards, or claim to bypass ATS filters.

## Category

Productivity

## Language

English, Chinese (Simplified)

## Privacy practices (store form)

- Personally identifiable information: resume text the user pastes, stored locally
- Not sold, not used for advertising
- Remote code: none
- Optional host permissions for the current job page and the user's model endpoint

Do not check "this product bypasses ATS / AI screening".
