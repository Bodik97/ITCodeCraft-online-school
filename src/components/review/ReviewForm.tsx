import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import content from "@/data/review.json";
import { logFailedForm } from "@/lib/errorLog";
import { reportError } from "@/lib/reportError";
import { submitReview } from "@/lib/reviews";
import { reviewSchema, TEXT_MAX, type ReviewFormValues } from "./schema";

interface Props {
  courses: string[];
  phone: string;
  phoneHref: string;
}

const { form: t, errors: messages, success } = content;

export default function ReviewForm({ courses, phone, phoneHref }: Props) {
  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<ReviewFormValues>({
    resolver: zodResolver(reviewSchema),
    defaultValues: { name: "", role: "", phone: "", course: "", text: "", consent: false },
  });
  const [status, setStatus] = useState<"idle" | "sent" | "failed">("idle");
  // До завантаження скрипта браузер надіслав би форму сам — із телефоном в адресі сторінки
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const honeypotRef = useRef<HTMLInputElement>(null);
  const successRef = useRef<HTMLHeadingElement>(null);
  const rating = Number(watch("rating") ?? 0);
  const textLength = watch("text").trim().length;

  useEffect(() => {
    if (status !== "sent") return;
    // Форма зникла, сторінка стала коротшою — показуємо подяку, а не футер
    successRef.current?.focus({ preventScroll: true });
    successRef.current?.scrollIntoView({ block: "center", behavior: "instant" });
  }, [status]);

  const onSubmit = async (values: ReviewFormValues) => {
    setStatus("idle");
    try {
      await submitReview({
        ...values,
        rating: Number(values.rating),
        website: honeypotRef.current?.value ?? "",
      });
      setStatus("sent");
    } catch (error) {
      setStatus("failed");
      const { name, phone: authorPhone, course, text } = values;
      // Два незалежні шляхи: якщо не працює сам сервіс прийому, лишається Telegram
      logFailedForm({ form: "review", name, phone: authorPhone, course, details: text }, error);
      void reportError(error, { formId: "review", fields: { name, phone: authorPhone, course, text } });
    }
  };

  if (status === "sent") {
    return (
      <div className="flex flex-col gap-3 py-6 text-center">
        <h2 ref={successRef} tabIndex={-1} className="text-2xl font-extrabold outline-none">
          {success.title}
        </h2>
        <p className="leading-relaxed text-[var(--h-soft)]">{success.text}</p>
      </div>
    );
  }

  const field = (name: keyof ReviewFormValues, hintId?: string) => ({
    ...register(name),
    id: `review-${name}`,
    "aria-invalid": errors[name] ? true : undefined,
    "aria-describedby":
      [errors[name] && `review-${name}-error`, hintId].filter(Boolean).join(" ") || undefined,
  });
  const error = (name: keyof ReviewFormValues) =>
    errors[name] && (
      <p id={`review-${name}-error`} className="h-field-error">
        {errors[name]?.message}
      </p>
    );

  return (
    <form className="flex flex-col gap-5" method="post" noValidate onSubmit={handleSubmit(onSubmit)}>
      <input
        ref={honeypotRef}
        type="text"
        name="website"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        className="absolute -left-[9999px] h-px w-px opacity-0"
      />

      <fieldset aria-describedby={errors.rating ? "review-rating-error" : undefined}>
        <legend className="h-field-label">{t.ratingLabel}</legend>
        <div className="flex">
          {t.ratingOptions.map((label, i) => (
            <label key={label} className={`h-star ${i < rating ? "is-on" : ""}`}>
              <input type="radio" value={i + 1} className="sr-only" {...register("rating")} />
              <span aria-hidden="true">{i < rating ? "★" : "☆"}</span>
              <span className="sr-only">{label}</span>
            </label>
          ))}
        </div>
        {error("rating")}
      </fieldset>

      <div>
        <label htmlFor="review-text" className="h-field-label">{t.textLabel}</label>
        <textarea rows={6} className="h-field" {...field("text", "review-text-hint")} />
        <p id="review-text-hint" className="h-field-hint flex justify-between gap-4">
          <span>{t.textHint}</span>
          <span className="shrink-0">{textLength} / {TEXT_MAX}</span>
        </p>
        {error("text")}
      </div>

      <div>
        <label htmlFor="review-course" className="h-field-label">{t.courseLabel}</label>
        <select className="h-field h-select" {...field("course")}>
          <option value="" disabled hidden>{t.coursePlaceholder}</option>
          {[...courses, t.courseOther].map((course) => (
            <option key={course} value={course}>{course}</option>
          ))}
        </select>
        {error("course")}
      </div>

      <div>
        <label htmlFor="review-name" className="h-field-label">{t.nameLabel}</label>
        <input type="text" autoComplete="given-name" className="h-field" {...field("name")} />
        {error("name")}
      </div>

      <div>
        <label htmlFor="review-role" className="h-field-label">{t.roleLabel}</label>
        <input type="text" autoComplete="off" className="h-field" {...field("role", "review-role-hint")} />
        <p id="review-role-hint" className="h-field-hint">{t.roleHint}</p>
        {error("role")}
      </div>

      <div>
        <label htmlFor="review-phone" className="h-field-label">{t.phoneLabel}</label>
        <input type="tel" autoComplete="tel" className="h-field" {...field("phone", "review-phone-hint")} />
        <p id="review-phone-hint" className="h-field-hint">{t.phoneHint}</p>
        {error("phone")}
      </div>

      <div>
        <div className="flex items-start gap-3">
          <input type="checkbox" className="h-check" {...field("consent")} />
          <p className="py-2 text-[15px] leading-relaxed text-[var(--h-soft)]">
            <label htmlFor="review-consent">{t.consentStart}</label>{" "}
            <a href={t.consentHref} target="_blank" rel="noopener noreferrer" className="font-semibold text-[var(--h-accent)] underline">
              {t.consentLink}
              <span className="sr-only"> {t.newTabHint}</span>
            </a>
          </p>
        </div>
        {error("consent")}
      </div>

      <div role="alert">
        {status === "failed" && (
          <p className="h-field-error">
            {messages.send}{" "}
            <a href={phoneHref} className="font-bold whitespace-nowrap underline">{phone}</a>
          </p>
        )}
      </div>

      <button type="submit" disabled={!ready || isSubmitting} className="h-btn h-btn-primary h-13 w-full disabled:opacity-60">
        {isSubmitting ? t.submitting : t.submit}
      </button>
    </form>
  );
}
