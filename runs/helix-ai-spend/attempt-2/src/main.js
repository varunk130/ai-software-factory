// Connects the screens to the browser.
import { act, openScreen, render } from "./screen.js";
import { sampleState, START_PERSON, TODAY } from "./sample.js";

const root = document.getElementById("app");
let view = openScreen(sampleState(), { personId: START_PERSON, date: TODAY });
const draw = () => (root.innerHTML = render(view));
const send = (action, data) => {
  view = act(view, action, data);
  draw();
};

root.addEventListener("click", (e) => {
  const button = e.target.closest("button[data-action]");
  if (button) send(button.dataset.action, { ...button.dataset });
});
root.addEventListener("submit", (e) => {
  e.preventDefault();
  const form = e.target;
  if (form.dataset.action) send(form.dataset.action, { ...form.dataset, ...Object.fromEntries(new FormData(form)) });
});
root.addEventListener("change", (e) => {
  const field = e.target.closest("[data-change]");
  if (field) send(field.dataset.change, { ...field.dataset, [field.name]: field.value });
});
draw();
