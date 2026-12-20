import { useMemo, useState } from "react";
import { ChartColumn, X } from "lucide-react";
import useDialogFocus from "../utils/useDialogFocus.js";
import { learningStats } from "../utils/learningStats.js";
import { RATING_LABELS } from "../utils/fsrsScheduler.js";
import "./learningStats.css";

export default function LearningStats({ cards, logs, onClose }) {
  const [period, setPeriod] = useState("week");
  const [metric, setMetric] = useState("words");
  const { buckets, ratings, average, complete, days } = useMemo(
    () => learningStats(cards, logs, period), [cards, logs, period]);
  const total = key => buckets.reduce((sum, item) => sum + item[key], 0);
  const max = Math.max(1, ...buckets.map(item => item[metric]));
  const reviews = total("reviews");
  useDialogFocus(".insights", onClose);

  return <div className="modal-backdrop" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
    <section className="insights" role="dialog" aria-modal="true" aria-labelledby="insights-title">
      <header>
        <div><small><ChartColumn size={16}/> All decks</small><h2 id="insights-title">Learning activity</h2></div>
        <button aria-label="Close statistics" className="insights-close" onClick={onClose}><X size={20}/></button>
      </header>
      <div className="insights-row">
        <span>Last {buckets.length} {period}s</span>
        <div className="insights-options">
          {["week", "month"].map(p => <button key={p} aria-pressed={period === p} onClick={() => setPeriod(p)}>
            {p === "week" ? "Weekly" : "Monthly"}
          </button>)}
        </div>
      </div>
      <div className="insights-numbers">
        <div><strong>{total("words")}</strong>New words mastered</div>
        <div><strong>{average == null ? buckets.at(-1).words : +average.toFixed(1)}</strong>{average == null ? "This " + period : "Avg. words per " + period}</div>
        <div><strong>{days}</strong>Study days</div>
      </div>
      <div className="insights-tabs">
        <button aria-pressed={metric === "words"} onClick={() => setMetric("words")}>Words mastered</button>
        <button aria-pressed={metric === "reviews"} onClick={() => setMetric("reviews")}>Reviews</button>
      </div>
      <div className="insights-chart" role="group" aria-label={metric === "words" ? "New words mastered" : "Reviews"}>
        {buckets.map(item => <div key={item.date} title={item.date.toDateString() + ": " + item[metric]}>
          <strong>{item[metric]}</strong>
          <i style={{height: (item[metric] / max * 72) + "%"}}/>
          <span>{item.label}</span>
        </div>)}
      </div>
      <p>{!reviews ? "No reviews in this period yet." : complete
        ? "Average based on " + complete + " full " + period + (complete > 1 ? "s" : "") + " of recorded history."
        : "Your average will appear after a full " + period + " of study history."}</p>
      <div className="insights-row"><h3>How you rated cards</h3><span>{reviews} reviews</span></div>
      <div className="insights-track">{ratings.map((n,i) => <i key={i} style={{width: (100*n/(reviews || 1))+"%"}}/>)}</div>
      <div className="insights-legend">{ratings.map((n,i) => <div key={i}><i/>{RATING_LABELS[i+1]} <b>{n}</b></div>)}</div>
    </section>
  </div>;
}
