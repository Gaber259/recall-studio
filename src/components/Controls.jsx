import { motion } from "framer-motion";
import { RotateCcw, Shuffle, SkipForward, Trash2 } from "lucide-react";

export default function Controls({ onUndo, onSkip, onShuffle, onReset, canUndo, hasQueue }) {
  return (
    <div className="controls" aria-label="Queue controls">
      <motion.button whileTap={{ scale: 0.96 }} onClick={onUndo} disabled={!canUndo} title="Undo" type="button">
        <RotateCcw size={17} aria-hidden="true" />
        <span>Undo</span>
      </motion.button>
      <motion.button whileTap={{ scale: 0.96 }} onClick={onSkip} disabled={!hasQueue} title="Skip" type="button">
        <SkipForward size={17} aria-hidden="true" />
        <span>Skip</span>
      </motion.button>
      <motion.button whileTap={{ scale: 0.96 }} onClick={onShuffle} disabled={!hasQueue} title="Shuffle queue" type="button">
        <Shuffle size={17} aria-hidden="true" />
        <span>Shuffle</span>
      </motion.button>
      <motion.button className="danger-control" whileTap={{ scale: 0.96 }} onClick={onReset} title="Reset" type="button">
        <Trash2 size={17} aria-hidden="true" />
        <span>Reset</span>
      </motion.button>
    </div>
  );
}
