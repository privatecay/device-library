// Apply the preference before first paint. Storage can be unavailable in private browsing.
try {
  if (localStorage.getItem("privatecay.theme") === "dark") document.documentElement.dataset.theme = "dark";
} catch {}
