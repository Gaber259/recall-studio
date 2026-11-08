import { motion } from "framer-motion";

export default function ProgressBar({ answered, remaining, masteredPercent, masteredCount = 0, sessionGoal = 20 }) {
  const sessionPercent = sessionGoal === 0 ? 100 : Math.min(100, Math.round((masteredCount / sessionGoal) * 100));

  return (
    <section
      className="progress-panel"
      aria-label={
        "Session progress: " +
        masteredCount +
        " of " +
        sessionGoal +
        " mastered, " +
        answered +
        " answered, " +
        remaining +
        " queued, " +
        masteredPercent +
        " percent mastered"
      }
      title={masteredCount + " / " + sessionGoal + " mastered"}
    >
      <div className="compact-progress-label">
        <span>Session progress</span>
        <strong>{masteredCount} / {sessionGoal}</strong>
      </div>
      <div className="progress-track">
        <motion.div
          className="progress-fill"
          initial={false}
          animate={{ width: String(sessionPercent) + "%" }}
          transition={{ duration: 0.35, ease: "easeOut" }}
        />
      </div>
    </section>
  );
}
