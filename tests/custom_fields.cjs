const assert = require("node:assert/strict");
const { keyFor, titles } = require("../extension/fields.js");
const profile = {
  customFields: [{ label: "Preferred work location", value: "Bengaluru" }],
};
const row = { label: "Preferred work location?", type: "text" };
const key = keyFor(row, profile);
assert.equal(key, "custom:0");
assert.equal(profile[key], "Bengaluru");
assert.equal(titles[key], "Preferred work location");
assert.equal(keyFor({ ...row, type: "select-one" }, profile), key);
assert.equal(
  keyFor({ ...row, label: "Unrelated question" }, profile),
  undefined,
);
assert.equal(keyFor({ ...row, type: "password" }, profile), undefined);
console.log("Custom field matching passed");
