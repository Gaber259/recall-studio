import { CalendarClock, FileText, Trash2 } from "lucide-react";
import { getCardPreview } from "../utils/contentManager.js";
import { formatWordRank } from "../utils/wordRank.js";

function value(value, fallback = "--") {
  if (value == null || value === "") return fallback;
  return String(value);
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

export default function CardPreviewPanel({ card, onDeleteCard }) {
  const preview = getCardPreview(card);

  if (!preview) {
    return (
      <section className="card-preview-panel empty-preview">
        <FileText size={24} aria-hidden="true" />
        <p>Select a card to preview it.</p>
      </section>
    );
  }

  return (
    <section className="card-preview-panel">
      <div className="preview-title-row">
        <div>
          <span>Preview</span>
          <h3>{preview.title}</h3>
        </div>
        <div className="preview-actions">
          <button type="button" className="preview-delete-button" onClick={() => onDeleteCard?.(card.id)} title="Delete card">
            <Trash2 size={17} aria-hidden="true" />
          </button>
          <CalendarClock size={20} aria-hidden="true" />
        </div>
      </div>
      <dl className="preview-detail-list">
        {formatWordRank(preview.frequencyRank) && <div><dt>Word rank</dt><dd>{formatWordRank(preview.frequencyRank)}</dd></div>}
        <div><dt>German word</dt><dd>{value(preview.germanWord)}</dd></div>
        <div><dt>Article</dt><dd>{value(preview.article)}</dd></div>
        <div><dt>Plural</dt><dd>{value(preview.plural)}</dd></div>
        <div><dt>Meaning</dt><dd>{value(preview.meaning)}</dd></div>
        <div><dt>Example</dt><dd>{value(preview.example)}</dd></div>
        <div><dt>FSRS state</dt><dd>{value(preview.state)}</dd></div>
        <div><dt>Difficulty</dt><dd>{value(preview.difficulty)}</dd></div>
        <div><dt>Stability</dt><dd>{preview.stability == null ? "--" : value(preview.stability) + "d"}</dd></div>
        <div><dt>Due date</dt><dd>{dateLabel(preview.dueDate)}</dd></div>
      </dl>
    </section>
  );
}
