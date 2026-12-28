import { onFormError, onFormSuccess } from "@/lib/formEvents";

export type FormFeedbackSelectors = {
  form: string;
  success: string;
  error: string;
  scrollToId?: string;
  /** Реагувати лише на цю форму (коли на сторінці їх кілька). */
  formId?: string;
};

/** Wire lead-form success/error UI for a themed landing page. */
export function initFormFeedback(selectors: FormFeedbackSelectors): void {
  const scrollToId = selectors.scrollToId ?? "register";

  const isOther = (event: Event) =>
    selectors.formId !== undefined && (event as CustomEvent<string>).detail !== selectors.formId;

  onFormSuccess((event) => {
    if (isOther(event)) return;
    document.querySelector(selectors.form)?.setAttribute("hidden", "");
    document.querySelector(selectors.error)?.setAttribute("hidden", "");
    document.querySelector(selectors.success)?.removeAttribute("hidden");
    document
      .getElementById(scrollToId)
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
  });

  onFormError((event) => {
    if (isOther(event)) return;
    document.querySelector(selectors.error)?.removeAttribute("hidden");
  });
}
