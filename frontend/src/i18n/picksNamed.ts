import { townIn } from "@/src/data/lbTowns";
import type { Lang } from "@/src/data/places";
import { type HandPick, PICKS, WHAT } from "@/src/data/picks";
import { meanings, plain } from "@/src/utils/eventLists";

/** Of our own lists what the question names, by name, town or what it is: "aire
 * de jeux intérieure" found nothing while five of them stood on the rain list. */
export function picksNamed(question: string, lang: Lang): HandPick[] {
  const words = plain(question).split(" ").filter((word) => word.length > 2);
  if (question.trim().length < 3 || !words.length) return [];
  return PICKS.filter((p) => {
    const hay = plain([p.name, p.town, townIn("lb", p.town), WHAT[p.what][lang], WHAT[p.what].de, WHAT[p.what].fr].join(" "));
    return words.every((word) => hay.includes(word) || meanings(word).some((name) => hay.includes(name)));
  });
}
