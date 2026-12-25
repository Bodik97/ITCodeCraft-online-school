import type { RefObject } from "react";

/**
 * Пастка для ботів: поле приховане від людей і скрінрідерів, але боти його заповнюють.
 * Якщо значення є — заявку мовчки відкидаємо (див. isBot).
 */
export function Honeypot({ inputRef }: { inputRef: RefObject<HTMLInputElement | null> }) {
  return (
    <input
      ref={inputRef}
      type="text"
      name="company_website"
      tabIndex={-1}
      autoComplete="off"
      aria-hidden="true"
      // inline-стилі: стилі теми (.lead-form input) не можуть зробити поле видимим
      style={{ position: "absolute", left: "-9999px", width: 1, height: 1, opacity: 0, overflow: "hidden" }}
    />
  );
}

export const isBot = (ref: RefObject<HTMLInputElement | null>) => Boolean(ref.current?.value);
