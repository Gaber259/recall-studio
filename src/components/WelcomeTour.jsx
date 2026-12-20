import { ArrowLeft, ArrowRight, X } from "lucide-react";
import { useEffect, useState } from "react";
import useDialogFocus from "../utils/useDialogFocus.js";

const steps = [
  ["Welcome to Recall Studio", "Build your German vocabulary with short, focused sessions. Let's take a quick look around.", ".app-header"],
  ["Choose your practice", "Normal combines recall and writing. Oral uses flip cards, while Typed focuses on writing your answers.", ".study-mode-panel"],
  ["Study the card", "Tap once to reveal an example, then again to flip. The star saves a favorite; the arrows switch languages. Typed cards focus the answer box automatically.", ".card-stack"],
  ["Choose the difficulty", "After revealing or checking the answer, choose Again, Hard, Good, or Easy. Your rating decides when the card returns; typing feedback does not choose for you.", ".review-buttons"],
  ["Keep your session moving", "Undo corrects your last rating, Skip moves a card aside, and Shuffle changes the order. Reset opens options before changing progress.", ".controls"],
  ["Make it yours", "Choose a deck or category on the left or in Settings. The gear also opens session goals, favorites, and your library. The plus imports Excel words, and the sun or moon changes the theme.", ".header-status"],
  ["Keep your progress", "Sign in to sync across devices. The progress bar tracks your session goal. Your progress shows mastery and reviews. Replay this tour any time in Settings.", ".progress-panel"],
];

export default function WelcomeTour({ open, onClose }) {
  const [step, setStep] = useState(0);
  const [box, setBox] = useState(null);
  useDialogFocus(open ? ".welcome-tour" : null, onClose);
  useEffect(() => { if (open) setStep(0); }, [open]);
  useEffect(() => {
    if (!open) return;
    const update = () => {
      const rect = document.querySelector(steps[step][2])?.getBoundingClientRect();
      setBox(rect ? { left: Math.max(4, rect.left - 4), top: Math.max(4, rect.top - 4), width: Math.min(innerWidth - 8, rect.width + 8), height: Math.min(innerHeight - 8, rect.height + 8) } : null);
    };
    update(); const timer = setTimeout(update, 350);
    window.addEventListener("resize", update);
    return () => { clearTimeout(timer); window.removeEventListener("resize", update); };
  }, [open, step]);
  if (!open) return null;
  const [title, body] = steps[step];
  return <div className="tour-backdrop">
    {box && <div className="tour-highlight" style={box} aria-hidden="true" />}
    <section className={"welcome-tour " + (box && box.top + box.height < innerHeight / 2 ? "tour-bottom" : "tour-top")} role="dialog" aria-modal="true" aria-labelledby="tour-title">
      <button className="tour-close" aria-label="Skip tutorial" onClick={onClose}><X size={18} /></button>
      <span className="tour-step">{step + 1} of {steps.length}</span>
      <h2 id="tour-title">{title}</h2><p>{body}</p>
      <div className="tour-actions"><button onClick={onClose}>Skip tour</button>
        <button aria-label="Previous step" disabled={!step} onClick={() => setStep(step - 1)}><ArrowLeft size={17} /></button>
        <button className="tour-next" onClick={() => step === steps.length - 1 ? onClose() : setStep(step + 1)}>{step === steps.length - 1 ? "Start studying" : "Next"}<ArrowRight size={17} /></button>
      </div>
    </section>
  </div>;
}
