try {
  var saved = JSON.parse(localStorage.getItem("domitacos-demo-v2") || "null");
  if (saved && saved.theme === "dark") {
    document.documentElement.dataset.theme = "dark";
    var themeColor = document.querySelector('meta[name="theme-color"]');
    if (themeColor) themeColor.setAttribute("content", "#1A1F1B");
  }
} catch (error) {}
