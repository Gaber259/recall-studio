import { BookOpen, Plus } from "lucide-react";

export default function SideActions({ onImportOpen, onContentOpen }) {
  return (
    <section className="panel-section side-actions-panel">
      <button type="button" className="side-action-button" onClick={onImportOpen}>
        <Plus size={17} aria-hidden="true" />
        <span>Add New Words</span>
      </button>
      <button type="button" className="side-action-button" onClick={onContentOpen}>
        <BookOpen size={17} aria-hidden="true" />
        <span>Content</span>
      </button>
    </section>
  );
}
