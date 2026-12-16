// Keycloak's detached success page has no action list. Only show the specific
// receipt for the email-and-password flow observed in the same Keycloak tab.
const account = document.querySelector(".tt-account");
const marker = "ticktock.setup.completed-actions";
try {
  if (account.dataset.state === "setup") {
    const link = account.querySelector(".tt-action");
    const tabId = new URL(link.href).searchParams.get("tab_id");
    if (tabId) sessionStorage.setItem(marker, tabId);
  } else {
    const tabId = new URL(location.href).searchParams.get("tab_id");
    if (tabId && sessionStorage.getItem(marker) === tabId) {
      const summary = account.querySelector("[data-activation-summary]");
      summary.textContent = summary.dataset.activationSummary;
    }
  }
} catch {
  // Private browsers can disable tab storage. The server-rendered copy stands.
}
