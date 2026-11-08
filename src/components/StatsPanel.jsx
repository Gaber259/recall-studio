import { motion } from "framer-motion";
import { Activity, BarChart3, Brain, CalendarClock, Flame, Target, Trophy } from "lucide-react";
import { RATING_LABELS, formatInterval } from "../utils/fsrsScheduler.js";

function pct(value) {
  if (value == null) return "--";
  return String(Math.round(value * 100)) + "%";
}

function num(value, digits = 1) {
  if (value == null || Number.isNaN(value)) return "--";
  return String(Math.round(value * 10 ** digits) / 10 ** digits);
}

function dateLabel(value) {
  if (!value) return "--";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function Metric({ label, value, Icon }) {
  return (
    <motion.div className="metric" layout transition={{ duration: 0.22 }}>
      <Icon size={17} aria-hidden="true" />
      <span>{label}</span>
      <strong>{value}</strong>
    </motion.div>
  );
}

export default function StatsPanel({ stats, currentCard, lastAnswered }) {
  return (
    <aside className="stats-panel">
      <section className="panel-section stats-section">
        <div className="panel-heading">
          <BarChart3 size={18} aria-hidden="true" />
          <h2>Statistics</h2>
        </div>
        <div className="metric-grid">
          <Metric label="Reviews" value={stats.totalReviews} Icon={Activity} />
          <Metric label="Accuracy" value={stats.accuracy + "%"} Icon={Target} />
          <Metric label="Due" value={stats.dueCards} Icon={CalendarClock} />
          <Metric label="Mastered" value={stats.masteredCards} Icon={Trophy} />
          <Metric label="Today" value={stats.reviewsToday} Icon={Brain} />
          <Metric label="Streak" value={stats.currentStreak} Icon={Flame} />
        </div>
        <div className="state-row">
          <span>New {stats.newCards}</span>
          <span>Learning {stats.learningCards}</span>
          <span>Review {stats.reviewCards}</span>
          <span>Relearning {stats.relearningCards}</span>
        </div>
        <div className="averages-row">
          <span>D {num(stats.averageDifficulty)}</span>
          <span>S {num(stats.averageStability)}d</span>
          <span>R {pct(stats.averageRetrievability)}</span>
          <span>Lapses {stats.lapses}</span>
        </div>
      </section>

      <section className="panel-section detail-section">
        <div className="panel-heading">
          <Brain size={18} aria-hidden="true" />
          <h2>Current Card</h2>
        </div>
        {currentCard ? (
          <dl className="detail-list">
            <div><dt>Correct streak</dt><dd>{currentCard.correctStreak}</dd></div>
            <div><dt>Wrong streak</dt><dd>{currentCard.wrongStreak}</dd></div>
            <div><dt>Total correct</dt><dd>{currentCard.totalCorrect}</dd></div>
            <div><dt>Total wrong</dt><dd>{currentCard.totalWrong}</dd></div>
            <div><dt>Difficulty</dt><dd>{num(currentCard.difficulty)}</dd></div>
            <div><dt>Stability</dt><dd>{num(currentCard.stability)}d</dd></div>
            <div><dt>Retrievability</dt><dd>{pct(currentCard.retrievability)}</dd></div>
            <div><dt>Last interval</dt><dd>{formatInterval(currentCard.lastInterval)}</dd></div>
            <div><dt>Next due</dt><dd>{dateLabel(currentCard.dueDate)}</dd></div>
            <div><dt>State</dt><dd>{currentCard.state}</dd></div>
          </dl>
        ) : (
          <p className="quiet-text">No card selected.</p>
        )}
      </section>

      <section className="panel-section detail-section">
        <div className="panel-heading">
          <Target size={18} aria-hidden="true" />
          <h2>Last Answer</h2>
        </div>
        {lastAnswered ? (
          <dl className="detail-list">
            <div><dt>Rating</dt><dd>{RATING_LABELS[lastAnswered.rating]}</dd></div>
            <div><dt>Correct streak</dt><dd>{lastAnswered.card.correctStreak}</dd></div>
            <div><dt>Wrong streak</dt><dd>{lastAnswered.card.wrongStreak}</dd></div>
            <div><dt>Difficulty</dt><dd>{num(lastAnswered.log.difficultyBefore)} {"->"} {num(lastAnswered.log.difficultyAfter)}</dd></div>
            <div><dt>Stability</dt><dd>{num(lastAnswered.log.stabilityBefore)} {"->"} {num(lastAnswered.log.stabilityAfter)}d</dd></div>
            <div><dt>Next interval</dt><dd>{formatInterval(lastAnswered.log.intervalAfter)}</dd></div>
            <div><dt>Next due</dt><dd>{dateLabel(lastAnswered.card.dueDate)}</dd></div>
          </dl>
        ) : (
          <p className="quiet-text">No review logged yet.</p>
        )}
      </section>
    </aside>
  );
}
