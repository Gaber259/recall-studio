import { motion } from "framer-motion";
import { AlertCircle, Check, Gauge, Sparkles } from "lucide-react";
import { RATING } from "../utils/fsrsScheduler.js";

const buttons = [
  { rating: RATING.AGAIN, label: "Again", tone: "again", Icon: AlertCircle },
  { rating: RATING.HARD, label: "Hard", tone: "hard", Icon: Gauge },
  { rating: RATING.GOOD, label: "Good", tone: "good", Icon: Check },
  { rating: RATING.EASY, label: "Easy", tone: "easy", Icon: Sparkles },
];

export default function ReviewButtons({ onGrade, disabled }) {
  return (
    <div className="review-buttons" aria-label="Recall rating buttons">
      {buttons.map(({ rating, label, tone, Icon }) => (
        <motion.button
          key={rating}
          className={"review-button review-" + tone}
          onClick={() => onGrade(rating)}
          disabled={disabled}
          whileTap={{ scale: 0.97 }}
          title={label}
          type="button"
        >
          <Icon size={18} aria-hidden="true" />
          <span>{label}</span>
        </motion.button>
      ))}
    </div>
  );
}
