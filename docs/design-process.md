# Recall Studio: Design Process

Recall Studio started as a German vocabulary flashcard app. The main design
challenge was making it useful for repeated study on both a laptop and a phone:
show enough context to learn the word, keep the next action within reach, and
make progress depend on recall rather than finishing a list once.

## 1. Give the Study Card Room

The early phone layout kept the rating buttons on-screen, but the card filled
most of the available height even when it held only a word and one example.
Attempts to compress it exposed the opposite problem: labels, sentences, and
review details could overlap. The revised card sizes itself to the content,
within the space left after reserving room for the rating and session controls.
Long cards can reduce their text size; short cards no longer stretch to fill
the screen. Settings and imports moved into header popups, and the favorite
action became an icon on the card.

| Earlier mobile prototype | Refined mobile study card |
| --- | --- |
| <img src="images/mobile-prototype.png" width="260" alt="Earlier mobile layout with a tall card and unused space below the example"> | <img src="images/mobile-study.png" width="260" alt="Compact mobile card with a collapsed example and rating buttons directly below it"> |

## 2. Make Recall the Next Step

An example can give away the answer. Oral cards now reveal it on the first
quick tap and flip on the next; cards without an example flip directly. A
long press or text selection does not count as a flip. Direction switching is
separate from grading so the learner can change which language appears first
without recording a review.

The session goal became an adjustable number of newly mastered items rather
than a percentage of the deck. Normal mode moves from oral recall to writing;
Oral and Typed modes let learners choose a different focus. Repeated written
recalls are spaced apart, and mastered cards return later when due. See the
[learning model](learning-model.md) for the rules and their tradeoffs.

## 3. Show Mistakes Without Grading the Learner

Typed practice moved from isolated words to translating full example sentences
where both languages are available. The linked vocabulary stays visible in
green with a dashed underline. The sentence uses the same heading treatment
as a word card, with space before the answer field instead of a second example
box. The input is focused when the card appears.

A missing or extra character used to make a positional comparison noisy.
The checker now aligns the answer with the stored reference and highlights
local differences. Capitalization and accents matter; whitespace does not.
Different wording can still be valid, so the app says **Compare with reference**
and lets the learner choose the difficulty. See the [correction design and
its limits](sentence-practice.md).

<img src="images/sentence-feedback.png" width="860" alt="Desktop dark mode showing an extra typed character highlighted while the remaining answer and rating controls stay visible">

## 4. Organize Content and Keep Progress Separate

Excel imports appear as decks with nested categories and mastery counts. Long
category lists scroll inside the sidebar, and full names can wrap. Favorites
work both as a gallery and as a study scope. Guest and signed-in progress stay
separate, and cloud saves check for conflicting changes instead of silently
overwriting progress from another device. See [accounts](accounts.md).

## Verification

- Checked long prompts and answers across eight desktop, tablet, and phone
  viewport sizes, including narrow portrait and short landscape layouts.
- Tested tap-to-reveal, touch flipping, keyboard ratings, direction switching,
  answer focus, and localized feedback in isolated browser sessions.
- Tested spaced recall, undo, and session completion separately from layout.
  These checks validate app behavior, not learning outcomes.

The screenshots use guest or test data. The [README](../README.md) has local
setup and verification commands.
