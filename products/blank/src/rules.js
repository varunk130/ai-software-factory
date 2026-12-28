// The rules of the product. Nothing is here yet.
// Every function takes the current state and returns a new one. Nothing is changed in place.
// Dates are ISO strings such as "2026-12-28".

export class RuleError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "RuleError";
    this.code = code;
  }
}

/** Every change adds an entry here: { date, type, actorId, ... }. */
export function createState(people) {
  return { people, log: [] };
}

export function person(state, id) {
  const found = state.people.find((p) => p.id === id);
  if (!found) throw new RuleError("unknown_person", `No person with id ${id}`);
  return found;
}
