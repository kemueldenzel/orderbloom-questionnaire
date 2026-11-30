# OrderBloom questionnaire

A French questionnaire, one question per screen, that gathers what the OrderBloom app needs to do. It is made for a phone: answers are mostly taps, everything can be skipped, and progress is kept on the device so she can stop and come back.

Plain static files: no build step, no dependencies, no server code.

## How it works

- **Questions**: `assets/js/questions.js`. The numbering (01a, 01b, 02…) follows the original list of 30 questions, with letters where one question became several screens. There is also a final open question, 31.
- **Answers**: when she taps *Envoyer mes réponses*, the page posts them to Formspree, which e-mails them to the account that owns the form. The e-mail lists each answer by number, in order, and skipped questions read `— pas de réponse —`.
- **Autosave**: answers are saved in the browser (`localStorage`) as she goes, and again when she switches app or closes the tab. On her next visit she gets *Te revoilà !* with the choice to resume or start over. After sending, the saved copy is deleted, and reopening the link says she has already sent her answers.
- **If sending fails** (no signal, Formspree error): she sees why, nothing is lost, and *Copier mes réponses* copies them as plain text to paste into WhatsApp.
- **No uploads**: Formspree's free plan has no file uploads, so the page asks for photos (an invoice, the price list) to be sent on WhatsApp instead.

## Files

| Path | What it is |
| --- | --- |
| `index.html` | The page shell, the resume dialog and the sending overlay |
| `assets/js/config.js` | Settings (below): the only file to edit before going live |
| `assets/js/questions.js` | Every screen, in order, with its follow-up rules |
| `assets/js/app.js` | The engine: navigation, rendering, autosave, sending |
| `assets/css/styles.css` | Look and feel, light and dark |
| `assets/fonts/` | Inter, served locally (no Google Fonts request) |
| `assets/img/` | Logo mark, icons and the link-preview image |
| `test/run.mjs` | End-to-end test in headless Chrome |

## Settings (`assets/js/config.js`)

| Setting | Meaning |
| --- | --- |
| `formspreeEndpoint` | Where answers are posted |
| `emailSubject` | Subject of the e-mail that brings the answers |
| `storageKey` | Name of the saved progress in the browser. Change it (`…v2`) if the questions change after she has started, so old answers don't land on new questions |
| `autoAdvanceDelay` | Pause after a single-choice tap before moving on, in ms |
| `allowUploads` | Keep `false` on Formspree Free |

## Where the answers go

Formspree e-mails each submission to the form's owner and keeps it in the dashboard. On the free plan (checked 2026-11-30 on [formspree.io/plans](https://formspree.io/plans)):

- 50 submissions a month;
- the dashboard keeps the last 30 days only, so keep the e-mail;
- no file uploads: they are "Available on: Personal, Professional, Business plans" ([File uploads](https://help.formspree.io/articles/building-your-form/file-uploads)).

Answers are personal data: keep them out of this repository.

## Publishing on GitHub Pages

GitHub Pages is free for public repositories on GitHub Free. It is not meant for sensitive transactions such as passwords or card numbers, and a site is limited to 1 GB with a soft limit of 100 GB of traffic a month (checked 2026-11-30: [What is GitHub Pages?](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages), [limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)).

1. Push this folder to a public repository on the personal GitHub account.
2. In the repository: **Settings → Pages**. Under **Build and deployment**, set the source to **Deploy from a branch**, pick branch **main** and folder **/ (root)**, then **Save** ([GitHub docs](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site), checked 2026-11-30).
3. The `og:url` and `og:image` tags in `index.html` give the WhatsApp preview card. They hold the full address of the live site (https://kemueldenzel.github.io/orderbloom-questionnaire/): update both if it moves.

4. Send one real test submission from a phone and check that the e-mail arrives. If Formspree refuses it and mentions reCAPTCHA, turn reCAPTCHA off in the form's **Settings → Spam protection**. Formspree says this is available on all plans ([reCAPTCHA settings](https://help.formspree.io/articles/form-and-project-settings/recaptcha-settings/), checked 2026-11-30; the page does not say how it treats script submissions, hence the test).

`.nojekyll` tells GitHub Pages to serve the files as they are.

## Editing the questions

Each entry in `SCREENS` (in `questions.js`) is one screen. The comment at the top of that file lists every field. The ones you will use most:

- `type`: `choice` (one answer, moves on by itself), `multi` (several), `text`, `longtext`, `group` (several small questions on one screen), or `statement` (a breather between parts);
- `num`: the number shown in the e-mail;
- `options`, `allowOther` (adds *Autre* with a text box) and `exclusive` (options like *Rien* that untick the others);
- `showIf`: a rule that shows the screen only after a given answer;
- `weight`: minutes for a full answer. The time estimates come from these.

Every question is optional. In visible text, write French with plain spaces before `? ! : ;`: the page swaps in the narrow no-break spaces. Run the test after any change.

## Testing

Needs Node 22 or later and Google Chrome. Nothing to install.

```sh
node test/run.mjs
```

It serves the folder locally, drives Chrome without a window and checks five scenarios:

1. every question answered, all follow-ups shown (light theme, 390 × 844);
2. everything skipped (dark theme, 360 × 740);
3. sending fails offline, then with a Formspree error, then succeeds after a reload and resume;
4. desktop (1280 × 800);
5. a browser that cannot save, on a small phone (375 × 667).

Each scenario also checks for script errors, failed requests, content wider than the screen, English words and words split across lines. The e-mail content is checked too: order, numbering, accents, *Autre* text, and the subject line. Nothing reaches Formspree: the test answers those requests inside the page.

Screenshots, the full e-mail payload and the WhatsApp copy text go to `test/output/`, which git ignores. Options:

- `OUT=/some/folder` saves them elsewhere;
- `ONLY=runFull` runs a single scenario (`runSkip`, `runSendFailure`, `runDesktop`, `runNoStorage`);
- `CHROME=/path/to/chrome` sets the Chrome binary;
- a URL as argument tests a deployed copy, still without sending anything.

To look at the page yourself, serve the folder and open http://localhost:8000:

```sh
python3 -m http.server 8000
```

## Privacy

This repository is public. Never commit answers, client names, phone numbers or e-mail addresses. Answers live only in the Formspree e-mail and dashboard.

## Credits

- [Inter](https://rsms.me/inter/) by Rasmus Andersson, under the SIL Open Font License 1.1 (`assets/fonts/LICENSE.txt`).
- The engine is adapted from an earlier discovery form by the same author.
