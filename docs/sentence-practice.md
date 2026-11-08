# Sentence Typing and Feedback

## Presentation and Saved Progress

Word-linked typing cards use the source vocabulary record's paired English/German
example sentences. The direction switch swaps the complete prompt and expected
sentence. The source relation remains `sourceCardId`; edits to the source examples
take precedence over old copied values. Standalone sentence cards retain their
existing translation pair. Without a complete example pair, the original prompt
is retained: the app does not generate or invent translations.

The focus vocabulary is green with a dashed underline. Whole-word and phrase
matching precede English/German Snowball stemming. Limited separable-verb matching
handles split particles. Supplied examples with irregular forms, compounds or a
different translated expression have explicit, sentence-specific alignments in
`src/data/sentenceVocabularyTargets.js`. All 286 supplied Goethe vocabulary rows
have tested highlights in both languages. Unknown matches are left unmarked rather
than assigning arbitrary words. Standalone sentences without a focus vocabulary
do not highlight the entire sentence.

The update changes presentation, not card IDs, source links, review history,
favorites, mastery records or account ownership. No extra cards are generated.
Existing word-linked and standalone sentence cards retain their own saved records.
No account-by-account migration or third-party text service is required.

## Research-Informed Correction

[Shute's feedback review](https://myweb.fsu.edu/vshute/pdf/shute%202008_b.pdf)
supports specific, clear, response-focused feedback presented in manageable units.
It does not establish that this implementation improves human learning outcomes.
The design therefore highlights the particular differences and displays the stored
reference, instead of using a global score or automatically assigning difficulty.

The old fixed-position comparison caused a missing character to shift and flag
later correct letters. [JsDiff](https://github.com/kpdecker/jsdiff) supplies the
established alignment algorithm. It operates on Unicode grapheme tokens here,
after NFC normalization and whitespace removal. Missing/extra text stays local;
capitalization, spelling, accents/umlauts and punctuation receive concise feedback.
The entered spacing is preserved visually, and changed reference characters are
underlined. Diff computation is bounded by a timeout and edit limit.

[Unicode normalization guidance](https://unicode.org/faq/normalization.html)
supports comparing canonically equivalent Unicode strings equally. NFC handles
composed and decomposed umlauts without treating German capitalization, umlauts
or `ss`/sharp-s as interchangeable spelling.

This is reference comparison, not semantic translation or grammar grading. A valid
alternative translation can differ from the reference; the label is therefore
"Compare with reference", not an assertion that every difference is incorrect.
Again/Hard/Good/Easy always follows the learner's explicit choice, irrespective of
the comparison result.

An external grammar service was considered but not added.
[LanguageTool's public API rules](https://dev.languagetool.org/public-http-api)
prohibit automated requests and require an appropriate hosted/enterprise setup
for such integrations. Proofreading alone also cannot establish translation
equivalence. The implemented checker remains free, offline-capable, and does not
transmit typed answers to a third-party service.

## Verification

- `npm run test:typing`: sentence pairs, source relationships, all supplied highlights, boundaries, spelling alignment, case, umlauts, spaces, Unicode and bounded input.
- `npm run test:scheduler`: unchanged self-rated progression, spacing and persistence.
- `scripts/check-card-interaction.mjs`: full sentence typing, both language directions, focus, feedback, manual ratings and responsive layouts.
- `scripts/check-accounts.mjs`: existing profiles use sentence pairs and save language choices without mixing accounts.
- `scripts/check-interface.mjs`: long sentences/results and visible controls across desktop/tablet/phone sizes.
