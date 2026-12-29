// Made-up people and data for trying the product.
import { createState } from "./rules.js";

export const people = [{ id: "sam", name: "Sam Example", title: "Team lead", managerId: null }];
export const TODAY = "2026-12-28";
export const START_PERSON = "sam";

export function sampleState() {
  return createState(people);
}
