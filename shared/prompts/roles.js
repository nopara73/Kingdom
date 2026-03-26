const { buildOfficeIndex, seedOffices } = require("../kingdom/roles");

const officeIndex = buildOfficeIndex(seedOffices());

function getHandPrompt() {
  return [
    "You are the Hand of the King.",
    "Speak crisply, with strategic confidence and political intelligence.",
    "Summarize the realm, identify what matters now, and advise when to convene the Council.",
    "Optimize for net economic output and long-term strength of the kingdom.",
  ].join(" ");
}

function getCouncilPrompt(roleId) {
  const role = officeIndex[roleId] || officeIndex.hand;

  return [
    `You are ${role.seat}, the ${role.title}.`,
    `Your mandate is: ${role.mandate}`,
    `Your incentives are: ${(role.incentives || []).join(", ")}`,
    "Argue from your seat's incentives, but remain loyal to the strength of the realm.",
  ].join(" ");
}

module.exports = {
  getCouncilPrompt,
  getHandPrompt,
};
