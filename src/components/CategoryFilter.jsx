import { ChevronDown, ChevronRight, ListFilter, Star } from "lucide-react";
import { useEffect, useState } from "react";

function ProgressRing({ progress }) {
  const percent = progress?.percent ?? 0;
  return (
    <span className="scope-progress-ring" style={{ "--progress": percent }}>
      <span>{percent}</span>
    </span>
  );
}

function CountLabel({ progress }) {
  return (
    <span className="scope-count">
      {progress?.mastered ?? 0} / {progress?.total ?? 0}
    </span>
  );
}

function ScopeSelectButton({ item, selected, onChange, depth = 0, icon = null }) {
  return (
    <button
      type="button"
      className={"scope-select-button depth-" + depth + (icon ? " has-icon" : " no-icon") + (selected === item.value ? " selected" : "")}
      onClick={() => onChange(item.value)}
      title={item.label}
    >
      <span className="scope-icon">{icon}</span>
      <span className="scope-label">{item.label}</span>
      <CountLabel progress={item.progress} />
      <ProgressRing progress={item.progress} />
    </button>
  );
}

export default function CategoryFilter({ scopeTree, selectedCategory, onChange }) {
  const [fullExpanded, setFullExpanded] = useState(true);
  const [expandedDecks, setExpandedDecks] = useState(() => new Set());

  useEffect(() => {
    setExpandedDecks((previous) => {
      const next = new Set(previous);
      scopeTree.decks.forEach((deck) => {
        if (deck.value === selectedCategory || deck.categories.some((category) => category.value === selectedCategory)) {
          next.add(deck.value);
        }
      });
      return next;
    });
  }, [scopeTree.decks, selectedCategory]);

  function toggleDeck(deckValue) {
    setExpandedDecks((previous) => {
      const next = new Set(previous);
      if (next.has(deckValue)) next.delete(deckValue);
      else next.add(deckValue);
      return next;
    });
  }

  return (
    <section className="panel-section deck-scope-panel">
      <div className="panel-heading">
        <ListFilter size={18} aria-hidden="true" />
        <h2>Deck scope</h2>
      </div>

      <div className="deck-tree" aria-label="Deck scope">
        <div className="scope-row top-row">
          <button
            type="button"
            className="scope-expand-button"
            onClick={() => setFullExpanded((value) => !value)}
            title={fullExpanded ? "Collapse full deck" : "Expand full deck"}
          >
            {fullExpanded ? <ChevronDown size={17} aria-hidden="true" /> : <ChevronRight size={17} aria-hidden="true" />}
          </button>
          <ScopeSelectButton item={scopeTree.full} selected={selectedCategory} onChange={onChange} />
        </div>

        {fullExpanded && (
          <div className="deck-tree-children">
            {scopeTree.decks.map((deck) => {
              const deckExpanded = expandedDecks.has(deck.value);
              return (
                <div className="deck-branch" key={deck.value}>
                  <div className="scope-row">
                    <button
                      type="button"
                      className="scope-expand-button"
                      onClick={() => toggleDeck(deck.value)}
                      title={deckExpanded ? "Collapse " + deck.label : "Expand " + deck.label}
                    >
                      {deckExpanded ? <ChevronDown size={17} aria-hidden="true" /> : <ChevronRight size={17} aria-hidden="true" />}
                    </button>
                    <ScopeSelectButton item={deck} selected={selectedCategory} onChange={onChange} depth={1} />
                  </div>
                  {deckExpanded && (
                    <div className="category-branch">
                      {deck.categories.map((category) => (
                        <ScopeSelectButton
                          key={category.value}
                          item={category}
                          selected={selectedCategory}
                          onChange={onChange}
                          depth={2}
                        />
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
            <ScopeSelectButton
              item={scopeTree.favorites}
              selected={selectedCategory}
              onChange={onChange}
              depth={1}
              icon={<Star size={15} aria-hidden="true" />}
            />
          </div>
        )}
      </div>
    </section>
  );
}
