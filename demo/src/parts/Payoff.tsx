import { useState } from "react";

/** Two significant figures, because the inputs are guesses. */
const about = (n: number) => {
  const r = Number(n.toPrecision(2));
  return r >= 1e6 ? `${r / 1e6} million` : r.toLocaleString("en-US");
};

/** Yearly cost of the extra time spent on review. Pure, so it can be tested. */
export function reviewCost({ engineers, changes, hours, rate }: { engineers: number; changes: number; hours: number; rate: number }) {
  const before = engineers * changes * hours * 12;
  const after = before * 1.357; // 35.7% more changes, same effort for each one
  return { before, extraHours: after - before, extraCost: (after - before) * rate };
}

export function Payoff() {
  const [v, set] = useState({ engineers: 200, changes: 10, hours: 1.5, rate: 110, saved: 30 });
  const r = reviewCost(v);
  const after = r.before + r.extraHours;
  const field = (key: keyof typeof v, label: string, min: number, max: number, step: number) => (
    <label><span>{label}</span><input type="range" min={min} max={max} step={step} value={v[key]} onChange={(e) => set({ ...v, [key]: Number(e.target.value) })} /><output>{v[key].toLocaleString("en-US")}</output></label>
  );
  return (
    <div className="two payoff">
      <div className="sliders">
        {field("engineers", "Engineers", 20, 2000, 20)}
        {field("changes", "Code changes per engineer each month", 2, 40, 1)}
        {field("hours", "Hours of people's time to review each one", 0.25, 5, 0.25)}
        {field("rate", "Cost of an engineer's hour, in dollars", 50, 250, 5)}
        {field("saved", "Review time the evidence saves, in percent", 0, 80, 5)}
      </div>
      <dl className="numbers">
        <div><dt>Extra review each year, from 35.7% more changes</dt><dd>About {about(r.extraHours)} hours, ${about(r.extraCost)}</dd></div>
        <div><dt>Worth of saving {v.saved}% of all review time</dt><dd>About ${about(after * (v.saved / 100) * v.rate)} a year</dd></div>
        <p className="source">Only the 35.7% comes from research. Everything on the sliders is an assumption for you to change, including the saving, which this project hasn't measured.</p>
      </dl>
    </div>
  );
}
