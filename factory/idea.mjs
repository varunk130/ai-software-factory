/** Turns text someone typed into a request for a brand-new product. */
export function ownIdea(words) {
  const clean = String(words ?? "").trim().slice(0, 3000);
  if (clean.length < 20) throw new Error("Describe the idea in a sentence or two");
  return { id: "idea-" + Date.now().toString(36), kind: "new", base: "products/blank", title: shorten(clean.split(/[.\n]/)[0]), customer: "Your idea", from: "typed on this computer", words: clean };
}

const shorten = (s) => (s.length <= 60 ? s : s.slice(0, 60).replace(/[\s,]+\S*$/, "") + "...");
