// У картці видно до 145 символів (без розриву слова), решта відкривається кнопкою «…»
const REVIEW_LIMIT = 145;

export type ClippedReview = { lead: string; tail: string; rest: string };

export function clipReview(text: string): ClippedReview {
  if (text.length <= REVIEW_LIMIT) return { lead: text, tail: "", rest: "" };
  const space = text.lastIndexOf(" ", REVIEW_LIMIT);
  const cut = space > 0 ? space : REVIEW_LIMIT;
  // без розділових знаків і коротких слів (1–2 літери) перед «…»
  const lead = text.slice(0, cut).replace(/([\s.,:;—–-]+\p{L}{1,2})*[\s.,:;—–-]*$/u, "");
  // останнє слово тримається разом із «…», щоб крапки не переносилися на новий рядок
  const last = lead.lastIndexOf(" ") + 1;
  return { lead: lead.slice(0, last), tail: lead.slice(last), rest: text.slice(lead.length) };
}
