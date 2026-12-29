import { z } from "zod";
import content from "@/data/review.json";
import { nameValidation, phoneValidation } from "@/lib/zod-validations";

const { errors } = content;
export const TEXT_MAX = 1000;

// Ті самі межі перевіряє сервер: analytics/collector/src/reviews.ts
export const reviewSchema = z.object({
  rating: z.string({ error: () => errors.rating }).regex(/^[1-5]$/, errors.rating),
  name: nameValidation,
  role: z.string().trim().max(60, errors.role),
  phone: phoneValidation("UA"),
  course: z.string().min(1, errors.course),
  text: z.string().trim().min(20, errors.textMin).max(TEXT_MAX, errors.textMax),
  consent: z.boolean().refine((v) => v, errors.consent),
});

export type ReviewFormValues = z.infer<typeof reviewSchema>;
