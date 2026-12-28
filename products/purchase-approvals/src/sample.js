// Made-up people and purchases for trying the product.
import { createState, decide, submitRequest } from "./approvals.js";

export const people = [
  { id: "imani", name: "Imani Osei", title: "Chief executive", managerId: null, limit: 1000000 },
  { id: "rafael", name: "Rafael Quint", title: "Operations director", managerId: "imani", limit: 50000 },
  { id: "mei", name: "Mei Tanaka", title: "Warehouse manager", managerId: "rafael", limit: 5000 },
  { id: "omar", name: "Omar Haddad", title: "Fleet manager", managerId: "rafael", limit: 5000 },
  { id: "tess", name: "Tess Lindqvist", title: "Warehouse buyer", managerId: "mei", limit: 0 },
  { id: "jonah", name: "Jonah Pell", title: "Fleet buyer", managerId: "omar", limit: 0 },
];

export function sampleState() {
  let s = createState(people);
  s = submitRequest(s, { id: "PO-1041", requesterId: "tess", amount: 12000, supplier: "Oakline Pallets", item: "Pallets for January", date: "2026-12-18" });
  s = submitRequest(s, { id: "PO-1042", requesterId: "jonah", amount: 3200, supplier: "Harbor Tire", item: "Winter tires", date: "2026-12-21" });
  s = decide(s, { requestId: "PO-1042", actorId: "omar", decision: "approve", date: "2026-12-22" });
  s = submitRequest(s, { id: "PO-1043", requesterId: "tess", amount: 4600, supplier: "Brightwell Racking", item: "Shelving, aisle 4", date: "2026-12-23" });
  s = submitRequest(s, { id: "PO-1044", requesterId: "jonah", amount: 18500, supplier: "Harbor Tire", item: "Trailer parts", date: "2026-12-24" });
  return s;
}

export const TODAY = "2026-12-28";

export const START_PERSON = "mei";
