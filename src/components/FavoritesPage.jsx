import { motion } from "framer-motion";
import { Star } from "lucide-react";
import { useState } from "react";
import { getCardTitle, getMeaningPreview } from "../utils/contentManager.js";

function FavoriteCard({ card }) {
  const [flipped, setFlipped] = useState(false);
  const title = getCardTitle(card);
  const meaning = getMeaningPreview(card);

  return (
    <motion.button
      type="button"
      className={"favorite-card" + (flipped ? " flipped" : "")}
      onClick={() => setFlipped((value) => !value)}
      whileTap={{ scale: 0.98 }}
      layout
    >
      <div className="favorite-card-inner">
        <div className="favorite-card-face favorite-card-front">
          <span>{card.category}</span>
          <h3>{title}</h3>
          {card.exampleGerman && <p>{card.exampleGerman}</p>}
        </div>
        <div className="favorite-card-face favorite-card-back">
          <span>Meaning</span>
          <h3>{meaning}</h3>
          {card.exampleEnglish && <p>{card.exampleEnglish}</p>}
        </div>
      </div>
    </motion.button>
  );
}

export default function FavoritesPage({ cards, onBackToStudy }) {
  const favoriteCards = cards.filter((card) => card.favorite);

  return (
    <section className="favorites-page">
      <div className="favorites-page-header">
        <div>
          <span>Favorites</span>
          <h2>Favorite Words</h2>
          <p>{favoriteCards.length} saved cards</p>
        </div>
        <button type="button" onClick={onBackToStudy}>Study</button>
      </div>
      {favoriteCards.length ? (
        <div className="favorites-card-grid">
          {favoriteCards.map((card) => (
            <FavoriteCard key={card.id} card={card} />
          ))}
        </div>
      ) : (
        <div className="favorites-empty">
          <Star size={34} aria-hidden="true" />
          <h3>No favorites yet</h3>
          <p>Use the star button on a study card to add it here.</p>
        </div>
      )}
    </section>
  );
}
