# Suggested search keywords · Day mode

## Suggested search keywords (mandate page, right-hand column)
A card **Suggested search keywords** that works out, on your device, what to search for to find people for this mandate. It refreshes by itself when you **upload or replace the JD** and when you **add a comment** (or change *What else to look for*).

**Where the words come from**
| Group | Source |
|---|---|
| Titles | the mandate title as written, its other spellings and neighbours ("VP Procurement" → Vice President Procurement, Head Procurement, Director Procurement, Vice President Purchase…), CFO ↔ Chief Financial Officer, "Senior X" → Sr X / X |
| Skills & tools | the JD (essential items first, "good to have" last), tools in lists ("using Spark, Kafka and Airflow", "AWS (S3, Glue, Redshift)"), what the hiring manager's criteria say (with their importance), what your comments say |
| Industries · Education & certifications | the JD and comments; a degree line is not read for tools |
| Companies | companies **you named** in a comment or criterion ("people from Tata Motors, Mahindra") — never the hiring company itself |
| Places | the mandate's location plus places in your comments |
| Avoid | sentences such as "avoid anyone from Bosch" / "not from consulting firms" go here, never to the keywords |

**Using it:** each keyword is a button — click to leave it out (it stays out of both outputs) and again to put it back. A gold outline = essential, dashed = a plus, a green dot = from a comment (hover for the reason). **Copy search** gives a Boolean string — `("VP Procurement" OR …) AND (Strategic sourcing OR …) AND (Automotive) AND (Pune OR Chennai) NOT (Bosch)` — for LinkedIn, Naukri and similar; **Copy all keywords** gives one line per group; **Search my Talent Pool** opens your own pool on the first title (the pool searches names, companies, designations and locations, so skills are for the outside portals).

**Limits (honest):** it is a vocabulary-and-pattern reader, not a language model — a skill the vocabulary and phrase patterns do not recognise (and that is not capitalised as a tool name) can be missed, and a role phrase can occasionally appear as a "skill"; switch such chips off. Comments are read sentence by sentence; a sentence containing *no / not / never / without* is ignored for keywords unless it says "not mandatory" (then it is a plus) or "avoid / exclude / not from" (then it goes to Avoid). Viewing the card writes nothing; the JD text is read from the saved copy or from the file on your device.
Code: `src/domain/keywords.ts` (pure, tested: `keywords.test.ts`) · `src/features/mandates/KeywordCard.tsx`.

## Day mode
A sun / moon button in the top bar switches between **Night** (the existing forest-green look, unchanged and still the default) and **Day** (golden and green on warm ivory: cream page with a faint gold and green glow, white panels, deep-forest text, deep-gold headings and numbers, green for what you can press, bright gold buttons with dark text).
- **Remembered** on this device (`localStorage` key `slate.theme`); applied by `public/theme-init.js`, an external script that runs before the first paint, so there is no flash of the wrong theme (the Content-Security-Policy allows scripts from this site only, which is why it is a file and not inline).
- **Built so night cannot change:** every day rule lives in `src/styles/day.css` under `:root[data-theme="light"]`; no night rule in `app.css` or `viz.css` was edited (the keyword card's own new styles were appended to `app.css`). The charts' two JavaScript colour ramps (treemap, activity heat-map) switch with the theme; the six chart hues are one step deeper in day mode to keep 3:1 against white.
- **Audited:** the contrast test that guards night mode runs the same screens in day mode (dashboards, lists, forms, menu, dialogs, calendar, fit report) — no text below 4.5:1. The scorecard PDF/image has its own fixed ivory-and-gold design and is the same in both modes.
- Not covered: the investor deck and exported files are not themed (they have their own design).
