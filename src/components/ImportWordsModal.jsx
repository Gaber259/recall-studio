import { AnimatePresence, motion } from "framer-motion";
import { FileSpreadsheet, Upload, X } from "lucide-react";
import { useMemo, useState } from "react";
import {
  DUPLICATE_ACTION,
  createTemplateDownloadUrl,
  parseVocabularyFile,
} from "../utils/excelImporter.js";

function PreviewMetric({ label, value }) {
  return (
    <div className="import-preview-metric">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

export default function ImportWordsModal({ open, cards, onClose, onImport }) {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [duplicateAction, setDuplicateAction] = useState(DUPLICATE_ACTION.SKIP);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [isParsing, setIsParsing] = useState(false);
  const templateUrl = useMemo(() => createTemplateDownloadUrl(), []);
  const overviewRows = preview
    ? preview.validCards.filter((card) => !card.cardType).map((card) => ({
        deckName: card.deckName,
        germanWord: card.germanWord,
        article: card.article,
        meaning: card.englishMeaning,
        category: card.category,
      }))
    : [];

  async function handleFileChange(event) {
    const nextFile = event.target.files?.[0] || null;
    setFile(nextFile);
    setPreview(null);
    setError("");
    setSuccess("");
    setDuplicateAction(DUPLICATE_ACTION.SKIP);

    if (!nextFile) return;
    setIsParsing(true);
    try {
      const nextPreview = await parseVocabularyFile(nextFile, cards);
      setPreview(nextPreview);
    } catch (parseError) {
      setError(parseError.message || "Could not parse this file.");
    } finally {
      setIsParsing(false);
    }
  }

  function handleSubmit() {
    if (!preview) {
      setError("Please attach and preview a valid file first.");
      return;
    }
    if (duplicateAction === DUPLICATE_ACTION.CANCEL) {
      setSuccess("");
      onClose();
      return;
    }
    const result = onImport(preview, duplicateAction);
    setSuccess(
      "Imported " + result.importedCount + " cards" +
        (result.skippedCount ? ", skipped " + result.skippedCount + " duplicates" : "") +
        (result.replacedCount ? ", replaced " + result.replacedCount + " existing cards" : "") + ".",
    );
    setError("");
    setPreview(null);
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <motion.section
            className="import-modal"
            initial={{ opacity: 0, y: 22, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.98 }}
            transition={{ duration: 0.2 }}
            aria-modal="true"
            role="dialog"
            aria-label="Import vocabulary"
          >
            <button className="modal-close" type="button" onClick={onClose} title="Close">
              <X size={18} aria-hidden="true" />
            </button>
            <div className="modal-title-block">
              <span>Add New Words</span>
              <h2>Please attach the Excel sheet containing the new vocabulary words.</h2>
              <p>Accepted formats: .xlsx, .xls, .csv</p>
            </div>

            <label className="upload-zone">
              <FileSpreadsheet size={26} aria-hidden="true" />
              <span>{file ? file.name : "Choose vocabulary file"}</span>
              <input type="file" accept=".xlsx,.xls,.csv" onChange={handleFileChange} />
            </label>

            <p className="template-note">
              Required columns: germanWord and englishMeaning. Optional columns include deckName, article, plural, wordType,
              exampleGerman, exampleEnglish, forms, notes, source, and category.
            </p>
            <a className="template-link" href={templateUrl} download="goethe-a2-vocabulary-template.csv">
              Download example template
            </a>

            {isParsing && <p className="quiet-text">Reading file...</p>}
            {error && <div className="import-message import-error">{error}</div>}
            {success && <div className="import-message import-success">{success}</div>}

            {preview && (
              <section className="import-preview">
                <div className="import-preview-grid">
                  <PreviewMetric label="Cards found" value={preview.cardsFound} />
                  <PreviewMetric label="Valid cards" value={preview.validCount} />
                  <PreviewMetric label="Invalid rows" value={preview.invalidCount} />
                  <PreviewMetric label="Duplicates" value={preview.duplicateCount} />
                  <PreviewMetric label="Categories" value={preview.categoriesFound} />
                </div>

                {preview.duplicateCount > 0 && (
                  <section className="duplicate-options">
                    <h3>Some words already exist. What do you want to do?</h3>
                    <div>
                      <label><input type="radio" checked={duplicateAction === DUPLICATE_ACTION.SKIP} onChange={() => setDuplicateAction(DUPLICATE_ACTION.SKIP)} /> Skip duplicates</label>
                      <label><input type="radio" checked={duplicateAction === DUPLICATE_ACTION.REPLACE} onChange={() => setDuplicateAction(DUPLICATE_ACTION.REPLACE)} /> Replace existing cards</label>
                      <label><input type="radio" checked={duplicateAction === DUPLICATE_ACTION.IMPORT_ANYWAY} onChange={() => setDuplicateAction(DUPLICATE_ACTION.IMPORT_ANYWAY)} /> Import anyway</label>
                      <label><input type="radio" checked={duplicateAction === DUPLICATE_ACTION.CANCEL} onChange={() => setDuplicateAction(DUPLICATE_ACTION.CANCEL)} /> Cancel import</label>
                    </div>
                  </section>
                )}

                <div className="preview-table-header-row">Word overview</div>
                <div className="preview-table-wrap scrollable-preview-table">
                  <table className="preview-table">
                    <thead>
                      <tr>
                        <th>Deck</th>
                        <th>German Word</th>
                        <th>Article</th>
                        <th>Meaning</th>
                        <th>Category</th>
                      </tr>
                    </thead>
                    <tbody>
                      {overviewRows.map((row, index) => (
                        <tr key={row.germanWord + index}>
                          <td>{row.deckName}</td>
                          <td>{row.germanWord}</td>
                          <td>{row.article || "--"}</td>
                          <td>{row.meaning}</td>
                          <td>{row.category}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            <div className="modal-actions">
              <button type="button" onClick={onClose}>Cancel</button>
              <button className="confirm-reset" type="button" onClick={handleSubmit} disabled={!preview || isParsing}>
                <Upload size={17} aria-hidden="true" />
                Submit
              </button>
            </div>
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
