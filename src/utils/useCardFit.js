import { useLayoutEffect } from "react";

export default function useCardFit(ref, contentKey) {
  useLayoutEffect(() => {
    const card = ref.current;
    if (!card) return undefined;
    const stack = card.closest(".card-stack");
    const stage = card.closest(".study-stage");
    if (!stack || !stage) return undefined;

    const pixels = (value) => Number.parseFloat(value) || 0;

    function contentHeight(face) {
      const style = getComputedStyle(face);
      const children = [...face.children].filter((child) => {
        const childStyle = getComputedStyle(child);
        return childStyle.display !== "none" && childStyle.position !== "absolute";
      });
      return children.reduce((height, child) => {
        const childStyle = getComputedStyle(child);
        return height + child.offsetHeight + pixels(childStyle.marginTop) + pixels(childStyle.marginBottom);
      }, pixels(style.paddingTop) + pixels(style.paddingBottom) + pixels(style.borderTopWidth) + pixels(style.borderBottomWidth))
        + Math.max(0, children.length - 1) * pixels(style.rowGap);
    }

    function fit() {
      const faces = [...card.querySelectorAll(".flashcard-face")];
      faces.forEach((face) => face.style.setProperty("--text-scale", 1));
      const cardStyle = getComputedStyle(card);
      // Reserve the taller side so flipping never shifts the grading controls.
      const naturalHeight = Math.max(...faces.map(contentHeight))
        + pixels(cardStyle.borderTopWidth) + pixels(cardStyle.borderBottomWidth) + 2;
      const mobile = window.matchMedia("(max-width: 860px)").matches;
      const landscape = window.matchMedia("(max-width: 860px) and (max-height: 500px)").matches;
      const shellStyle = getComputedStyle(stage.closest(".app-shell"));
      const availableHeight = mobile ? stage.parentElement.clientHeight
        : Math.min(740, window.innerHeight - stage.getBoundingClientRect().top - pixels(shellStyle.paddingBottom));
      const gap = pixels(getComputedStyle(stage).rowGap);
      const modeHeight = stage.querySelector(".study-mode-panel").offsetHeight;
      const progressHeight = stage.querySelector(".progress-panel").offsetHeight;
      const fixedHeight = landscape ? Math.max(modeHeight, progressHeight) + gap
        : modeHeight + progressHeight + stage.querySelector(".review-buttons").offsetHeight
          + stage.querySelector(".controls").offsetHeight + 4 * gap;
      const height = Math.ceil(Math.min(naturalHeight, Math.max(0, availableHeight - fixedHeight)));
      const fittedHeight = height + "px";
      if (stack.style.getPropertyValue("--fitted-card-height") !== fittedHeight) {
        stack.style.setProperty("--fitted-card-height", fittedHeight);
      }

      faces.forEach((face) => {
        let scale = 1;
        while ((face.scrollHeight > face.clientHeight + 1 || face.scrollWidth > face.clientWidth + 1) && scale > 0.5) {
          scale = Math.max(0.5, scale - 0.05);
          face.style.setProperty("--text-scale", scale);
        }
      });
    }
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(card);
    observer.observe(stage.parentElement);
    stage.querySelectorAll(".study-mode-panel, .progress-panel, .review-buttons, .controls").forEach((element) => observer.observe(element));
    const mutationObserver = new MutationObserver(fit);
    mutationObserver.observe(card, { childList: true, characterData: true, subtree: true });
    window.addEventListener("resize", fit);
    return () => {
      observer.disconnect();
      mutationObserver.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, [ref, contentKey]);
}
