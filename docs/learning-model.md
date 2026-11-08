# Learning Sequence

1. New vocabulary normally starts German-first. The sentence switch can start sentences English-first.
2. Hard, Good, or Easy moves the oral card to English-first recall. Again repeats the current stage. Two successful English-first recalls unlock the linked typing card. A failed English-first recall resets that oral count.
3. Normal mode then uses the typing card. Oral mode retains spoken practice; Typed mode permits direct writing practice. Sentence cards derived from vocabulary examples retain their source-word Easy prerequisite.
4. Mastery requires three spaced, self-rated successful typed recalls. Hard, Good and Easy count; Again resets the count. The spelling/reference checker never overrides the learner's rating, including an Easy after a non-matching answer or an Again after a matching one.
5. After the first self-rated success, another recall is eligible after 10 other graded reviews or 5 minutes. After the second, it is eligible after 20 other graded reviews or 15 minutes. A self-rated Again resets the recall count and returns after 3 other reviews or 1 minute.
6. Mastered items leave the active learning queue and return on the existing memory scheduler's due dates. A later Again revokes current mastery. The adjustable session goal remains independent of deck size.

Typing uses the full example sentence pair when available; its direction switch
chooses the answer language without grading or advancing the review sequence.
See [sentence presentation and correction](sentence-practice.md).

The global review sequence is saved separately from review-log length, so deleting content does not erase spacing progress. Undo restores the sequence and proof state. Switching modes, skipping, refreshing, or clicking Easy repeatedly does not bypass the proof gate. A small deck can show a pending-review state and automatically resume when its timed fallback expires.

## Evidence and Limits

[Karpicke and Roediger (2008)](https://doi.org/10.1126/science.1152408) tested foreign-language vocabulary and found that repeated retrieval after initial success improved delayed recall. This supports continuing retrieval practice after a learner first recognizes an answer.

[Rawson and Dunlosky (2011)](https://pubmed.ncbi.nlm.nih.gov/21707204/) studied initial retrieval criteria and later relearning. Their recommended schedule used three correct initial recalls followed by three widely spaced relearning sessions. This supports a multi-recall criterion and continued later reviews; it does not establish the app's exact within-session card gaps.

[Cepeda and colleagues (2008)](https://laplab.ucsd.edu/articles/Cepeda%20et%20al%202008_psychsci.pdf) found that effective spacing depends on the intended retention interval. There is no single optimal gap for every learner and goal.

Two oral recalls, 10/20 intervening reviews, and the 5/15-minute fallbacks are practical product defaults, not experimentally established optimal values. Software simulations validate ordering, spacing, eligibility, persistence, and session completion. They do not establish superior human learning outcomes. Long-term retention still relies on the scheduled future reviews.

## Existing Progress

History, favorites, and imported content are retained. Existing typing access is retained where already unlocked. Earlier one-Easy mastery flags do not count as three verified spaced answers; typing proof starts at zero when no versioned proof record exists.

## Verification

- `npm run test:scheduler`: scheduling math, reverse recall, self-rated typing, exact card-gap boundaries, timed eligibility, legacy data, and Again resets.
- `scripts/check-interface.mjs`: eight desktop/tablet/phone viewports, long prompts and answers, non-overlapping sections, direction switches, typing focus, shortcuts, library behavior, and persistence.
- `scripts/check-learning.mjs`: complete Normal-mode progression with actual browser interactions; a one-card timed session; manual Easy/Again, reload, undo, and goal completion.
