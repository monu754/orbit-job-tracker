const statusBox = document.querySelector("#status"),
  action = document.querySelector("#action");
const tell = (s) => (statusBox.textContent = s);
document.querySelector("#clear").onclick = async () => {
  await chrome.storage.session.clear();
  window.close();
};
function enable(text, fn) {
  action.hidden = false;
  action.textContent = text;
  action.onclick = async () => {
    action.hidden = true;
    try {
      await fn();
    } catch (e) {
      tell(e.message);
    }
  };
}
async function init() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const url = new URL(tab.url);
  async function run(func, ...args) {
    const [r] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func,
      args,
    });
    if (r?.result == null)
      throw Error(
        "Couldn’t read this page. Complete the form manually, including security checks.",
      );
    return r.result;
  }
  const sources = ["http://localhost:3000", "http://127.0.0.1:3000"];
  const hosted = chrome.runtime.getManifest().version.startsWith("3.");
  const help = "Open a verified job in Orbit. Wait for your resume, then choose Apply or the Autofill link. Review the new tab and submit manually.";
  if (sources.includes(url.origin)) {
    const data = JSON.parse(
      await run(
        () => document.querySelector("#orbit-transfer")?.textContent || "null",
      ),
    );
    if (!data) return tell(hosted ? help : "Open a job and select Prepare autofill first.");
    tell(
      "Prepare " +
        data.profile.name +
        " for " +
        new URL(data.url).hostname +
        "?\n" +
        (data.name || "No file") +
        "\nData will be available for five minutes.",
    );
    enable("Prepare this application", async () => {
      await chrome.storage.session.set({
        data: { ...data, expires: Date.now() + 300000 },
      });
      await chrome.alarms.create("clear", { delayInMinutes: 5 });
      tell("Open the listing and click Orbit on the application form.");
    });
    return;
  }
  const { data } = await chrome.storage.session.get("data");
  if (!data || Date.now() > data.expires) {
    await chrome.storage.session.clear();
    return tell(hosted ? help : "Prepare a job in Orbit first.");
  }
  if (url.protocol !== "https:" || url.origin !== new URL(data.url).origin)
    return tell(
      "This site does not match the prepared listing. Fill manually.",
    );
  const allowed = await run(assist, null);
  if (!allowed.length)
    return tell("No supported empty fields. Complete this form manually.");
  tell(
    "Share with " +
      url.hostname +
      " only if permitted. The site may save fields immediately.\n\n" +
      allowed.join(", ") +
      "\n" +
      (allowed.some((l) => /resume|cv/.test(l)) ? data.name || "No file" : "") +
      "\n\nReview everything and submit yourself.",
  );
  enable("Fill these fields", async () => {
    const done = await run(assist, { ...data, origin: url.origin, allowed });
    await chrome.storage.session.clear();
    tell(
      "Filled " +
        done.length +
        " fields. Review all answers before submitting manually.",
    );
  });
}
init().catch((e) => tell(e.message));
