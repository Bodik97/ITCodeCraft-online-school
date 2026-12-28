/** Shared form lifecycle events — always on `document` (not `window`). */

export const FORM_SUCCESS_EVENT = "itcc:form-success";
export const FORM_ERROR_EVENT = "itcc:form-error";

/** Поля, що не пройшли перевірку (лише назви, без значень) — для аналітики. */
export const FORM_INVALID_EVENT = "itcc:form-invalid";
/** Відкрито модалку із формою запису — для аналітики. */
export const MODAL_OPEN_EVENT = "itcc:modal-open";

export function dispatchFormInvalid(errors: object): void {
  document.dispatchEvent(new CustomEvent<string[]>(FORM_INVALID_EVENT, { detail: Object.keys(errors) }));
}

/** formId у detail — щоб на сторінці з кількома формами реагувала лише потрібна. */
export function dispatchFormSuccess(formId?: string): void {
  document.dispatchEvent(new CustomEvent(FORM_SUCCESS_EVENT, { detail: formId }));
}

export function dispatchFormError(formId?: string): void {
  document.dispatchEvent(new CustomEvent(FORM_ERROR_EVENT, { detail: formId }));
}

export function onFormSuccess(handler: EventListener): void {
  document.addEventListener(FORM_SUCCESS_EVENT, handler);
}

export function onFormError(handler: EventListener): void {
  document.addEventListener(FORM_ERROR_EVENT, handler);
}
