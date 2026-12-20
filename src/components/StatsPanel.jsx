import { BarChart3, CheckCircle2, CalendarClock } from "lucide-react";

export default function StatsPanel({ stats }) {
  const percent = Math.max(0, Math.min(100, stats.masteryPercentage || 0));
  return <aside className="stats-panel simple-stats" aria-label="Learning overview">
    <div className="panel-heading"><BarChart3 size={18} /><h2>Your progress</h2></div>
    <div className="mastery-visual">
      <div className="mastery-ring" style={{ "--mastery": percent + "%" }} role="img" aria-label={percent + "% mastered"}><strong>{percent}%</strong></div>
      <div><strong>{stats.masteredCards} / {stats.totalCards}</strong><span>items mastered</span></div>
    </div>
    <div className="overview-totals">
      <div><CheckCircle2 size={17} /><strong>{stats.reviewsToday}</strong><span>reviews today</span></div>
      <div><CalendarClock size={17} /><strong>{stats.dueCards}</strong><span>due for review</span></div>
    </div>
  </aside>;
}
