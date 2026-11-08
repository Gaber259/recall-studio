import { useEffect, useRef } from "react";

export default function useDialogFocus(selector, onClose) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!selector) return undefined;
    const dialog = document.querySelector(selector);
    if (!dialog) return undefined;
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusable = () => [...dialog.querySelectorAll("button, input, select, summary, a[href], [tabindex]")]
      .filter((element) => !element.disabled && element.tabIndex >= 0 && element.getClientRects().length);
    const firstInput = dialog.querySelector("input:not([type=file])");
    (firstInput || focusable()[0])?.focus({ preventScroll: true });
    function onKeyDown(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeRef.current();
      }
      if (event.key !== "Tab") return;
      const elements = focusable();
      const next = event.shiftKey ? elements.at(-1) : elements[0];
      const boundary = event.shiftKey ? elements[0] : elements.at(-1);
      if (document.activeElement === boundary || !dialog.contains(document.activeElement)) {
        event.preventDefault();
        next?.focus();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      if (document.contains(previousFocus)) previousFocus?.focus({ preventScroll: true });
    };
  }, [selector]);
}
