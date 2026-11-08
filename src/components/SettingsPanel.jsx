import { ChevronDown, ChevronRight, Moon, SlidersHorizontal } from "lucide-react";
import { useState } from "react";

export default function SettingsPanel({ settings, onChange, defaultExpanded = false, title = "Settings" }) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const retentionPercent = Math.round(settings.desiredRetention * 100);
  const repetitionLevel =
    settings.desiredRetention >= 0.94
      ? "High repetition load. Cards come back sooner to protect accuracy."
      : settings.desiredRetention >= 0.88
        ? "Balanced repetition load. Cards return at a steady exam-prep pace."
        : "Lower repetition load. Cards wait longer, so forgetting risk is higher.";

  return (
    <section className="panel-section settings-tray">
      <button type="button" className="panel-heading settings-toggle" onClick={() => setExpanded((value) => !value)}>
        <SlidersHorizontal size={18} aria-hidden="true" />
        <h2>{title}</h2>
        {expanded ? <ChevronDown size={17} aria-hidden="true" /> : <ChevronRight size={17} aria-hidden="true" />}
      </button>
      {expanded && (
        <div className="settings-body">
          <label className="range-field">
            <span>
              Desired retention <strong>{retentionPercent}%</strong>
            </span>
            <input
              type="range"
              min="0.75"
              max="0.97"
              step="0.01"
              value={settings.desiredRetention}
              onChange={(event) => onChange({ desiredRetention: Number(event.target.value) })}
            />
          </label>
          <p className="settings-warning">{repetitionLevel}</p>
          <label className="toggle-field">
            <input
              type="checkbox"
              checked={Boolean(settings.darkMode)}
              onChange={(event) => onChange({ darkMode: event.target.checked })}
            />
            <span><Moon size={16} aria-hidden="true" /> Dark mode</span>
          </label>
          <label className="toggle-field">
            <input
              type="checkbox"
              checked={settings.includeNewCards}
              onChange={(event) => onChange({ includeNewCards: event.target.checked })}
            />
            <span>Include new cards</span>
          </label>
          <label className="number-field">
            <span>Session goal</span>
            <input
              type="number"
              min="1"
              max="100"
              value={settings.sessionMasteryGoal ?? 20}
              onChange={(event) => onChange({ sessionMasteryGoal: Number(event.target.value), newCardsPerSession: Number(event.target.value) })}
            />
          </label>
        </div>
      )}
    </section>
  );
}
