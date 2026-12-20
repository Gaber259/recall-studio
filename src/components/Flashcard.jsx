import { motion } from "framer-motion";
import { ArrowLeftRight, BrainCircuit, CheckCircle2, ChevronDown, Clock3, Info, Keyboard, Star } from "lucide-react";
import { useEffect, useId, useMemo, useRef } from "react";
import { formatInterval } from "../utils/fsrsScheduler.js";
import { getTypingContent } from "../utils/typingPractice.js";
import useCardFit from "../utils/useCardFit.js";
import { getRecallProgress, REVERSE_RECALL_TARGET, TYPED_RECALL_TARGET } from "../utils/recallProgress.js";
import { formatWordRank } from "../utils/wordRank.js";

const QUICK_FLIP_MAX_MS = 260;
const QUICK_FLIP_MAX_MOVE_PX = 8;
const NON_FLIP_TARGET_SELECTOR = "button, details, summary, input, textarea, select, a";

function valueOrDash(value, suffix = "") {
  if (value == null) return "--";
  return String(value) + suffix;
}

function WordRank({ card }) {
  const label = formatWordRank(card.frequencyRank);
  return label ? <span className="word-rank" title="User-provided word rank">{label}</span> : null;
}

function hasSelectedText() {
  if (typeof window === "undefined") return false;
  return Boolean(window.getSelection()?.toString().trim());
}

function isNonFlipTarget(target) {
  return target instanceof Element && Boolean(target.closest(NON_FLIP_TARGET_SELECTOR));
}

function ExampleSentence({ sentence, label, expanded, onToggle, className = "" }) {
  const contentId = useId();
  if (!sentence) return null;
  return (
    <section className={"vocab-example example-disclosure" + className}>
      <button type="button" className="example-toggle" aria-expanded={expanded} aria-controls={contentId}
        onClick={(event) => { event.stopPropagation(); onToggle(); }}>
        {label}
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {expanded && <p id={contentId}>{sentence}</p>}
    </section>
  );
}

function VocabularyFront({ card, exampleExpanded, onToggleExample }) {
  const title = [card.article, card.germanWord].filter(Boolean).join(" ") || card.question;
  return (
    <div className="vocabulary-card-content">
      <h2>{title}</h2>
      <dl className="vocab-detail-grid">
        {card.plural && <div><dt>Plural</dt><dd>{card.plural}</dd></div>}
        {card.wordType && <div><dt>Type</dt><dd>{card.wordType}</dd></div>}
        {card.pastForm && <div><dt>Past</dt><dd>{card.pastForm}</dd></div>}
        {card.perfectForm && <div><dt>Perfect</dt><dd>{card.perfectForm}</dd></div>}
      </dl>
      <ExampleSentence sentence={card.exampleGerman} label="Example in German" expanded={exampleExpanded} onToggle={onToggleExample} />
    </div>
  );
}

function CardInfoMenu({ card }) {
  if (!card.source) return null;

  return (
    <details className="card-info-menu" onClick={(event) => event.stopPropagation()}>
      <summary title="Card info">
        <Info size={15} aria-hidden="true" />
      </summary>
      <div>
        <strong>Source</strong>
        <span>{card.source}</span>
      </div>
    </details>
  );
}

function FavoriteCardButton({ card, onToggleFavorite }) {
  if (!onToggleFavorite) return null;

  return (
    <button
      type="button"
      className={"card-favorite-button" + (card.favorite ? " active" : "")}
      onClick={(event) => {
        event.stopPropagation();
        onToggleFavorite(card.id);
      }}
      title={card.favorite ? "Remove from favorites" : "Add to favorites"}
      aria-label={card.favorite ? "Remove from favorites" : "Add to favorites"}
    >
      <Star size={16} aria-hidden="true" />
    </button>
  );
}

function CardDirectionButton({ card, onSwitchDirection }) {
  const isTyping = card.cardType === "typing";
  if (!onSwitchDirection || (isTyping ? !card.promptSentence || !card.expectedAnswer : !card.germanWord)) return null;
  const englishFirst = isTyping ? card.typingDirection !== "english" : card.studyDirection === "reverse";
  const label = englishFirst ? "Show German first" : "Show English first";
  return (
    <button type="button" className="card-direction-button" onClick={(event) => {
      event.stopPropagation();
      onSwitchDirection();
    }} title={label} aria-label={label}>
      <ArrowLeftRight size={15} aria-hidden="true" />
    </button>
  );
}

function VocabularyBack({ card, exampleExpanded, onToggleExample }) {
  return (
    <div className="vocabulary-card-content">
      <h2>{card.englishMeaning || card.answer}</h2>
      <dl className="vocab-detail-grid">
        {card.notes && <div><dt>Notes</dt><dd>{card.notes}</dd></div>}
      </dl>
      <ExampleSentence sentence={card.exampleEnglish} label="Example in English" expanded={exampleExpanded} onToggle={onToggleExample} />
    </div>
  );
}

function getCardDensity(card, typedResult) {
  const infoBlockCount = [
    card.plural,
    card.wordType,
    card.pastForm,
    card.perfectForm,
    card.notes,
    card.exampleGerman,
    card.exampleEnglish,
  ].filter(Boolean).length;
  const text = [
    card.question,
    card.answer,
    card.germanWord,
    card.englishMeaning,
    card.exampleGerman,
    card.exampleEnglish,
    card.promptSentence,
    card.expectedAnswer,
  ].filter(Boolean).join(" ");

  const longestText = [
    card.exampleGerman,
    card.exampleEnglish,
    card.promptSentence,
    card.expectedAnswer,
    card.englishMeaning,
  ].filter(Boolean).reduce((max, value) => Math.max(max, String(value).length), 0);

  if (!card.cardType && infoBlockCount <= 4 && longestText < 150) return " short";
  if (typedResult || text.length > 190) return " dense";
  if (text.length > 120) return " compact";
  return "";
}

function TypingCard({ card, typedAnswer, onTypedAnswerChange, typedResult, onCheckTyping, feedback, onToggleFavorite, onSwitchDirection }) {
  const content = useMemo(() => getTypingContent(card), [card]);
  const feedbackClass = typedResult?.correct ? " typing-correct" : typedResult ? " typing-wrong" : "";
  const inputRef = useRef(null);
  const cardRef = useRef(null);
  useCardFit(cardRef, card.id + card.typingDirection + Boolean(typedResult));
  const isWordTyping = content.isWord;
  const AnswerInput = isWordTyping ? "input" : "textarea";

  useEffect(() => {
    if (!typedResult) inputRef.current?.focus();
  }, [card.id, card.typingDirection, typedResult]);

  return (
    <motion.section
      ref={cardRef}
      className={"flashcard typing-flashcard" + getCardDensity(card, typedResult) + feedbackClass + (feedback ? " flashcard-success" : "")}
      initial={{ opacity: 0, y: 18, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: feedback ? 1.015 : 1 }}
      exit={{ opacity: 0, y: -18, scale: 0.98 }}
      transition={{ duration: 0.24, ease: "easeOut" }}
    >
      <div className="flashcard-face typing-card-face">
        <div className="card-meta-row">
          <span className="card-chip">{card.category}</span>
          <span className={"state-chip state-" + card.state}>{card.state}</span>
          <FavoriteCardButton card={card} onToggleFavorite={onToggleFavorite} />
          <CardDirectionButton card={card} onSwitchDirection={onSwitchDirection} />
          <CardInfoMenu card={card} />
        </div>
        <div className="card-prompt-label">
          <Keyboard size={17} aria-hidden="true" />
          {content.promptLabel}
          <WordRank card={card} />
        </div>
        <div className="vocabulary-card-content">
          <h2 className="sentence-prompt" lang={content.promptLanguage}>
            {content.promptParts.map((part, index) => part.highlight
              ? <mark className="vocabulary-target" key={index}>{part.text}</mark> : part.text)}
          </h2>
        </div>
        {!typedResult && <form className="typing-answer-area" onSubmit={(event) => {
          event.preventDefault();
          if (typedAnswer.trim() && !typedResult) onCheckTyping();
        }}>
          <AnswerInput
            ref={inputRef}
            value={typedAnswer}
            onChange={(event) => onTypedAnswerChange(event.target.value)}
            placeholder={"Type your answer in " + content.answerLanguage}
            aria-label={content.answerLanguage + " answer"}
            lang={content.answerLanguage === "German" ? "de" : "en"}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            maxLength={2000}
            rows={isWordTyping ? undefined : 3}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                if (typedAnswer.trim()) onCheckTyping();
              }
            }}
          />
          <button type="button" onClick={onCheckTyping} disabled={!typedAnswer.trim() || Boolean(typedResult)}>
            Check
          </button>
        </form>}
        {typedResult && (
          <section className="typing-result-panel">
            <strong>{typedResult.correct ? "Correct" : "Compare with reference"}</strong>
            <div className="typing-comparison-row" aria-label="Answer comparison">
              {typedResult.displayParts.map((part, index) => (
                <span key={index} className={part.correct ? "letter-correct" : "letter-wrong change-" + part.kind}
                  title={part.correct ? undefined : part.expectedChar ? "Expected: " + part.expectedChar : "Extra text"}>
                  {part.typedChar}
                </span>
              ))}
            </div>
            <p className="typing-reference-row"><b>Reference:</b>{" "}{typedResult.referenceParts?.map((part, index) => (
              <span key={index} className={part.correct ? undefined : "reference-change"}>{part.expectedChar}</span>
            )) || content.expectedAnswer}</p>
            {typedResult.feedback?.length > 0 && <p className="typing-feedback-note">{typedResult.feedback.join(" / ")}</p>}
          </section>
        )}
        <div className="card-memory-row">
          <span><Clock3 size={15} aria-hidden="true" />{formatInterval(card.nextInterval)}</span>
          <span>Typed recalls {getRecallProgress(card).typedCorrect} / {TYPED_RECALL_TARGET}</span>
        </div>
      </div>
    </motion.section>
  );
}

export default function Flashcard({
  card,
  isFlipped,
  onFlip,
  feedback,
  typedAnswer = "",
  onTypedAnswerChange,
  typedResult,
  onCheckTyping,
  onToggleFavorite,
  onSwitchDirection,
  exampleExpanded = false,
  onToggleExample,
}) {
  const pointerStartRef = useRef(null);
  const cardRef = useRef(null);
  useCardFit(cardRef, card?.id + card?.studyDirection + exampleExpanded);

  if (!card) return null;

  if (card.cardType === "typing") {
    return (
      <TypingCard
        card={card}
        typedAnswer={typedAnswer}
        onTypedAnswerChange={onTypedAnswerChange}
        typedResult={typedResult}
        onCheckTyping={onCheckTyping}
        feedback={feedback}
        onToggleFavorite={onToggleFavorite}
        onSwitchDirection={onSwitchDirection}
        exampleExpanded={exampleExpanded}
        onToggleExample={onToggleExample}
      />
    );
  }

  const feedbackClass = feedback === "success" ? " flashcard-success" : feedback === "fail" ? " flashcard-fail" : "";
  const isVocabulary = Boolean(card.germanWord);
  const isReverse = isVocabulary && card.studyDirection === "reverse";

  function handlePointerDown(event) {
    if (event.button !== 0 || !event.isPrimary) return;
    if (isNonFlipTarget(event.target)) {
      pointerStartRef.current = null;
      return;
    }

    pointerStartRef.current = {
      x: event.clientX,
      y: event.clientY,
      time: Date.now(),
    };
  }

  function handlePointerCancel() {
    pointerStartRef.current = null;
  }

  function handlePointerUp(event) {
    if (event.defaultPrevented || hasSelectedText()) {
      pointerStartRef.current = null;
      return;
    }

    if (isNonFlipTarget(event.target)) {
      pointerStartRef.current = null;
      return;
    }

    const start = pointerStartRef.current;
    pointerStartRef.current = null;
    if (!start) return;

    const elapsed = Date.now() - start.time;
    const movement = Math.hypot(event.clientX - start.x, event.clientY - start.y);
    if (elapsed <= QUICK_FLIP_MAX_MS && movement <= QUICK_FLIP_MAX_MOVE_PX) {
      onFlip();
    }
  }

  return (
    <motion.section
      ref={cardRef}
      className={"flashcard" + getCardDensity(card) + feedbackClass}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      role="button"
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          if (!event.repeat) onFlip();
        }
      }}
      initial={{ opacity: 0, y: 18, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: feedback ? 1.015 : 1 }}
      exit={{ opacity: 0, y: -18, scale: 0.98 }}
      transition={{ duration: 0.24, ease: "easeOut" }}
      aria-label={isFlipped ? "Answer side" : "Question side"}
    >
      <motion.div
        className="flashcard-inner"
        animate={{ rotateY: isFlipped ? 180 : 0 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      >
        <div className="flashcard-face flashcard-front" inert={isFlipped} aria-hidden={isFlipped}>
          <div className="card-meta-row">
            <span className="card-chip">{card.category}</span>
            <span className={"state-chip state-" + card.state}>{card.state}</span>
            {isReverse && <span className="state-chip reverse-chip">reverse</span>}
            <FavoriteCardButton card={card} onToggleFavorite={onToggleFavorite} />
            <CardDirectionButton card={card} onSwitchDirection={onSwitchDirection} />
            <CardInfoMenu card={card} />
          </div>
          <div className="card-prompt-label">
            <BrainCircuit size={17} aria-hidden="true" />
            {isReverse ? card.wordType === "Sentence" ? "English" : "Meaning" : "German"}
            <WordRank card={card} />
          </div>
          {isVocabulary ? (isReverse
            ? <VocabularyBack card={card} exampleExpanded={exampleExpanded} onToggleExample={onToggleExample} />
            : <VocabularyFront card={card} exampleExpanded={exampleExpanded} onToggleExample={onToggleExample} />) : <h2>{card.question}</h2>}
          <div className="card-memory-row">
            {card.imported && <span>English recall {getRecallProgress(card).reverseCorrect} / {REVERSE_RECALL_TARGET}</span>}
            <span>
              <Clock3 size={15} aria-hidden="true" />
              {formatInterval(card.nextInterval)}
            </span>
            <span>
              R {card.retrievability == null ? "--" : Math.round(card.retrievability * 100) + "%"}
            </span>
          </div>
        </div>
        <div className="flashcard-face flashcard-back" inert={!isFlipped} aria-hidden={!isFlipped}>
          <div className="card-meta-row">
            <span className="card-chip">Answer</span>
            <span className={"state-chip state-" + card.state}>{card.state}</span>
            <FavoriteCardButton card={card} onToggleFavorite={onToggleFavorite} />
            <CardDirectionButton card={card} onSwitchDirection={onSwitchDirection} />
            <CardInfoMenu card={card} />
          </div>
          <div className="card-prompt-label">
            <CheckCircle2 size={17} aria-hidden="true" />
            {isReverse ? "German" : card.wordType === "Sentence" ? "English" : "Meaning"}
            <WordRank card={card} />
          </div>
          {isVocabulary ? (isReverse
            ? <VocabularyFront card={card} exampleExpanded={exampleExpanded} onToggleExample={onToggleExample} />
            : <VocabularyBack card={card} exampleExpanded={exampleExpanded} onToggleExample={onToggleExample} />) : <p>{card.answer}</p>}
          <div className="card-memory-grid">
            {card.imported && <span>English recall {getRecallProgress(card).reverseCorrect} / {REVERSE_RECALL_TARGET}</span>}
            <span>D {valueOrDash(card.difficulty)}</span>
            <span>S {valueOrDash(card.stability, "d")}</span>
            <span>Streak {card.correctStreak}</span>
          </div>
        </div>
      </motion.div>
    </motion.section>
  );
}
