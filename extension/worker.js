chrome.alarms.onAlarm.addListener(async () => {
  const { data } = await chrome.storage.session.get("data");
  if (data && data.expires <= Date.now()) await chrome.storage.session.clear();
});
