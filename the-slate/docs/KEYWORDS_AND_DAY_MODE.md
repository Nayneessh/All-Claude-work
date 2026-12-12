# Suggested search keywords · Day mode

## Suggested search keywords (mandate page, right-hand column)
A card **Suggested search keywords** that works out, on your device, what to search for to find people for this mandate. It refreshes by itself when you **upload or replace the JD**, add a **comment on the mandate**, or change *What else to look for*. Rebuilt on 12 Dec 2026: it now uses the same reader as the CV screening, so **what you are told to search for is what a good CV is scored on** (`docs/SCORING.md`).

| Group | Where it comes from |
|---|---|
| Titles | the mandate title as written, then its other wordings: the role without its qualifier ("Engineering Head"), the level spelled other ways ("Head of Engineering", "Head Engineering"), neighbouring titles ("VP Engineering", "Director Engineering"), the function's chief title ("Chief Engineer"), the JD's own heading ("Chief Engineer — Power Electronics") and the field the job is named after ("Head of Power Electronics") |
| Skills & tools | the JD's sections (essential first, preferred last): technical concepts, standards ("IEC 62368"), tools; the field named in the title comes first and is marked as the field |
| Industries | sectors the JD names ("Data centre", "Telecom", "Battery energy storage"), with their spellings ("data center", "datacenter") |
| Education & certifications | degrees, and the discipline of a degree ("M.Tech", "Electrical engineering") — not offered as skills |
| Companies | companies **you named** in a mandate comment or criterion — never the hiring company or its group |
| Places | the mandate's location (in its modern spelling) plus places in your comments |
| Avoid | "avoid anyone from Bosch", "not from consulting firms" → here, never in the keywords |

**Not keywords, by design:** the hiring company's name, generic words ("approach", "validation", "capability", "marketing" in an engineering role), sentence fragments, recruiter shorthand (HM, CTC, TAT) and **notes you wrote about individual candidates** ("sent a WhatsApp to…") — only comments written on the mandate itself are read.
**Using it:** click a keyword to leave it out (it stays out of both outputs). Gold = essential, dashed = a plus, a green dot = from a comment (hover for why, and for the other wordings that are searched together with it). **Copy search** gives a Boolean string — `("Engineering Head" OR "Head of Engineering" …) AND ("Power electronics" OR "Power conversion" …) AND (EMC OR Rectifier OR UPS …) AND ("Data centre" OR "Data center" …) AND (Bengaluru OR Chennai)` — for LinkedIn, Naukri and similar; **Copy all keywords** gives one line per group; **Search my Talent Pool** opens your own pool on the first title (the pool searches names, companies, designations and locations; skills are for the outside portals).
**Limits (honest):** deterministic, not a language model — a concept the glossary does not know is found only if the JD repeats it or lists it. Add it to `src/domain/scoring/glossary.ts` (one line) and it is known to the card and the screening. Viewing the card writes nothing.
Code: `src/domain/keywords.ts` (tests `keywords.test.ts`) · `src/domain/scoring/{jd,glossary,match}.ts` · `src/features/mandates/KeywordCard.tsx`.

## Day mode
A sun / moon button in the top bar switches between **Night** (the existing forest-green look, unchanged and still the default) and **Day** (golden and green on warm ivory: cream page with a faint gold and green glow, white panels, deep-forest text, deep-gold headings and numbers, green for what you can press, bright gold buttons with dark text).
- **Remembered** on this device (`localStorage` key `slate.theme`); applied by `public/theme-init.js`, an external script that runs before the first paint, so there is no flash of the wrong theme (the Content-Security-Policy allows scripts from this site only, which is why it is a file and not inline).
- **Built so night cannot change:** every day rule lives in `src/styles/day.css` under `:root[data-theme="light"]`; no night rule in `app.css` or `viz.css` was edited (the keyword card's own new styles were appended to `app.css`). The charts' two JavaScript colour ramps (treemap, activity heat-map) switch with the theme; the six chart hues are one step deeper in day mode to keep 3:1 against white.
- **Audited:** the contrast test that guards night mode runs the same screens in day mode (dashboards, lists, forms, menu, dialogs, calendar, fit report) — no text below 4.5:1. The scorecard PDF/image has its own fixed ivory-and-gold design and is the same in both modes.
- Not covered: the investor deck and exported files are not themed (they have their own design).
