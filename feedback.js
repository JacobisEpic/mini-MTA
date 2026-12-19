import "./feedback.css";

const storageKey = "minimta.feedback.counts.v1";
const choices = [
  "Finding my train",
  "Trusting the ETA",
  "Knowing where to meet",
  "Something else",
];

function readCounts() {
  const saved = JSON.parse(localStorage.getItem(storageKey) || "[]");
  return choices.map((_, i) =>
    Number.isSafeInteger(saved?.[i]) && saved[i] >= 0 ? saved[i] : 0,
  );
}

// Keep this separate from trip state and share links. Free text never goes
// into storage, and only the user's explicit copy action touches the clipboard.
export function mountFeedback(slot) {
  slot.innerHTML = `
    <details class="trainFeedback">
      <summary>What was still hard to figure out?</summary>
      <p>Optional. Only the counts stay in this browser. Nothing is sent to MiniMTA.</p>
      <div role="radiogroup" aria-label="What was still hard to figure out?">
        ${choices.map((label, i) => `<label><input type="radio" name="trainFeedback" value="${i}">${label}<span></span></label>`).join("")}
      </div>
      <label class="feedbackNote">Short note for copying (optional)
        <textarea maxlength="180" rows="2" autocomplete="off" placeholder="Leave out personal details"></textarea>
      </label>
      <p>Notes are never saved. Copy your answer and note to share them privately.</p>
      <div class="feedbackActions">
        <button type="button" class="saveCount" disabled>Count on device</button>
        <button type="button" class="copyAnswer" disabled>Copy answer</button>
      </div>
      <p role="status"></p>
      <button type="button" class="clearCounts" hidden>Clear saved counts</button>
    </details>`;

  const find = (selector) => slot.querySelector(selector);
  const save = find(".saveCount"),
    copy = find(".copyAnswer"),
    clear = find(".clearCounts");
  const note = find("textarea"),
    status = find('[role="status"]');
  const selected = () => find("input:checked");
  function display(counts) {
    clear.hidden = !counts.some(Boolean);
    slot.querySelectorAll("label span").forEach((el, i) => {
      el.textContent = counts[i] ? "× " + counts[i] : "";
    });
  }
  let available = true;
  try {
    display(readCounts());
  } catch {
    available = false;
    status.textContent =
      "Browser storage unavailable. You can still copy an answer.";
  }

  find('[role="radiogroup"]').onchange = () => {
    save.disabled = !available;
    copy.disabled = false;
    if (available) status.textContent = "";
  };
  save.onclick = () => {
    try {
      const counts = readCounts();
      counts[Number(selected().value)]++;
      localStorage.setItem(storageKey, JSON.stringify(counts));
      display(counts);
      save.disabled = true;
      status.textContent = "Counted in this browser only.";
    } catch {
      status.textContent =
        "Couldn’t save this count. You can still copy your answer.";
    }
  };
  copy.onclick = async () => {
    const answer = choices[Number(selected().value)];
    try {
      await navigator.clipboard.writeText(
        [answer, note.value.trim()].filter(Boolean).join("\n"),
      );
      status.textContent = "Answer copied. Nothing sent.";
    } catch {
      status.textContent = "Couldn’t copy. Select the text manually.";
    }
  };
  clear.onclick = () => {
    try {
      localStorage.removeItem(storageKey);
      display([]);
      save.disabled = !selected();
      status.textContent = "Saved counts cleared.";
    } catch {
      status.textContent =
        "Couldn’t clear counts. Check your browser’s site data settings.";
    }
  };
}
