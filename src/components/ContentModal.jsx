import { AnimatePresence, motion } from "framer-motion";
import { Check, ChevronDown, ChevronRight, Pencil, Search, Trash2, X } from "lucide-react";
import { useMemo, useState } from "react";
import { getContentSummary, getMeaningPreview, getCardTitle, groupCardsByCategory } from "../utils/contentManager.js";
import { getCardDeckName } from "../utils/queueManager.js";
import CardPreviewPanel from "./CardPreviewPanel.jsx";

function getImportedDeckSummaries(cards) {
  const decks = new Map();
  cards.filter((card) => card.imported).forEach((card) => {
    const deckName = getCardDeckName(card);
    const current = decks.get(deckName) || { deckName, count: 0 };
    current.count += 1;
    decks.set(deckName, current);
  });
  return Array.from(decks.values()).sort((a, b) => a.deckName.localeCompare(b.deckName));
}

export default function ContentModal({ open, cards, onClose, onDeleteCards, onRenameDeck }) {
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState(() => new Set());
  const [selectedCardId, setSelectedCardId] = useState(null);
  const [editingDeckName, setEditingDeckName] = useState("");
  const [deckDraft, setDeckDraft] = useState("");
  const summary = useMemo(() => getContentSummary(cards), [cards]);
  const groups = useMemo(() => groupCardsByCategory(cards, search), [cards, search]);
  const importedDecks = useMemo(() => getImportedDeckSummaries(cards), [cards]);
  const selectedCard = cards.find((card) => card.id === selectedCardId) || null;

  function toggleCategory(category) {
    setExpanded((previous) => {
      const next = new Set(previous);
      if (next.has(category)) next.delete(category);
      else next.add(category);
      return next;
    });
  }

  function deleteCards(cardIds) {
    if (!cardIds.length || !onDeleteCards) return;
    onDeleteCards(cardIds);
    if (cardIds.includes(selectedCardId)) setSelectedCardId(null);
  }

  function startRenamingDeck(deckName) {
    setEditingDeckName(deckName);
    setDeckDraft(deckName);
  }

  function cancelRenamingDeck() {
    setEditingDeckName("");
    setDeckDraft("");
  }

  function submitDeckRename(event) {
    event.preventDefault();
    const nextName = deckDraft.trim();
    if (!editingDeckName || !nextName) return;
    if (nextName !== editingDeckName) onRenameDeck?.(editingDeckName, nextName);
    cancelRenamingDeck();
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <motion.section
            className="library-modal"
            initial={{ opacity: 0, y: 22, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.98 }}
            transition={{ duration: 0.2 }}
            aria-modal="true"
            role="dialog"
            aria-label="Card Library"
          >
            <button className="modal-close" type="button" onClick={onClose} title="Close">
              <X size={18} aria-hidden="true" />
            </button>
            <div className="modal-title-block">
              <span>Content</span>
              <h2>Card Library</h2>
              <p>All Cards: {summary.totalCards}</p>
            </div>
            <label className="search-field">
              <Search size={17} aria-hidden="true" />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search words, meanings, examples, notes"
              />
            </label>
            {importedDecks.length > 0 && (
              <section className="deck-management-panel" aria-label="Imported deck names">
                <div className="deck-management-title">
                  <span>Imported decks</span>
                  <strong>{importedDecks.length}</strong>
                </div>
                <div className="deck-management-list">
                  {importedDecks.map((deck) => {
                    const isEditing = editingDeckName === deck.deckName;
                    return (
                      <div className="deck-management-row" key={deck.deckName}>
                        {isEditing ? (
                          <form className="deck-rename-form" onSubmit={submitDeckRename}>
                            <input
                              value={deckDraft}
                              onChange={(event) => setDeckDraft(event.target.value)}
                              autoFocus
                              aria-label="New deck name"
                            />
                            <button type="submit" title="Save deck name" disabled={!deckDraft.trim()}>
                              <Check size={16} aria-hidden="true" />
                            </button>
                            <button type="button" title="Cancel rename" onClick={cancelRenamingDeck}>
                              <X size={16} aria-hidden="true" />
                            </button>
                          </form>
                        ) : (
                          <>
                            <span>{deck.deckName}</span>
                            <small>{deck.count} cards</small>
                            <button type="button" onClick={() => startRenamingDeck(deck.deckName)} title={"Rename " + deck.deckName}>
                              <Pencil size={15} aria-hidden="true" />
                            </button>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
            <div className="content-modal-grid">
              <div className="content-list" aria-label="Categories and cards">
                {groups.map((group) => {
                  const isExpanded = Boolean(search.trim()) || expanded.has(group.key);
                  return (
                    <section className="content-category" key={group.key}>
                      <div className="content-category-header">
                        <button type="button" className="content-category-button" aria-expanded={isExpanded} onClick={() => toggleCategory(group.key)}>
                          {isExpanded ? <ChevronDown size={18} aria-hidden="true" /> : <ChevronRight size={18} aria-hidden="true" />}
                          <span>{group.category}<small className="content-deck-label">{group.deckName}</small></span>
                          <strong>{group.count}</strong>
                        </button>
                        <button
                          type="button"
                          className="content-delete-button"
                          onClick={() => deleteCards(group.cards.map((card) => card.id))}
                          title={"Delete " + group.category}
                        >
                          <Trash2 size={16} aria-hidden="true" />
                        </button>
                      </div>
                      <AnimatePresence initial={false}>
                        {isExpanded && (
                          <motion.div
                            className="content-card-list"
                            initial={{ opacity: 0, y: -4 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -4 }}
                            transition={{ duration: 0.18 }}
                          >
                            {group.cards.map((card) => (
                              <div key={card.id} className={"content-card-row-wrap" + (card.id === selectedCardId ? " selected" : "")}>
                                <button
                                  type="button"
                                  className="content-card-row"
                                  onClick={() => setSelectedCardId(card.id)}
                                >
                                  <span>{getCardTitle(card)}</span>
                                  <small>{getMeaningPreview(card)}</small>
                                </button>
                                <button
                                  type="button"
                                  className="content-delete-button row-delete"
                                  onClick={() => deleteCards([card.id])}
                                  title={"Delete " + getCardTitle(card)}
                                >
                                  <Trash2 size={15} aria-hidden="true" />
                                </button>
                              </div>
                            ))}
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </section>
                  );
                })}
                {!groups.length && <p className="quiet-text">No matching cards.</p>}
              </div>
              <CardPreviewPanel card={selectedCard} onDeleteCard={(cardId) => deleteCards([cardId])} />
            </div>
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
